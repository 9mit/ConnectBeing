export function databaseConfig(env: { DATABASE_URL?: string; DB_MAX_CONNECTIONS?: string; NODE_ENV?: string }) {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  let url: URL;
  try { url = new URL(connectionString); } catch { throw new Error("DATABASE_URL must be a valid Postgres URL."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("DATABASE_URL must use postgres:// or postgresql://.");
  }
  const rawMax = env.DB_MAX_CONNECTIONS?.trim();
  const max = rawMax ? Number(rawMax) : env.NODE_ENV === "production" ? 2 : 10;
  if (!Number.isSafeInteger(max) || max < 1 || max > 100) {
    throw new Error("DB_MAX_CONNECTIONS must be an integer between 1 and 100.");
  }
  return { connectionString, max };
}
