import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { get, getToken, post, setToken } from "./api";

export type Role = "farmer" | "factory" | "supplier" | "admin";
export interface User {
  id: number; email: string; role: Role; name: string; phone?: string; avatar?: string | null; verified: boolean; status: string; is_demo: boolean;
  created_at: string; profile: any; rating: { avg: number | null; count: number };
}
interface AuthCtx { user: User | null; loading: boolean; login: (email: string, password: string) => Promise<User>; register: (b: any) => Promise<User>; logout: () => Promise<void>; refresh: () => Promise<void>; setUser: (u: User) => void }
const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); return; }
    try { setUser((await get("/auth/me")).user); } catch { setUser(null); }
  }, []);
  useEffect(() => { refresh().finally(() => setLoading(false)); }, [refresh]);
  useEffect(() => { const h = () => setUser(null); window.addEventListener("agrimind:unauthorized", h); return () => window.removeEventListener("agrimind:unauthorized", h); }, []);
  const login = async (email: string, password: string) => { const r = await post("/auth/login", { email, password }); setToken(r.token); setUser(r.user); return r.user; };
  const register = async (b: any) => { const r = await post("/auth/register", b); setToken(r.token); setUser(r.user); return r.user; };
  const logout = async () => { try { await post("/auth/logout"); } catch { /* already signed out */ } setToken(null); setUser(null); };
  return <Ctx.Provider value={{ user, loading, login, register, logout, refresh, setUser }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
