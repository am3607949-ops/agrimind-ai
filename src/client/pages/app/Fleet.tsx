import { useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Pencil, Plus, Route, Snowflake, Trash2, Truck } from "lucide-react";
import { del, get, post, put } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Badge, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";
import { REGIONS } from "../../consts";

const blank = { name: "", vehicle_type: "Refrigerated truck", plate_number: "", capacity_tons: "", refrigerated: false, base_price: "", price_per_km: "", regions: "", available: true };
const TYPES = ["Refrigerated truck", "Refrigerated van", "Box truck", "Flatbed trailer", "Bulk grain trailer", "Tipper truck", "Heavy truck", "Pickup"];

function VehicleForm({ v, onClose, onSaved }: { v?: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState<any>(v ? { ...blank, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x ?? ""])) } : blank);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, capacity_tons: Number(f.capacity_tons), base_price: Number(f.base_price || 0), price_per_km: Number(f.price_per_km || 0) };
    delete body.id; delete body.supplier_id; delete body.created_at; delete body.active_shipments;
    try { v ? await put(`/vehicles/${v.id}`, body) : await post("/vehicles", body); toast("success", t("Vehicle saved")); onSaved(); onClose(); } catch (x: any) { toast("error", x.message); }
  };
  const toggleRegion = (r: string) => { const list = String(f.regions || "").split(",").map((s) => s.trim()).filter(Boolean); setF({ ...f, regions: (list.includes(r) ? list.filter((x) => x !== r) : [...list, r]).join(", ") }); };
  return (
    <Modal open onClose={onClose} wide title={v ? t("Edit vehicle") : t("Register vehicle")} footer={<><button className="btn-outline" onClick={onClose}>{t("Cancel")}</button><button className="btn-green" form="veh">{t("Save")}</button></>}>
      <form id="veh" onSubmit={save} className="grid sm:grid-cols-3 gap-4">
        <Field label={t("Vehicle name")}><input className="input" required value={f.name} onChange={set("name")} /></Field>
        <Field label={t("Type")}><select className="input" value={f.vehicle_type} onChange={set("vehicle_type")}>{TYPES.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label={t("Plate number")}><input className="input" value={f.plate_number} onChange={set("plate_number")} /></Field>
        <Field label={t("Capacity (tons)")}><input className="input" type="number" step="any" min="0.1" required value={f.capacity_tons} onChange={set("capacity_tons")} /></Field>
        <Field label={t("Base price (USD / trip)")}><input className="input" type="number" step="any" min="0" value={f.base_price} onChange={set("base_price")} /></Field>
        <Field label={t("Price per km (USD)")}><input className="input" type="number" step="any" min="0" value={f.price_per_km} onChange={set("price_per_km")} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-forest-agri h-4 w-4" checked={!!f.refrigerated} onChange={set("refrigerated")} />{t("Refrigerated (cold chain)")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-forest-agri h-4 w-4" checked={!!f.available} onChange={set("available")} />{t("Available for new jobs")}</label>
        <div className="sm:col-span-3"><span className="label">{t("Delivery locations served")}</span><div className="flex flex-wrap gap-2">{REGIONS.map((r) => { const on = String(f.regions || "").includes(r); return <button type="button" key={r} onClick={() => toggleRegion(r)} className={`btn-sm rounded-full border ${on ? "bg-forest text-gold-light border-forest" : "border-cream-200 bg-white"}`}>{r}</button>; })}</div></div>
      </form>
    </Modal>
  );
}

export default function Fleet() {
  const { t, fmtNum, fmtMoney } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAsync(() => get("/vehicles"), []);
  const [form, setForm] = useState<any>(null);
  const remove = async (v: any) => { if (!(await confirm({ title: t("Remove vehicle?"), body: v.name, danger: true }))) return; try { await del(`/vehicles/${v.id}`); reload(); } catch (e: any) { toast("error", e.message); } };
  const toggle = async (v: any) => { await put(`/vehicles/${v.id}`, { available: !v.available }); reload(); };
  return (
    <>
      <PageHeader title={t("Fleet & transportation services")} subtitle={t("Register vehicles, capacities, pricing and the regions you serve. Factories see your vehicles when assigning shipments.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Fleet") }]} actions={user!.role === "supplier" && <button className="btn-gold" onClick={() => setForm({})}><Plus className="h-4 w-4" />{t("Register vehicle")}</button>} />
      {user!.role === "supplier" && <Card className="mb-6" title={t("Service profile")}><div className="text-sm text-forest/70 flex flex-wrap gap-6"><span><MapPin className="inline h-4 w-4 me-1 text-gold-bronze" />{t("Base")}: {user!.profile?.region ?? "—"}</span><span>{t("Service regions")}: {user!.profile?.service_regions ?? "—"}</span><Link to="/app/profile" className="text-forest-agri font-semibold">{t("Edit profile")}</Link></div></Card>}
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Truck} title={t("No vehicles registered")} body={t("Add your first vehicle to start receiving shipments.")} action={user!.role === "supplier" && <button className="btn-gold" onClick={() => setForm({})}><Plus className="h-4 w-4" />{t("Register vehicle")}</button>} /></div> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {data.items.map((v: any) => (
            <div key={v.id} className="card p-5">
              <div className="flex justify-between items-start"><div className="flex gap-3"><div className="h-11 w-11 rounded-xl bg-forest text-gold-light grid place-items-center"><Truck className="h-5 w-5" /></div><div><h3 className="font-semibold">{v.name}</h3><div className="text-xs text-forest/55">{v.vehicle_type} {v.plate_number && `· ${v.plate_number}`}</div>{v.supplier_name && <div className="text-xs text-forest/55">{v.supplier_name}</div>}</div></div>{v.available ? <Badge tone="green">{t("Available")}</Badge> : <Badge>{t("Unavailable")}</Badge>}</div>
              <div className="grid grid-cols-3 gap-2 mt-4 text-center rounded-xl bg-cream p-3">
                <div><div className="text-[10px] text-forest/50">{t("Capacity")}</div><div className="font-semibold text-sm">{fmtNum(v.capacity_tons)} t</div></div>
                <div><div className="text-[10px] text-forest/50">{t("Base")}</div><div className="font-semibold text-sm">{fmtMoney(v.base_price)}</div></div>
                <div><div className="text-[10px] text-forest/50">{t("Per km")}</div><div className="font-semibold text-sm">{fmtMoney(v.price_per_km)}</div></div>
              </div>
              <div className="text-xs text-forest/60 mt-3 flex flex-wrap gap-1 items-center">{v.refrigerated && <Badge tone="green"><Snowflake className="h-3 w-3" />{t("Cold chain")}</Badge>}<MapPin className="h-3.5 w-3.5" />{v.regions ?? t("All regions")}</div>
              {v.active_shipments > 0 && <div className="text-xs text-gold-bronze mt-2 font-medium">{v.active_shipments} {t("active shipment(s)")}</div>}
              {user!.role === "supplier" && <div className="mt-4 flex gap-2"><button className="btn-outline btn-sm" onClick={() => setForm(v)}><Pencil className="h-3.5 w-3.5" />{t("Edit")}</button><button className="btn-outline btn-sm" onClick={() => toggle(v)}>{v.available ? t("Set unavailable") : t("Set available")}</button><button className="btn-ghost btn-sm text-red-700" onClick={() => remove(v)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button></div>}
            </div>
          ))}
        </div>
      )}
      {form && <VehicleForm v={form.id ? form : undefined} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}

export function Shipments() {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useAsync(() => get("/shipments", { status }), [status]);
  const [upd, setUpd] = useState<any>(null);
  const [loc, setLoc] = useState("");
  const NEXT: Record<string, string> = { assigned: "picked_up", picked_up: "in_transit", in_transit: "delivered" };
  const save = async () => { try { await post(`/shipments/${upd.id}/status`, { status: NEXT[upd.status], current_location: loc || undefined }); toast("success", t("Shipment updated — factory and farmer notified")); setUpd(null); setLoc(""); reload(); } catch (e: any) { toast("error", e.message); } };
  return (
    <>
      <PageHeader title={t("Shipments")} subtitle={t("Assigned shipments, delivery tracking and completed deliveries.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Shipments") }]} />
      <div className="flex gap-2 mb-5 flex-wrap">{["", "assigned", "picked_up", "in_transit", "delivered"].map((s) => <button key={s} className={`btn-sm ${status === s ? "btn-green" : "btn-outline"}`} onClick={() => setStatus(s)}>{s ? t(s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())) : t("All")}</button>)}</div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Route} title={t("No shipments")} /></div> : (
        <div className="card overflow-hidden"><div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>{t("Order")}</th><th>{t("Route")}</th><th>{t("Load")}</th><th>{t("Vehicle")}</th><th>{t("Distance")}</th><th>{t("Cost")}</th><th>ETA</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>{data.items.map((s: any) => (
            <tr key={s.id}>
              <td><Link to={`/app/orders/${s.order_id}`} className="font-semibold">#{s.order_id}</Link><div className="text-xs text-forest/50">{s.farmer_name} → {s.factory_name}</div></td>
              <td className="text-xs">{s.origin} → {s.destination}<div className="text-forest/50">{t("now")}: {s.current_location}</div></td>
              <td>{fmtNum(s.quantity)} {s.unit} {s.crop_name}</td><td>{s.vehicle_name}</td><td>{fmtNum(s.distance_km)} km</td><td>{fmtMoney(s.cost)}</td><td>{fmtDate(s.eta)}</td><td><StatusBadge status={s.status} /></td>
              <td>{NEXT[s.status] && (user!.role === "supplier" || user!.role === "admin") && <button className="btn-gold btn-sm" onClick={() => setUpd(s)}>{t("Update")}</button>}</td>
            </tr>
          ))}</tbody>
        </table></div></div>
      )}
      <Modal open={!!upd} onClose={() => setUpd(null)} title={upd ? `${t("Update shipment")} → ${t(NEXT[upd.status]?.replace(/_/g, " ").replace(/^\w/, (c: string) => c.toUpperCase()) ?? "")}` : ""} footer={<><button className="btn-outline" onClick={() => setUpd(null)}>{t("Cancel")}</button><button className="btn-green" onClick={save}>{t("Confirm update")}</button></>}>
        <Field label={t("Current location (optional)")}><input className="input" value={loc} onChange={(e) => setLoc(e.target.value)} placeholder={t("e.g. Cairo–Alex Desert Road, km 80")} /></Field>
      </Modal>
    </>
  );
}
