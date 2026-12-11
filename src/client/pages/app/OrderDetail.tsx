import { useState } from "react";
import { useParams } from "react-router-dom";
import { Ban, CheckCircle2, Circle, Factory, MapPin, PackageCheck, Phone, Snowflake, Sprout, Star, Truck } from "lucide-react";
import { get, post } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Badge, Card, DemoBadge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Stars, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";
import { ORDER_FLOW } from "./Orders";

export default function OrderDetail() {
  const { id } = useParams();
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAsync(() => get(`/orders/${id}`), [id]);
  const [assignOpen, setAssignOpen] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const { order: o, factory, farmer, supplier, events, shipment, reviews, crop } = data;
  const me = user!.id, isFactory = me === o.factory_id || user!.role === "admin", isFarmer = me === o.farmer_id, isSupplier = me === o.supplier_id;
  const step = o.status === "cancelled" ? -1 : ORDER_FLOW.indexOf(o.status);
  const act = async (path: string, body: any, msg: string, c?: { title: string; body?: string; danger?: boolean }) => {
    if (c && !(await confirm(c))) return;
    try { await post(path, body); toast("success", msg); reload(); } catch (e: any) { toast("error", e.message); }
  };
  const parties = [
    farmer && { ...farmer, role: "farmer", label: t("Farmer"), icon: Sprout, org: farmer.farm_name },
    factory && { ...factory, role: "factory", label: t("Factory"), icon: Factory, org: factory.company_name },
    supplier && { ...supplier, role: "supplier", label: t("Transport"), icon: Truck, org: supplier.company_name },
  ].filter(Boolean) as any[];
  const reviewable = o.status === "completed" ? parties.filter((p) => p.id !== me && !reviews.some((r: any) => r.reviewer_id === me && r.reviewee_id === p.id)) : [];
  const nextShip: Record<string, [string, string]> = { assigned: ["picked_up", t("Mark picked up")], picked_up: ["in_transit", t("Mark in transit")], in_transit: ["delivered", t("Mark delivered")] };

  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3">{t("Order")} #{o.id} · {o.crop_name} {o.is_demo && <DemoBadge />}</span>} subtitle={`${fmtNum(o.quantity)} ${o.unit} · ${fmtMoney(o.total_amount)} · ${t("created")} ${fmtDate(o.created_at)}`}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Orders"), to: "/app/orders" }, { label: `#${o.id}` }]}
        actions={<>
          {isFactory && o.status === "confirmed" && <button className="btn-gold" onClick={() => setAssignOpen(true)}><Truck className="h-4 w-4" />{t("Assign transport")}</button>}
          {isSupplier && shipment && nextShip[shipment.status] && <button className="btn-gold" onClick={() => act(`/shipments/${shipment.id}/status`, { status: nextShip[shipment.status][0] }, t("Shipment updated"))}><Truck className="h-4 w-4" />{nextShip[shipment.status][1]}</button>}
          {isFactory && o.status === "delivered" && <button className="btn-green" onClick={() => act(`/orders/${o.id}/confirm-delivery`, {}, t("Delivery confirmed — transaction completed"), { title: t("Confirm delivery received?"), body: t("This completes the transaction and opens reviews.") })}><PackageCheck className="h-4 w-4" />{t("Confirm delivery")}</button>}
          {(isFactory || isFarmer) && ["confirmed", "supplier_assigned"].includes(o.status) && <button className="btn-outline text-red-700" onClick={() => act(`/orders/${o.id}/cancel`, { reason: "" }, t("Order cancelled"), { title: t("Cancel this order?"), body: t("The reserved crop quantity returns to the farmer's listing and all parties are notified."), danger: true })}><Ban className="h-4 w-4" />{t("Cancel order")}</button>}
        </>} />

      <Card className="mb-6">
        {step === -1 ? <div className="flex items-center gap-2 text-red-700 font-medium"><Ban className="h-5 w-5" />{t("This order was cancelled.")}</div> : (
          <ol className="grid grid-cols-5 gap-2">
            {ORDER_FLOW.map((s, i) => (
              <li key={s} className="flex flex-col items-center text-center relative">
                {i > 0 && <span className={`absolute top-4 end-1/2 w-full h-0.5 -z-0 ${i <= step ? "bg-forest-agri" : "bg-cream-200"}`} />}
                <span className={`relative z-10 h-8 w-8 rounded-full grid place-items-center ${i < step ? "bg-forest-agri text-white" : i === step ? "bg-gold text-forest-dark ring-4 ring-gold/30" : "bg-cream-100 text-forest/30"}`}>{i <= step ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-3 w-3" />}</span>
                <span className={`text-[11px] sm:text-xs mt-2 font-medium ${i <= step ? "text-forest" : "text-forest/40"}`}>{t(s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()))}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="grid sm:grid-cols-2 gap-6">
            <Card title={t("Pricing details")}>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-forest/60">{t("Quantity")}</dt><dd>{fmtNum(o.quantity)} {o.unit}</dd></div>
                <div className="flex justify-between"><dt className="text-forest/60">{t("Unit price")}</dt><dd>{fmtMoney(o.price_per_unit)}/{o.unit}</dd></div>
                <div className="flex justify-between font-semibold border-t border-cream-200 pt-2"><dt>{t("Order total")}</dt><dd>{fmtMoney(o.total_amount)}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-forest/50">{t("Platform fee")}</dt><dd>{fmtMoney(o.platform_fee)}</dd></div>
                {shipment && <div className="flex justify-between text-xs"><dt className="text-forest/50">{t("Transport cost")}</dt><dd>{fmtMoney(shipment.cost)}</dd></div>}
              </dl>
            </Card>
            <Card title={t("Delivery details")}>
              <dl className="space-y-2 text-sm">
                <div className="flex gap-2"><MapPin className="h-4 w-4 text-forest-agri mt-0.5" /><div><dt className="text-xs text-forest/50">{t("From")}</dt><dd>{crop?.location ?? crop?.region ?? "—"}</dd></div></div>
                <div className="flex gap-2"><MapPin className="h-4 w-4 text-gold-bronze mt-0.5" /><div><dt className="text-xs text-forest/50">{t("To")}</dt><dd>{o.delivery_location ?? "—"}</dd></div></div>
                {shipment && <div className="text-xs text-forest/60 pt-2 border-t border-cream-200">{fmtNum(shipment.distance_km)} km · ETA {fmtDate(shipment.eta)} · {t("now at")}: {shipment.current_location}</div>}
              </dl>
            </Card>
          </div>
          <Card title={t("Order status timeline")}>
            <ol className="relative border-s-2 border-cream-200 ms-2 space-y-5">
              {events.map((e: any) => (
                <li key={e.id} className="ms-6">
                  <span className="absolute -start-[9px] h-4 w-4 rounded-full bg-gold ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2"><StatusBadge status={e.status} /><span className="text-xs text-forest/50">{new Date(e.created_at).toLocaleString()}</span></div>
                  <p className="text-sm text-forest/80 mt-1">{e.note}</p>
                  {e.actor_name && <p className="text-[11px] text-forest/45">{t("by")} {e.actor_name}</p>}
                </li>
              ))}
            </ol>
          </Card>
          {shipment && (
            <Card title={t("Shipment")}>
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <Truck className="h-8 w-8 text-forest-agri" />
                <div className="flex-1"><div className="font-semibold">{shipment.vehicle_name} · {shipment.vehicle_type} {shipment.plate_number && <span className="text-forest/50">({shipment.plate_number})</span>}</div><div className="text-xs text-forest/55">{t("Capacity")} {fmtNum(shipment.capacity_tons)} t · {shipment.origin} → {shipment.destination}</div></div>
                <StatusBadge status={shipment.status} />
              </div>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title={t("Parties")}>
            <ul className="space-y-4">{parties.map((p) => (
              <li key={p.role} className="flex gap-3"><div className="h-10 w-10 rounded-xl bg-cream-100 grid place-items-center"><p.icon className="h-5 w-5 text-forest-agri" /></div><div className="text-sm min-w-0"><div className="text-[11px] text-forest/50 uppercase tracking-wide">{p.label}</div><div className="font-semibold truncate">{p.org ?? p.name}</div><div className="text-xs text-forest/55 truncate">{p.name}{p.phone && <> · <Phone className="inline h-3 w-3" /> {p.phone}</>}</div></div></li>
            ))}</ul>
          </Card>
          <Card title={t("Reviews & ratings")}>
            {o.status !== "completed" ? <p className="text-sm text-forest/50">{t("Reviews open once the order is completed.")}</p> : (
              <>
                {reviews.length ? <ul className="space-y-3 mb-4">{reviews.map((r: any) => <li key={r.id} className="text-sm border-b border-cream-200 pb-3"><div className="flex justify-between"><span className="font-medium">{r.reviewer_name} → {r.reviewee_name}</span><Stars value={r.rating} size={11} /></div>{r.comment && <p className="text-forest/65 text-xs mt-1">{r.comment}</p>}</li>)}</ul> : <p className="text-sm text-forest/50 mb-3">{t("No reviews yet.")}</p>}
                {reviewable.map((p) => <ReviewForm key={p.id} orderId={o.id} party={p} onDone={reload} />)}
              </>
            )}
          </Card>
        </div>
      </div>
      {assignOpen && <AssignTransport orderId={o.id} onClose={() => setAssignOpen(false)} onDone={reload} />}
    </>
  );
}

function ReviewForm({ orderId, party, onDone }: { orderId: number; party: any; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const submit = async () => { try { await post(`/orders/${orderId}/reviews`, { reviewee_id: party.id, rating, comment }); toast("success", t("Review submitted")); onDone(); } catch (e: any) { toast("error", e.message); } };
  return (
    <div className="rounded-xl bg-cream p-3 mb-3">
      <div className="text-xs font-semibold mb-2">{t("Rate")} {party.org ?? party.name} ({party.label})</div>
      <div className="flex gap-1 mb-2">{[1, 2, 3, 4, 5].map((i) => <button key={i} onClick={() => setRating(i)} aria-label={`${i} stars`}><Star className={`h-5 w-5 ${i <= rating ? "fill-gold text-gold" : "text-cream-200"}`} /></button>)}</div>
      <textarea className="input text-xs" placeholder={t("Share your experience (optional)")} value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn-green btn-sm mt-2" onClick={submit}>{t("Submit review")}</button>
    </div>
  );
}

function AssignTransport({ orderId, onClose, onDone }: { orderId: number; onClose: () => void; onDone: () => void }) {
  const { t, fmtNum, fmtMoney } = useI18n();
  const toast = useToast();
  const { data, loading, error } = useAsync(() => get(`/orders/${orderId}/transport-options`), [orderId]);
  const [busy, setBusy] = useState<number | null>(null);
  const assign = async (vid: number) => { setBusy(vid); try { await post(`/orders/${orderId}/assign`, { vehicle_id: vid }); toast("success", t("Transport assigned and supplier notified")); onDone(); onClose(); } catch (e: any) { toast("error", e.message); } finally { setBusy(null); } };
  return (
    <Modal open onClose={onClose} wide title={t("Assign a transport provider")}>
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.options.length ? <Empty icon={Truck} title={t("No vehicles available right now")} /> : (
        <>
          <p className="text-sm text-forest/60 mb-4">{t("Route")} ≈ {fmtNum(data.distance_km)} km · {t("Load")} {fmtNum(data.tons)} t. {t("Cost = (base + per-km × distance) × trips.")}</p>
          <div className="space-y-3">{data.options.map((v: any) => (
            <div key={v.id} className={`rounded-xl border p-4 flex flex-wrap items-center gap-4 ${v.serves_route ? "border-cream-200" : "border-dashed border-cream-200 opacity-75"}`}>
              <Truck className="h-7 w-7 text-forest-agri" />
              <div className="flex-1 min-w-[200px]"><div className="font-semibold text-sm flex items-center gap-2">{v.company_name ?? v.supplier_name} · {v.name} {v.refrigerated && <Badge tone="green"><Snowflake className="h-3 w-3" />{t("Refrigerated")}</Badge>}{!v.serves_route && <Badge tone="gold">{t("Outside usual regions")}</Badge>}</div><div className="text-xs text-forest/55">{v.vehicle_type} · {fmtNum(v.capacity_tons)} t · {v.trips} {t("trip(s)")} · {v.deliveries} {t("deliveries")} · ETA {v.eta_days}d</div><Stars value={v.rating} size={11} /></div>
              <div className="text-end"><div className="font-bold">{fmtMoney(v.cost)}</div><button className="btn-gold btn-sm mt-1" disabled={busy !== null} onClick={() => assign(v.id)}>{busy === v.id ? "…" : t("Assign")}</button></div>
            </div>
          ))}</div>
        </>
      )}
    </Modal>
  );
}
