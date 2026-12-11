import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Globe, Menu, X } from "lucide-react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { EMBEDDED } from "../api";
import { Logo } from "./Logo";

const LINKS = [
  ["/about", "About"], ["/how-it-works", "How It Works"], ["/features", "Features"], ["/ai-technology", "AI Technology"],
  ["/farmers", "Farmers"], ["/factories", "Factories"], ["/contact", "Contact Us"],
];
export const img = (id: string, w = 1600) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;

export function PublicLayout() {
  const { user } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const dark = loc.pathname === "/";
  return (
    <div className="min-h-screen flex flex-col">
      {EMBEDDED && <div className="bg-gold text-forest-dark text-center text-xs py-1.5 px-4 font-medium">{t("Live demo — the full platform (API + PostgreSQL) runs in your browser. Demo data is clearly labelled.")}</div>}
      <header className={`${dark ? "absolute inset-x-0 z-30 text-cream" : "sticky top-0 z-30 bg-cream/90 backdrop-blur border-b border-cream-200"}`} style={dark && EMBEDDED ? { top: 28 } : undefined}>
        <div className="max-w-7xl mx-auto h-[72px] px-4 sm:px-6 flex items-center gap-6">
          <Link to="/"><Logo light={dark} /></Link>
          <nav className="hidden lg:flex items-center gap-1 ms-4">
            {LINKS.map(([to, l]) => <NavLink key={to} to={to} className={({ isActive }) => `px-3 py-2 rounded-lg text-sm font-medium transition ${isActive ? "text-gold" : dark ? "text-cream/80 hover:text-cream" : "text-forest/70 hover:text-forest"}`}>{t(l)}</NavLink>)}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <button className={`btn btn-sm ${dark ? "text-cream/80 hover:bg-white/10" : "btn-ghost"}`} onClick={() => setLang(lang === "en" ? "ar" : "en")}><Globe className="h-4 w-4" />{lang === "en" ? "العربية" : "EN"}</button>
            {user ? <Link to="/app" className="btn-gold btn-sm">{t("Open dashboard")}</Link> : (
              <>
                <Link to="/login" className={`hidden sm:inline-flex btn btn-sm ${dark ? "text-cream hover:bg-white/10" : "btn-ghost"}`}>{t("Login")}</Link>
                <Link to="/register" className="btn-gold btn-sm">{t("Get started")}</Link>
              </>
            )}
            <button className="lg:hidden p-2" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
          </div>
        </div>
        {open && (
          <div className="lg:hidden bg-forest-dark text-cream px-4 pb-4 fade-up">
            {LINKS.map(([to, l]) => <Link key={to} to={to} className="block py-2.5 border-b border-white/5">{t(l)}</Link>)}
            {!user && <Link to="/login" className="block py-2.5">{t("Login")}</Link>}
          </div>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="bg-forest-dark text-cream/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo light />
            <p className="mt-4 text-sm leading-relaxed max-w-md">{t("AgriMind-AI connects farmers directly with factories using smart matching, data analytics and predictive intelligence — reducing intermediaries and agricultural waste.")}</p>
          </div>
          <div>
            <h4 className="text-gold text-xs font-semibold uppercase tracking-widest mb-3">{t("Platform")}</h4>
            {LINKS.slice(0, 4).map(([to, l]) => <Link key={to} to={to} className="block text-sm py-1 hover:text-cream">{t(l)}</Link>)}
          </div>
          <div>
            <h4 className="text-gold text-xs font-semibold uppercase tracking-widest mb-3">{t("Get started")}</h4>
            {LINKS.slice(4).map(([to, l]) => <Link key={to} to={to} className="block text-sm py-1 hover:text-cream">{t(l)}</Link>)}
            <Link to="/register" className="block text-sm py-1 hover:text-cream">{t("Register")}</Link>
          </div>
        </div>
        <div className="border-t border-white/5 py-5 text-center text-xs text-cream/40">© {new Date().getFullYear()} AgriMind-AI · {t("Farmer → AgriMind-AI → Factory")}</div>
      </footer>
    </div>
  );
}
