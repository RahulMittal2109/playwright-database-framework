import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownToLine, BarChart3, Braces, Check, CircleHelp, Code2, History as HistoryIcon,
  Database, Download, FileCode2, GitFork, LayoutDashboard, LoaderCircle, Play, RefreshCw,
  ListChecks, Search, ShieldCheck, Sparkles, Table2, Terminal, X,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

type TableInfo = { name: string; estimatedRows: number | null; engine: string | null; comment: string | null };
type ColumnInfo = { tableName: string; columnName: string; dataType: string; nullable: string; columnKey: string; extra: string; defaultValue: unknown };
type Relationship = { fromTable: string; fromColumn: string; toTable: string; toColumn: string; constraintName: string };
type Schema = { tables: TableInfo[]; columns: ColumnInfo[]; relationships: Relationship[] };
type DbRow = Record<string, unknown>;
type Result = { rows: DbRow[]; affectedRows: number; isWrite?: boolean };
type Page = "Overview" | "Tables" | "SQL Workbench" | "Database Tests" | "English to SQL" | "Reports" | "Schema Map" | "Export & Backup" | "Query History";
type HistoryEntry = { id: string; executedAt: string; sql: string; rowCount: number; affectedRows: number; isWrite: boolean };
type TestCaseResult = { order: number; name: string; table: string; sql: string; status: "Pass" | "Fail"; rowCount: number; durationMs: number; runId?: string; error?: string };
type TestReport = { database: string; table: string; startedAt: string; completedAt: string; passed: number; failed: number; cases: TestCaseResult[] };

const apiBase = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:3001/api";
const colors = ["#27a77a", "#e1a34a", "#4779c7", "#d76d56", "#7d67bf", "#49a8bc"];
const nav: { label: Page; icon: typeof LayoutDashboard; group: string }[] = [
  { label: "Overview", icon: LayoutDashboard, group: "WORKSPACE" },
  { label: "Tables", icon: Table2, group: "WORKSPACE" },
  { label: "SQL Workbench", icon: Terminal, group: "WORKSPACE" },
  { label: "Database Tests", icon: ListChecks, group: "WORKSPACE" },
  { label: "English to SQL", icon: Sparkles, group: "AUTOMATION" },
  { label: "Reports", icon: BarChart3, group: "INSIGHTS" },
  { label: "Schema Map", icon: GitFork, group: "INSIGHTS" },
  { label: "Export & Backup", icon: Download, group: "TOOLS" },
  { label: "Query History", icon: HistoryIcon, group: "TOOLS" },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

function fmt(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function DataTable({ data, maxHeight = 450 }: { data: DbRow[]; maxHeight?: number }) {
  const columns = data.length ? Object.keys(data[0]) : [];
  if (!data.length) return <div className="empty compact">No rows to show.</div>;
  return <div className="table-scroll" style={{ maxHeight }}><table><thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{data.map((row, i) => <tr key={i}>{columns.map((column) => <td key={column}>{fmt(row[column])}</td>)}</tr>)}</tbody></table></div>;
}

function App() {
  const [page, setPage] = useState<Page>("Overview");
  const [schema, setSchema] = useState<Schema>({ tables: [], columns: [], relationships: [] });
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [tableName, setTableName] = useState("");
  const [tableRows, setTableRows] = useState<DbRow[]>([]);
  const [search, setSearch] = useState("");
  const [sql, setSql] = useState("SELECT * FROM `players` LIMIT 25;");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmWrite, setConfirmWrite] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [provider, setProvider] = useState("");
  const [sourceTable, setSourceTable] = useState("");
  const [xColumn, setXColumn] = useState("");
  const [yColumn, setYColumn] = useState("Count of rows");
  const [chartKind, setChartKind] = useState("Bar");
  const [ddl, setDdl] = useState("");
  const [ddlTable, setDdlTable] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyResult, setHistoryResult] = useState<(Result & { id: string; executedAt: string; sql: string }) | null>(null);
  const [testReport, setTestReport] = useState<TestReport | null>(null);

  const loadSchema = async () => {
    setLoading(true);
    try {
      const data = await api<Schema>("/schema");
      setSchema(data);
      setConnected(true);
      setConnectionError("");
      if (!tableName && data.tables[0]) {
        setTableName(data.tables[0].name);
        setSql(`SELECT * FROM \`${data.tables[0].name}\` LIMIT 25;`);
      }
      if (!sourceTable && data.tables[0]) setSourceTable(data.tables[0].name);
    } catch (error) {
      setConnected(false);
      setConnectionError(error instanceof Error ? error.message : "MySQL connection failed");
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadSchema(); }, []);
  useEffect(() => {
    if (!tableName || (page !== "Tables" && page !== "Overview" && page !== "Reports")) return;
    const delay = window.setTimeout(async () => {
      try {
        const limit = page === "Overview" ? 8 : page === "Reports" ? 5000 : 500;
        const data = await api<{ rows: DbRow[] }>(`/table/${encodeURIComponent(page === "Reports" ? sourceTable : tableName)}?limit=${limit}&search=${encodeURIComponent(page === "Reports" ? "" : search)}`);
        setTableRows(data.rows);
      } catch (error) { notify(error instanceof Error ? error.message : "Could not load table"); }
    }, 160);
    return () => window.clearTimeout(delay);
  }, [tableName, sourceTable, search, page]);

  useEffect(() => { if (!schema.tables.some((table) => table.name === sourceTable) && schema.tables[0]) setSourceTable(schema.tables[0].name); }, [schema, sourceTable]);
  useEffect(() => { if (!schema.tables.some((table) => table.name === ddlTable) && schema.tables[0]) setDdlTable(schema.tables[0].name); }, [schema, ddlTable]);
  useEffect(() => {
    if (page !== "Query History" || !connected) return;
    void api<HistoryEntry[]>("/history").then(setHistory).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not load query history"));
  }, [page, connected]);
  useEffect(() => {
    if (page !== "Database Tests" || !connected) return;
    void api<TestReport>("/test-suite/report").then(setTestReport).catch(() => setTestReport(null));
  }, [page, connected]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  }

  const columnsFor = (name: string) => schema.columns.filter((column) => column.tableName === name);
  const reportColumns = columnsFor(sourceTable);
  const inferredLinks = useMemo(() => {
    const byName = new Map<string, ColumnInfo[]>();
    for (const column of schema.columns) {
      const key = column.columnName.toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), column]);
    }
    return [...byName.entries()].flatMap(([columnName, matches]) => {
      const uniqueTables = new Set(matches.map((column) => column.tableName));
      if (uniqueTables.size < 2) return [];
      return matches.flatMap((from) => matches
        .filter((to) => from.tableName.localeCompare(to.tableName) < 0)
        .map((to) => ({ columnName, fromTable: from.tableName, toTable: to.tableName, fromType: from.dataType, toType: to.dataType })));
    });
  }, [schema.columns]);
  useEffect(() => {
    if (reportColumns.length && !reportColumns.some((column) => column.columnName === xColumn)) setXColumn(reportColumns[0].columnName);
  }, [reportColumns, xColumn]);
  const reportData = useMemo(() => {
    if (!xColumn || !tableRows.length) return [];
    const aggregate = new Map<string, number>();
    for (const row of tableRows) {
      const label = fmt(row[xColumn]);
      if (yColumn === "Count of rows") aggregate.set(label, (aggregate.get(label) ?? 0) + 1);
      else aggregate.set(label, (aggregate.get(label) ?? 0) + (Number(row[yColumn]) || 0));
    }
    return [...aggregate.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 40);
  }, [xColumn, yColumn, tableRows]);

  async function loadSelectedTable(name = tableName, filter = search) {
    setBusy(true);
    try {
      const data = await api<{ rows: DbRow[] }>(`/table/${encodeURIComponent(name)}?limit=500&search=${encodeURIComponent(filter)}`);
      setTableRows(data.rows);
    } catch (error) { notify(error instanceof Error ? error.message : "Could not load table"); }
    finally { setBusy(false); }
  }

  async function runSql(allowWrite = false) {
    setBusy(true); setResult(null);
    try {
      const data = await api<Result>("/query", { method: "POST", body: JSON.stringify({ sql, confirmWrite: allowWrite }) });
      setResult(data);
      notify(data.isWrite ? `Query complete · ${data.affectedRows} rows affected` : `Query complete · ${data.rows.length} rows returned`);
      setConfirmWrite(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Query failed";
      if (message.toLowerCase().includes("confirm this data change")) setConfirmWrite(true);
      else notify(message);
    } finally { setBusy(false); }
  }

  async function generate() {
    setBusy(true);
    try {
      const data = await api<{ sql: string; provider: string }>("/generate", { method: "POST", body: JSON.stringify({ prompt }) });
      setSql(`${data.sql};`); setProvider(data.provider); setConfirmWrite(false);
      notify(`SQL generated · ${data.provider === "openai" ? "AI" : "offline"} translator`);
    } catch (error) { notify(error instanceof Error ? error.message : "Could not generate SQL"); }
    finally { setBusy(false); }
  }

  async function showDdl(name = ddlTable) {
    setDdlTable(name); setBusy(true);
    try { const data = await api<{ ddl: string }>(`/create-table/${encodeURIComponent(name)}`); setDdl(data.ddl); }
    catch (error) { notify(error instanceof Error ? error.message : "Could not load table definition"); }
    finally { setBusy(false); }
  }

  async function openHistory(id: string) {
    setBusy(true);
    try { setHistoryResult(await api(`/history/${encodeURIComponent(id)}`)); }
    catch (error) { notify(error instanceof Error ? error.message : "Could not open saved result"); }
    finally { setBusy(false); }
  }

  async function runTestSuite() {
    setBusy(true); setTestReport(null);
    try {
      const report = await api<TestReport>("/test-suite/run", { method: "POST", body: JSON.stringify({}) });
      setTestReport(report);
      notify(`Database tests complete · ${report.passed} passed · ${report.failed} failed`);
    } catch (error) { notify(error instanceof Error ? error.message : "Could not run database tests"); }
    finally { setBusy(false); }
  }

  function downloadUrl(path: string) { window.location.assign(`${apiBase}${path}`); }

  const heading = page === "English to SQL" ? "Natural language SQL" : page;
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Database size={21} /></div><div><strong>Datafield</strong><small>DATABASE STUDIO</small></div></div>
      <div className="connection-pill"><span className={`status-dot ${connected ? "online" : "offline"}`} /><span>{connected ? "Database connected" : "Database offline"}</span><button title="Refresh connection" onClick={() => void loadSchema()}><RefreshCw size={14} /></button></div>
      <nav>{["WORKSPACE", "AUTOMATION", "INSIGHTS", "TOOLS"].map((group) => <section className="nav-group" key={group}><div className="nav-label">{group}</div>{nav.filter((item) => item.group === group).map((item) => <button className={`nav-item ${page === item.label ? "active" : ""}`} key={item.label} onClick={() => setPage(item.label)}><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.label === "English to SQL" && <span className="new-badge">AI</span>}</button>)}</section>)}</nav>
      <div className="sidebar-bottom"><div className="mini-db"><div className="mini-db-icon"><Database size={16} /></div><div><small>CONNECTED TO</small><strong>india_cricket</strong></div><Check size={15} className="mini-check" /></div><div className="user-row"><div className="avatar">IC</div><div><strong>Cricket analyst</strong><small>Local workspace</small></div><CircleHelp size={17} className="muted-icon" /></div></div>
    </aside>

    <main className="main-panel">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{heading}</strong></div><div className="top-actions"><div className="top-db"><span className="status-dot online" />MySQL <span className="top-db-name">/ india_cricket</span></div><button className="icon-button" title="Refresh" onClick={() => void loadSchema()}><RefreshCw size={16} /></button><div className="top-avatar">IC</div></div></header>
      <div className="content">
        {!connected && !loading && <div className="connection-error"><div className="error-icon">!</div><div><strong>Could not connect to MySQL</strong><p>{connectionError || "Check the local .env connection settings and restart the server."}</p><small>Verify that MySQL is running and the configured account can access <code>india_cricket</code>.</small></div><button className="button secondary small" onClick={() => void loadSchema()}><RefreshCw size={14} /> Retry</button></div>}

        {loading && <div className="loading-panel"><LoaderCircle className="spin" size={22} /> Connecting to MySQL and reading schema…</div>}

        {!loading && connected && page === "Overview" && <>
          <div className="page-title-row"><div><div className="eyebrow">MONDAY, DECEMBER 26, 2026 <span className="eyebrow-dot">·</span> DATABASE OVERVIEW</div><h1>Your cricket data, at a glance</h1><p className="subheading">A live view into the <strong>india_cricket</strong> database.</p></div><button className="button secondary" onClick={() => void loadSchema()}><RefreshCw size={15} /> Refresh data</button></div>
          <div className="stat-grid"><StatCard icon={<Table2 size={18} />} label="Total tables" value={schema.tables.length} note="Base tables in schema" /><StatCard icon={<Braces size={18} />} label="Columns mapped" value={schema.columns.length} note="Discovered from metadata" /><StatCard icon={<GitFork size={18} />} label="Relationships" value={schema.relationships.length} note="Declared foreign keys" /><StatCard icon={<Activity size={18} />} label="Connection" value="Healthy" note="MySQL connection ready" healthy /></div>
          <div className="section-heading"><div><h2>Database tables</h2><p>Tables discovered in your schema</p></div><button className="text-button" onClick={() => setPage("Tables")}>Explore tables <span>→</span></button></div>
          <div className="table-list-card"><div className="table-list-head"><span>TABLE NAME</span><span>EST. ROWS</span><span>ENGINE</span><span>STATUS</span><span /></div>{schema.tables.slice(0, 7).map((table) => <button className="table-list-row" key={table.name} onClick={() => { setTableName(table.name); setSearch(""); setPage("Tables"); }}><span className="table-name"><span className="table-icon"><Table2 size={15} /></span><strong>{table.name}</strong></span><span className="row-count">{table.estimatedRows?.toLocaleString() ?? "—"}</span><span className="engine-tag">{table.engine ?? "—"}</span><span className="healthy-tag"><span /> Active</span><span className="row-arrow">↗</span></button>)}</div>
          <div className="section-heading preview-heading"><div><h2>Quick preview</h2><p>A peek at the latest rows</p></div><select className="select-control" value={tableName} onChange={(e) => setTableName(e.target.value)}>{schema.tables.map((table) => <option key={table.name}>{table.name}</option>)}</select></div><div className="card"><DataTable data={tableRows} maxHeight={290} /></div>
        </>}

        {!loading && connected && page === "Tables" && <><PageTitle eyebrow="DATA EXPLORER" title="Table explorer" subtitle="Browse table structure and inspect live records." /><div className="toolbar card"><label className="field-label">TABLE<select className="select-control" value={tableName} onChange={(e) => { setTableName(e.target.value); setSearch(""); }}>{schema.tables.map((table) => <option key={table.name}>{table.name}</option>)}</select></label><label className="search-box"><Search size={16} /><input placeholder="Search across rows…" value={search} onChange={(e) => setSearch(e.target.value)} /></label><button className="button secondary" onClick={() => void loadSelectedTable()}><RefreshCw size={15} /> Refresh</button><button className="button secondary" onClick={() => downloadUrl(`/export/${encodeURIComponent(tableName)}.csv`)}><ArrowDownToLine size={15} /> CSV</button></div><div className="section-heading small-gap"><div><h2>Columns</h2><p>Schema metadata for <strong>{tableName}</strong></p></div></div><div className="card metadata-card"><div className="metadata-row metadata-header"><span>Column</span><span>Type</span><span>Null</span><span>Key</span><span>Extra</span></div>{columnsFor(tableName).map((column) => <div className="metadata-row" key={column.columnName}><span><code>{column.columnName}</code></span><span>{column.dataType}</span><span>{column.nullable}</span><span>{column.columnKey ? <span className="key-tag">{column.columnKey}</span> : "—"}</span><span>{column.extra || "—"}</span></div>)}</div><div className="section-heading small-gap"><div><h2>Records <span className="muted-count">{tableRows.length} loaded</span></h2><p>Up to 500 matching rows</p></div></div><div className="card"><DataTable data={tableRows} />{busy && <div className="inline-loading"><LoaderCircle className="spin" size={15} /> Loading records…</div>}</div></>}

        {!loading && connected && page === "SQL Workbench" && <><PageTitle eyebrow="QUERY EDITOR" title="SQL workbench" subtitle="Run a single SQL statement and inspect its result." /><div className="editor-card"><div className="editor-top"><div className="editor-dot-row"><i /><i /><i /><span>Query editor</span></div><span className="editor-lang"><Code2 size={14} /> MySQL</span></div><textarea className="sql-editor" spellCheck={false} value={sql} onChange={(e) => { setSql(e.target.value); setConfirmWrite(false); }} /><div className="editor-footer"><span><ShieldCheck size={15} /> One statement · DDL and system commands blocked</span><button className="button primary" onClick={() => void runSql()} disabled={busy}><Play size={15} fill="currentColor" /> {busy ? "Running…" : "Run query"}</button></div>{confirmWrite && <div className="confirm-banner"><ShieldCheck size={17} /><span>Review your SQL, then confirm this data change.</span><button className="button danger small" onClick={() => void runSql(true)}><Check size={14} /> Confirm & run</button><button className="bare-button" onClick={() => setConfirmWrite(false)}><X size={16} /></button></div>}</div><div className="results-head"><div><h2>Results</h2><p>{result ? result.isWrite ? `${result.affectedRows} rows affected` : `${result.rows.length} rows returned` : "Query output will appear here"}</p></div>{result?.rows.length ? <button className="button secondary small" onClick={() => downloadCsv(result.rows, "query-result.csv")}><Download size={14} /> Download CSV</button> : null}</div><div className="card results-card">{result ? result.rows.length ? <DataTable data={result.rows} /> : <div className="success-empty"><Check size={20} /> Statement completed successfully.</div> : <div className="empty">Run a query to see its results.</div>}</div></>}

        {!loading && connected && page === "Database Tests" && <><div className="page-title-row"><div><div className="eyebrow">ORDERED SQL TEST SUITE <span className="eyebrow-dot">·</span> CLIENT REPORT</div><h1>Database test dashboard</h1><p className="subheading">Five read only checks against <strong>{testReport?.database ?? "india_cricket"}</strong> · table <strong>{testReport?.table ?? "2026"}</strong></p></div><button className="button primary" onClick={() => void runTestSuite()} disabled={busy}><Play size={15} fill="currentColor" /> {busy ? "Running in order…" : "Run all 5 tests"}</button></div><div className="test-summary-grid"><div className="card test-summary-card"><span className="test-summary-icon"><ListChecks size={18} /></span><span className="test-summary-label">TEST CASES</span><strong>5</strong><small>Executed in listed order</small></div><div className="card test-summary-card"><span className="test-summary-icon passed"><Check size={18} /></span><span className="test-summary-label">PASSED</span><strong>{testReport?.passed ?? 0}</strong><small>Queries completed successfully</small></div><div className="card test-summary-card"><span className="test-summary-icon failed">!</span><span className="test-summary-label">FAILED</span><strong>{testReport?.failed ?? 0}</strong><small>SQL errors or unavailable table</small></div><div className="card test-summary-card test-database-card"><Database size={19} /><div><span className="test-summary-label">DATABASE / TABLE</span><strong>{testReport?.database ?? "india_cricket"}</strong><small>{testReport?.table ?? "2026"} · MySQL</small></div></div></div>{testReport ? <div className="card test-report-card"><div className="history-toolbar"><div><h2>Execution report</h2><p>{new Date(testReport.startedAt).toLocaleString()} · Completed {new Date(testReport.completedAt).toLocaleTimeString()}</p></div><span className={`test-overall ${testReport.failed ? "has-failures" : "all-passed"}`}>{testReport.failed ? `${testReport.failed} FAILED` : "ALL PASSED"}</span></div><div className="test-case-list">{testReport.cases.map((item) => <article className="test-case" key={item.order}><div className={`test-order ${item.status.toLowerCase()}`}>{String(item.order).padStart(2, "0")}</div><div className="test-case-main"><div className="test-case-heading"><div><strong>{item.name}</strong><small>{item.table} · {item.rowCount.toLocaleString()} rows returned · {item.durationMs} ms</small></div><span className={`test-status ${item.status.toLowerCase()}`}>{item.status === "Pass" ? <Check size={13} /> : <X size={13} />}{item.status}</span></div><pre><code>{item.sql};</code></pre>{item.error && <div className="test-error">{item.error}</div>}</div></article>)}</div><div className="test-report-footer"><span><ShieldCheck size={15} /> Queries ran one by one in priority order. No database records were changed.</span><a className="button secondary small" href={`${apiBase}/test-suite/report`} download><Download size={14} /> Download report</a></div></div> : <div className="card test-intro"><div className="test-intro-icon"><ListChecks size={21} /></div><div><h2>Ready to run</h2><p>Run the five cricket statistics queries in order. Each result shows the SQL, target table, returned row count, duration, and pass or fail status.</p></div></div>}<div className="section-heading small-gap"><div><h2>Test plan</h2><p>Fixed execution sequence · india_cricket.2026</p></div></div><div className="test-plan-list">{["Captain batting summary across formats", "Captain batting summary in Test cricket", "ODI batting summary by player", "ODI innings scoring 50 to 99 runs", "ODI innings scoring 100 or more runs"].map((name, index) => <div className="test-plan-row" key={name}><span>{String(index + 1).padStart(2, "0")}</span><strong>{name}</strong><code>india_cricket.`2026`</code><small>{testReport?.cases[index]?.status ?? "Not run"}</small></div>)}</div></>}

        {!loading && connected && page === "English to SQL" && <><PageTitle eyebrow="AUTOMATED TEST CASE" title="Describe it. Query it." subtitle="Write a database check in plain English. Review the SQL before you run it." /><div className="nl-layout"><div className="nl-main"><div className="card nl-card"><div className="card-title-row"><div className="sparkle-tile"><Sparkles size={19} /></div><div><h2>Test case</h2><p>Describe the result you want from your cricket data.</p></div><span className={`provider-chip ${provider === "openai" ? "ai" : ""}`}><span />{provider === "openai" ? "AI translator" : "Ready"}</span></div><textarea className="prompt-input" placeholder="Example: Show the top 20 players by runs scored, highest first" value={prompt} onChange={(e) => setPrompt(e.target.value)} /><div className="suggestions"><span>Try:</span>{["List all teams", "Show the first 10 matches", "Count rows in players"].map((example) => <button key={example} onClick={() => setPrompt(example)}>{example}</button>)}</div><div className="nl-submit"><span><ShieldCheck size={15} /> Generated SQL is validated before execution</span><button className="button primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}><Sparkles size={15} /> {busy ? "Generating…" : "Generate SQL"}</button></div></div><div className="card generated-card"><div className="generated-head"><div><span className="overline">GENERATED QUERY</span><h2>Review before execution</h2></div><span className="mysql-chip"><span /> MySQL</span></div><textarea className="sql-editor generated-editor" value={sql} onChange={(e) => setSql(e.target.value)} spellCheck={false} /><div className="generated-foot"><span>Editable · Single statement</span><button className="button primary" onClick={() => void runSql()} disabled={busy}><Play size={15} fill="currentColor" /> Execute test</button></div>{confirmWrite && <div className="confirm-banner"><ShieldCheck size={17} /><span>This query changes data.</span><button className="button danger small" onClick={() => void runSql(true)}>Confirm & run</button></div>}</div>{result && <div className="card nl-result"><div className="results-head"><div><h2>Test result</h2><p>{result.rows.length} rows returned</p></div></div><DataTable data={result.rows} /></div>}</div><aside className="nl-aside"><div className="tip-card"><div className="tip-icon"><Sparkles size={17} /></div><h3>Make a clear request</h3><p>Include the table, columns, filters, sorting, and row limit when you can.</p><div className="example-prompt"><span>EXAMPLE</span><p>“Show the 10 newest matches played at Wankhede Stadium.”</p></div></div><div className="tip-card security-card"><div className="tip-icon shield"><ShieldCheck size={17} /></div><h3>Safe by design</h3><p>Only one statement runs at a time. DDL is blocked and data changes need your confirmation.</p></div><div className="tip-card"><div className="tip-icon"><Database size={17} /></div><h3>Schema aware</h3><p>Translator context includes {schema.tables.length} tables, {schema.columns.length} columns and {schema.relationships.length} declared links.</p></div></aside></div></>}

        {!loading && connected && page === "Reports" && <><PageTitle eyebrow="DATA VISUALIZATION" title="Reports & charts" subtitle="Build quick charts from any table in your schema." /><div className="report-controls card"><label className="field-label">SOURCE TABLE<select className="select-control" value={sourceTable} onChange={(e) => setSourceTable(e.target.value)}>{schema.tables.map((table) => <option key={table.name}>{table.name}</option>)}</select></label><label className="field-label">CATEGORY / X AXIS<select className="select-control" value={xColumn} onChange={(e) => setXColumn(e.target.value)}>{reportColumns.map((column) => <option key={column.columnName} value={column.columnName}>{column.columnName}</option>)}</select></label><label className="field-label">VALUE / Y AXIS<select className="select-control" value={yColumn} onChange={(e) => setYColumn(e.target.value)}><option>Count of rows</option>{reportColumns.filter((column) => /int|decimal|float|double|numeric/i.test(column.dataType)).map((column) => <option key={column.columnName}>{column.columnName}</option>)}</select></label><label className="field-label">CHART TYPE<select className="select-control" value={chartKind} onChange={(e) => setChartKind(e.target.value)}>{["Bar", "Line", "Area", "Pie"].map((kind) => <option key={kind}>{kind}</option>)}</select></label></div><div className="card chart-card"><div className="chart-title"><div><span className="overline">DATA REPORT</span><h2>{yColumn} by {xColumn || "category"}</h2><p>Based on up to 500 rows from <strong>{sourceTable}</strong></p></div><button className="button secondary small" onClick={() => downloadCsv(reportData.map((item) => ({ [xColumn]: item.name, [yColumn]: item.value })), "report-data.csv")}><Download size={14} /> Export data</button></div>{reportData.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">{chartKind === "Pie" ? <PieChart><Tooltip /><Legend /><Pie data={reportData} dataKey="value" nameKey="name" outerRadius={125} label>{reportData.map((_, index) => <Cell key={index} fill={colors[index % colors.length]} />)}</Pie></PieChart> : chartKind === "Line" ? <LineChart data={reportData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} /><Tooltip /><Line type="monotone" dataKey="value" stroke="#168765" strokeWidth={3} dot={{ r: 3 }} /></LineChart> : chartKind === "Area" ? <AreaChart data={reportData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} /><Tooltip /><Area type="monotone" dataKey="value" stroke="#168765" fill="#c5eadc" strokeWidth={2} /></AreaChart> : <BarChart data={reportData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} /><Tooltip /><Bar dataKey="value" radius={[5, 5, 0, 0]} fill="#168765" /></BarChart>}</ResponsiveContainer></div> : <div className="empty">Select a category column to build a chart.</div>}</div><div className="section-heading small-gap"><div><h2>Chart data</h2><p>Aggregated rows used in the visualization</p></div></div><div className="card"><DataTable data={reportData.map((item) => ({ [xColumn || "category"]: item.name, [yColumn]: item.value }))} maxHeight={260} /></div></>}

        {!loading && connected && page === "Schema Map" && <><PageTitle eyebrow="REVERSE ENGINEERING" title="Schema map" subtitle="See the tables, columns and declared foreign-key connections MySQL reports." /><div className="schema-summary"><div className="schema-count"><Table2 size={17} /><strong>{schema.tables.length}</strong><span>tables</span></div><div className="schema-count"><GitFork size={17} /><strong>{schema.relationships.length}</strong><span>foreign-key links</span></div><div className="schema-count"><Braces size={17} /><strong>{schema.columns.length}</strong><span>columns</span></div><div className="schema-actions"><label className="field-label">TABLE DDL<select className="select-control" value={ddlTable} onChange={(e) => void showDdl(e.target.value)}>{schema.tables.map((table) => <option key={table.name}>{table.name}</option>)}</select></label><button className="button secondary" onClick={() => void showDdl()}><FileCode2 size={15} /> Show CREATE TABLE</button></div></div><div className="card schema-card"><div className="schema-canvas"><div className="schema-legend"><span><i className="legend-table" /> Table</span><span><i className="legend-key" /> Primary / unique key</span><span><i className="legend-link" /> Foreign key</span></div>{schema.tables.length ? <div className="schema-grid">{schema.tables.map((table) => <article className="schema-node" key={table.name}><header><span className="node-icon"><Table2 size={15} /></span><strong>{table.name}</strong><span className="node-columns">{columnsFor(table.name).length} cols</span></header><div className="node-body">{columnsFor(table.name).map((column) => <div className="node-column" key={column.columnName}><span className={`key-mark ${column.columnKey ? "is-key" : ""}`}>{column.columnKey === "PRI" ? "PK" : column.columnKey === "UNI" ? "UQ" : ""}</span><code>{column.columnName}</code><small>{column.dataType}</small></div>)}</div><footer>{schema.relationships.filter((relation) => relation.fromTable === table.name).length} outgoing · {schema.relationships.filter((relation) => relation.toTable === table.name).length} incoming</footer></article>)}</div> : <div className="empty">No tables found in this schema.</div>}</div></div><div className="section-heading small-gap"><div><h2>Possible connections (inferred)</h2><p>Same-named columns across tables; confirm these before joining data</p></div></div><div className="card">{inferredLinks.length ? <DataTable data={inferredLinks.map((link) => ({ "Shared column": link.columnName, "Table A": link.fromTable, "Type A": link.fromType, "Table B": link.toTable, "Type B": link.toType }))} maxHeight={220} /> : <div className="empty compact">No same-named columns across tables.</div>}</div><div className="section-heading small-gap"><div><h2>Foreign-key relationships</h2><p>Links declared in MySQL metadata</p></div></div><div className="card">{schema.relationships.length ? <DataTable data={schema.relationships.map((relation) => ({ "From table": relation.fromTable, "Column": relation.fromColumn, "References table": relation.toTable, "References column": relation.toColumn, "Constraint": relation.constraintName }))} maxHeight={280} /> : <div className="no-relations"><GitFork size={18} /><div><strong>No declared foreign keys</strong><p>MySQL returned no foreign-key constraints. Table and column metadata are still mapped above.</p></div></div>}</div>{ddl && <div className="card ddl-card"><div className="ddl-title"><div><h2>CREATE TABLE · {ddlTable}</h2><p>Reverse-engineered from MySQL</p></div><button className="icon-button" onClick={() => setDdl("")}><X size={16} /></button></div><pre><code>{ddl}</code></pre></div>}</>}

        {!loading && connected && page === "Export & Backup" && <><PageTitle eyebrow="DATA PORTABILITY" title="Export & backup" subtitle="Download table data for analysis or archive." /><div className="backup-grid"><div className="card backup-card"><div className="backup-icon csv"><Table2 size={20} /></div><span className="overline">TABLE EXPORT</span><h2>Download as CSV</h2><p>Export all records from one table in spreadsheet-ready format.</p><label className="field-label">SELECT TABLE<select className="select-control" value={tableName} onChange={(e) => setTableName(e.target.value)}>{schema.tables.map((table) => <option key={table.name}>{table.name}</option>)}</select></label><button className="button primary full-button" onClick={() => downloadUrl(`/export/${encodeURIComponent(tableName)}.csv`)}><Download size={15} /> Download {tableName}.csv</button></div><div className="card backup-card"><div className="backup-icon sql"><FileCode2 size={20} /></div><span className="overline">DATA BACKUP</span><h2>SQL insert backup</h2><p>Build a portable SQL script containing the current data from every table.</p><div className="backup-facts"><div><span>Tables included</span><strong>{schema.tables.length}</strong></div><div><span>Format</span><strong>SQL INSERT</strong></div></div><button className="button secondary full-button" onClick={() => downloadUrl("/backup.sql")}><ArrowDownToLine size={15} /> Download data backup</button></div></div><div className="backup-note"><ShieldCheck size={17} /><div><strong>Data-only backup</strong><p>The SQL backup includes INSERT statements. It does not contain CREATE TABLE definitions. Use Schema Map to retrieve each table's DDL.</p></div></div></>}

        {!loading && connected && page === "Query History" && <><PageTitle eyebrow="SAVED SQL & RESULTS" title="Query history" subtitle="Every SQL workbench or English-to-SQL execution is saved to the workspace folders." /><div className="history-layout"><div className="card history-card"><div className="history-toolbar"><div><h2>Executed queries</h2><p>{history.length} saved runs · newest first</p></div><button className="button secondary small" onClick={() => void api<HistoryEntry[]>("/history").then(setHistory)}><RefreshCw size={14} /> Refresh</button></div>{history.length ? <div className="history-list">{history.map((item) => <button className={`history-item ${historyResult?.id === item.id ? "selected" : ""}`} key={item.id} onClick={() => void openHistory(item.id)}><span className="history-icon"><Code2 size={15} /></span><span className="history-detail"><strong>{item.sql.replace(/\s+/g, " ").slice(0, 105)}{item.sql.length > 105 ? "…" : ""}</strong><small>{new Date(item.executedAt).toLocaleString()} · {item.isWrite ? `${item.affectedRows} rows affected` : `${item.rowCount} rows returned`}</small></span><span className="history-open">View</span></button>)}</div> : <div className="empty">No saved query runs yet. Run SQL from the workbench or English-to-SQL page.</div>}</div><div className="history-result">{historyResult ? <><div className="card history-sql"><div className="history-toolbar"><div><h2>Saved SQL</h2><p>{historyResult.executedAt}</p></div><a className="button secondary small" href={`${apiBase}/history/${encodeURIComponent(historyResult.id)}/sql`} download><Download size={14} /> .sql</a></div><pre><code>{historyResult.sql};</code></pre></div><div className="card history-output"><div className="history-toolbar"><div><h2>Query result</h2><p>{historyResult.isWrite ? `${historyResult.affectedRows} rows affected` : `${historyResult.rows.length} rows returned`}</p></div><a className="button secondary small" href={`${apiBase}/history/${encodeURIComponent(historyResult.id)}/csv`} download><Download size={14} /> CSV</a></div>{historyResult.rows.length ? <DataTable data={historyResult.rows} maxHeight={430} /> : <div className="success-empty"><Check size={18} /> Statement completed.</div>}</div></> : <div className="card empty history-empty"><HistoryIcon size={20} />Select a saved query to view its SQL and result.</div>}</div></div><div className="folder-hint"><FileCode2 size={15} /><span>SQL files: <code>SQL Queries/</code></span><span>Result files: <code>SQL Queries Result/</code></span></div></>}

        <footer className="app-footer"><span>DATAFIELD <i>·</i> DATABASE STUDIO</span><span>Connected to MySQL <strong>india_cricket</strong></span></footer>
      </div>
    </main>
    {toast && <div className="toast"><Check size={16} /> {toast}<button onClick={() => setToast("")}><X size={14} /></button></div>}
  </div>;
}

function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <div className="page-title-row page-title-simple"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="subheading">{subtitle}</p></div></div>;
}

function StatCard({ icon, label, value, note, healthy = false }: { icon: React.ReactNode; label: string; value: string | number; note: string; healthy?: boolean }) {
  return <div className="stat-card"><div className={`stat-icon ${healthy ? "green" : ""}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-note">{healthy && <i />} {note}</span></div>;
}

function downloadCsv(data: DbRow[], filename: string) {
  if (!data.length) return;
  const columns = Object.keys(data[0]);
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [columns.map(quote).join(","), ...data.map((row) => columns.map((column) => quote(row[column])).join(","))].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
  link.download = filename; link.click(); URL.revokeObjectURL(link.href);
}

export default App;

