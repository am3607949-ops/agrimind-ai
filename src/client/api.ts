declare const __EMBEDDED__: boolean;
export const EMBEDDED = typeof __EMBEDDED__ !== "undefined" && __EMBEDDED__;

const TOKEN_KEY = "agrimind.token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) { super(message); }
}

type Handle = (r: { method: string; path: string; query?: Record<string, string>; body?: any; token?: string | null; ip?: string }) => Promise<{ status: number; body: any }>;
let embeddedHandle: Promise<Handle> | null = null;
export let bootProgress: (msg: string) => void = () => {};
export const onBootProgress = (fn: (msg: string) => void) => { bootProgress = fn; };

/** In the static (GitHub Pages) build the whole API + PostgreSQL run in the browser. */
export function ensureBackend(): Promise<Handle> | null {
  if (!EMBEDDED) return null;
  if (!embeddedHandle) embeddedHandle = import("./embedded").then((m) => m.boot((msg) => bootProgress(msg)));
  return embeddedHandle;
}

export async function api<T = any>(method: string, path: string, body?: any, query?: Record<string, string | number | undefined | null>): Promise<T> {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== "") q[k] = String(v);
  let status: number, data: any;
  if (EMBEDDED) {
    const handle = await ensureBackend()!;
    // JSON round-trip mimics the HTTP boundary (no shared object references)
    const res = await handle({ method, path, query: q, body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)), token: getToken(), ip: "browser" });
    status = res.status; data = JSON.parse(JSON.stringify(res.body ?? null));
  } else {
    const qs = new URLSearchParams(q).toString();
    let res: Response;
    try {
      res = await fetch(`/api${path}${qs ? `?${qs}` : ""}`, {
        method, headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
        body: body === undefined || method === "GET" ? undefined : JSON.stringify(body),
      });
    } catch { throw new ApiError(0, "Cannot reach the server. Check your connection."); }
    status = res.status;
    data = await res.json().catch(() => ({ error: "Unexpected server response" }));
  }
  if (status === 401 && path !== "/auth/login") { setToken(null); window.dispatchEvent(new Event("agrimind:unauthorized")); }
  if (status >= 400) throw new ApiError(status, data?.error ?? "Request failed", data?.details);
  return data as T;
}

export const get = <T = any>(path: string, query?: Record<string, any>) => api<T>("GET", path, undefined, query);
export const post = <T = any>(path: string, body?: any) => api<T>("POST", path, body ?? {});
export const put = <T = any>(path: string, body?: any) => api<T>("PUT", path, body ?? {});
export const del = <T = any>(path: string, query?: Record<string, any>) => api<T>("DELETE", path, undefined, query);
