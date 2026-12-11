import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardList, Plus, Search, Target } from "lucide-react";
import { get, post, put } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { DemoBadge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, StatusBadge, useAsync, useToast } from "../../components/ui";
import { CATEGORIES, CROP_NAMES, GRADES, REGIONS, UNITS } from "../../consts";

const blank = { crop_name: "", category: "", quantity: "", unit: "ton", quality_grade: "A", max_price: "", delivery_location: "", region: "", required_date: "", specifications: "" };

export function RequestForm({ open, onClose, request, onSaved }: { open: boolean; onClose: () => void; request?: any; onSaved: (r: any) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const [f, setF] = useState<any>(() => request ? { ...blank, ...Object.fromEntries(Object.entries(request).map(([k, v]) => [k, v ?? ""])) } : { ...blank, region: user?.profile?.region ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const body: any = {};
    for (const k of Object.keys(blank)) if (f[k] !== "") body[k] = ["quantity", "max_price"].includes(k) ? Number(f[k]) : f[k];
    try {
      const r = request ? await put(`/requests/${request.id}`, body) : await post("/requests", body);
      toast("success", t("Request saved. Matching engine found {n} candidate(s).", { n: r.matches?.length ?? 0 }));
      onSaved(r.request); onClose();
    } catch (x: any) { toast("error", x.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title={request ? t("Edit purchase request") : t("Create purchase request")}
      footer={<><button className="btn-outline" onClick={onClose}>{t("Cancel")}</button><button className="btn-green" form="req-form" disabled={busy}><Target className="h-4 w-4" />{busy ? t("Matching…") : t("Save & find matches")}</button></>}>
      <form id="req-form" onSubmit={save} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Field label={t("Required crop")}><input className="input" list="crop-names-r" required value={f.crop_name} onChange={set("crop_name")} /><datalist id="crop-names-r">{CROP_NAMES.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label={t("Category")} hint={t("Lets the engine suggest substitutes")}><select className="input" value={f.category} onChange={set("category")}><option value="">{t("Auto-detect")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field>
        <Field label={t("Quality specification (min. grade)")}><select className="input" value={f.quality_grade} onChange={set("quality_grade")}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></Field>
        <Field label={t("Required quantity")}><input className="input" type="number" min="0.001" step="any" required value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label={t("Unit")}><select className="input" value={f.unit} onChange={set("unit")}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label={t("Maximum budget (USD per unit)")}><input className="input" type="number" min="0" step="any" required value={f.max_price} onChange={set("max_price")} /></Field>
        <Field label={t("Required delivery date")}><input className="input" type="date" required value={f.required_date} onChange={set("required_date")} /></Field>
        <Field label={t("Delivery region")}><select className="input" value={f.region} onChange={set("region")}><option value="">{t("My factory region")}</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label={t("Delivery location")}><input className="input" value={f.delivery_location} onChange={set("delivery_location")} placeholder={t("Address / industrial zone")} /></Field>
        <div className="sm:col-span-2 lg:col-span-3"><Field label={t("Additional specifications")}><textarea className="input min-h-[70px]" value={f.specifications} onChange={set("specifications")} placeholder={t("e.g. Brix ≥ 4.5, moisture < 13%, packaging…")} /></Field></div>
      </form>
    </Modal>
  );
}

export default function Requests() {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const [q, setQ] = useState({ search: "", status: "", page: 1 });
  const { data, error, loading, reload } = useAsync(() => get("/requests", { ...q, pageSize: 20 }), [JSON.stringify(q)]);
  const isFactory = user!.role === "factory";
  return (
    <>
      <PageHeader title={isFactory ? t("Purchase Requests") : t("All Purchase Requests")} subtitle={t("Each request is matched against every available crop in the network.")}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Requests") }]}
        actions={isFactory ? <button className="btn-gold" onClick={() => setSp({ new: "1" })}><Plus className="h-4 w-4" />{t("New purchase request")}</button> : undefined} />
      <div className="card p-3 mb-5 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]"><Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" /><input className="input ps-9" placeholder={t("Search by crop")} value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} /></div>
        <select className="input !w-auto" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })}><option value="">{t("Any status")}</option>{["open", "fulfilled", "closed", "cancelled"].map((s) => <option key={s} value={s}>{t(s.replace(/^\w/, (c) => c.toUpperCase()))}</option>)}</select>
      </div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={ClipboardList} title={t("No purchase requests yet")} body={t("Describe what you need and the AI will rank suitable farmers.")} action={isFactory ? <button className="btn-gold" onClick={() => setSp({ new: "1" })}><Plus className="h-4 w-4" />{t("New purchase request")}</button> : undefined} /></div> : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>{t("Request")}</th>{!isFactory && <th>{t("Factory")}</th>}<th>{t("Quantity")}</th><th>{t("Grade")}</th><th>{t("Max price")}</th><th>{t("Required by")}</th><th>{t("Matches")}</th><th>{t("Best score")}</th><th>{t("Offers")}</th><th>{t("Status")}</th></tr></thead>
            <tbody>{data.items.map((r: any) => (
              <tr key={r.id} className="cursor-pointer" onClick={() => nav(`/app/requests/${r.id}`)}>
                <td><Link to={`/app/requests/${r.id}`} className="font-semibold text-forest hover:text-forest-agri">#{r.id} · {r.crop_name}</Link> {r.is_demo && <DemoBadge />}<div className="text-xs text-forest/50">{r.delivery_location}</div></td>
                {!isFactory && <td>{r.company_name ?? r.factory_name}</td>}
                <td>{fmtNum(r.quantity)} {r.unit}</td><td>{r.quality_grade}</td><td>{fmtMoney(r.max_price)}/{r.unit}</td><td>{fmtDate(r.required_date)}</td>
                <td>{r.match_count}</td><td>{r.best_score == null ? "—" : <span className="font-semibold text-forest-agri">{Math.round(r.best_score)}%</span>}</td><td>{r.offer_count}</td><td><StatusBadge status={r.status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="px-4 pb-3"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} /></div>
        </div>
      )}
      {sp.get("new") && <RequestForm open onClose={() => setSp({})} onSaved={(r) => nav(`/app/requests/${r.id}`)} />}
    </>
  );
}
