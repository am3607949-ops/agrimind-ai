import fs from "node:fs";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { PG_PARSERS, wrapPGlite, type DB } from "../src/server/db";

/** PostgreSQL via DATABASE_URL, otherwise embedded PostgreSQL (PGlite) on disk. */
export async function openDatabase(): Promise<DB> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    for (const [oid, fn] of Object.entries(PG_PARSERS)) pg.types.setTypeParser(Number(oid), fn as any);
    const pool = new pg.Pool({ connectionString: url, max: 10, ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined });
    await pool.query("SELECT 1");
    return {
      kind: "postgres",
      query: (sql, params) => pool.query(sql, params as any[]) as any,
      exec: async (sql) => { await pool.query(sql); },
      transaction: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const out = await fn({ query: (s, p) => client.query(s, p as any[]) as any });
          await client.query("COMMIT");
          return out;
        } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
      },
    };
  }
  const dir = process.env.PGLITE_DIR || "./data/pglite";
  fs.mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir, { parsers: PG_PARSERS as any });
  await db.waitReady;
  return wrapPGlite(db);
}
