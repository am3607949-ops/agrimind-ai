import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, BarChart3, Bell, BrainCircuit, Building2, ClipboardList, Database, FileText, Globe, Handshake, LayoutDashboard, LineChart,
  LogOut, Mail, Menu, PackageCheck, Search, Settings, ShieldCheck, Sparkles, Sprout, Store, Target, Truck, User as UserIcon, Users, X,
} from "lucide-react";
import { useAuth, type Role } from "../auth";
import { useI18n } from "../i18n";
import { EMBEDDED, get, post } from "../api";
import { Logo } from "./Logo";
import { Avatar, Badge } from "./ui";

type Item = { to: string; label: string; icon: any; roles?: Role[]; end?: boolean };
const SECTIONS: { title: string; items: Item[] }[] = [
  { title: "Workspace", items: [
    { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/app/crops", label: "My Crops", icon: Sprout, roles: ["farmer"] },
    { to: "/app/opportunities", label: "Opportunities", icon: Target, roles: ["farmer"] },
    { to: "/app/requests", label: "Purchase Requests", icon: ClipboardList, roles: ["factory"] },
    { to: "/app/market", label: "Crop Marketplace", icon: Store, roles: ["factory"] },
    { to: "/app/offers", label: "Offers", icon: Handshake, roles: ["farmer", "factory"] },
    { to: "/app/orders", label: "Orders", icon: PackageCheck },
    { to: "/app/fleet", label: "Fleet & Services", icon: Truck, roles: ["supplier"] },
    { to: "/app/shipments", label: "Shipments", icon: Activity, roles: ["supplier"] },
  ] },
  { title: "Administration", items: [
    { to: "/app/admin/users", label: "Users", icon: Users, roles: ["admin"] },
    { to: "/app/crops", label: "Crops", icon: Sprout, roles: ["admin"] },
    { to: "/app/requests", label: "Requests", icon: ClipboardList, roles: ["admin"] },
    { to: "/app/offers", label: "Offers", icon: Handshake, roles: ["admin"] },
    { to: "/app/shipments", label: "Shipments", icon: Truck, roles: ["admin"] },
    { to: "/app/admin/ai", label: "AI Monitoring", icon: BrainCircuit, roles: ["admin"] },
    { to: "/app/admin/reports", label: "Reports", icon: FileText, roles: ["admin"] },
    { to: "/app/admin/logs", label: "Activity Logs", icon: ShieldCheck, roles: ["admin"] },
    { to: "/app/admin/messages", label: "Messages", icon: Mail, roles: ["admin"] },
    { to: "/app/admin/settings", label: "Settings", icon: Settings, roles: ["admin"] },
  ] },
  { title: "Intelligence", items: [
    { to: "/app/analytics", label: "Analytics", icon: BarChart3 },
    { to: "/app/predictions", label: "AI Predictions", icon: LineChart },
    { to: "/app/data", label: "Data Intelligence Center", icon: Database },
    { to: "/app/analyst", label: "AgriMind AI Analyst", icon: Sparkles },
  ] },
];
export const ROLE_LABEL: Record<Role, string> = { farmer: "Farmer", factory: "Factory", supplier: "Supplier / Transport", admin: "Administrator" };

function NotificationBell() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ items: any[]; unread: number }>({ items: [], unread: 0 });
  const nav = useNavigate();
  const loc = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const load = () => get("/notifications", { pageSize: 8 }).then(setData).catch(() => {});
  useEffect(() => { load(); const i = setInterval(load, 30000); return () => clearInterval(i); }, [loc.pathname]);
  useEffect(() => { const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false); document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  const openItem = async (n: any) => { if (!n.read) await post(`/notifications/${n.id}/read`); setOpen(false); load(); if (n.link) nav(n.link); };
  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost relative !px-2.5" onClick={() => setOpen((o) => !o)} aria-label={t("Notifications")}>
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute -top-0.5 -end-0.5 min-w-[18px] h-[18px] rounded-full bg-gold text-forest-dark text-[10px] font-bold grid place-items-center px-1">{data.unread > 99 ? "99+" : data.unread}</span>}
      </button>
      {open && (
        <div className="fade-up absolute end-0 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] card overflow-hidden z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-cream-200">
            <span className="font-semibold text-sm">{t("Notifications")}</span>
            {data.unread > 0 && <button className="text-xs text-forest-agri font-semibold" onClick={async () => { await post("/notifications/read-all"); load(); }}>{t("Mark all read")}</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {data.items.length === 0 && <p className="text-sm text-forest/50 p-6 text-center">{t("You're all caught up.")}</p>}
            {data.items.map((n) => (
              <button key={n.id} onClick={() => openItem(n)} className={`w-full text-start px-4 py-3 border-b border-cream-200 hover:bg-cream flex gap-3 ${n.read ? "opacity-70" : ""}`}>
                <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${n.read ? "bg-transparent" : "bg-gold"}`} />
                <span className="min-w-0"><span className="block text-sm font-medium text-forest truncate">{n.title}</span>{n.body && <span className="block text-xs text-forest/60 line-clamp-2">{n.body}</span>}<span className="block text-[10px] text-forest/40 mt-1">{new Date(n.created_at).toLocaleString()}</span></span>
              </button>
            ))}
          </div>
          <Link to="/app/notifications" onClick={() => setOpen(false)} className="block text-center text-xs font-semibold text-forest-agri py-2.5 hover:bg-cream">{t("View all notifications")}</Link>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [mobile, setMobile] = useState(false);
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => { setMobile(false); setMenu(false); }, [loc.pathname]);
  if (!user) return null;
  const sections = SECTIONS.map((s) => ({ ...s, items: s.items.filter((i) => !i.roles || i.roles.includes(user.role)) })).filter((s) => s.items.length);
  const company = user.profile?.company_name ?? user.profile?.farm_name;

  const sidebar = (
    <aside className="flex flex-col h-full bg-forest-dark text-cream/80 w-72">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/5">
        <Link to="/app"><Logo light size={32} /></Link>
        <button className="lg:hidden text-cream/60" onClick={() => setMobile(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {sections.map((s) => (
          <div key={s.title}>
            <div className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[.18em] text-gold/60">{t(s.title)}</div>
            {s.items.map((i) => (
              <NavLink key={i.to + i.label} to={i.to} end={i.end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${isActive ? "bg-forest text-gold-light shadow-inner font-semibold" : "hover:bg-white/5 hover:text-cream"}`}>
                <i.icon className="h-[18px] w-[18px] shrink-0" />{t(i.label)}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-xl bg-forest p-3 text-xs">
        <div className="flex items-center gap-2 text-gold-light font-semibold"><BrainCircuit className="h-4 w-4" />{t("AgriMind Engine")}</div>
        <p className="text-cream/55 mt-1 leading-relaxed">{EMBEDDED ? t("Live demo: PostgreSQL runs in your browser. Data stays on this device.") : t("Connected to the AgriMind API server.")}</p>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:block fixed inset-y-0 start-0 z-30">{sidebar}</div>
      {mobile && <div className="lg:hidden fixed inset-0 z-40 flex"><div className="fade-up">{sidebar}</div><div className="flex-1 bg-forest-dark/50" onClick={() => setMobile(false)} /></div>}
      <div className="flex-1 lg:ms-72 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-cream/85 backdrop-blur border-b border-cream-200 flex items-center gap-3 px-4 sm:px-6">
          <button className="lg:hidden btn-ghost !px-2" onClick={() => setMobile(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <form className="flex-1 max-w-md relative" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/app/search?q=${encodeURIComponent(q.trim())}`); }}>
            <Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" />
            <input className="input !py-2 ps-9 !bg-white/70" placeholder={t("Search crops, requests, orders, datasets…")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("Search")} />
          </form>
          <div className="flex items-center gap-1 ms-auto">
            <button className="btn-ghost !px-2.5 text-xs" onClick={() => setLang(lang === "en" ? "ar" : "en")} title="Language"><Globe className="h-4 w-4" />{lang === "en" ? "العربية" : "English"}</button>
            <NotificationBell />
            <div className="relative">
              <button className="flex items-center gap-2 rounded-xl p-1 pe-2 hover:bg-cream-100" onClick={() => setMenu((m) => !m)}>
                <Avatar name={user.name} src={user.avatar} size={34} />
                <span className="hidden md:block text-start leading-tight"><span className="block text-sm font-semibold text-forest max-w-[160px] truncate">{user.name}</span><span className="block text-[11px] text-forest/55">{t(ROLE_LABEL[user.role])}</span></span>
              </button>
              {menu && (
                <div className="fade-up absolute end-0 mt-2 w-60 card p-1.5 z-40">
                  <div className="px-3 py-2 border-b border-cream-200 mb-1">
                    <div className="text-sm font-semibold truncate">{user.name}</div>
                    <div className="text-xs text-forest/55 truncate">{company ?? user.email}</div>
                    <div className="mt-1.5 flex gap-1">{user.verified ? <Badge tone="green">{t("Verified")}</Badge> : <Badge tone="gold">{t("Pending verification")}</Badge>}{user.is_demo && <Badge>{t("Demo account")}</Badge>}</div>
                  </div>
                  <Link to="/app/profile" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream"><UserIcon className="h-4 w-4" />{t("Profile & settings")}</Link>
                  <Link to="/app/notifications" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream"><Bell className="h-4 w-4" />{t("Notifications")}</Link>
                  <Link to="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream"><Building2 className="h-4 w-4" />{t("Public website")}</Link>
                  <button onClick={async () => { await logout(); nav("/login"); }} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-red-50 text-red-700"><LogOut className="h-4 w-4" />{t("Log out")}</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1500px] w-full mx-auto fade-up" key={loc.pathname}><Outlet /></main>
      </div>
    </div>
  );
}
