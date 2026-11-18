import fs from "node:fs";
import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import dotenv from "dotenv";
import postgres from "postgres";

// This project already has its baseline schema, but its migration ledger was empty.
// Apply only the reviewed additive audit migrations; never replay the baseline here.
const tags = ["0012_audit_hardening", "0013_matchmaking_schema", "0014_requested_deletion"];
const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
const migrations = tags.map(tag => {
  const entry = journal.entries.find(row => row.tag === tag);
  if (!entry) throw new Error(`Migration is not registered: ${tag}`);
  const source = fs.readFileSync(`drizzle/${tag}.sql`, "utf8");
  return { tag, when: entry.when, hash: createHash("sha256").update(source).digest("hex"), source };
});

if (!process.argv.includes("--apply")) {
  console.log("Prepared migrations (no database connection or writes):");
  for (const migration of migrations) console.log(migration.tag);
  console.log("Use --apply only after reviewing the SQL and the target DATABASE_URL.");
} else {
  dotenv.config({ path: ".env.local", quiet: true });
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, connect_timeout: 10 });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await sql.begin(async tx => {
          await tx`SET LOCAL lock_timeout = '5s'`;
          await tx`SET LOCAL statement_timeout = '60s'`;
          await tx`SELECT pg_advisory_xact_lock(78231904)`;
          // Acquire known existing tables without waiting, avoiding lock-upgrade
          // deadlocks with concurrent application requests during this short patch.
          await tx`LOCK TABLE public.users, public.couples, public.subscriptions,
            public.messages, public.matchmaking_connections, public.matchmaking_interactions,
            public.matchmaking_messages, public.matchmaking_profiles, public.matchmaking_reports
            IN ACCESS EXCLUSIVE MODE NOWAIT`;
          await tx`CREATE SCHEMA IF NOT EXISTS drizzle`;
          await tx`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
            id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint
          )`;
          for (const migration of migrations) {
            const existing = await tx`SELECT hash FROM drizzle.__drizzle_migrations WHERE created_at = ${migration.when}`;
            if (existing.length) {
              if (existing.some(row => row.hash !== migration.hash)) throw new Error("Migration checksum mismatch");
              continue;
            }
            // Source is one of the fixed, reviewed local SQL files, not user input.
            await tx.unsafe(migration.source.replaceAll("--> statement-breakpoint", ""));
            await tx`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${migration.hash}, ${migration.when})`;
          }
        });
        break;
      } catch (error) {
        if (attempt >= 2 || !["40P01", "55P03"].includes(error.code)) throw error;
        console.log("Migration lock busy; retrying the rolled-back transaction.");
        await setTimeout(500 * (attempt + 1));
      }
    }
    console.log("Audit migrations 0012–0014 committed; older migrations were not replayed.");
  } catch (error) {
    console.error("Audit migration failed and the transaction was rolled back.", error.code ? `Database code: ${error.code}` : "Check migration prerequisites/checksums.");
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
