import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Inbox, Info, Loader2, Star, X, XCircle } from "lucide-react";
import { useI18n } from "../i18n";

export const CHART_COLORS = ["#2D6A4F", "#D6AD60", "#A67C35", "#12372A", "#7FB38F", "#E7C98A", "#4F8A6E", "#8C6A2F", "#B9D6C2", "#5E4A1F"];

// ---------------- Async data hook ----------------
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true); setError(null);
    try { const d = await fn(); if (id === seq.current) setData(d); }
    catch (e: any) { if (id === seq.current) setError(e?.message ?? "Failed to load"); }
    finally { if (id === seq.current) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { data, error, loading, reload: run, setData };
}

// ---------------- Toasts ----------------
type Toast = { id: number; kind: "success" | "error" | "info"; text: string };
const ToastCtx = createContext<(kind: Toast["kind"], text: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 end-4 z-[100] flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`fade-up flex items-start gap-3 rounded-xl px-4 py-3 shadow-lg text-sm border ${t.kind === "success" ? "bg-forest text-cream border-forest-agri" : t.kind === "error" ? "bg-red-50 text-red-800 border-red-200" : "bg-white text-forest border-cream-200"}`}>
            {t.kind === "success" ? <CheckCircle2 className="h-5 w-5 text-gold shrink-0" /> : t.kind === "error" ? <XCircle className="h-5 w-5 shrink-0" /> : <Info className="h-5 w-5 shrink-0" />}
            <span className="flex-1">{t.text}</span>
            <button onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))} aria-label="Dismiss"><X className="h-4 w-4 opacity-60" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------- Modal & confirm ----------------
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean | "xl"; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-forest-dark/50 backdrop-blur-sm p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`fade-up bg-white w-full ${wide === "xl" ? "sm:max-w-6xl" : wide ? "sm:max-w-3xl" : "sm:max-w-lg"} rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-cream-200">
          <h3 className="font-semibold text-lg text-forest">{title}</h3>
          <button onClick={onClose} className="btn-ghost btn-sm" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-cream-200 flex justify-end gap-2 bg-cream/50 rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
}

type ConfirmOpts = { title: string; body?: ReactNode; confirmText?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title ?? ""}
        footer={<><button className="btn-outline" onClick={() => close(false)}>{t("Cancel")}</button><button className={state?.danger ? "btn-danger" : "btn-green"} onClick={() => close(true)} autoFocus>{state?.confirmText ?? t("Confirm")}</button></>}>
        <div className="flex gap-3 text-sm text-forest/80">{state?.danger && <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />}<div>{state?.body}</div></div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

// ---------------- States ----------------
export const Spinner = ({ className = "h-5 w-5" }: { className?: string }) => <Loader2 className={`animate-spin text-agri ${className}`} style={{ color: "#2D6A4F" }} />;
export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return <div className="flex items-center justify-center gap-3 py-16 text-forest/60 text-sm"><Spinner /> {label ?? t("Loading…")}</div>;
}
export function Skeleton({ className = "h-24" }: { className?: string }) { return <div className={`animate-pulse rounded-2xl bg-cream-200/70 ${className}`} />; }
export function Empty({ icon: Icon = Inbox, title, body, action }: { icon?: any; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="h-14 w-14 rounded-2xl bg-cream-100 grid place-items-center mb-4"><Icon className="h-7 w-7 text-gold-bronze" /></div>
      <h4 className="font-semibold text-forest">{title}</h4>
      {body && <p className="text-sm text-forest/60 mt-1 max-w-md">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-center gap-3">
      <XCircle className="h-5 w-5 shrink-0" /><span className="flex-1">{error}</span>
      {retry && <button className="btn-outline btn-sm" onClick={retry}>{t("Retry")}</button>}
    </div>
  );
}

// ---------------- Layout pieces ----------------
export function PageHeader({ title, subtitle, crumbs, actions }: { title: ReactNode; subtitle?: ReactNode; crumbs?: { label: string; to?: string }[]; actions?: ReactNode }) {
  return (
    <div className="mb-6">
      {crumbs && (
        <nav className="flex items-center gap-1.5 text-xs text-forest/50 mb-2" aria-label="Breadcrumb">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {i > 0 && <ChevronRight className="h-3 w-3 rtl:rotate-180" />}
              {c.to ? <Link to={c.to} className="hover:text-forest">{c.label}</Link> : <span className="text-forest/70">{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-display font-bold text-forest">{title}</h1>
          {subtitle && <p className="text-sm text-forest/60 mt-1 max-w-3xl">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
export function Card({ title, subtitle, actions, children, className = "", pad = true }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
          <div><h3 className="font-semibold text-forest">{title}</h3>{subtitle && <p className="text-xs text-forest/55 mt-0.5">{subtitle}</p>}</div>
          {actions}
        </div>
      )}
      <div className={pad ? "p-5 pt-3" : ""}>{children}</div>
    </section>
  );
}
export function Kpi({ label, value, icon: Icon, hint, tone = "green" }: { label: string; value: ReactNode; icon?: any; hint?: ReactNode; tone?: "green" | "gold" | "dark" | "bronze" }) {
  const tones = { green: "bg-forest-agri/10 text-forest-agri", gold: "bg-gold/15 text-gold-bronze", dark: "bg-forest text-gold-light", bronze: "bg-gold-bronze/15 text-gold-bronze" };
  return (
    <div className="card p-4 sm:p-5 flex items-start gap-4">
      {Icon && <div className={`h-11 w-11 rounded-xl grid place-items-center shrink-0 ${tones[tone]}`}><Icon className="h-5 w-5" /></div>}
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-forest/55">{label}</div>
        <div className="text-2xl font-bold text-forest mt-0.5 truncate">{value}</div>
        {hint && <div className="text-xs text-forest/55 mt-0.5">{hint}</div>}
      </div>
    </div>
  );
}
export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && !error && <span className="text-xs text-forest/50 mt-1 block">{hint}</span>}{error && <span className="text-xs text-red-600 mt-1 block">{error}</span>}</label>;
}
export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; icon?: any }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-cream-200 mb-5 -mx-1 px-1" role="tablist">
      {tabs.map((tb) => (
        <button key={tb.id} role="tab" aria-selected={value === tb.id} onClick={() => onChange(tb.id)}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${value === tb.id ? "border-gold text-forest" : "border-transparent text-forest/55 hover:text-forest"}`}>
          {tb.icon && <tb.icon className="h-4 w-4" />}{tb.label}
        </button>
      ))}
    </div>
  );
}
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="flex items-center justify-between text-xs text-forest/60 mt-3">
      <span>{t("Showing {a}–{b} of {n}", { a: (page - 1) * pageSize + 1, b: Math.min(total, page * pageSize), n: total })}</span>
      <div className="flex gap-1">
        <button className="btn-outline btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous"><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></button>
        <span className="px-2 py-1.5">{page} / {pages}</span>
        <button className="btn-outline btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next"><ChevronRight className="h-4 w-4 rtl:rotate-180" /></button>
      </div>
    </div>
  );
}

// ---------------- Badges ----------------
const STATUS: Record<string, string> = {
  available: "bg-forest-agri/10 text-forest-agri", open: "bg-forest-agri/10 text-forest-agri", active: "bg-forest-agri/10 text-forest-agri", ready: "bg-forest-agri/10 text-forest-agri",
  pending: "bg-gold/20 text-gold-bronze", reserved: "bg-gold/20 text-gold-bronze", confirmed: "bg-sky-100 text-sky-800", assigned: "bg-sky-100 text-sky-800", supplier_assigned: "bg-sky-100 text-sky-800",
  picked_up: "bg-indigo-100 text-indigo-800", in_transit: "bg-indigo-100 text-indigo-800", delivered: "bg-teal-100 text-teal-800",
  completed: "bg-forest text-gold-light", accepted: "bg-forest text-gold-light", fulfilled: "bg-forest text-gold-light", cleaned: "bg-forest text-gold-light",
  rejected: "bg-red-100 text-red-700", cancelled: "bg-red-100 text-red-700", suspended: "bg-red-100 text-red-700", withdrawn: "bg-stone-200 text-stone-600", closed: "bg-stone-200 text-stone-600", sold_out: "bg-stone-200 text-stone-600", archived: "bg-stone-200 text-stone-600",
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STATUS[status] ?? "bg-cream-100 text-forest"}`}>{t(status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()))}</span>;
}
export function Badge({ children, tone = "cream" }: { children: ReactNode; tone?: "cream" | "gold" | "green" | "dark" | "red" }) {
  const c = { cream: "bg-cream-100 text-forest", gold: "bg-gold/20 text-gold-bronze", green: "bg-forest-agri/10 text-forest-agri", dark: "bg-forest text-gold-light", red: "bg-red-100 text-red-700" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${c}`}>{children}</span>;
}
export function DemoBadge() { const { t } = useI18n(); return <Badge tone="gold">{t("DEMO")}</Badge>; }
export function Stars({ value, size = 14 }: { value: number | null; size?: number }) {
  if (value == null) return <span className="text-xs text-forest/40">—</span>;
  return <span className="inline-flex items-center gap-0.5" title={value.toFixed(1)}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} style={{ width: size, height: size }} className={i <= Math.round(value) ? "fill-gold text-gold" : "text-cream-200"} />)}<span className="text-xs text-forest/60 ms-1">{value.toFixed(1)}</span></span>;
}
export function ScoreRing({ score, size = 64 }: { score: number; size?: number }) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(100, score));
  const color = pct >= 75 ? "#2D6A4F" : pct >= 50 ? "#D6AD60" : "#A67C35";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} stroke="#ECE4CF" strokeWidth="6" fill="none" /><circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: "stroke-dashoffset .8s" }} /></svg>
      <div className="absolute inset-0 grid place-items-center"><span className="font-bold text-forest" style={{ fontSize: size * 0.24 }}>{Math.round(pct)}%</span></div>
    </div>
  );
}
export function Avatar({ name, src, size = 36 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return src ? <img src={src} alt={name} className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} /> : <div className="rounded-full bg-forest text-gold-light grid place-items-center font-semibold shrink-0" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</div>;
}

/** Read a File into a data URL, downscaling large photos to keep the DB lean. */
export function readImage(file: File, max = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return reject(new Error("Please choose a PNG, JPEG, WEBP or GIF image"));
    if (file.size > 8 * 1024 * 1024) return reject(new Error("Image must be smaller than 8 MB"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the image"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
export function downloadBlob(content: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
