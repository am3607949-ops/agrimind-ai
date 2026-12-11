import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckCircle2, Handshake, MapPin, Target, X, XCircle } from "lucide-react";
import { get, post } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, ScoreRing, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";

export default function Offers() {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useAsync(() => get("/offers", { status }), [status]);
  const [rejecting, setRejecting] = useState<any>(null);
  const [note, setNote] = useState("");
  const farmer = user!.role === "farmer";
  const accept = async (o: any) => {
    if (!(await confirm({ title: t("Accept this offer?"), body: <>{t("You agree to supply")} <b>{fmtNum(o.quantity)} {o.unit} {o.crop_name}</b> {t("at")} <b>{fmtMoney(o.price_per_unit)}/{o.unit}</b> ({t("total")} {fmtMoney(o.quantity * o.price_per_unit)}). {t("The quantity will be reserved and an order created.")}</>, confirmText: t("Accept offer") }))) return;
    try { const r = await post(`/offers/${o.id}/accept`); toast("success", t("Order #{id} confirmed", { id: r.order.id })); reload(); } catch (e: any) { toast("error", e.message); }
  };
  const reject = async () => { try { await post(`/offers/${rejecting.id}/reject`, { note }); toast("info", t("Offer declined")); setRejecting(null); setNote(""); reload(); } catch (e: any) { toast("error", e.message); } };
  const withdraw = async (o: any) => { if (!(await confirm({ title: t("Withdraw this offer?"), danger: true }))) return; try { await post(`/offers/${o.id}/withdraw`); reload(); } catch (e: any) { toast("error", e.message); } };
  return (
    <>
      <PageHeader title={farmer ? t("Factory offers") : t("Offers")} subtitle={farmer ? t("Review offers from factories and accept the ones that work for you.") : t("Track offers you've sent to farmers.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Offers") }]} />
      <div className="flex gap-2 mb-5 flex-wrap">{["", "pending", "accepted", "rejected", "withdrawn"].map((s) => <button key={s} className={`btn-sm ${status === s ? "btn-green" : "btn-outline"}`} onClick={() => setStatus(s)}>{s ? t(s.replace(/^\w/, (c) => c.toUpperCase())) : t("All")}</button>)}</div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Handshake} title={t("No offers here")} body={farmer ? t("When a factory sends you an offer it appears here. Keep your crop listings up to date to get matched.") : t("Send offers from a request's match list.")} /></div> : (
        <div className="grid lg:grid-cols-2 gap-4">
          {data.items.map((o: any) => (
            <div key={o.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-forest/50">#{o.id} · {fmtDate(o.created_at)}</div>
                  <h3 className="font-semibold text-forest mt-0.5">{farmer ? (o.company_name ?? o.factory_name) : o.farmer_name}</h3>
                  <div className="text-sm text-forest/70">{fmtNum(o.quantity)} {o.unit} {o.crop_name} {o.variety && <span className="text-forest/45">({o.variety})</span>}</div>
                </div>
                <div className="flex flex-col items-end gap-2"><StatusBadge status={o.status} />{o.match_score != null && <Badge tone="green"><Target className="h-3 w-3" />{Math.round(o.match_score)}% {t("match")}</Badge>}</div>
              </div>
              <div className="grid grid-cols-3 gap-3 mt-4 rounded-xl bg-cream p-3 text-center">
                <div><div className="text-[11px] text-forest/50">{t("Price")}</div><div className="font-semibold">{fmtMoney(o.price_per_unit)}/{o.unit}</div></div>
                <div><div className="text-[11px] text-forest/50">{t("Total")}</div><div className="font-semibold">{fmtMoney(o.quantity * o.price_per_unit)}</div></div>
                <div><div className="text-[11px] text-forest/50">{t("Deliver by")}</div><div className="font-semibold">{fmtDate(o.required_date)}</div></div>
              </div>
              <div className="text-xs text-forest/60 mt-3 flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{o.delivery_location} · {t("required grade")} {o.required_grade} · {t("your grade")} {o.quality_grade}</div>
              {o.message && <p className="text-sm italic text-forest/70 mt-3">“{o.message}”</p>}
              {o.response_note && <p className="text-sm text-forest/60 mt-2">{t("Response")}: {o.response_note}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {farmer && o.status === "pending" && <><button className="btn-green btn-sm" onClick={() => accept(o)}><Check className="h-4 w-4" />{t("Accept")}</button><button className="btn-outline btn-sm" onClick={() => setRejecting(o)}><X className="h-4 w-4" />{t("Reject")}</button></>}
                {user!.role === "factory" && o.status === "pending" && <button className="btn-outline btn-sm text-red-700" onClick={() => withdraw(o)}>{t("Withdraw")}</button>}
                {o.order_id && <Link to={`/app/orders/${o.order_id}`} className="btn-gold btn-sm">{t("View order")} #{o.order_id}</Link>}
                {user!.role === "factory" && <Link to={`/app/requests/${o.request_id}`} className="btn-ghost btn-sm">{t("View request")}</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title={t("Decline offer")} footer={<><button className="btn-outline" onClick={() => setRejecting(null)}>{t("Cancel")}</button><button className="btn-danger" onClick={reject}>{t("Decline offer")}</button></>}>
        <Field label={t("Reason (shared with the factory)")}><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. Price too low, quantity already committed…")} /></Field>
      </Modal>
    </>
  );
}

export function Opportunities() {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { data, error, loading, reload } = useAsync(() => get("/opportunities"), []);
  return (
    <>
      <PageHeader title={t("Matched opportunities")} subtitle={t("Open factory requests the AI matched to your crops, ranked by fit. Factories send offers to the best matches.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Opportunities") }]} />
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Target} title={t("No matching requests right now")} body={t("List more crops or update quantities and prices to match more factory requests.")} action={<Link to="/app/crops" className="btn-gold">{t("Manage crops")}</Link>} /></div> : (
        <div className="space-y-4">
          {data.items.map((o: any) => (
            <div key={`${o.id}-${o.crop_id}`} className="card p-5 flex flex-col md:flex-row gap-5">
              <ScoreRing score={o.score} size={72} />
              <div className="flex-1">
                <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold text-forest">{o.company_name} {t("needs")} {fmtNum(o.quantity)} {o.unit} {o.crop_name}</h3><div className="text-xs text-forest/55">{t("Grade")} {o.quality_grade}+ · {t("max")} {fmtMoney(o.max_price)}/{o.unit} · {t("by")} {fmtDate(o.required_date)} · {o.delivery_location}</div></div>{o.offer_status ? <StatusBadge status={o.offer_status} /> : <Badge tone="gold">{t("Awaiting offer")}</Badge>}</div>
                <div className="text-xs text-forest/60 mt-2">{t("Matched with your listing")}: <Link to={`/app/crops/${o.crop_id}`} className="font-semibold text-forest-agri">{o.my_crop} ({fmtNum(o.my_qty)} {o.my_unit})</Link></div>
                <ul className="mt-3 grid sm:grid-cols-2 gap-1">{o.reasons.map((x: any, i: number) => <li key={i} className="flex gap-1.5 text-xs text-forest/70">{x.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-forest-agri shrink-0 mt-0.5" /> : <XCircle className="h-3.5 w-3.5 text-gold-bronze shrink-0 mt-0.5" />}{x.text}</li>)}</ul>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
