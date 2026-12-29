import "dotenv/config";
import cors from "cors";
import express from "express";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, dbName, execute, introspect, query, quoteIdentifier } from "./db.js";
import { generateSql, validateSql } from "./sql.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);
const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const savedQueriesDir = join(projectRoot, "queries");
const savedResultsDir = join(projectRoot, "query-results");
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://127.0.0.1:5173" }));
app.use(express.json({ limit: "1mb" }));

async function saveQueryRun(sql: string, result: { rows: Record<string, unknown>[]; affectedRows: number; isWrite: boolean }) {
  await Promise.all([mkdir(savedQueriesDir, { recursive: true }), mkdir(savedResultsDir, { recursive: true })]);
  const id = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17)}-${randomUUID().slice(0, 8)}`;
  const safeJson = JSON.stringify({ id, executedAt: new Date().toISOString(), sql, ...result }, (_key, value) =>
    typeof value === "bigint" ? value.toString() : Buffer.isBuffer(value) ? value.toString("base64") : value, 2);
  const fields = result.rows.length ? Object.keys(result.rows[0]) : [];
  const csvCell = (value: unknown) => {
    const text = value === null || value === undefined ? "" : Buffer.isBuffer(value) ? value.toString("hex")
      : typeof value === "object" ? JSON.stringify(value) : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [fields.map(csvCell).join(","), ...result.rows.map((row) => fields.map((field) => csvCell(row[field])).join(","))].join("\r\n");
  await Promise.all([
    writeFile(join(savedQueriesDir, `${id}.sql`), `${sql};\n`, "utf8"),
    writeFile(join(savedResultsDir, `${id}.json`), `${safeJson}\n`, "utf8"),
    writeFile(join(savedResultsDir, `${id}.csv`), `\ufeff${csv}`, "utf8"),
  ]);
  return id;
}

app.get("/api/health", async (_req, res) => {
  try {
    const [{ tables, columns, relationships }] = await Promise.all([introspect()]);
    res.json({ connected: true, database: dbName, tableCount: tables.length, columnCount: columns.length, relationshipCount: relationships.length });
  } catch (error) {
    res.status(503).json({ connected: false, database: dbName, error: error instanceof Error ? error.message : "MySQL connection failed" });
  }
});

app.get("/api/schema", async (_req, res, next) => {
  try { res.json(await introspect()); } catch (error) { next(error); }
});

app.get("/api/table/:name", async (req, res, next) => {
  try {
    const { tables, columns } = await introspect();
    if (!tables.some((table) => table.name === req.params.name)) return res.status(404).json({ error: "Table not found" });
    const requested = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(requested) ? Math.min(Math.max(Math.trunc(requested), 1), 5000) : 100;
    const filter = String(req.query.search ?? "").trim();
    const tableColumns = columns.filter((column) => column.tableName === req.params.name).map((column) => column.columnName);
    const where = filter && tableColumns.length
      ? ` WHERE CONCAT_WS(' ', ${tableColumns.map((column) => `CAST(${quoteIdentifier(column)} AS CHAR)`).join(", ")}) LIKE ?`
      : "";
    const data = await query(`SELECT * FROM ${quoteIdentifier(req.params.name)}${where} LIMIT ${limit}`, filter ? [`%${filter}%`] : []);
    res.json({ rows: data, count: data.length, columns: tableColumns });
  } catch (error) { next(error); }
});

app.post("/api/query", async (req, res, next) => {
  try {
    const { sql, confirmWrite } = req.body as { sql?: string; confirmWrite?: boolean };
    const statement = validateSql(sql ?? "");
    if (statement.isWrite && !confirmWrite) return res.status(400).json({ error: "Confirm this data change before execution.", requiresConfirmation: true });
    const result = await execute(statement.sql);
    const run = { ...result, isWrite: statement.isWrite };
    const runId = await saveQueryRun(statement.sql, run);
    res.json({ ...run, runId, savedQuery: `queries/${runId}.sql`, savedResult: `query-results/${runId}.json` });
  } catch (error) { next(error); }
});

app.post("/api/test-suite/run", async (_req, res, next) => {
  try {
    const startedAt = new Date().toISOString();
    const files = (await readdir(savedQueriesDir)).filter((file) => file.toLowerCase().endsWith(".sql")).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const cases: {
      order: number; name: string; table: string; sql: string; status: "Pass" | "Fail";
      rowCount: number; durationMs: number; runId?: string; rows?: Record<string, unknown>[]; error?: string;
    }[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const name = files[index];
      const source = await readFile(join(savedQueriesDir, name), "utf8");
      const caseStarted = Date.now();
      try {
        const statement = validateSql(source);
        if (statement.isWrite) throw new Error("Batch execution only runs read-only queries. Run this statement individually and confirm the change.");
        const result = await execute(statement.sql);
        const runId = await saveQueryRun(statement.sql, { ...result, isWrite: false });
        cases.push({ order: index + 1, name, table: "Saved SQL file", sql: statement.sql, status: "Pass", rowCount: result.rows.length, durationMs: Date.now() - caseStarted, runId, rows: result.rows.slice(0, 20) });
      } catch (error) {
        cases.push({ order: index + 1, name, table: "Saved SQL file", sql: source.trim(), status: "Fail", rowCount: 0, durationMs: Date.now() - caseStarted, error: error instanceof Error ? error.message : "Query execution failed" });
      }
    }
    const report = {
      database: dbName,
      table: "queries/",
      startedAt,
      completedAt: new Date().toISOString(),
      cases,
      passed: cases.filter((item) => item.status === "Pass").length,
      failed: cases.filter((item) => item.status === "Fail").length,
      total: cases.length,
    };
    await mkdir(savedResultsDir, { recursive: true });
    const reportJson = JSON.stringify(report, (_key, value) => typeof value === "bigint" ? value.toString() : value, 2);
    await writeFile(join(savedResultsDir, "database-test-report.json"), `${reportJson}\n`, "utf8");
    res.type("application/json").send(reportJson);
  } catch (error) { next(error); }
});

app.get("/api/test-suite/report", async (_req, res, next) => {
  try {
    const contents = await readFile(join(savedResultsDir, "database-test-report.json"), "utf8");
    res.type("application/json").setHeader("Content-Disposition", 'attachment; filename="database-test-report.json"').send(contents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return res.status(404).json({ error: "No database test report has been run yet." });
    next(error);
  }
});

app.get("/api/history", async (_req, res, next) => {
  try {
    await Promise.all([mkdir(savedQueriesDir, { recursive: true }), mkdir(savedResultsDir, { recursive: true })]);
    const files = (await readdir(savedResultsDir)).filter((file) => file.endsWith(".json"));
    const entries = await Promise.all(files.map(async (file) => {
      const saved = JSON.parse(await readFile(join(savedResultsDir, file), "utf8")) as {
        id: string; executedAt: string; sql: string; rows?: unknown[]; affectedRows?: number; isWrite?: boolean;
      };
      return { id: saved.id, executedAt: saved.executedAt, sql: saved.sql, rowCount: saved.rows?.length ?? 0, affectedRows: saved.affectedRows ?? 0, isWrite: saved.isWrite ?? false };
    }));
    entries.sort((a, b) => b.executedAt.localeCompare(a.executedAt));
    res.json(entries);
  } catch (error) { next(error); }
});

app.get("/api/history/:id", async (req, res, next) => {
  try {
    if (!/^[0-9A-Za-z-]+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid query run id" });
    const saved = await readFile(join(savedResultsDir, `${req.params.id}.json`), "utf8");
    res.json(JSON.parse(saved));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return res.status(404).json({ error: "Saved query result not found" });
    next(error);
  }
});

app.get("/api/history/:id/sql", async (req, res, next) => {
  try {
    if (!/^[0-9A-Za-z-]+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid query run id" });
    const contents = await readFile(join(savedQueriesDir, `${req.params.id}.sql`), "utf8");
    res.type("text/plain").send(contents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return res.status(404).json({ error: "Saved SQL file not found" });
    next(error);
  }
});

app.get("/api/history/:id/csv", async (req, res, next) => {
  try {
    if (!/^[0-9A-Za-z-]+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid query run id" });
    const contents = await readFile(join(savedResultsDir, `${req.params.id}.csv`), "utf8");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${req.params.id}.csv"`);
    res.send(contents);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return res.status(404).json({ error: "Saved CSV result not found" });
    next(error);
  }
});

app.post("/api/generate", async (req, res, next) => {
  try {
    const { prompt } = req.body as { prompt?: string };
    res.json(await generateSql(prompt ?? ""));
  } catch (error) { next(error); }
});

app.get("/api/create-table/:name", async (req, res, next) => {
  try {
    const { tables } = await introspect();
    if (!tables.some((table) => table.name === req.params.name)) return res.status(404).json({ error: "Table not found" });
    const result = await query<{ "Create Table": string }>(`SHOW CREATE TABLE ${quoteIdentifier(req.params.name)}`);
    res.json({ ddl: result[0]?.["Create Table"] ?? "" });
  } catch (error) { next(error); }
});

app.get("/api/export/:name.csv", async (req, res, next) => {
  try {
    const { tables, columns } = await introspect();
    if (!tables.some((table) => table.name === req.params.name)) return res.status(404).json({ error: "Table not found" });
    const data = await query(`SELECT * FROM ${quoteIdentifier(req.params.name)}`);
    const fields = columns.filter((column) => column.tableName === req.params.name).map((column) => column.columnName);
    const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = [fields.map(cell).join(","), ...data.map((row) => fields.map((field) => cell(row[field])).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${req.params.name}.csv"`);
    res.send(`\ufeff${csv}`);
  } catch (error) { next(error); }
});

app.get("/api/backup.sql", async (_req, res, next) => {
  try {
    const { tables, columns } = await introspect();
    const script = [`-- Data backup from ${dbName} · ${new Date().toISOString()}`, `USE ${quoteIdentifier(dbName)};`, "SET FOREIGN_KEY_CHECKS=0;"];
    for (const table of tables) {
      const data = await query(`SELECT * FROM ${quoteIdentifier(table.name)}`);
      const fields = columns.filter((column) => column.tableName === table.name).map((column) => column.columnName);
      script.push(`\n-- ${table.name}: ${data.length} rows`);
      for (const row of data) {
        const values = fields.map((field) => {
          const value = row[field];
          if (value === null || value === undefined) return "NULL";
          if (typeof value === "number" || typeof value === "bigint") return String(value);
          if (Buffer.isBuffer(value)) return `X'${value.toString("hex")}'`;
          return `'${String(value).replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
        });
        script.push(`INSERT INTO ${quoteIdentifier(table.name)} (${fields.map(quoteIdentifier).join(", ")}) VALUES (${values.join(", ")});`);
      }
    }
    script.push("SET FOREIGN_KEY_CHECKS=1;");
    res.setHeader("Content-Type", "application/sql; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${dbName}-data-backup.sql"`);
    res.send(script.join("\n"));
  } catch (error) { next(error); }
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : "Unexpected server error";
  console.error(message);
  res.status(400).json({ error: message });
});

const server = app.listen(port, "127.0.0.1", () => console.log(`India Cricket API ready on http://127.0.0.1:${port}`));
process.on("SIGINT", async () => { server.close(); await closePool(); process.exit(0); });
process.on("SIGTERM", async () => { server.close(); await closePool(); process.exit(0); });

