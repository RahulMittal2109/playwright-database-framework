import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

export type TableInfo = {
  name: string;
  estimatedRows: number | null;
  engine: string | null;
  comment: string | null;
};
export type ColumnInfo = {
  tableName: string;
  columnName: string;
  dataType: string;
  nullable: string;
  columnKey: string;
  extra: string;
  defaultValue: unknown;
};
export type Relationship = {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  constraintName: string;
};

export const dbName = process.env.MYSQL_DATABASE ?? "india_cricket";
const pool: Pool = mysql.createPool({
  host: process.env.MYSQL_HOST ?? "127.0.0.1",
  port: Number(process.env.MYSQL_PORT ?? 3306),
  user: process.env.MYSQL_USER ?? "root",
  password: process.env.MYSQL_PASSWORD ?? "F0rmul@1",
  database: dbName,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
  dateStrings: true,
  multipleStatements: false,
});

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | bigint | boolean | Date | null | Buffer)[] = [],
): Promise<T[]> {
  const [result] = await pool.execute<RowDataPacket[]>(sql, params);
  return result as T[];
}

export async function execute(sql: string): Promise<{ rows: Record<string, unknown>[]; affectedRows: number }> {
  const connection = await pool.getConnection();
  try {
    const [result] = await connection.query(sql);
    if (Array.isArray(result)) return { rows: result as Record<string, unknown>[], affectedRows: result.length };
    const header = result as { affectedRows?: number };
    return { rows: [], affectedRows: header.affectedRows ?? 0 };
  } finally {
    connection.release();
  }
}

export async function introspect() {
  const [tables, columns, relationships] = await Promise.all([
    query<TableInfo & RowDataPacket>(`SELECT TABLE_NAME AS name, TABLE_ROWS AS estimatedRows,
      ENGINE AS engine, TABLE_COMMENT AS comment FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`, [dbName]),
    query<ColumnInfo & RowDataPacket>(`SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName,
      COLUMN_TYPE AS dataType, IS_NULLABLE AS nullable, COLUMN_KEY AS columnKey,
      EXTRA AS extra, COLUMN_DEFAULT AS defaultValue FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`, [dbName]),
    query<Relationship & RowDataPacket>(`SELECT TABLE_NAME AS fromTable, COLUMN_NAME AS fromColumn,
      REFERENCED_TABLE_NAME AS toTable, REFERENCED_COLUMN_NAME AS toColumn,
      CONSTRAINT_NAME AS constraintName FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, CONSTRAINT_NAME`, [dbName]),
  ]);
  return { tables, columns, relationships };
}

export function quoteIdentifier(value: string): string {
  if (!/^[A-Za-z0-9_$]+$/.test(value)) throw new Error(`Unsafe SQL identifier: ${value}`);
  return `\`${value}\``;
}

export async function closePool() {
  await pool.end();
}

