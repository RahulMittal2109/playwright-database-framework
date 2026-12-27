import { introspect, quoteIdentifier } from "./db.js";

export type Validation = { sql: string; isWrite: boolean };

export function validateSql(input: string): Validation {
  let sql = input.trim().replace(/^```(?:sql)?\s*/i, "").replace(/\s*```$/, "").trim();
  sql = sql.replace(/;\s*$/, "").trim();
  if (!sql || sql.includes(";")) throw new Error("Enter exactly one SQL statement.");
  if (/\b(DROP|TRUNCATE|ALTER|CREATE|GRANT|REVOKE|LOAD_FILE|OUTFILE|INFILE)\b/i.test(sql)) {
    throw new Error("DDL and file/system commands are disabled in the workbench.");
  }
  if (/\b(CALL|PREPARE|EXECUTE|DEALLOCATE|HANDLER|LOCK|UNLOCK)\b/i.test(sql)) {
    throw new Error("That SQL command is disabled in the workbench.");
  }
  const write = /^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql) ||
    (/^WITH\b/i.test(sql) && /\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql));
  if (!write && !/^(SELECT|WITH|SHOW|DESCRIBE|EXPLAIN)\b/i.test(sql)) {
    throw new Error("Supported statements: SELECT, WITH, SHOW, DESCRIBE, EXPLAIN and data changes.");
  }
  if (/^(UPDATE|DELETE)\b/i.test(sql) && !/\bWHERE\b/i.test(sql)) {
    throw new Error("UPDATE and DELETE statements must include a WHERE clause.");
  }
  if (/^(SELECT|WITH)\b/i.test(sql) && /\bINTO\b/i.test(sql)) throw new Error("SELECT INTO is disabled.");
  return { sql, isWrite: write };
}

function schemaText(tables: { name: string }[], columns: { tableName: string; columnName: string; dataType: string }[], relations: { fromTable: string; fromColumn: string; toTable: string; toColumn: string }[]) {
  const lines = tables.map((table) => {
    const cols = columns.filter((c) => c.tableName === table.name).map((c) => `${c.columnName} ${c.dataType}`);
    return `${table.name} (${cols.join(", ")})`;
  });
  lines.push(...relations.map((r) => `FK ${r.fromTable}.${r.fromColumn} -> ${r.toTable}.${r.toColumn}`));
  return lines.join("\n");
}

export async function generateSql(prompt: string): Promise<{ sql: string; provider: "openai" | "local" }> {
  if (!prompt.trim()) throw new Error("Write a test case first.");
  const { tables, columns, relationships } = await introspect();
  const key = process.env.OPENAI_API_KEY;
  if (key) {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
        instructions: "Translate the user request into exactly one MySQL statement for the supplied schema. Return only SQL, no markdown. Use only listed tables and columns. Never use multiple statements, DDL, stored procedures, or system schemas. Prefer SELECT unless the user explicitly requests a data change. UPDATE and DELETE must include WHERE.",
        input: `Database schema:\n${schemaText(tables, columns, relationships)}\n\nUser request: ${prompt}`,
      }),
    });
    const body = await response.json() as { output_text?: string; output?: { content?: { text?: string }[] }[]; error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? `SQL generation failed (${response.status}).`);
    const text = body.output_text ?? body.output?.flatMap((x) => x.content ?? []).map((x) => x.text ?? "").join("") ?? "";
    return { sql: validateSql(text).sql, provider: "openai" };
  }

  const text = prompt.toLowerCase();
  const formatTable = /\b(odi|one.day)\b/.test(text) ? tables.find((item) => item.name.toLowerCase().includes("_odi"))
    : /\b(t20i?|twenty20)\b/.test(text) ? tables.find((item) => item.name.toLowerCase().includes("_t20"))
      : /\btest\b/.test(text) ? tables.find((item) => item.name.toLowerCase().includes("_test")) : undefined;
  const table = tables.find((item) => new RegExp(`\\b${item.name.toLowerCase()}\\b`).test(text)) ?? formatTable ??
    tables.find((item) => {
      const aliases: Record<string, string[]> = {
        players: ["player", "players", "cricketer", "cricketers"], matches: ["match", "matches", "game", "games"],
        teams: ["team", "teams"], venues: ["venue", "venues", "stadium", "stadiums"], series: ["series", "tournament", "tournaments"],
        "schedule_and_result": ["schedule", "result", "fixture", "fixtures", "match", "matches"],
        "iccranking_odi": ["odi", "one day", "one-day", "team", "teams", "team rankings"],
        "iccranking_t20": ["t20", "t20i", "twenty20", "team", "teams", "team rankings"],
        "iccranking_test": ["test cricket", "test ranking", "test rankings", "team", "teams", "team rankings"],
        "2026": ["player", "players", "batter", "bowler", "scorecard", "scorecards"],
      };
      return aliases[item.name.toLowerCase()]?.some((alias) => new RegExp(`\\b${alias}\\b`).test(text));
    });
  if (!table) throw new Error("Offline mode needs one clearly named table. Configure OPENAI_API_KEY for broader English requests.");
  if (/\b(insert|update|delete|change|add|remove|create)\b/.test(text)) throw new Error("Offline mode generates SELECT statements only. Configure OPENAI_API_KEY for data-change requests.");
  const tableColumns = columns.filter((c) => c.tableName === table.name).map((c) => c.columnName);
  if (/\b(count|number of|how many)\b/.test(text) && /\b(rows?|records?|entries)\b/.test(text)) {
    return { sql: `SELECT COUNT(*) AS row_count FROM ${quoteIdentifier(table.name)}`, provider: "local" };
  }
  const selected = tableColumns.filter((column) => new RegExp(`\\b${column.toLowerCase()}\\b`).test(text));
  const projection = selected.length ? selected.map(quoteIdentifier).join(", ") : "*";
  const orderMatch = text.match(/\b(?:(?:ordered|sorted|ranked)\s+by|by)\s+([a-z0-9_]+)/);
  const normalizedOrder = orderMatch?.[1].trim().replace(/\s+/g, "_");
  const phraseOrder = tableColumns.find((column) => {
    const phrase = column.toLowerCase().replaceAll("_", "\\s+");
    return new RegExp(`\\b(?:ordered|sorted|ranked)\\s+by\\s+${phrase}\\b|\\bby\\s+${phrase}\\b`).test(text);
  });
  const orderColumn = phraseOrder ?? tableColumns.find((column) => column.toLowerCase() === normalizedOrder) ??
    (/(?:highest|most|largest|best)\b/.test(text)
      ? selected.find((column) => /int|decimal|float|double|numeric/i.test(columns.find((item) => item.tableName === table.name && item.columnName === column)?.dataType ?? ""))
      : undefined);
  const direction = /\b(descending|desc|highest|most|largest)\b/.test(text) ? "DESC" : "ASC";
  const order = orderColumn ? ` ORDER BY ${quoteIdentifier(orderColumn)} ${direction}` : "";
  const limit = Math.min(Number(text.match(/\b(?:top|first|limit)\s+(\d+)\b/)?.[1] ?? 100), 1000);
  return { sql: `SELECT ${projection} FROM ${quoteIdentifier(table.name)}${order} LIMIT ${limit}`, provider: "local" };
}

