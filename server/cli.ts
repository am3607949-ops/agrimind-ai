import fs from "node:fs";
import { loadEnv } from "./env";
import { openDatabase } from "./db-node";
import { createApi } from "../src/server/api";
import { migrate } from "../src/server/migrations";
import { seed } from "../src/server/seed";

loadEnv();
const cmd = process.argv[2];

async function run() {
  if (cmd === "reset") {
    if (process.env.DATABASE_URL) {
      const db = await openDatabase();
      await db.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
      console.log("Dropped all tables in the PostgreSQL public schema.");
    } else {
      fs.rmSync(process.env.PGLITE_DIR || "./data/pglite", { recursive: true, force: true });
      console.log("Deleted the embedded database directory.");
    }
  }
  const db = await openDatabase();
  await migrate(db, (m) => console.log(m));
  console.log("Migrations up to date.");
  if (cmd === "seed" || cmd === "reset") {
    const api = createApi(db, { mode: "server", platformFeeRate: Number(process.env.PLATFORM_FEE_RATE || 0.02), llm: null });
    await seed(db, api.handle, (m) => console.log(m));
  }
  process.exit(0);
}
run().catch((e) => { console.error(e); process.exit(1); });
