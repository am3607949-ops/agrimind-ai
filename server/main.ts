import express from "express";
import path from "node:path";
import fs from "node:fs";
import { loadEnv } from "./env";
import { openDatabase } from "./db-node";
import { createLlmProvider } from "./llm";
import { createApi } from "../src/server/api";
import { migrate } from "../src/server/migrations";
import { seed } from "../src/server/seed";

loadEnv();
const PORT = Number(process.env.PORT || 4000);
const MAX_BODY = `${Number(process.env.MAX_BODY_MB || 15)}mb`;

async function main() {
  const db = await openDatabase();
  await migrate(db, (m) => console.log(`[db] ${m}`));
  const llm = createLlmProvider();
  const api = createApi(db, { mode: "server", platformFeeRate: Number(process.env.PLATFORM_FEE_RATE || 0.02), llm });
  if (process.env.SEED_ON_START !== "false") await seed(db, api.handle, (m) => console.log(`[seed] ${m}`));

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use("/api", express.json({ limit: MAX_BODY }));
  app.use("/api", async (req, res) => {
    const auth = req.headers.authorization;
    const out = await api.handle({
      method: req.method,
      path: req.path,
      query: Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v ?? "")])),
      body: req.body,
      token: auth?.startsWith("Bearer ") ? auth.slice(7) : null,
      ip: req.ip ?? "",
    });
    res.status(out.status).json(out.body);
  });
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err?.type === "entity.too.large") return res.status(413).json({ error: `Upload too large (max ${MAX_BODY})` });
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON body" });
    console.error(err);
    res.status(500).json({ error: "Server error" });
  });

  const dist = path.resolve("dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }
  app.listen(PORT, () => console.log(`AgriMind-AI API on http://localhost:${PORT}  (db: ${db.kind}, AI analyst: ${llm ? llm.name : "rule-based fallback"})`));
}

main().catch((e) => { console.error(e); process.exit(1); });
