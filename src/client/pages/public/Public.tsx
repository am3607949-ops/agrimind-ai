import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, BarChart3, BrainCircuit, Building2, CheckCircle2, ClipboardList, Database, Factory, Handshake, LineChart, Mail, MapPin,
  PackageCheck, Recycle, Scale, ShieldCheck, Sparkles, Sprout, Target, Timer, Truck, Users,
} from "lucide-react";
import { get, post } from "../../api";
import { useI18n } from "../../i18n";
import { img } from "../../components/PublicLayout";
import { Field, useToast } from "../../components/ui";

function useStats() {
  const [s, setS] = useState<any>(null);
  useEffect(() => { get("/public/stats").then(setS).catch(() => {}); }, []);
  return s;
}
function CountUp({ value, decimals = 0, prefix = "" }: { value: number; decimals?: number; prefix?: string }) {
  const [v, setV] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, start = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const step = (ts: number) => { if (!start) start = ts; const p = Math.min(1, (ts - start) / 1400); setV(value * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    });
    if (ref.current) io.observe(ref.current);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <span ref={ref}>{prefix}{v.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}</span>;
}

function Hero({ title, subtitle, image, eyebrow }: { title: ReactNode; subtitle: ReactNode; image: string; eyebrow?: string }) {
  return (
    <section className="relative bg-forest-dark text-cream overflow-hidden">
      <img src={img(image)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
      <div className="absolute inset-0 bg-gradient-to-b from-forest-dark/40 via-forest-dark/60 to-forest-dark" />
      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-20 sm:py-24 text-center">
        {eyebrow && <div className="text-gold text-xs font-semibold uppercase tracking-[.25em] mb-4">{eyebrow}</div>}
        <h1 className="font-display text-4xl sm:text-5xl font-bold leading-tight">{title}</h1>
        <p className="mt-5 text-cream/75 text-lg max-w-3xl mx-auto">{subtitle}</p>
      </div>
    </section>
  );
}
const Section = ({ children, className = "" }: { children: ReactNode; className?: string }) => <section className={`max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-20 ${className}`}>{children}</section>;
function FeatureCard({ icon: Icon, title, body }: { icon: any; title: string; body: string }) {
  return (
    <div className="card p-6 hover:-translate-y-0.5 hover:shadow-lg transition">
      <div className="h-12 w-12 rounded-xl bg-forest text-gold-light grid place-items-center"><Icon className="h-6 w-6" /></div>
      <h3 className="mt-4 font-semibold text-lg text-forest">{title}</h3>
      <p className="mt-2 text-sm text-forest/65 leading-relaxed">{body}</p>
    </div>
  );
}

export function Home() {
  const { t } = useI18n();
  const s = useStats();
  return (
    <>
      <section className="relative min-h-[92vh] flex items-center bg-forest-dark text-cream overflow-hidden">
        <img src={img("1500382017468-9049fed747ef", 2000)} alt={t("Golden wheat field at sunset")} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-forest-dark via-forest-dark/85 to-forest-dark/30 rtl:bg-gradient-to-l" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-28 pb-16 grid lg:grid-cols-[1.2fr_1fr] gap-12 items-center w-full">
          <div className="fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-xs text-gold-light"><Sparkles className="h-3.5 w-3.5" />{t("AI-powered agricultural supply chain")}</div>
            <h1 className="font-display text-4xl sm:text-6xl font-bold leading-[1.08] mt-5">{t("From the field to the factory —")} <span className="text-gold">{t("intelligently.")}</span></h1>
            <p className="mt-6 text-lg text-cream/75 max-w-xl leading-relaxed">{t("AgriMind-AI matches farmers' harvests with factories' raw-material needs using explainable AI, then manages offers, orders, transport and payments in one place.")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="btn-gold !px-6 !py-3">{t("Join as a farmer or factory")} <ArrowRight className="h-4 w-4 rtl:rotate-180" /></Link>
              <Link to="/login" className="btn !px-6 !py-3 border border-cream/25 text-cream hover:bg-white/10">{t("Try the live demo")}</Link>
            </div>
            <div className="mt-10 flex items-center gap-3 text-sm text-cream/70"><span className="font-semibold text-gold">{t("Farmer")}</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /><span className="font-semibold text-cream">AgriMind-AI</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /><span className="font-semibold text-gold">{t("Factory")}</span></div>
          </div>
          <div className="hidden lg:block">
            <div className="rounded-3xl bg-white/[.06] backdrop-blur-md border border-white/10 p-6 shadow-2xl">
              <div className="text-xs uppercase tracking-widest text-gold/80 mb-4">{t("Live platform data")}</div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  [t("Registered farmers"), s?.farmers, Sprout], [t("Partner factories"), s?.factories, Factory],
                  [t("Tons available now"), s?.available_tons, Scale], [t("AI matches computed"), s?.matches, BrainCircuit],
                ].map(([l, v, I]: any) => (
                  <div key={l} className="rounded-2xl bg-forest-dark/60 p-4 border border-white/5">
                    <I className="h-5 w-5 text-gold" />
                    <div className="text-3xl font-bold mt-2">{v == null ? "…" : <CountUp value={Number(v)} />}</div>
                    <div className="text-xs text-cream/60 mt-1">{l}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-2xl bg-gold/10 border border-gold/20 p-4 flex items-center justify-between">
                <div><div className="text-xs text-cream/60">{t("Trade value facilitated")}</div><div className="text-2xl font-bold text-gold-light">{s ? <CountUp value={s.trade_value} prefix="$" /> : "…"}</div></div>
                <PackageCheck className="h-8 w-8 text-gold" />
              </div>
              {s?.has_demo && <p className="text-[11px] text-cream/40 mt-3">{t("Figures are live database counts and include clearly-labelled demo records.")}</p>}
            </div>
          </div>
        </div>
      </section>

      <div className="bg-forest text-cream">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          {[[t("Crops listed"), s?.crops], [t("Purchase requests"), s?.requests], [t("Completed transactions"), s?.completed_orders], [t("Regions covered"), s?.regions]].map(([l, v]) => (
            <div key={l as string}><div className="text-3xl font-bold text-gold-light">{v == null ? "…" : <CountUp value={Number(v)} />}</div><div className="text-xs text-cream/60 mt-1 uppercase tracking-wider">{l}</div></div>
          ))}
        </div>
      </div>

      <Section>
        <div className="max-w-2xl"><div className="text-gold-bronze text-xs font-semibold uppercase tracking-[.2em]">{t("Why AgriMind-AI")}</div><h2 className="font-display text-3xl sm:text-4xl font-bold text-forest mt-3">{t("A smarter, fairer agricultural value chain")}</h2></div>
        <div className="grid md:grid-cols-3 gap-6 mt-10">
          <FeatureCard icon={Handshake} title={t("Fewer intermediaries")} body={t("Farmers sell directly to factories at transparent prices, keeping more of the value they create.")} />
          <FeatureCard icon={Recycle} title={t("Less waste")} body={t("Harvest timing, distance and quantity are matched before crops spoil, so less produce is lost in storage and transit.")} />
          <FeatureCard icon={LineChart} title={t("Data-driven decisions")} body={t("Price forecasts, demand trends and supply gaps help everyone plan planting, purchasing and logistics.")} />
        </div>
      </Section>

      <section className="bg-cream-100 grain">
        <Section>
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <img src={img("1625246333195-78d9c38ad449", 1200)} alt={t("Farm machinery working a field")} className="rounded-3xl shadow-2xl object-cover h-[420px] w-full" />
            <div>
              <div className="text-gold-bronze text-xs font-semibold uppercase tracking-[.2em]">{t("How it works")}</div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-forest mt-3">{t("Four steps from request to delivery")}</h2>
              <ol className="mt-8 space-y-5">
                {[[ClipboardList, t("Factory posts a purchase request"), t("Crop, quantity, quality grade, budget and delivery date.")], [BrainCircuit, t("AI matches the best farmers"), t("A transparent score across 6 criteria, with reasons for every match.")], [Handshake, t("Offer, accept, confirm"), t("Factories send offers; farmers accept or decline in one click.")], [Truck, t("Transport, delivery, reviews"), t("Assign a vetted transporter, track the shipment, confirm receipt and rate.")]].map(([I, h, b]: any, i) => (
                  <li key={i} className="flex gap-4"><div className="h-11 w-11 rounded-xl bg-gold text-forest-dark grid place-items-center font-bold shrink-0"><I className="h-5 w-5" /></div><div><h3 className="font-semibold text-forest">{h}</h3><p className="text-sm text-forest/65">{b}</p></div></li>
                ))}
              </ol>
              <Link to="/how-it-works" className="btn-green mt-8">{t("See the full workflow")} <ArrowRight className="h-4 w-4 rtl:rotate-180" /></Link>
            </div>
          </div>
        </Section>
      </section>

      <Section>
        <div className="text-center max-w-2xl mx-auto"><div className="text-gold-bronze text-xs font-semibold uppercase tracking-[.2em]">{t("Platform")}</div><h2 className="font-display text-3xl sm:text-4xl font-bold text-forest mt-3">{t("Everything the agricultural supply chain needs")}</h2></div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-10">
          {[[Target, t("Smart Matching"), t("Weighted scoring on crop, quantity, grade, price, timing and distance.")], [Database, t("Data Intelligence Center"), t("Upload Excel/CSV/JSON, clean, explore and export datasets.")], [Sparkles, t("AI Data Analyst"), t("Ask questions in plain language — answers computed from your data.")], [LineChart, t("Predictive Analytics"), t("Price, production and demand forecasts with measured error.")], [BarChart3, t("BI Dashboards"), t("Interactive, filterable analytics across crops, regions and partners.")], [PackageCheck, t("Order Management"), t("A complete lifecycle with timeline, notifications and reviews.")], [Truck, t("Logistics"), t("Fleet registry, route pricing and live shipment status.")], [ShieldCheck, t("Secure by design"), t("Hashed passwords, role-based access and full audit logs.")]].map(([I, h, b]: any) => (
            <div key={h} className="rounded-2xl border border-cream-200 bg-white p-5"><I className="h-6 w-6 text-forest-agri" /><h3 className="font-semibold mt-3 text-forest">{h}</h3><p className="text-sm text-forest/60 mt-1">{b}</p></div>
          ))}
        </div>
      </Section>

      <section className="relative bg-forest-dark text-cream overflow-hidden">
        <img src={img("1574943320219-553eb213f72d", 1800)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-20 text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-bold">{t("Ready to grow smarter?")}</h2>
          <p className="mt-4 text-cream/70 max-w-2xl mx-auto">{t("Create a free account as a farmer, factory or transport provider — or explore the live demo with pre-loaded data.")}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register" className="btn-gold !px-6 !py-3">{t("Create account")}</Link>
            <Link to="/login" className="btn !px-6 !py-3 border border-cream/25 hover:bg-white/10">{t("Explore demo accounts")}</Link>
          </div>
        </div>
      </section>
    </>
  );
}

export function About() {
  const { t } = useI18n();
  return (
    <>
      <Hero eyebrow={t("About AgriMind-AI")} title={t("Building the intelligent agricultural ecosystem")} subtitle={t("We connect the people who grow food with the industries that process it — using data and AI to make every link of the chain more efficient and fair.")} image="1464226184884-fa280b87c399" />
      <Section>
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-5 text-forest/75 leading-relaxed">
            <h2 className="font-display text-3xl font-bold text-forest">{t("Our mission")}</h2>
            <p>{t("Too much value is lost between the farm gate and the factory floor: layers of intermediaries, uncertain prices, mistimed harvests and produce that spoils before it is sold.")}</p>
            <p>{t("AgriMind-AI replaces guesswork with evidence. Farmers list what they grow; factories describe what they need; our matching engine connects them on quality, quantity, price, timing and distance — and explains why.")}</p>
            <p>{t("Every transaction, price and shipment becomes data that makes the next decision better: forecasts for prices and demand, alerts for shortages and surpluses, and dashboards for the whole ecosystem.")}</p>
          </div>
          <img src={img("1592982537447-7440770cbfc9", 1200)} alt={t("Fresh vegetables")} className="rounded-3xl shadow-xl h-[420px] w-full object-cover" />
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-16">
          {[[Sprout, t("Farmers first"), t("Fair access to industrial buyers and transparent prices.")], [Factory, t("Reliable supply"), t("Factories secure consistent raw materials of the right grade.")], [Recycle, t("Less waste"), t("Timing-aware matching reduces post-harvest loss.")], [ShieldCheck, t("Trust"), t("Verified accounts, reviews, and audit trails.")]].map(([I, h, b]: any) => <FeatureCard key={h} icon={I} title={h} body={b} />)}
        </div>
      </Section>
    </>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  const steps = [
    [ClipboardList, t("Factory creates a request"), t("Crop type, quantity and unit, quality grade, maximum price, delivery location and required date.")],
    [BrainCircuit, t("Matching engine identifies farmers"), t("Every available crop is scored on six weighted criteria; results are stored with explanations.")],
    [Handshake, t("Factory sends an offer"), t("Compare candidates side-by-side and send an offer with quantity and price.")],
    [CheckCircle2, t("Farmer accepts or rejects"), t("Accepting reserves the quantity and creates an order automatically.")],
    [PackageCheck, t("Order is confirmed"), t("Both parties see the order, pricing details and timeline.")],
    [Truck, t("Supplier is assigned"), t("Transport options are priced by distance, capacity and route coverage.")],
    [MapPin, t("Shipment begins"), t("The transporter updates pickup and in-transit status with location notes.")],
    [Timer, t("Delivery is confirmed"), t("The factory confirms receipt once goods arrive.")],
    [Scale, t("Transaction is completed"), t("The order closes, platform fees are recorded, and history feeds analytics.")],
    [Users, t("Both parties review"), t("Ratings build reputation that informs future matches.")],
  ];
  return (
    <>
      <Hero eyebrow={t("How It Works")} title={t("The complete order lifecycle")} subtitle={t("Ten transparent steps — each one recorded, notified and auditable.")} image="1523348837708-15d4a09cfac2" />
      <Section>
        <ol className="relative border-s-2 border-gold/40 ms-4 space-y-8">
          {steps.map(([I, h, b]: any, i) => (
            <li key={i} className="ms-8">
              <span className="absolute -start-[21px] h-10 w-10 rounded-full bg-forest text-gold-light grid place-items-center ring-4 ring-cream"><I className="h-5 w-5" /></span>
              <div className="card p-5"><div className="text-xs font-semibold text-gold-bronze">{t("Step")} {i + 1}</div><h3 className="font-semibold text-lg text-forest">{h}</h3><p className="text-sm text-forest/65 mt-1">{b}</p></div>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

export function Features() {
  const { t } = useI18n();
  const groups = [
    [t("For farmers"), Sprout, [t("Crop listings with photos, grades and harvest dates"), t("Matched opportunities ranked by fit"), t("Offer inbox with one-click accept/reject"), t("Production history and income charts")]],
    [t("For factories"), Factory, [t("Purchase requests with quality specs"), t("Explainable match scores and side-by-side comparison"), t("Offer, order and supplier performance tracking"), t("Demand trends and price forecasts")]],
    [t("For transporters"), Truck, [t("Fleet registry with capacity & pricing"), t("Automatic job assignment"), t("Shipment status updates"), t("Delivery history and revenue")]],
    [t("For administrators"), ShieldCheck, [t("User verification and management"), t("Orders, crops and data oversight"), t("AI system monitoring"), t("Audit logs, reports and settings")]],
  ] as const;
  return (
    <>
      <Hero eyebrow={t("Features")} title={t("One platform for the whole value chain")} subtitle={t("Role-specific workspaces backed by a shared, secure database and an analytics layer.")} image="1416879595882-3373a0480b5b" />
      <Section>
        <div className="grid md:grid-cols-2 gap-6">
          {groups.map(([h, I, items]) => (
            <div key={h} className="card p-6">
              <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-gold/20 text-gold-bronze grid place-items-center"><I className="h-5 w-5" /></div><h3 className="font-display text-xl font-bold text-forest">{h}</h3></div>
              <ul className="mt-4 space-y-2">{items.map((x) => <li key={x} className="flex gap-2 text-sm text-forest/75"><CheckCircle2 className="h-4 w-4 text-forest-agri mt-0.5 shrink-0" />{x}</li>)}</ul>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

export function AiTech() {
  const { t } = useI18n();
  const weights = [[t("Crop type"), 25], [t("Price"), 20], [t("Quantity"), 20], [t("Quality grade"), 15], [t("Harvest timing"), 10], [t("Distance"), 10]] as const;
  return (
    <>
      <Hero eyebrow={t("AI Technology")} title={t("Explainable intelligence, not a black box")} subtitle={t("Every score, forecast and answer on AgriMind-AI is computed from stored data with a documented method — and we tell you when data is insufficient.")} image="1599940824399-b87987ceb72a" />
      <Section>
        <div className="grid lg:grid-cols-2 gap-10">
          <div className="card p-6">
            <h3 className="font-display text-2xl font-bold text-forest flex items-center gap-2"><Target className="h-6 w-6 text-gold" />{t("Smart Matching Engine")}</h3>
            <p className="text-sm text-forest/65 mt-2">{t("A weighted, deterministic scoring model. Units and prices are normalised; distance uses geographic coordinates with a road factor.")}</p>
            <div className="mt-5 space-y-3">{weights.map(([l, w]) => <div key={l}><div className="flex justify-between text-sm"><span>{l}</span><span className="font-semibold">{w}%</span></div><div className="h-2 rounded-full bg-cream-100 mt-1"><div className="h-2 rounded-full bg-gradient-to-r from-forest-agri to-gold" style={{ width: `${w * 4}%` }} /></div></div>)}</div>
          </div>
          <div className="space-y-5">
            {[[LineChart, t("Forecasting"), t("Ordinary-least-squares trend with a multiplicative monthly seasonal index. A hold-out backtest reports MAPE and MAE so you can judge accuracy.")], [Sparkles, t("AI Data Analyst"), t("Questions become a validated analysis plan executed by a safe, read-only engine. No generated SQL or code is ever run. An optional LLM can phrase the explanation — numbers always come from your data.")], [Database, t("Data quality"), t("Automatic type detection, missing-value and duplicate detection, invalid-value checks and outlier detection (IQR).")]].map(([I, h, b]: any) => (
              <div key={h} className="card p-5 flex gap-4"><div className="h-11 w-11 rounded-xl bg-forest text-gold-light grid place-items-center shrink-0"><I className="h-5 w-5" /></div><div><h3 className="font-semibold text-forest">{h}</h3><p className="text-sm text-forest/65 mt-1">{b}</p></div></div>
            ))}
          </div>
        </div>
      </Section>
    </>
  );
}

function RolePage({ kind }: { kind: "farmer" | "factory" }) {
  const { t } = useI18n();
  const f = kind === "farmer";
  const points = f
    ? [[Sprout, t("List crops in minutes"), t("Add quantity, grade, price, harvest date and photos.")], [Target, t("Get matched automatically"), t("Factories see your crop when it fits their request — no middlemen.")], [Handshake, t("Accept offers you like"), t("See price, quantity and match score before you decide.")], [LineChart, t("Plan with forecasts"), t("Know when prices typically peak for your crops.")]]
    : [[ClipboardList, t("Post what you need"), t("Specify grade, budget, quantity and delivery window.")], [BrainCircuit, t("Ranked, explained matches"), t("See exactly why each farmer fits — and where they fall short.")], [Truck, t("Integrated logistics"), t("Pick transport by cost, capacity and route coverage.")], [BarChart3, t("Supplier performance"), t("Track ratings, lead times and spend by crop.")]];
  return (
    <>
      <Hero eyebrow={f ? t("For Farmers") : t("For Factories")} title={f ? t("Sell your harvest directly to industry") : t("Source raw materials with confidence")} subtitle={f ? t("Reach factories that need exactly what you grow, at fair and transparent prices.") : t("Find the right farmers for every purchase request — by quality, price, timing and distance.")} image={f ? "1560493676-04071c5f467b" : "1530836369250-ef72a3f5cda8"} />
      <Section>
        <div className="grid sm:grid-cols-2 gap-6">{points.map(([I, h, b]: any) => <FeatureCard key={h} icon={I} title={h} body={b} />)}</div>
        <div className="mt-12 card p-8 flex flex-col sm:flex-row items-center justify-between gap-6 bg-forest text-cream border-none">
          <div><h3 className="font-display text-2xl font-bold">{f ? t("Start selling smarter today") : t("Start sourcing smarter today")}</h3><p className="text-cream/70 text-sm mt-1">{t("Free to join. Verification within 24 hours.")}</p></div>
          <Link to={`/register?role=${kind}`} className="btn-gold !px-6 !py-3">{t("Create account")} <ArrowRight className="h-4 w-4 rtl:rotate-180" /></Link>
        </div>
      </Section>
    </>
  );
}
export const ForFarmers = () => <RolePage kind="farmer" />;
export const ForFactories = () => <RolePage kind="factory" />;

export function Contact() {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState({ name: "", email: "", subject: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await post("/public/contact", f); setSent(true); toast("success", t("Message sent. We'll get back to you soon.")); }
    catch (err: any) { toast("error", err.message); } finally { setBusy(false); }
  };
  return (
    <>
      <Hero eyebrow={t("Contact Us")} title={t("Let's talk agriculture")} subtitle={t("Questions about partnerships, onboarding or data? Our team reads every message.")} image="1464226184884-fa280b87c399" />
      <Section>
        <div className="grid lg:grid-cols-[1fr_1.4fr] gap-10">
          <div className="space-y-4">
            {[[Mail, t("Email"), "hello@agrimind.ai"], [MapPin, t("Office"), t("Smart Village, Giza, Egypt")], [Building2, t("Partnerships"), t("Factories, cooperatives and logistics providers welcome")]].map(([I, h, b]: any) => (
              <div key={h} className="card p-5 flex gap-4"><I className="h-6 w-6 text-gold-bronze" /><div><div className="font-semibold text-forest">{h}</div><div className="text-sm text-forest/65">{b}</div></div></div>
            ))}
          </div>
          <form onSubmit={submit} className="card p-6 space-y-4">
            {sent ? <div className="text-center py-10"><CheckCircle2 className="h-12 w-12 text-forest-agri mx-auto" /><h3 className="font-semibold text-lg mt-3">{t("Thank you!")}</h3><p className="text-sm text-forest/60">{t("Your message was saved and our administrators were notified.")}</p></div> : (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label={t("Name")}><input className="input" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                  <Field label={t("Email")}><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
                </div>
                <Field label={t("Subject")}><input className="input" maxLength={200} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
                <Field label={t("Message")}><textarea className="input min-h-[140px]" required minLength={5} maxLength={4000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
                <button className="btn-green" disabled={busy}>{busy ? t("Sending…") : t("Send message")}</button>
              </>
            )}
          </form>
        </div>
      </Section>
    </>
  );
}
