import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Activity, BadgeDollarSign, Boxes, CalendarClock, CheckCircle2, ClipboardList, Database, Factory, Gauge, Handshake, Plus, Route,
  Sprout, Star, Target, Truck, Users, Wallet,
} from "lucide-react";
import { get } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Card, CHART_COLORS, Empty, ErrorBox, Kpi, PageHeader, Skeleton, Stars, StatusBadge, useAsync } from "../../components/ui";

export const axis = { tick: { fill: "#12372A99", fontSize: 11 }, axisLine: false, tickLine: false } as const;
export const grid = <CartesianGrid strokeDasharray="3 3" stroke="#ECE4CF" vertical={false} />;
export const tip = { contentStyle: { borderRadius: 12, border: "1px solid #ECE4CF", fontSize: 12 } };

export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { data, error, loading, reload } = useAsync(() => get("/dashboard"), []);
  const greet = new Date().getHours() < 12 ? t("Good morning") : new Date().getHours() < 18 ? t("Good afternoon") : t("Good evening");
  return (
    <>
      <PageHeader title={`${greet}, ${user!.name.split(" ")[0]}`} subtitle={t("Here's what's happening across your AgriMind-AI workspace today.")} />
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data && <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">{[...Array(8)].map((_, i) => <Skeleton key={i} />)}</div>}
      {data?.role === "farmer" && <FarmerDash d={data} />}
      {data?.role === "factory" && <FactoryDash d={data} />}
      {data?.role === "supplier" && <SupplierDash d={data} />}
      {data?.role === "admin" && <AdminDash d={data} />}
    </>
  );
}

function FarmerDash({ d }: { d: any }) {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const k = d.kpis;
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={Sprout} label={t("Registered crops")} value={fmtNum(k.total_crops)} tone="dark" />
        <Kpi icon={Boxes} label={t("Available quantity")} value={`${fmtNum(k.available_tons)} t`} />
        <Kpi icon={Wallet} label={t("Estimated crop value")} value={fmtMoney(k.estimated_value)} tone="gold" hint={t("Quantity × your asking price")} />
        <Kpi icon={Target} label={t("Matched opportunities")} value={fmtNum(k.opportunities)} tone="bronze" />
        <Kpi icon={Handshake} label={t("Pending factory offers")} value={fmtNum(k.pending_offers)} tone="gold" />
        <Kpi icon={Activity} label={t("Accepted orders in progress")} value={fmtNum(k.active_orders)} />
        <Kpi icon={CheckCircle2} label={t("Completed transactions")} value={fmtNum(k.completed_orders)} tone="dark" />
        <Kpi icon={BadgeDollarSign} label={t("Revenue (completed)")} value={fmtMoney(k.revenue)} hint={<Stars value={k.rating} size={11} />} />
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={t("Historical production")} subtitle={t("Tons per month (production history)")} className="lg:col-span-2">
          {d.production.length ? <ResponsiveContainer width="100%" height={260}><AreaChart data={d.production}><defs><linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2D6A4F" stopOpacity={0.35} /><stop offset="1" stopColor="#2D6A4F" stopOpacity={0} /></linearGradient></defs>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Area type="monotone" dataKey="tons" stroke="#2D6A4F" strokeWidth={2} fill="url(#gp)" name={t("Tons")} /></AreaChart></ResponsiveContainer> : <Empty title={t("No production history yet")} />}
        </Card>
        <Card title={t("Crop value breakdown")}>
          {d.cropValue.length ? <ResponsiveContainer width="100%" height={260}><PieChart><Pie data={d.cropValue} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>{d.cropValue.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <Empty title={t("No crops listed")} action={<Link to="/app/crops" className="btn-gold btn-sm"><Plus className="h-4 w-4" />{t("Add crop")}</Link>} />}
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Recent factory offers")} actions={<Link to="/app/offers" className="text-xs font-semibold text-forest-agri">{t("View all")}</Link>}>
          {d.recentOffers.length ? <ul className="divide-y divide-cream-200">{d.recentOffers.map((o: any) => <li key={o.id} className="py-3 flex items-center justify-between gap-3"><div><div className="text-sm font-medium">{o.factory_name}</div><div className="text-xs text-forest/55">{fmtNum(o.quantity)} {o.unit} {o.crop_name} · {fmtMoney(o.price_per_unit)}/{o.unit}</div></div><StatusBadge status={o.status} /></li>)}</ul> : <Empty title={t("No offers yet")} body={t("Offers appear when factories pick your crops.")} />}
        </Card>
        <Card title={t("Upcoming harvests")}>
          {d.upcoming.length ? <ul className="divide-y divide-cream-200">{d.upcoming.map((c: any) => <li key={c.id} className="py-3 flex items-center justify-between"><Link to={`/app/crops/${c.id}`} className="text-sm font-medium hover:text-forest-agri flex items-center gap-2"><CalendarClock className="h-4 w-4 text-gold-bronze" />{c.name}</Link><span className="text-xs text-forest/60">{fmtDate(c.harvest_date)} · {fmtNum(c.quantity)} {c.unit}</span></li>)}</ul> : <Empty title={t("No upcoming harvests")} />}
        </Card>
      </div>
    </div>
  );
}

function FactoryDash({ d }: { d: any }) {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const k = d.kpis;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2"><Link to="/app/requests?new=1" className="btn-gold"><Plus className="h-4 w-4" />{t("New purchase request")}</Link><Link to="/app/market" className="btn-outline">{t("Browse crop marketplace")}</Link></div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={ClipboardList} label={t("Open purchase requests")} value={fmtNum(k.open_requests)} hint={`${fmtNum(k.total_requests)} ${t("total")}`} tone="dark" />
        <Kpi icon={Target} label={t("Strong matches (≥70%)")} value={fmtNum(k.strong_matches)} tone="gold" hint={`${t("Avg. match")} ${fmtNum(k.avg_match, 0)}%`} />
        <Kpi icon={Handshake} label={t("Offers awaiting farmers")} value={fmtNum(k.pending_offers)} />
        <Kpi icon={BadgeDollarSign} label={t("Total procurement spend")} value={fmtMoney(k.total_spend)} tone="bronze" hint={`${fmtNum(k.active_orders)} ${t("active")} · ${fmtNum(k.completed_orders)} ${t("completed")}`} />
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={t("Purchasing trend")} subtitle={t("Requested tons per month")} className="lg:col-span-2">
          {d.trend.length ? <ResponsiveContainer width="100%" height={260}><BarChart data={d.trend}>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="tons" fill="#D6AD60" radius={[6, 6, 0, 0]} name={t("Tons")} /></BarChart></ResponsiveContainer> : <Empty title={t("No purchasing history yet")} />}
        </Card>
        <Card title={t("Spend by crop")}>
          {d.spendByCrop.length ? <ResponsiveContainer width="100%" height={260}><PieChart><Pie data={d.spendByCrop} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90}>{d.spendByCrop.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <Empty title={t("No orders yet")} />}
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Supplier performance")} subtitle={t("Farmers you've purchased from")} pad={false}>
          {d.suppliers.length ? <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Farmer")}</th><th>{t("Orders")}</th><th>{t("Value")}</th><th>{t("Rating")}</th><th>{t("Avg. days to complete")}</th></tr></thead><tbody>{d.suppliers.map((s: any) => <tr key={s.id}><td className="font-medium">{s.name}</td><td>{s.orders}</td><td>{fmtMoney(s.value)}</td><td><Stars value={s.rating} size={11} /></td><td>{s.avg_days == null ? "—" : fmtNum(s.avg_days, 1)}</td></tr>)}</tbody></table></div> : <Empty title={t("No supplier history yet")} />}
        </Card>
        <Card title={t("Recent orders")} actions={<Link to="/app/orders" className="text-xs font-semibold text-forest-agri">{t("View all")}</Link>}>
          {d.recentOrders.length ? <ul className="divide-y divide-cream-200">{d.recentOrders.map((o: any) => <li key={o.id}><Link to={`/app/orders/${o.id}`} className="py-3 flex items-center justify-between gap-3 hover:bg-cream/50 -mx-2 px-2 rounded-lg"><div><div className="text-sm font-medium">#{o.id} · {o.crop_name} — {o.farmer_name}</div><div className="text-xs text-forest/55">{fmtNum(o.quantity)} {o.unit} · {fmtMoney(o.total_amount)} · {fmtDate(o.created_at)}</div></div><StatusBadge status={o.status} /></Link></li>)}</ul> : <Empty title={t("No orders yet")} />}
        </Card>
      </div>
    </div>
  );
}

function SupplierDash({ d }: { d: any }) {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const k = d.kpis;
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={Truck} label={t("Vehicles")} value={`${fmtNum(k.available_vehicles)} / ${fmtNum(k.vehicles)}`} hint={t("available / total")} tone="dark" />
        <Kpi icon={Gauge} label={t("Fleet capacity")} value={`${fmtNum(k.fleet_capacity)} t`} />
        <Kpi icon={Activity} label={t("Active shipments")} value={fmtNum(k.active_shipments)} tone="gold" />
        <Kpi icon={CheckCircle2} label={t("Completed deliveries")} value={fmtNum(k.delivered)} hint={`${fmtNum(k.km)} km`} />
        <Kpi icon={BadgeDollarSign} label={t("Transport revenue")} value={fmtMoney(k.revenue)} tone="bronze" />
        <Kpi icon={Star} label={t("Customer rating")} value={<Stars value={k.rating} />} />
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={t("Revenue by month")} className="lg:col-span-2">
          {d.revenue.length ? <ResponsiveContainer width="100%" height={240}><BarChart data={d.revenue}>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><Bar dataKey="value" fill="#2D6A4F" radius={[6, 6, 0, 0]} name={t("Revenue")} /></BarChart></ResponsiveContainer> : <Empty title={t("No completed deliveries yet")} />}
        </Card>
        <Card title={t("Shipments by status")}>
          {d.byStatus.length ? <ResponsiveContainer width="100%" height={240}><PieChart><Pie data={d.byStatus} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85}>{d.byStatus.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <Empty title={t("No shipments yet")} />}
        </Card>
      </div>
      <Card title={t("Assigned shipments")} actions={<Link to="/app/shipments" className="text-xs font-semibold text-forest-agri">{t("Manage")}</Link>}>
        {d.active.length ? <ul className="divide-y divide-cream-200">{d.active.map((s: any) => <li key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-3"><Route className="h-5 w-5 text-gold-bronze" /><div><div className="text-sm font-medium">{s.origin} → {s.destination}</div><div className="text-xs text-forest/55">#{s.order_id} · {fmtNum(s.quantity)} {s.unit} {s.crop_name} · {s.vehicle_name} · ETA {fmtDate(s.eta)}</div></div></div><StatusBadge status={s.status} /></li>)}</ul> : <Empty title={t("No active shipments")} body={t("Factories assign shipments to your vehicles automatically.")} />}
      </Card>
    </div>
  );
}

function AdminDash({ d }: { d: any }) {
  const { t, fmtNum, fmtMoney } = useI18n();
  const k = d.kpis;
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={Users} label={t("Total users")} value={fmtNum(k.users)} hint={`${fmtNum(k.unverified)} ${t("awaiting verification")}`} tone="dark" />
        <Kpi icon={Sprout} label={t("Farmers")} value={fmtNum(k.farmers)} />
        <Kpi icon={Factory} label={t("Factories")} value={fmtNum(k.factories)} />
        <Kpi icon={Truck} label={t("Suppliers")} value={fmtNum(k.suppliers)} />
        <Kpi icon={Boxes} label={t("Total crops")} value={fmtNum(k.crops)} tone="gold" />
        <Kpi icon={ClipboardList} label={t("Purchase requests")} value={fmtNum(k.requests)} tone="gold" />
        <Kpi icon={CheckCircle2} label={t("Completed transactions")} value={fmtNum(k.completed)} hint={`${fmtNum(k.orders)} ${t("orders total")}`} />
        <Kpi icon={BadgeDollarSign} label={t("Platform revenue")} value={fmtMoney(k.revenue)} hint={`${t("GMV")} ${fmtMoney(k.gmv)}`} tone="bronze" />
      </div>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={t("Gross merchandise value")} subtitle={t("Order value and platform fees by month")} className="lg:col-span-2">
          {d.gmv.length ? <ResponsiveContainer width="100%" height={260}><AreaChart data={d.gmv}>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><Area dataKey="value" name={t("GMV")} stroke="#2D6A4F" fill="#2D6A4F33" /><Area dataKey="fee" name={t("Fees")} stroke="#D6AD60" fill="#D6AD6044" /></AreaChart></ResponsiveContainer> : <Empty title={t("No orders yet")} />}
        </Card>
        <Card title={t("Users by role")}>
          <ResponsiveContainer width="100%" height={260}><PieChart><Pie data={d.byRole} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90}>{d.byRole.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer>
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Orders by status")}>
          <ResponsiveContainer width="100%" height={220}><BarChart data={d.ordersByStatus} layout="vertical">{grid}<XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" {...axis} width={110} /><Tooltip {...tip} /><Bar dataKey="value" fill="#A67C35" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>
        </Card>
        <Card title={t("Recent activity")} actions={<Link to="/app/admin/logs" className="text-xs font-semibold text-forest-agri">{t("All logs")}</Link>}>
          <ul className="divide-y divide-cream-200">{d.activity.map((a: any) => <li key={a.id} className="py-2.5 flex justify-between gap-3 text-sm"><span><span className="font-medium">{a.name ?? t("System")}</span> <span className="text-forest/60">· {a.action}</span></span><span className="text-xs text-forest/45 whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</span></li>)}</ul>
        </Card>
      </div>
      <div className="grid sm:grid-cols-3 gap-4">
        <Link to="/app/admin/users?verified=false" className="card p-4 hover:border-gold flex items-center gap-3"><Users className="h-5 w-5 text-gold-bronze" /><span className="text-sm font-medium">{t("Review unverified accounts")}</span></Link>
        <Link to="/app/admin/messages" className="card p-4 hover:border-gold flex items-center gap-3"><ClipboardList className="h-5 w-5 text-gold-bronze" /><span className="text-sm font-medium">{t("Contact messages")} ({fmtNum(k.open_messages)})</span></Link>
        <Link to="/app/data" className="card p-4 hover:border-gold flex items-center gap-3"><Database className="h-5 w-5 text-gold-bronze" /><span className="text-sm font-medium">{t("Datasets")} ({fmtNum(k.datasets)})</span></Link>
      </div>
    </div>
  );
}
