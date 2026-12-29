import mysql from "mysql2/promise";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.CI !== "true") {
  throw new Error("This script is only for CI; it refuses to use a developer database.");
}

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const queriesDir = join(projectRoot, "queries");
const resultsDir = join(projectRoot, "query-results");
const files = (await readdir(queriesDir))
  .filter((file) => file.toLowerCase().endsWith(".sql"))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
if (!files.length) throw new Error("No SQL files were found in queries/.");

const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  connectTimeout: 10_000,
});

const startedAt = new Date().toISOString();
const cases = [];
try {
  for (const [index, name] of files.entries()) {
    const source = await readFile(join(queriesDir, name), "utf8");
    const sql = source.trim().replace(/;\s*$/, "").trim();
    const caseStarted = Date.now();
    try {
      if (!sql || sql.includes(";")) throw new Error("Expected exactly one SQL statement.");
      if (!/^(SELECT|WITH|SHOW|DESCRIBE|EXPLAIN)\b/i.test(sql)) throw new Error("CI batch mode only runs read-only SQL statements.");
      if (/\bINTO\b/i.test(sql)) throw new Error("SELECT INTO is not allowed in CI batch mode.");
      const [result] = await connection.query(sql);
      const rows = Array.isArray(result) ? result : [];
      cases.push({ order: index + 1, name, table: "Saved SQL file", sql, status: "Pass", rowCount: rows.length, durationMs: Date.now() - caseStarted, rows: rows.slice(0, 20) });
    } catch (error) {
      cases.push({ order: index + 1, name, table: "Saved SQL file", sql, status: "Fail", rowCount: 0, durationMs: Date.now() - caseStarted, error: error instanceof Error ? error.message : "Query execution failed" });
    }
  }
} finally {
  await connection.end();
}

const report = {
  database: process.env.MYSQL_DATABASE,
  table: "queries/",
  startedAt,
  completedAt: new Date().toISOString(),
  total: cases.length,
  passed: cases.filter((item) => item.status === "Pass").length,
  failed: cases.filter((item) => item.status === "Fail").length,
  cases,
};
const reportJson = JSON.stringify(report, (_key, value) => typeof value === "bigint" ? value.toString() : value, 2);
await mkdir(resultsDir, { recursive: true });
await writeFile(join(resultsDir, "database-test-report.json"), `${reportJson}\n`, "utf8");

console.log(`SQL suite: ${report.passed} passed, ${report.failed} failed, ${report.total} total.`);
for (const item of report.cases) {
  console.log(`${item.status}: ${item.name} (${item.rowCount} rows, ${item.durationMs} ms)${item.error ? ` - ${item.error}` : ""}`);
}
if (report.failed > 0) process.exitCode = 1;
