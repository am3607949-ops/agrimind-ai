import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, CheckCheck, ClipboardList, Database, PackageCheck, Search, Sprout, Trash2 } from "lucide-react";
import { del, get, post } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Card, Empty, ErrorBox, Loading, PageHeader, Pagination, StatusBadge, useAsync } from "../../components/ui";

export default function Notifications() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, error, loading, reload } = useAsync(() => get("/notifications", { page, pageSize: 25, unread: unread ? "1" : undefined }), [page, unread]);
  const open = async (n: any) => { if (!n.read) await post(`/notifications/${n.id}/read`); if (n.link) nav(n.link); else reload(); };
  return (
    <>
      <PageHeader title={t("Notification center")} subtitle={t("Matching opportunities, offers, orders, shipments, reviews and announcements.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Notifications") }]}
        actions={<><button className={unread ? "btn-green" : "btn-outline"} onClick={() => { setUnread(!unread); setPage(1); }}>{t("Unread only")}{data ? ` (${data.unread})` : ""}</button><button className="btn-outline" onClick={async () => { await post("/notifications/read-all"); reload(); }}><CheckCheck className="h-4 w-4" />{t("Mark all read")}</button></>} />
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Bell} title={t("You're all caught up.")} /></div> : (
        <Card pad={false}>
          <ul className="divide-y divide-cream-200">
            {data.items.map((n: any) => (
              <li key={n.id} className={`flex gap-4 px-5 py-4 hover:bg-cream/50 ${n.read ? "" : "bg-gold/5"}`}>
                <span className={`mt-2 h-2.5 w-2.5 rounded-full shrink-0 ${n.read ? "bg-cream-200" : "bg-gold"}`} />
                <button className="flex-1 text-start" onClick={() => open(n)}>
                  <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-forest">{n.title}</span><span className="text-[10px] uppercase tracking-wide text-forest/40">{t(n.type.replace(/_/g, " "))}</span></div>
                  {n.body && <p className="text-sm text-forest/65 mt-0.5">{n.body}</p>}
                  <p className="text-xs text-forest/40 mt-1">{new Date(n.created_at).toLocaleString()}</p>
                </button>
                <button className="text-forest/30 hover:text-red-600" onClick={async () => { await del(`/notifications/${n.id}`); reload(); }} aria-label={t("Delete")}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-3"><Pagination page={page} pageSize={25} total={unread ? data.unread : data.total} onPage={setPage} /></div>
        </Card>
      )}
    </>
  );
}

export function SearchPage() {
  const { t, fmtNum } = useI18n();
  const { user } = useAuth();
  const [sp] = useSearchParams();
  const q = sp.get("q") ?? "";
  const role = user!.role;
  const { data, loading } = useAsync(async () => {
    const [crops, requests, orders, datasets] = await Promise.all([
      role === "supplier" ? null : get("/crops", { search: q, pageSize: 10, scope: role === "farmer" ? undefined : "market" }).catch(() => null),
      role === "factory" || role === "admin" ? get("/requests", { search: q, pageSize: 10 }).catch(() => null) : null,
      get("/orders", { search: q, pageSize: 10 }).catch(() => null),
      get("/datasets", { search: q }).catch(() => null),
    ]);
    return { crops: crops?.items ?? [], requests: requests?.items ?? [], orders: orders?.items ?? [], datasets: datasets?.items ?? [] };
  }, [q]);
  const total = data ? data.crops.length + data.requests.length + data.orders.length + data.datasets.length : 0;
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-2"><Search className="h-6 w-6 text-gold" />{t("Search results for")} “{q}”</span>} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Search") }]} />
      {loading ? <Loading /> : !total ? <div className="card"><Empty icon={Search} title={t("No results")} body={t("Try another crop name, farmer, factory or dataset name.")} /></div> : (
        <div className="grid lg:grid-cols-2 gap-6">
          {data!.crops.length > 0 && <Card title={t("Crops")}><ul className="divide-y divide-cream-200">{data!.crops.map((c: any) => <li key={c.id}><Link to={`/app/crops/${c.id}`} className="py-2.5 flex justify-between items-center hover:text-forest-agri"><span className="flex items-center gap-2"><Sprout className="h-4 w-4 text-forest-agri" />{c.name} · {c.farm_name ?? c.farmer_name}</span><span className="text-xs text-forest/50">{fmtNum(c.quantity)} {c.unit}</span></Link></li>)}</ul></Card>}
          {data!.requests.length > 0 && <Card title={t("Purchase requests")}><ul className="divide-y divide-cream-200">{data!.requests.map((r: any) => <li key={r.id}><Link to={`/app/requests/${r.id}`} className="py-2.5 flex justify-between items-center hover:text-forest-agri"><span className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-gold-bronze" />#{r.id} {r.crop_name} · {r.company_name}</span><StatusBadge status={r.status} /></Link></li>)}</ul></Card>}
          {data!.orders.length > 0 && <Card title={t("Orders")}><ul className="divide-y divide-cream-200">{data!.orders.map((o: any) => <li key={o.id}><Link to={`/app/orders/${o.id}`} className="py-2.5 flex justify-between items-center hover:text-forest-agri"><span className="flex items-center gap-2"><PackageCheck className="h-4 w-4 text-forest-agri" />#{o.id} {o.crop_name} · {o.farmer_name} → {o.factory_name}</span><StatusBadge status={o.status} /></Link></li>)}</ul></Card>}
          {data!.datasets.length > 0 && <Card title={t("Datasets")}><ul className="divide-y divide-cream-200">{data!.datasets.map((d: any) => <li key={d.id}><Link to={`/app/data/${d.id}`} className="py-2.5 flex justify-between items-center hover:text-forest-agri"><span className="flex items-center gap-2"><Database className="h-4 w-4 text-forest-agri" />{d.name}</span><span className="text-xs text-forest/50">{fmtNum(d.row_count)} {t("rows")}</span></Link></li>)}</ul></Card>}
        </div>
      )}
    </>
  );
}
