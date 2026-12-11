import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AR } from "./ar";

type Lang = "en" | "ar";
interface I18n { lang: Lang; setLang: (l: Lang) => void; t: (s: string, vars?: Record<string, string | number>) => string; dir: "ltr" | "rtl"; fmtNum: (n: number | null | undefined, d?: number) => string; fmtMoney: (n: number | null | undefined) => string; fmtDate: (d: string | null | undefined) => string }
const Ctx = createContext<I18n>(null as any);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("agrimind.lang") as Lang) || "en");
  useEffect(() => {
    localStorage.setItem("agrimind.lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const t = (s: string, vars?: Record<string, string | number>) => {
    let out = lang === "ar" ? AR[s] ?? s : s;
    if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
    return out;
  };
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const fmtNum = (n: number | null | undefined, d = 1) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString(locale, { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : d }));
  const fmtMoney = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }));
  const fmtDate = (d: string | null | undefined) => (!d ? "—" : new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" }));
  return <Ctx.Provider value={{ lang, setLang, t, dir: lang === "ar" ? "rtl" : "ltr", fmtNum, fmtMoney, fmtDate }}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
