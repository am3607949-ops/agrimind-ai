import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Boxes, DollarSign, Factory, FilterX, Gauge, PackageCheck, Scale, Sprout } from "lucide-react";
import { get } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, Card, CHART_COLORS, Empty, ErrorBox, Kpi, Loading, PageHeader, useAsync } from "../../components/ui";
import { axis, grid, tip } from "./Dashboard";

const blank = { from: "", to: "", crop: "", region: "", farmer: "", factory: "", grade: "" };

export default function Analytics() {
  const { t, fmtNum, fmtMoney } = useI18n();
  const [f, setF] = useState(blank);
  const opts = useAsync(() => get("/analytics/filters"), []);
  const { data, error, loading, reload } = useAsync(() => get("/analytics/overview", f), [JSON.stringify(f)]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const active = Object.values(f).some(Boolean);
  // Factory trend → wide format
  const factoryWide = useMemo(() => {
    if (!data) return { rows: [], keys: [] as string[] };
    const m = new Map<string, any>(); const keys = new Set<string>();
    for (const r of data.factoryTrend) { keys.add(r.factory); m.set(r.period, { ...(m.get(r.period) ?? { period: r.period }), [r.factory]: Math.round(r.tons * 10) / 10 }); }
    return { rows: [...m.values()].sort((a, b) => a.period.localeCompare(b.period)), keys: [...keys] };
  }, [data]);
  const click = (k: string) => (d: any) => d?.name && setF({ ...f, [k]: d.name });
  return (
    <>
      <PageHeader title={t("Agricultural Analytics")} subtitle={t("Interactive, cross-filtered analytics over live database records. Click a bar or slice to filter.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Analytics") }]} />
      <div className="card p-3 mb-6 xl:sticky xl:top-16 z-10">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2 items-end">
          <label className="text-xs"><span className="label">{t("From")}</span><input type="date" className="input !py-2" value={f.from} onChange={set("from")} /></label>
          <label className="text-xs"><span className="label">{t("To")}</span><input type="date" className="input !py-2" value={f.to} onChange={set("to")} /></label>
          {[["crop", t("Crop type"), opts.data?.crops?.map((c: string) => [c, c])], ["region", t("Region"), opts.data?.regions?.map((c: string) => [c, c])], ["farmer", t("Farmer"), opts.data?.farmers?.map((x: any) => [x.id, x.name])], ["factory", t("Factory"), opts.data?.factories?.map((x: any) => [x.id, x.name])], ["grade", t("Quality grade"), opts.data?.grades?.map((g: string) => [g, g])]].map(([k, l, o]: any) => (
            <label key={k} className="text-xs"><span className="label">{l}</span><select className="input !py-2" value={(f as any)[k]} onChange={set(k)}><option value="">{t("All")}</option>{o?.map(([v, n]: any) => <option key={v} value={v}>{n}</option>)}</select></label>
          ))}
          <button className="btn-outline !py-2" disabled={!active} onClick={() => setF(blank)}><FilterX className="h-4 w-4" />{t("Reset")}</button>
        </div>
      </div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : data && (
        <div className={`space-y-6 ${loading ? "opacity-60 transition" : ""}`}>
          {data.demoShare > 0 && <div className="text-xs text-forest/55 flex items-center gap-2"><Badge tone="gold">{t("DEMO")}</Badge>{t("{p}% of production history records are demo data.", { p: Math.round(data.demoShare * 100) })}</div>}
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi icon={Sprout} tone="dark" label={t("Total agricultural production")} value={`${fmtNum(data.kpis.production)} t`} />
            <Kpi icon={Factory} label={t("Factory demand (history)")} value={`${fmtNum(data.kpis.demand)} t`} />
            <Kpi icon={DollarSign} tone="gold" label={t("Average crop price")} value={data.kpis.avgPrice == null ? "—" : `${fmtMoney(data.kpis.avgPrice)}/t`} />
            <Kpi icon={PackageCheck} tone="bronze" label={t("Trade value")} value={fmtMoney(data.kpis.tradeValue)} hint={`${fmtNum(data.kpis.orders)} ${t("orders")} · ${fmtNum(data.kpis.completed)} ${t("completed")}`} />
            <Kpi icon={Boxes} label={t("Available supply (listed)")} value={`${fmtNum(data.kpis.availableSupply)} t`} />
            <Kpi icon={Gauge} label={t("Open demand (requests)")} value={`${fmtNum(data.kpis.openDemand)} t`} hint={`${data.kpis.openRequests} ${t("open requests")}`} />
            <Kpi icon={Scale} tone={data.kpis.gap > 0 ? "bronze" : "green"} label={t("Supply–demand gap")} value={`${data.kpis.gap > 0 ? "−" : "+"}${fmtNum(Math.abs(data.kpis.gap))} t`} hint={data.kpis.gap > 0 ? t("Demand exceeds listed supply") : t("Supply covers open demand")} />
          </div>
          <div className="grid xl:grid-cols-3 gap-6">
            <Card title={t("Monthly production vs. factory demand")} subtitle={t("Supply versus demand (tons)")} className="xl:col-span-2">
              {data.supplyDemand.length ? <ResponsiveContainer width="100%" height={300}><AreaChart data={data.supplyDemand}>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} /><Area dataKey="production" name={t("Production")} stroke="#2D6A4F" fill="#2D6A4F33" strokeWidth={2} /><Area dataKey="demand" name={t("Demand")} stroke="#D6AD60" fill="#D6AD6033" strokeWidth={2} /></AreaChart></ResponsiveContainer> : <Empty title={t("No data for these filters")} />}
            </Card>
            <Card title={t("Crop distribution")} subtitle={t("Share of production")}>
              {data.cropDist.length ? <ResponsiveContainer width="100%" height={300}><PieChart><Pie data={data.cropDist} dataKey="value" nameKey="name" innerRadius={55} outerRadius={100} onClick={click("crop")} className="cursor-pointer">{data.cropDist.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} formatter={(v: any) => `${fmtNum(v)} t`} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
          </div>
          <div className="grid xl:grid-cols-2 gap-6">
            <Card title={t("Average crop prices")} subtitle={t("USD per ton · click to filter")}>
              {data.prices.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={data.prices.map((p: any) => ({ ...p, value: Math.round(p.value) }))}>{grid}<XAxis dataKey="name" {...axis} interval={0} angle={-25} textAnchor="end" height={60} /><YAxis {...axis} /><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><Bar dataKey="value" name={t("Avg price")} fill="#A67C35" radius={[6, 6, 0, 0]} onClick={click("crop")} className="cursor-pointer" /></BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
            <Card title={t("Price trends — top crops")} subtitle={t("Monthly average USD/t")}>
              {data.priceTrend.length ? <ResponsiveContainer width="100%" height={300}><LineChart data={data.priceTrend}>{grid}<XAxis dataKey="period" {...axis} minTickGap={24} /><YAxis {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />{data.topCrops.map((c: string, i: number) => <Line key={c} dataKey={c} stroke={CHART_COLORS[i % CHART_COLORS.length]} dot={false} strokeWidth={2} />)}</LineChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
          </div>
          <div className="grid xl:grid-cols-3 gap-6">
            <Card title={t("Regional agricultural performance")} subtitle={t("Production by region · click to filter")}>
              {data.regional.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={data.regional} layout="vertical">{grid}<XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" {...axis} width={100} /><Tooltip {...tip} formatter={(v: any) => `${fmtNum(v)} t`} /><Bar dataKey="value" name={t("Tons")} fill="#2D6A4F" radius={[0, 6, 6, 0]} onClick={click("region")} className="cursor-pointer" /></BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
            <Card title={t("Farmer performance")} subtitle={t("Top producers (tons)")}>
              {data.farmerPerf.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={data.farmerPerf} layout="vertical">{grid}<XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" {...axis} width={110} /><Tooltip {...tip} /><Bar dataKey="value" name={t("Tons")} fill="#D6AD60" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
            <Card title={t("Top-performing crops")} subtitle={t("Supply vs open demand (tons)")}>
              {data.supplyVsDemandByCrop.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={data.supplyVsDemandByCrop.slice(0, 8)}>{grid}<XAxis dataKey="name" {...axis} interval={0} angle={-25} textAnchor="end" height={55} /><YAxis {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="supply" name={t("Supply")} fill="#2D6A4F" radius={[4, 4, 0, 0]} /><Bar dataKey="demand" name={t("Demand")} fill="#D6AD60" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
          </div>
          <div className="grid xl:grid-cols-3 gap-6">
            <Card title={t("Factory purchasing trends")} subtitle={t("Requested tons per month by factory")} className="xl:col-span-2">
              {factoryWide.rows.length ? <ResponsiveContainer width="100%" height={300}><BarChart data={factoryWide.rows}>{grid}<XAxis dataKey="period" {...axis} minTickGap={20} /><YAxis {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />{factoryWide.keys.map((k, i) => <Bar key={k} dataKey={k} stackId="a" fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
            <Card title={t("Available supply by quality grade")}>
              {data.grades.length ? <ResponsiveContainer width="100%" height={300}><PieChart><Pie data={data.grades} dataKey="value" nameKey="name" outerRadius={100} onClick={click("grade")} className="cursor-pointer">{data.grades.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} formatter={(v: any) => `${fmtNum(v)} t`} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <Empty title={t("No data")} />}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
