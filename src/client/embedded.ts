import { PGlite } from "@electric-sql/pglite";
import { PG_PARSERS, wrapPGlite } from "../server/db";
import { createApi } from "../server/api";
import { migrate } from "../server/migrations";
import { seed } from "../server/seed";

/**
 * Static demo mode: real PostgreSQL (PGlite/WASM) persisted in this browser's
 * IndexedDB, running the exact same API code as the Node server.
 */
export async function boot(progress: (m: string) => void) {
  progress("Starting the in-browser PostgreSQL database…");
  const pg = new PGlite("idb://agrimind-ai-v1", { parsers: PG_PARSERS as any, relaxedDurability: true });
  await pg.waitReady;
  const db = wrapPGlite(pg);
  progress("Applying database migrations…");
  await migrate(db);
  const api = createApi(db, { mode: "embedded", platformFeeRate: 0.02, llm: null });
  const n = (await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM users`)).rows[0].n;
  if (!n) { progress("Loading demo data (first visit only)…"); await seed(db, api.handle, progress); }
  progress("Ready");
  return api.handle;
}

export async function resetEmbeddedDatabase() {
  await new Promise<void>((res) => { const r = indexedDB.deleteDatabase("/pglite/agrimind-ai-v1"); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}
