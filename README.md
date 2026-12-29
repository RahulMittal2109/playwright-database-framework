# India Cricket Database Studio

A TypeScript application for exploring and working with the existing MySQL `india_cricket` schema. The frontend uses React, Vite and Recharts; the API uses Express and mysql2.

## Start locally

1. Install Node.js 20 or newer and MySQL 8.x.
2. Install dependencies and start the app:

   ```powershell
   npm install
   npm run dev
   ```

3. Open the Vite address printed in the terminal (normally `http://127.0.0.1:5173`).

MySQL settings are read from `.env`. The local `.env` is Git-ignored. `.env.example` documents the expected variables. The app connects to the existing `india_cricket` schema and does not create or rename it.

To build and serve the production API:

```powershell
npm run build
npm start
```

`npm start` serves the API on port 3001. For a production frontend, serve the generated `dist/` files with a static web server and set `VITE_API_URL` at build time if the API is hosted elsewhere.

## Features

- **Overview:** table, column and foreign-key counts, table estimates and a live data preview.
- **Table explorer:** column metadata, cross-column row search, previews and CSV export.
- **SQL workbench:** one statement per run, result grid and CSV download. DDL and system/file commands are blocked. UPDATE and DELETE require a WHERE clause; every data change needs an explicit confirmation.
- **Query history:** every explicitly executed workbench or English-to-SQL statement is saved as a `.sql` file under `queries/`; its complete result is saved as both JSON and spreadsheet-friendly CSV under `query-results/`. Reopen prior results from the Query History page.
- **Database tests:** double-click `SQL Queries/Run All SQL Queries.bat` in File Explorer to run every numbered SQL file in `queries/` sequentially. The launcher starts the API and dashboard when needed, runs the batch, and opens the results dashboard. Successful full results are saved to query history and the batch report is written to `query-results/database-test-report.json`. Batch mode only runs read-only statements.
- **GitHub Actions:** `.github/workflows/sql-suite.yml` runs typechecking, a build, and all saved SQL files on every push and pull request; it can also be started manually from the Actions tab. Each job starts a temporary MySQL 8.4 service and loads representative CI fixtures from `.github/fixtures/mysql-ci.sql`, so it does not connect to a developer or production database.
- **English to SQL:** describe a database test in plain English, generate SQL, edit/review it and execute it. The optional OpenAI Responses API uses schema metadata. Without an API key, the local translator supports straightforward SELECT requests for one named table; it does not infer joins or writes.
- **Reports:** interactive bar, line, area and pie charts with CSV export of chart data.
- **Schema map:** reverse-engineered tables and columns, foreign-key inventory and `SHOW CREATE TABLE` output.
- **Export & backup:** per-table CSV and a data-only SQL INSERT backup.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `MYSQL_HOST` | `127.0.0.1` | MySQL host |
| `MYSQL_PORT` | `3306` | MySQL port |
| `MYSQL_USER` | `root` | MySQL username |
| `MYSQL_PASSWORD` | empty | MySQL password |
| `MYSQL_DATABASE` | `india_cricket` | Existing schema |
| `PORT` | `3001` | API port |
| `CLIENT_ORIGIN` | `http://127.0.0.1:5173` | Allowed browser origin |
| `OPENAI_API_KEY` | empty | Optional English-to-SQL translator |
| `OPENAI_MODEL` | `gpt-4.1-mini` | Optional translator model |

The SQL backup includes table data and insert statements; it does not include table definitions. Retrieve DDL from Schema Map or use a native MySQL backup utility for a full schema backup.

