import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PackageCheck, Search } from "lucide-react";
import { get } from "../../api";
import { useI18n } from "../../i18n";
import { DemoBadge, Empty, ErrorBox, Loading, PageHeader, Pagination, StatusBadge, useAsync } from "../../components/ui";

export const ORDER_FLOW = ["confirmed", "supplier_assigned", "in_transit", "delivered", "completed"];

export default function Orders() {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const nav = useNavigate();
  const [q, setQ] = useState({ status: "", search: "", page: 1 });
  const { data, error, loading, reload } = useAsync(() => get("/orders", { ...q, pageSize: 20 }), [JSON.stringify(q)]);
  return (
    <>
      <PageHeader title={t("Orders")} subtitle={t("Track every order from confirmation to delivery and review.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Orders") }]} />
      <div className="card p-3 mb-5 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]"><Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" /><input className="input ps-9" placeholder={t("Search crop, farmer or factory")} value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} /></div>
        <select className="input !w-auto" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })}><option value="">{t("Any status")}</option>{[...ORDER_FLOW, "cancelled"].map((s) => <option key={s} value={s}>{t(s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()))}</option>)}</select>
      </div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={PackageCheck} title={t("No orders yet")} body={t("Orders are created when a farmer accepts a factory's offer.")} /></div> : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>{t("Order")}</th><th>{t("Farmer")}</th><th>{t("Factory")}</th><th>{t("Quantity")}</th><th>{t("Total")}</th><th>{t("Transport")}</th><th>{t("Created")}</th><th>{t("Status")}</th></tr></thead>
            <tbody>{data.items.map((o: any) => (
              <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/app/orders/${o.id}`)}>
                <td><Link to={`/app/orders/${o.id}`} className="font-semibold text-forest">#{o.id} · {o.crop_name}</Link> {o.is_demo && <DemoBadge />}</td>
                <td>{o.farmer_name}</td><td>{o.factory_name}</td><td>{fmtNum(o.quantity)} {o.unit}</td><td className="font-medium">{fmtMoney(o.total_amount)}</td>
                <td>{o.supplier_name ?? <span className="text-forest/40">—</span>}</td><td>{fmtDate(o.created_at)}</td><td><StatusBadge status={o.status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="px-4 pb-3"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} /></div>
        </div>
      )}
    </>
  );
}
