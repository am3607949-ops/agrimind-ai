import type { DB } from "./db";

export type Role = "farmer" | "factory" | "supplier" | "admin";
export interface AuthUser { id: number; email: string; role: Role; name: string; verified: boolean }

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}
export const bad = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const notFound = (what = "Resource") => new HttpError(404, `${what} not found`);
export const forbidden = (msg = "You do not have permission to perform this action") => new HttpError(403, msg);

export interface Ctx {
  db: DB;
  user: AuthUser | null;
  token: string | null;
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
  ip: string;
  env: ApiEnv;
}
export interface ApiEnv {
  mode: "server" | "embedded";
  platformFeeRate: number;
  llm?: LlmProvider | null;
}
/** Optional server-side LLM (never available in the browser build). */
export interface LlmProvider {
  name: string;
  planQuery(question: string, schema: { name: string; type: string }[], sample: any[]): Promise<any>;
  narrate(question: string, result: any): Promise<string>;
}

type Handler = (ctx: Ctx & { user: AuthUser }) => Promise<any> | any;
type PublicHandler = (ctx: Ctx) => Promise<any> | any;
interface Route { method: string; parts: string[]; handler: any; auth: boolean; roles?: Role[] }

export class Router {
  routes: Route[] = [];
  add(method: string, path: string, handler: Handler, roles?: Role[]) {
    this.routes.push({ method, parts: path.split("/").filter(Boolean), handler, auth: true, roles });
  }
  public(method: string, path: string, handler: PublicHandler) {
    this.routes.push({ method, parts: path.split("/").filter(Boolean), handler, auth: false });
  }
  get = (p: string, h: Handler, r?: Role[]) => this.add("GET", p, h, r);
  post = (p: string, h: Handler, r?: Role[]) => this.add("POST", p, h, r);
  put = (p: string, h: Handler, r?: Role[]) => this.add("PUT", p, h, r);
  patch = (p: string, h: Handler, r?: Role[]) => this.add("PATCH", p, h, r);
  del = (p: string, h: Handler, r?: Role[]) => this.add("DELETE", p, h, r);

  match(method: string, path: string): { route: Route; params: Record<string, string> } | null {
    const parts = path.split("/").filter(Boolean);
    for (const route of this.routes) {
      if (route.method !== method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        const rp = route.parts[i];
        if (rp.startsWith(":")) params[rp.slice(1)] = decodeURIComponent(parts[i]);
        else if (rp !== parts[i]) { ok = false; break; }
      }
      if (ok) return { route, params };
    }
    return null;
  }
}

export interface ApiRequest { method: string; path: string; query?: Record<string, string>; body?: any; token?: string | null; ip?: string }
export interface ApiResponse { status: number; body: any }
