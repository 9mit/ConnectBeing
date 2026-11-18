import fs from "node:fs";
import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env.local", quiet: true });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const sql = postgres(process.env.DATABASE_URL, { prepare: false, connect_timeout: 10 });
try {
  const snapshot = JSON.parse(fs.readFileSync("drizzle/meta/0014_snapshot.json", "utf8"));
  const columns = await sql`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`;
  const existing = new Set(columns.map(row => `${row.table_name}.${row.column_name}`));
  const missing = Object.values(snapshot.tables).flatMap(table => Object.keys(table.columns)
    .map(column => `${table.name}.${column}`).filter(column => !existing.has(column)));
  const tables = await sql`SELECT relname, relrowsecurity FROM pg_class JOIN pg_namespace n ON n.oid = relnamespace WHERE n.nspname = 'public' AND relkind = 'r'`;
  const names = new Set(Object.values(snapshot.tables).map(table => table.name));
  const missingRls = tables.filter(table => names.has(table.relname) && !table.relrowsecurity).map(table => table.relname);
  console.log(JSON.stringify({ missingColumns: missing, tablesWithoutRls: missingRls }, null, 2));
  process.exitCode = missing.length || missingRls.length ? 1 : 0;
} catch {
  console.error("Schema inspection failed. Verify the configured database connection.");
  process.exitCode = 1;
} finally {
  await sql.end();
}
