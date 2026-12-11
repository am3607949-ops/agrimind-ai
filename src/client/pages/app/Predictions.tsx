import { useEffect, useMemo, useState } from "react";
import { Area, Bar, BarChart, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Factory, Info, Lightbulb, LineChart as LineIcon, RefreshCw, Sprout, TrendingDown, TrendingUp, Minus, DollarSign } from "lucide-react";
import { get } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, Card, Empty, ErrorBox, Field, Kpi, Loading, PageHeader, Tabs, useAsync } from "../../components/ui";
import { axis, grid, tip } from "./Dashboard";

type Kind = "price" | "production" | "demand";

function ForecastView({ kind, opts }: { kind: Kind; opts: any }) {
  const { t, fmtNum } = useI18n();
  const list: { c: string; months: number }[] = kind === "price" ? opts.priceCrops : kind === "production" ? opts.productionCrops : opts.demandCrops;
  const [crop, setCrop] = useState(list.find((x) => x.c === "Tomato")?.c ?? list[0]?.c ?? "");
  const [region, setRegion] = useState("");
  const [horizon, setHorizon] = useState(6);
  const { data, error, loading, reload } = useAsync(() => (crop ? get(`/predictions/${kind}`, { crop, region, horizon }) : Promise.resolve(null)), [kind, crop, region, horizon]);
  const chartData = useMemo(() => {
    if (!data) return [];
    const h = data.history.map((p: any) => ({ period: p.period, actual: Math.round(p.value * 100) / 100 }));
    if (data.status !== "ok") return h;
    const last = h[h.length - 1];
    if (last) Object.assign(last, { forecast: last.actual, band: [last.actual, last.actual] });
    return [...h, ...data.forecast.map((f: any) => ({ period: f.period, forecast: Math.round(f.value * 100) / 100, band: [Math.round(f.lower * 100) / 100, Math.round(f.upper * 100) / 100] }))];
  }, [data]);
  const unit = kind === "price" ? "USD/t" : "t";
  const TrendIcon = data?.trend?.direction === "rising" ? TrendingUp : data?.trend?.direction === "falling" ? TrendingDown : Minus;
  return (
    <div className="space-y-6">
      <Card>
        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <Field label={t("Crop type")}><select className="input" value={crop} onChange={(e) => setCrop(e.target.value)}>{list.map((x) => <option key={x.c} value={x.c}>{x.c} ({x.months} {t("months of data")})</option>)}</select></Field>
          {kind !== "demand" && <Field label={t("Location")}><select className="input" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">{t("All regions")}</option>{opts.regions.map((r: string) => <option key={r}>{r}</option>)}</select></Field>}
          <Field label={t("Prediction horizon")}><select className="input" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>{[1, 3, 6, 9, 12].map((h) => <option key={h} value={h}>{h} {t("month(s)")}</option>)}</select></Field>
          <button className="btn-outline" onClick={reload}><RefreshCw className="h-4 w-4" />{t("Recalculate")}</button>
        </div>
      </Card>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data ? <Empty title={t("No historical records available")} /> : (
        <>
          {data.dataSource !== "real" && <div className="flex gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-forest"><Info className="h-4 w-4 text-gold-bronze mt-0.5 shrink-0" />{data.dataSource === "demo" ? t("This forecast is trained on DEMO historical data generated for illustration. Connect real records for production use.") : t("This forecast mixes DEMO historical data with real platform transactions.")}</div>}
          {data.status === "insufficient" ? (
            <Card><div className="flex gap-3"><AlertTriangle className="h-6 w-6 text-gold-bronze shrink-0" /><div><h3 className="font-semibold">{t("Insufficient historical data")}</h3><p className="text-sm text-forest/65 mt-1">{data.message} {t("No prediction is shown rather than an unreliable one. The baseline below is simply the historical values available.")}</p></div></div></Card>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-4">
              <Kpi icon={LineIcon} tone="dark" label={`${t("Predicted")} ${data.forecast[0].period}`} value={`${fmtNum(data.forecast[0].value)} ${unit}`} hint={`95% ${t("range")} ${fmtNum(data.forecast[0].lower)}–${fmtNum(data.forecast[0].upper)}`} />
              <Kpi icon={LineIcon} tone="gold" label={`${t("Predicted")} ${data.forecast[data.forecast.length - 1].period}`} value={`${fmtNum(data.forecast[data.forecast.length - 1].value)} ${unit}`} hint={`${t("horizon")} ${horizon} ${t("month(s)")}`} />
              <Kpi icon={TrendIcon} label={t("Historical trend")} value={t(data.trend.direction.replace(/^\w/, (c: string) => c.toUpperCase()))} hint={`${data.trend.monthlyChangePct >= 0 ? "+" : ""}${fmtNum(data.trend.monthlyChangePct, 2)}% / ${t("month")}`} />
              <Kpi icon={Info} tone="bronze" label={t("Backtest error (MAPE)")} value={data.metrics?.mape == null ? "—" : `${fmtNum(data.metrics.mape, 1)}%`} hint={data.metrics ? `MAE ${fmtNum(data.metrics.mae, 1)} · ${t("last")} ${data.metrics.holdout} ${t("months held out")}` : t("Not enough data to backtest")} />
              <Kpi icon={Info} label={t("Model fit (R²)")} value={data.metrics?.r2 == null ? "—" : fmtNum(data.metrics.r2, 2)} hint={`${data.observations} ${t("observations")}`} />
            </div>
          )}
          <Card title={`${data.crop} · ${data.region} — ${kind === "price" ? t("Price") : kind === "production" ? t("Production") : t("Demand")} (${data.unit})`} subtitle={data.method ? `${t("Method")}: ${data.method}` : undefined} actions={<Badge tone={data.dataSource === "real" ? "green" : "gold"}>{data.dataSource === "real" ? t("Real data") : t("DEMO data")}</Badge>}>
            <ResponsiveContainer width="100%" height={360}>
              <ComposedChart data={chartData}>{grid}<XAxis dataKey="period" {...axis} minTickGap={20} /><YAxis {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Area dataKey="band" name={t("95% prediction interval")} stroke="none" fill="#D6AD60" fillOpacity={0.2} />
                <Line dataKey="actual" name={t("Historical")} stroke="#12372A" strokeWidth={2} dot={false} />
                <Line dataKey="forecast" name={t("AI prediction")} stroke="#D6AD60" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} />
                {data.history.length > 0 && data.status === "ok" && <ReferenceLine x={data.history[data.history.length - 1].period} stroke="#A67C35" strokeDasharray="3 3" label={{ value: t("today"), fontSize: 10, fill: "#A67C35" }} />}
              </ComposedChart>
            </ResponsiveContainer>
          </Card>
          {data.seasonal?.some((s: any) => s.value != null) && (
            <Card title={t("Seasonal profile")} subtitle={t("Average by calendar month across all years")}>
              <ResponsiveContainer width="100%" height={220}><BarChart data={data.seasonal}>{grid}<XAxis dataKey="month" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="value" name={data.unit} fill="#2D6A4F" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Insights() {
  const { t, fmtDate } = useI18n();
  const { data, error, loading, reload } = useAsync(() => get("/predictions/insights"), []);
  const sev: Record<string, string> = { high: "border-red-300 bg-red-50", medium: "border-gold/50 bg-gold/10", info: "border-cream-200 bg-white" };
  const icon: Record<string, any> = { shortage: AlertTriangle, surplus: Sprout, volatility: DollarSign, seasonal: LineIcon, regional: Factory, production: TrendingUp };
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-forest/60">{t("Generated")} {fmtDate(data.generatedAt)} {t("from live marketplace and historical records.")} {data.basedOnDemoData && <Badge tone="gold">{t("Includes DEMO history")}</Badge>}</p><button className="btn-outline btn-sm" onClick={reload}><RefreshCw className="h-3.5 w-3.5" />{t("Regenerate")}</button></div>
      {!data.items.length ? <Empty icon={Lightbulb} title={t("No notable patterns detected")} /> : (
        <div className="grid md:grid-cols-2 gap-4">{data.items.map((i: any, k: number) => { const I = icon[i.kind] ?? Lightbulb; return (
          <div key={k} className={`rounded-2xl border p-5 ${sev[i.severity]}`}><div className="flex items-start gap-3"><div className="h-10 w-10 rounded-xl bg-forest text-gold-light grid place-items-center shrink-0"><I className="h-5 w-5" /></div><div><div className="flex items-center gap-2"><h3 className="font-semibold text-forest">{i.title}</h3><Badge tone={i.severity === "high" ? "red" : i.severity === "medium" ? "gold" : "cream"}>{t(i.kind)}</Badge></div><p className="text-sm text-forest/70 mt-1">{i.body}</p></div></div></div>
        ); })}</div>
      )}
    </div>
  );
}

export default function Predictions() {
  const { t } = useI18n();
  const [tab, setTab] = useState("price");
  const opts = useAsync(() => get("/predictions/options"), []);
  useEffect(() => {}, []);
  return (
    <>
      <PageHeader title={t("AI Predictions")} subtitle={t("Forecasts trained on stored historical records with measured backtest error. Predictions are estimates, not guarantees.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("AI Predictions") }]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "price", label: t("Crop price prediction"), icon: DollarSign }, { id: "production", label: t("Production forecasting"), icon: Sprout }, { id: "demand", label: t("Factory demand forecasting"), icon: Factory }, { id: "insights", label: t("Agricultural insights"), icon: Lightbulb }]} />
      {opts.error && <ErrorBox error={opts.error} retry={opts.reload} />}
      {!opts.data ? <Loading /> : tab === "insights" ? <Insights /> : <ForecastView key={tab} kind={tab as Kind} opts={opts.data} />}
    </>
  );
}
