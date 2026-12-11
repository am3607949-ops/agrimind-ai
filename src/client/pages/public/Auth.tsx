import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Eye, EyeOff, Factory, KeyRound, ShieldCheck, Sprout, Truck } from "lucide-react";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { post } from "../../api";
import { img } from "../../components/PublicLayout";
import { Field, useToast } from "../../components/ui";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, REGIONS } from "../../consts";

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid lg:grid-cols-2 min-h-[calc(100vh-72px)]">
      <div className="hidden lg:block relative bg-forest-dark">
        <img src={img("1574943320219-553eb213f72d", 1400)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-t from-forest-dark via-forest-dark/50 to-transparent" />
        <div className="absolute bottom-0 p-12 text-cream max-w-lg">
          <h2 className="font-display text-4xl font-bold leading-tight">Farmer <span className="text-gold">→</span> AgriMind-AI <span className="text-gold">→</span> Factory</h2>
          <p className="mt-4 text-cream/70">Explainable matching, transparent prices and data you can act on.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md fade-up">
          <h1 className="font-display text-3xl font-bold text-forest">{title}</h1>
          {subtitle && <p className="text-sm text-forest/60 mt-2">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
function Password({ value, onChange, autoComplete = "current-password" }: { value: string; onChange: (v: string) => void; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="input pe-10" type={show ? "text" : "password"} required value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} />
      <button type="button" className="absolute end-3 top-1/2 -translate-y-1/2 text-forest/40" onClick={() => setShow(!show)} aria-label="Toggle password visibility">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  );
}

export function Login() {
  const { t } = useI18n();
  const { login } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (e?: string, p?: string) => {
    setBusy(true); setErr(null);
    try { await login(e ?? email, p ?? password); nav(sp.get("next") || "/app"); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const icons: Record<string, any> = { farmer: Sprout, factory: Factory, supplier: Truck, admin: ShieldCheck };
  return (
    <Shell title={t("Welcome back")} subtitle={t("Sign in to your AgriMind-AI workspace.")}>
      <form onSubmit={(e) => { e.preventDefault(); go(); }} className="space-y-4">
        <Field label={t("Email")}><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Field label={t("Password")}><Password value={password} onChange={setPassword} /></Field>
        {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</div>}
        <div className="flex justify-between items-center text-sm"><Link to="/forgot-password" className="text-forest-agri font-medium">{t("Forgot password?")}</Link></div>
        <button className="btn-green w-full !py-3" disabled={busy}>{busy ? t("Signing in…") : t("Sign in")}</button>
      </form>
      <div className="mt-8">
        <div className="text-xs font-semibold uppercase tracking-wider text-forest/50 mb-3">{t("Demo accounts")} <span className="normal-case font-normal">({t("password")}: {DEMO_PASSWORD})</span></div>
        <div className="grid grid-cols-2 gap-2">
          {DEMO_ACCOUNTS.map((a) => { const I = icons[a.role]; return (
            <button key={a.email} type="button" disabled={busy} onClick={() => go(a.email, DEMO_PASSWORD)} className="btn-outline justify-start !py-2.5"><I className="h-4 w-4 text-forest-agri" /><span className="text-start leading-tight"><span className="block">{t(a.label)}</span><span className="block text-[10px] text-forest/45 font-normal">{a.email}</span></span></button>
          ); })}
        </div>
      </div>
      <p className="mt-8 text-sm text-center text-forest/60">{t("New to AgriMind-AI?")} <Link to="/register" className="font-semibold text-forest-agri">{t("Create an account")}</Link></p>
    </Shell>
  );
}

export function Register() {
  const { t } = useI18n();
  const { register } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ role: sp.get("role") || "farmer", name: "", email: "", password: "", phone: "", company_name: "", region: "", city: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const roles = [["farmer", t("Farmer"), Sprout, t("I grow crops")], ["factory", t("Factory"), Building2, t("I buy raw materials")], ["supplier", t("Transport"), Truck, t("I move produce")]] as const;
  const strong = f.password.length >= 8 && /[A-Za-z]/.test(f.password) && /\d/.test(f.password);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await register(f); nav("/app"); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Shell title={t("Create your account")} subtitle={t("Join the intelligent agricultural network.")}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {roles.map(([id, l, I, d]) => (
            <button type="button" key={id} onClick={() => setF({ ...f, role: id })} className={`rounded-xl border p-3 text-start transition ${f.role === id ? "border-gold bg-gold/10 ring-2 ring-gold/30" : "border-cream-200 bg-white hover:border-gold/60"}`}>
              <I className="h-5 w-5 text-forest-agri" /><div className="text-sm font-semibold mt-1.5">{l}</div><div className="text-[11px] text-forest/50">{d}</div>
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={t("Full name")}><input className="input" required minLength={2} value={f.name} onChange={set("name")} autoComplete="name" /></Field>
          <Field label={f.role === "farmer" ? t("Farm name") : t("Company name")}><input className="input" value={f.company_name} onChange={set("company_name")} /></Field>
        </div>
        <Field label={t("Email")}><input className="input" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label={t("Password")} hint={t("At least 8 characters with letters and numbers")}><Password value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></Field>
        {f.password && <div className="h-1.5 rounded-full bg-cream-200"><div className={`h-1.5 rounded-full transition-all ${strong ? "bg-forest-agri w-full" : "bg-gold w-1/3"}`} /></div>}
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label={t("Region")}><select className="input" value={f.region} onChange={set("region")} required><option value="">{t("Select…")}</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label={t("City")}><input className="input" value={f.city} onChange={set("city")} /></Field>
          <Field label={t("Phone")}><input className="input" value={f.phone} onChange={set("phone")} autoComplete="tel" /></Field>
        </div>
        {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</div>}
        <button className="btn-green w-full !py-3" disabled={busy}>{busy ? t("Creating account…") : t("Create account")}</button>
      </form>
      <p className="mt-6 text-sm text-center text-forest/60">{t("Already have an account?")} <Link to="/login" className="font-semibold text-forest-agri">{t("Sign in")}</Link></p>
    </Shell>
  );
}

export function Forgot() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Shell title={t("Reset your password")} subtitle={t("Enter your account email and we'll issue a secure, single-use reset link (valid for 1 hour).")}>
      {res ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-forest-agri/10 text-forest p-4 text-sm">{t("If an account exists for this email, a reset link has been issued.")}</div>
          {res.devToken ? (
            <div className="rounded-xl border border-gold/50 bg-gold/10 p-4 text-sm">
              <div className="font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" />{t("Demo mode: no email service is connected")}</div>
              <p className="text-forest/70 mt-1">{t("In production this link is emailed. For this demo you can open it directly:")}</p>
              <Link to={`/reset-password?token=${res.devToken}`} className="btn-gold btn-sm mt-3">{t("Open reset link")}</Link>
            </div>
          ) : <p className="text-xs text-forest/50">{t("Server mode: the link is written to the server log until an email provider is configured.")}</p>}
        </div>
      ) : (
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { setRes(await post("/auth/forgot-password", { email })); } catch (x: any) { toast("error", x.message); } finally { setBusy(false); } }}>
          <Field label={t("Email")}><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button className="btn-green w-full" disabled={busy}>{t("Send reset link")}</button>
        </form>
      )}
      <p className="mt-6 text-sm text-center"><Link to="/login" className="text-forest-agri font-semibold">{t("Back to sign in")}</Link></p>
    </Shell>
  );
}

export function Reset() {
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setErr(t("Passwords do not match"));
    try { await post("/auth/reset-password", { token: sp.get("token"), password: pw }); toast("success", t("Password updated. Please sign in.")); nav("/login"); }
    catch (x: any) { setErr(x.message); }
  };
  return (
    <Shell title={t("Choose a new password")}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label={t("New password")} hint={t("At least 8 characters with letters and numbers")}><Password value={pw} onChange={setPw} autoComplete="new-password" /></Field>
        <Field label={t("Confirm password")}><Password value={pw2} onChange={setPw2} autoComplete="new-password" /></Field>
        {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</div>}
        <button className="btn-green w-full">{t("Update password")}</button>
      </form>
    </Shell>
  );
}
