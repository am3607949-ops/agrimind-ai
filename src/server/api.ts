import type { DB } from "./db";
import { HttpError, Router, type ApiEnv, type ApiRequest, type ApiResponse, type AuthUser } from "./http";
import { authRoutes } from "./routes/auth";
import { marketRoutes } from "./routes/market";
import { dataRoutes } from "./routes/data";
import { analyticsRoutes } from "./routes/analytics";

/**
 * Framework-agnostic API. The Express server and the in-browser demo both call
 * `handle()`, so every business rule, permission check and query is shared.
 */
export function createApi(db: DB, env: ApiEnv) {
  const router = new Router();
  authRoutes(router);
  marketRoutes(router);
  dataRoutes(router);
  analyticsRoutes(router);
  router.public("GET", "/health", async () => ({ ok: true, mode: env.mode, db: db.kind, llm: env.llm ? env.llm.name : null }));

  async function authenticate(token: string | null | undefined): Promise<AuthUser | null> {
    if (!token || token.length > 128) return null;
    const r = await db.query<AuthUser & { status: string }>(
      `SELECT u.id, u.email, u.role, u.name, u.verified, u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at > now()`, [token]);
    const u = r.rows[0];
    return u && u.status === "active" ? { id: u.id, email: u.email, role: u.role, name: u.name, verified: u.verified } : null;
  }

  async function handle(req: ApiRequest): Promise<ApiResponse> {
    try {
      const path = req.path.replace(/^\/api/, "") || "/";
      const m = router.match(req.method.toUpperCase(), path);
      if (!m) return { status: 404, body: { error: "Endpoint not found" } };
      const user = await authenticate(req.token);
      if (m.route.auth && !user) return { status: 401, body: { error: "Please sign in to continue" } };
      if (m.route.roles && user && !m.route.roles.includes(user.role)) return { status: 403, body: { error: "Your role does not have access to this feature" } };
      const body = await m.route.handler({ db, user, token: req.token ?? null, params: m.params, query: req.query ?? {}, body: req.body ?? {}, ip: req.ip ?? "", env });
      return { status: 200, body: body ?? { ok: true } };
    } catch (e: any) {
      if (e instanceof HttpError) return { status: e.status, body: { error: e.message, details: e.details } };
      if (e?.code === "23505") return { status: 409, body: { error: "This record already exists" } };
      if (e?.code === "23503") return { status: 400, body: { error: "A referenced record does not exist" } };
      console.error("[api]", e);
      return { status: 500, body: { error: "Something went wrong on our side. Please try again." } };
    }
  }
  return { handle, router };
}
