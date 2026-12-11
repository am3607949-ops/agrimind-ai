import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { BrainCircuit, CheckCircle2, Columns3, MapPin, Pencil, RefreshCw, Send, Sprout, Truck, XCircle } from "lucide-react";
import { get, post } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Badge, Card, DemoBadge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, ScoreRing, Stars, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";
import { RequestForm } from "./Requests";
import { axis, tip } from "./Dashboard";

const CRITERIA: [string, string, number][] = [["cropType", "Crop type", 25], ["quantity", "Quantity", 20], ["quality", "Quality grade", 15], ["price", "Price", 20], ["timing", "Harvest timing", 10], ["distance", "Distance", 10]];
const toReqUnit = (price: number, from: string, to: string) => { const kg: Record<string, number> = { kg: 1, ton: 1000, crate: 20, bag: 50 }; return (price / (kg[from] ?? 1)) * (kg[to] ?? 1); };
const qtyInReqUnit = (q: number, from: string, to: string) => { const kg: Record<string, number> = { kg: 1, ton: 1000, crate: 20, bag: 50 }; return (q * (kg[from] ?? 1)) / (kg[to] ?? 1); };

export default function RequestDetail() {
  const { id } = useParams();
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const det = useAsync(() => get(`/requests/${id}`), [id]);
  const mt = useAsync(() => get(`/requests/${id}/matches`), [id]);
  const [compare, setCompare] = useState<number[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [offerFor, setOfferFor] = useState<any>(null);
  const [edit, setEdit] = useState(false);
  const [running, setRunning] = useState(false);
  if ((det.loading && !det.data) || (mt.loading && !mt.data)) return <Loading />;
  if (det.error) return <ErrorBox error={det.error} retry={det.reload} />;
  const r = det.data.request;
  const matches: any[] = mt.data?.matches ?? [];
  const own = user!.role === "admin" || r.factory_id === user!.id;
  const rerun = async () => { setRunning(true); try { const res = await post(`/requests/${id}/match`); toast("success", t("Matching complete: {n} candidate(s) scored.", { n: res.matches.length })); mt.reload(); } catch (e: any) { toast("error", e.message); } finally { setRunning(false); } };
  const setStatus = async (status: string) => {
    if (!(await confirm({ title: t("Change request status?"), body: status === "open" ? t("Re-open this request for new offers.") : t("Pending offers for this request will be withdrawn and farmers notified."), danger: status !== "open" }))) return;
    try { await post(`/requests/${id}/status`, { status }); toast("success", t("Request updated")); det.reload(); } catch (e: any) { toast("error", e.message); }
  };
  const withdraw = async (oid: number) => { if (!(await confirm({ title: t("Withdraw this offer?"), danger: true }))) return; try { await post(`/offers/${oid}/withdraw`); det.reload(); mt.reload(); } catch (e: any) { toast("error", e.message); } };
  const chosen = matches.filter((m) => compare.includes(m.crop_id));
  const priceData = matches.slice(0, 10).map((m) => ({ name: m.farmer_name.split(" ")[0] + (m.crop_name !== r.crop_name ? ` (${m.crop_name})` : ""), price: Math.round(toReqUnit(m.price_per_unit, m.unit, r.unit)) }));

  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3">#{r.id} · {fmtNum(r.quantity)} {r.unit} {r.crop_name} {r.is_demo && <DemoBadge />}</span>}
        subtitle={`${r.company_name ?? r.factory_name} · ${t("Grade")} ${r.quality_grade}+ · ${t("max")} ${fmtMoney(r.max_price)}/${r.unit} · ${t("deliver by")} ${fmtDate(r.required_date)}`}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Requests"), to: "/app/requests" }, { label: `#${r.id}` }]}
        actions={own && <>
          <button className="btn-gold" onClick={rerun} disabled={running || r.status !== "open"}><RefreshCw className={`h-4 w-4 ${running ? "animate-spin" : ""}`} />{t("Re-run matching")}</button>
          {r.status === "open" && <button className="btn-outline" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />{t("Edit")}</button>}
          {r.status === "open" ? <button className="btn-outline" onClick={() => setStatus("closed")}>{t("Close request")}</button> : r.status !== "fulfilled" && <button className="btn-outline" onClick={() => setStatus("open")}>{t("Re-open")}</button>}
        </>} />

      <div className="grid lg:grid-cols-4 gap-4 mb-6">
        <div className="card p-4"><div className="text-xs text-forest/50">{t("Status")}</div><div className="mt-1"><StatusBadge status={r.status} /></div></div>
        <div className="card p-4"><div className="text-xs text-forest/50">{t("Delivery location")}</div><div className="mt-1 text-sm font-medium flex items-center gap-1"><MapPin className="h-4 w-4 text-gold-bronze" />{r.delivery_location ?? r.region}</div></div>
        <div className="card p-4"><div className="text-xs text-forest/50">{t("Candidates scored")}</div><div className="mt-1 text-xl font-bold">{matches.length}</div></div>
        <div className="card p-4"><div className="text-xs text-forest/50">{t("Specifications")}</div><div className="mt-1 text-sm">{r.specifications ?? "—"}</div></div>
      </div>

      <div className="grid xl:grid-cols-[1fr_340px] gap-6">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-forest flex items-center gap-2"><BrainCircuit className="h-5 w-5 text-gold-bronze" />{t("Best matching farmers")}</h2>
            {compare.length > 0 && <button className="btn-green btn-sm" onClick={() => setShowCompare(true)} disabled={compare.length < 2}><Columns3 className="h-4 w-4" />{t("Compare")} ({compare.length})</button>}
          </div>
          {mt.error && <ErrorBox error={mt.error} retry={mt.reload} />}
          {!matches.length ? <div className="card"><Empty icon={Sprout} title={t("No suitable crops found")} body={t("No available crop matches this crop or category yet. You'll be notified when a farmer lists one.")} /></div> : (
            <div className="space-y-4">
              {matches.map((m, i) => (
                <div key={m.crop_id} className={`card p-5 ${i === 0 ? "ring-2 ring-gold/50" : ""}`}>
                  <div className="flex flex-col md:flex-row gap-5">
                    <div className="flex md:flex-col items-center gap-3 md:w-24"><ScoreRing score={m.score} size={76} /><span className="text-[11px] text-forest/50 font-medium">{t("Match")}{i === 0 && <span className="block text-gold-bronze font-semibold">{t("Top pick")}</span>}</span></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-lg text-forest">{m.farmer_name} <span className="text-sm font-normal text-forest/50">· {m.farm_name}</span></h3>
                          <div className="flex flex-wrap gap-2 mt-1 text-xs"><Badge tone="dark">{m.crop_name}{m.variety ? ` · ${m.variety}` : ""}</Badge><Badge tone="green">{t("Grade")} {m.quality_grade}</Badge><Badge><MapPin className="h-3 w-3" />{m.region} · {m.distance_km ?? "?"} km</Badge>{m.farmer_rating != null && <Stars value={m.farmer_rating} size={11} />}</div>
                        </div>
                        <div className="text-end"><div className="text-lg font-bold">{fmtMoney(toReqUnit(m.price_per_unit, m.unit, r.unit))}<span className="text-xs font-normal text-forest/50">/{r.unit}</span></div><div className="text-xs text-forest/55">{fmtNum(qtyInReqUnit(m.available_qty, m.unit, r.unit))} {r.unit} {t("available")}</div></div>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2 mt-4">
                        {CRITERIA.map(([k, l, w]) => { const v = m.breakdown?.[k] ?? 0; return (
                          <div key={k}><div className="flex justify-between text-[11px]"><span className="text-forest/60">{t(l)}</span><span className="font-semibold">{fmtNum(v)}/{w}</span></div><div className="h-1.5 rounded-full bg-cream-100 mt-1"><div className={`h-1.5 rounded-full ${v / w >= 0.8 ? "bg-forest-agri" : v / w >= 0.4 ? "bg-gold" : "bg-gold-bronze"}`} style={{ width: `${(v / w) * 100}%` }} /></div></div>
                        ); })}
                      </div>
                      <ul className="mt-4 grid sm:grid-cols-2 gap-1.5">{(m.reasons ?? []).map((x: any, j: number) => <li key={j} className="flex gap-1.5 text-xs text-forest/70">{x.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-forest-agri shrink-0 mt-0.5" /> : <XCircle className="h-3.5 w-3.5 text-gold-bronze shrink-0 mt-0.5" />}{x.text}</li>)}</ul>
                      {m.delivery && <div className={`mt-3 text-xs rounded-lg px-3 py-2 flex items-center gap-2 ${m.delivery.on_time ? "bg-forest-agri/10 text-forest-agri" : "bg-gold/15 text-gold-bronze"}`}><Truck className="h-4 w-4" />{t("Estimated delivery suitability")}: {m.delivery.on_time ? t("On time") : t("Late")} · {t("ready")} {fmtDate(m.delivery.ready_date)} · {m.delivery.transit_days} {t("day(s) transit")} · {t("arrives")} {fmtDate(m.delivery.est_arrival)}</div>}
                      <div className="mt-4 flex flex-wrap gap-2 items-center">
                        {own && r.status === "open" && (m.offer_status === "pending" ? <Badge tone="gold">{t("Offer pending")}</Badge> : m.offer_status === "accepted" ? <Badge tone="dark">{t("Offer accepted")}</Badge> : <button className="btn-gold btn-sm" onClick={() => setOfferFor(m)}><Send className="h-3.5 w-3.5" />{t("Send offer")}</button>)}
                        <label className="btn-outline btn-sm cursor-pointer"><input type="checkbox" className="accent-forest-agri" checked={compare.includes(m.crop_id)} onChange={(e) => setCompare(e.target.checked ? [...compare, m.crop_id].slice(-4) : compare.filter((x) => x !== m.crop_id))} />{t("Compare")}</label>
                        <Link to={`/app/crops/${m.crop_id}`} className="btn-ghost btn-sm">{t("View crop")}</Link>
                        {m.offer_status === "rejected" && <Badge tone="red">{t("Previous offer rejected")}</Badge>}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-6">
          <Card title={t("Price comparison")} subtitle={`${t("USD per")} ${r.unit} · ${t("dashed line = your max")}`}>
            {priceData.length ? <ResponsiveContainer width="100%" height={Math.max(160, priceData.length * 30)}><BarChart data={priceData} layout="vertical" margin={{ left: 10 }}><XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" {...axis} width={90} /><Tooltip {...tip} formatter={(v: any) => fmtMoney(v)} /><ReferenceLine x={r.max_price} stroke="#A67C35" strokeDasharray="4 4" /><Bar dataKey="price" fill="#2D6A4F" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer> : <Empty title={t("No data")} />}
          </Card>
          <Card title={t("Offers sent")}>
            {!det.data.offers.length ? <p className="text-sm text-forest/50">{t("No offers yet.")}</p> : <ul className="divide-y divide-cream-200">{det.data.offers.map((o: any) => (
              <li key={o.id} className="py-3 text-sm"><div className="flex justify-between gap-2"><span className="font-medium">{o.farmer_name}</span><StatusBadge status={o.status} /></div><div className="text-xs text-forest/55 mt-0.5">{fmtNum(o.quantity)} {o.unit} × {fmtMoney(o.price_per_unit)} = {fmtMoney(o.quantity * o.price_per_unit)}</div>{o.response_note && <div className="text-xs italic text-forest/60 mt-1">“{o.response_note}”</div>}{o.status === "pending" && own && <button className="text-xs text-red-700 font-semibold mt-1" onClick={() => withdraw(o.id)}>{t("Withdraw")}</button>}</li>
            ))}</ul>}
          </Card>
          <Card title={t("How the score works")}>
            <ul className="text-xs text-forest/65 space-y-1.5">{CRITERIA.map(([k, l, w]) => <li key={k} className="flex justify-between"><span>{t(l)}</span><span className="font-semibold">{w} pts</span></li>)}</ul>
            <p className="text-[11px] text-forest/45 mt-3">{t("Deterministic weighted scoring over live database records. Units and prices are normalised to your request.")}</p>
          </Card>
        </div>
      </div>

      <Modal open={showCompare} onClose={() => setShowCompare(false)} wide="xl" title={t("Compare suppliers")}>
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th></th>{chosen.map((m) => <th key={m.crop_id}>{m.farmer_name}</th>)}</tr></thead>
          <tbody>
            {[[t("Match score"), (m: any) => <span className="font-bold text-forest-agri">{Math.round(m.score)}%</span>], [t("Crop"), (m: any) => `${m.crop_name} ${m.variety ?? ""}`], [t("Grade"), (m: any) => m.quality_grade], [t("Price"), (m: any) => `${fmtMoney(toReqUnit(m.price_per_unit, m.unit, r.unit))}/${r.unit}`], [t("Total for request"), (m: any) => fmtMoney(toReqUnit(m.price_per_unit, m.unit, r.unit) * Math.min(r.quantity, qtyInReqUnit(m.available_qty, m.unit, r.unit)))], [t("Available"), (m: any) => `${fmtNum(qtyInReqUnit(m.available_qty, m.unit, r.unit))} ${r.unit}`], [t("Distance"), (m: any) => `${m.distance_km ?? "?"} km`], [t("Harvest"), (m: any) => fmtDate(m.harvest_date)], [t("Est. arrival"), (m: any) => m.delivery ? `${fmtDate(m.delivery.est_arrival)} ${m.delivery.on_time ? "✓" : "⚠"}` : "—"], [t("Rating"), (m: any) => <Stars value={m.farmer_rating} size={11} />], ...CRITERIA.map(([k, l, w]) => [t(l), (m: any) => `${fmtNum(m.breakdown?.[k] ?? 0)} / ${w}`] as const)].map(([l, fn]: any) => (
              <tr key={l}><td className="font-medium text-forest/70">{l}</td>{chosen.map((m) => <td key={m.crop_id}>{fn(m)}</td>)}</tr>
            ))}
            {own && r.status === "open" && <tr><td></td>{chosen.map((m) => <td key={m.crop_id}>{!m.offer_status || m.offer_status === "rejected" || m.offer_status === "withdrawn" ? <button className="btn-gold btn-sm" onClick={() => { setShowCompare(false); setOfferFor(m); }}>{t("Send offer")}</button> : <StatusBadge status={m.offer_status} />}</td>)}</tr>}
          </tbody>
        </table></div>
      </Modal>
      {offerFor && <OfferModal req={r} m={offerFor} onClose={() => setOfferFor(null)} onSent={() => { det.reload(); mt.reload(); }} />}
      {edit && <RequestForm open request={r} onClose={() => setEdit(false)} onSaved={() => { det.reload(); mt.reload(); }} />}
    </>
  );
}

function OfferModal({ req, m, onClose, onSent }: { req: any; m: any; onClose: () => void; onSent: () => void }) {
  const { t, fmtMoney } = useI18n();
  const toast = useToast();
  const avail = qtyInReqUnit(m.available_qty, m.unit, req.unit);
  const [qty, setQty] = useState(String(Math.min(req.quantity, Math.floor(avail * 100) / 100)));
  const [price, setPrice] = useState(String(Math.min(req.max_price, Math.round(toReqUnit(m.price_per_unit, m.unit, req.unit) * 100) / 100)));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await post("/offers", { request_id: req.id, crop_id: m.crop_id, quantity: Number(qty), price_per_unit: Number(price), message: msg || undefined }); toast("success", t("Offer sent to {name}", { name: m.farmer_name })); onSent(); onClose(); }
    catch (e: any) { toast("error", e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${t("Send offer to")} ${m.farmer_name}`} footer={<><button className="btn-outline" onClick={onClose}>{t("Cancel")}</button><button className="btn-green" onClick={send} disabled={busy}><Send className="h-4 w-4" />{t("Send offer")}</button></>}>
      <div className="space-y-4">
        <div className="rounded-xl bg-cream p-3 text-sm flex justify-between"><span>{m.crop_name} · {t("Grade")} {m.quality_grade}</span><span className="font-semibold">{Math.round(m.score)}% {t("match")}</span></div>
        <div className="grid grid-cols-2 gap-4">
          <Field label={`${t("Quantity")} (${req.unit})`} hint={`${t("max")} ${Math.floor(avail * 100) / 100}`}><input className="input" type="number" step="any" min="0.001" max={avail} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label={`${t("Price per")} ${req.unit} (USD)`} hint={`${t("asking")} ${fmtMoney(toReqUnit(m.price_per_unit, m.unit, req.unit))}`}><input className="input" type="number" step="any" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        </div>
        <Field label={t("Message to farmer (optional)")}><textarea className="input" maxLength={1000} value={msg} onChange={(e) => setMsg(e.target.value)} /></Field>
        <div className="flex justify-between text-sm font-semibold border-t border-cream-200 pt-3"><span>{t("Offer total")}</span><span>{fmtMoney(Number(qty) * Number(price))}</span></div>
      </div>
    </Modal>
  );
}
