import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BrainCircuit, CheckCircle2, Download, Mail, Megaphone, RotateCcw, Save, Search, ShieldOff, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import { del, EMBEDDED, get, post, put } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, Card, DemoBadge, Empty, ErrorBox, Field, Kpi, Loading, PageHeader, Pagination, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";
import { ROLE_LABEL } from "../../components/AppLayout";
import { axis, grid, tip } from "./Dashboard";

const crumbs = (t: any, l: string) => [{ label: t("Dashboard"), to: "/app" }, { label: t("Administration") }, { label: l }];

export function AdminUsers() {
  const { t, fmtDate } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [sp] = useSearchParams();
  const [q, setQ] = useState({ search: "", role: "", status: "", verified: sp.get("verified") ?? "", page: 1 });
  const { data, error, loading, reload } = useAsync(() => get("/admin/users", { ...q, pageSize: 25 }), [JSON.stringify(q)]);
  const upd = async (u: any, body: any, msg: string) => { try { await put(`/admin/users/${u.id}`, body); toast("success", msg); reload(); } catch (e: any) { toast("error", e.message); } };
  const remove = async (u: any) => {
    if (!(await confirm({ title: t("Delete user?"), body: <>{t("Permanently deletes")} <b>{u.name}</b> ({u.email}) {t("and all their crops, requests, orders and datasets. This cannot be undone.")}</>, danger: true, confirmText: t("Delete") }))) return;
    try { await del(`/admin/users/${u.id}`, { confirm: "true" }); toast("success", t("User deleted")); reload(); } catch (e: any) { toast("error", e.message); }
  };
  return (
    <>
      <PageHeader title={t("User management")} subtitle={t("Verify accounts, suspend access and manage platform members.")} crumbs={crumbs(t, t("Users"))} />
      <div className="card p-3 mb-5 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]"><Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" /><input className="input ps-9" placeholder={t("Search name or email")} value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} /></div>
        <select className="input !w-auto" value={q.role} onChange={(e) => setQ({ ...q, role: e.target.value, page: 1 })}><option value="">{t("All roles")}</option>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
        <select className="input !w-auto" value={q.verified} onChange={(e) => setQ({ ...q, verified: e.target.value, page: 1 })}><option value="">{t("Any verification")}</option><option value="true">{t("Verified")}</option><option value="false">{t("Unverified")}</option></select>
        <select className="input !w-auto" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })}><option value="">{t("Any status")}</option><option value="active">{t("Active")}</option><option value="suspended">{t("Suspended")}</option></select>
      </div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : (
        <div className="card overflow-hidden"><div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>{t("User")}</th><th>{t("Role")}</th><th>{t("Verification")}</th><th>{t("Status")}</th><th>{t("Orders")}</th><th>{t("Joined")}</th><th>{t("Last login")}</th><th>{t("Actions")}</th></tr></thead>
          <tbody>{data.items.map((u: any) => (
            <tr key={u.id}>
              <td><div className="font-semibold">{u.name} {u.is_demo && <DemoBadge />}</div><div className="text-xs text-forest/50">{u.email}</div></td>
              <td>{t(ROLE_LABEL[u.role as keyof typeof ROLE_LABEL])}</td>
              <td>{u.verified ? <Badge tone="green">{t("Verified")}</Badge> : <Badge tone="gold">{t("Pending")}</Badge>}</td>
              <td><StatusBadge status={u.status} /></td><td>{u.orders}</td><td className="text-xs">{fmtDate(u.created_at)}</td><td className="text-xs">{u.last_login_at ? fmtDate(u.last_login_at) : "—"}</td>
              <td className="whitespace-nowrap">
                <button className="btn-ghost btn-sm" title={u.verified ? t("Revoke verification") : t("Verify")} onClick={() => upd(u, { verified: !u.verified }, u.verified ? t("Verification revoked") : t("User verified"))}>{u.verified ? <ShieldOff className="h-4 w-4" /> : <UserCheck className="h-4 w-4 text-forest-agri" />}</button>
                {u.role !== "admin" && <button className="btn-ghost btn-sm" title={u.status === "active" ? t("Suspend") : t("Reactivate")} onClick={() => upd(u, { status: u.status === "active" ? "suspended" : "active" }, t("Status updated"))}>{u.status === "active" ? <ShieldOff className="h-4 w-4 text-gold-bronze" /> : <ShieldCheck className="h-4 w-4 text-forest-agri" />}</button>}
                {u.role !== "admin" && <button className="btn-ghost btn-sm text-red-700" title={t("Delete")} onClick={() => remove(u)}><Trash2 className="h-4 w-4" /></button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div><div className="px-4 pb-3"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} /></div></div>
      )}
    </>
  );
}

export function AdminLogs() {
  const { t } = useI18n();
  const [q, setQ] = useState({ action: "", page: 1 });
  const { data, error, loading, reload } = useAsync(() => get("/admin/logs", { ...q, pageSize: 50 }), [JSON.stringify(q)]);
  return (
    <>
      <PageHeader title={t("Activity logs")} subtitle={t("Audit trail of authentication, data and transaction events.")} crumbs={crumbs(t, t("Activity Logs"))} />
      <div className="card p-3 mb-5"><input className="input" placeholder={t("Filter by action (e.g. auth, offer, dataset)")} value={q.action} onChange={(e) => setQ({ action: e.target.value, page: 1 })} /></div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : (
        <div className="card overflow-hidden"><div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>{t("Time")}</th><th>{t("User")}</th><th>{t("Action")}</th><th>{t("Entity")}</th><th>{t("Details")}</th><th>IP</th></tr></thead>
          <tbody>{data.items.map((a: any) => <tr key={a.id}><td className="text-xs whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</td><td className="text-sm">{a.user_name ?? "—"} {a.role && <span className="text-[10px] text-forest/40">({a.role})</span>}</td><td className="font-mono text-xs">{a.action}</td><td className="text-xs">{a.entity ? `${a.entity} #${a.entity_id ?? ""}` : "—"}</td><td className="text-[11px] text-forest/55 max-w-xs truncate" title={JSON.stringify(a.details)}>{a.details ? JSON.stringify(a.details) : ""}</td><td className="text-[11px] text-forest/45">{a.ip}</td></tr>)}</tbody>
        </table></div><div className="px-4 pb-3"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} /></div></div>
      )}
    </>
  );
}

export function AdminSettings() {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, reload } = useAsync(() => get("/admin/settings"), []);
  const [s, setS] = useState<any>(null);
  const [ann, setAnn] = useState({ title: "", body: "", role: "" });
  if (loading || !data) return <Loading />;
  const cur = s ?? data.settings;
  const save = async () => { try { await put("/admin/settings", { platform_fee_rate: Number(cur.platform_fee_rate), maintenance_note: cur.maintenance_note, registrations_open: !!cur.registrations_open }); toast("success", t("Settings saved")); reload(); } catch (e: any) { toast("error", e.message); } };
  const announce = async () => { try { const r = await post("/admin/announce", { ...ann, role: ann.role || undefined }); toast("success", t("Announcement sent to {n} users", { n: r.recipients })); setAnn({ title: "", body: "", role: "" }); } catch (e: any) { toast("error", e.message); } };
  const resetDemo = async () => {
    if (!(await confirm({ title: t("Reset the in-browser demo database?"), body: t("All data stored in this browser (including anything you created) is deleted and fresh demo data is loaded. This cannot be undone."), danger: true, confirmText: t("Reset") }))) return;
    const m = await import("../../embedded"); localStorage.removeItem("agrimind.token"); await m.resetEmbeddedDatabase(); location.reload();
  };
  return (
    <>
      <PageHeader title={t("System settings")} crumbs={crumbs(t, t("Settings"))} />
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Platform configuration")}>
          <div className="space-y-4">
            <Field label={t("Platform fee rate")} hint={t("Fraction of order value recorded as platform revenue (0–0.2)")}><input className="input" type="number" step="0.005" min="0" max="0.2" value={cur.platform_fee_rate} onChange={(e) => setS({ ...cur, platform_fee_rate: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-forest-agri h-4 w-4" checked={!!cur.registrations_open} onChange={(e) => setS({ ...cur, registrations_open: e.target.checked })} />{t("Allow new registrations")}</label>
            <Field label={t("Maintenance note")}><input className="input" value={cur.maintenance_note} onChange={(e) => setS({ ...cur, maintenance_note: e.target.value })} /></Field>
            <button className="btn-green" onClick={save}><Save className="h-4 w-4" />{t("Save settings")}</button>
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Megaphone className="h-4 w-4" />{t("Platform announcement")}</span>} subtitle={t("Sends an in-app notification to users")}>
          <div className="space-y-3">
            <Field label={t("Title")}><input className="input" value={ann.title} onChange={(e) => setAnn({ ...ann, title: e.target.value })} /></Field>
            <Field label={t("Message")}><textarea className="input" value={ann.body} onChange={(e) => setAnn({ ...ann, body: e.target.value })} /></Field>
            <Field label={t("Audience")}><select className="input" value={ann.role} onChange={(e) => setAnn({ ...ann, role: e.target.value })}><option value="">{t("All users")}</option>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></Field>
            <button className="btn-gold" disabled={!ann.title} onClick={announce}><Megaphone className="h-4 w-4" />{t("Send announcement")}</button>
          </div>
        </Card>
        <Card title={t("Environment")}>
          <dl className="text-sm space-y-2">
            <div className="flex justify-between"><dt className="text-forest/60">{t("Runtime mode")}</dt><dd>{data.mode === "embedded" ? t("In-browser demo") : t("Node.js API server")}</dd></div>
            <div className="flex justify-between"><dt className="text-forest/60">{t("Database")}</dt><dd>{data.dbKind === "pglite" ? "PostgreSQL (PGlite)" : "PostgreSQL"}</dd></div>
            <div className="flex justify-between"><dt className="text-forest/60">{t("LLM for AI Analyst")}</dt><dd>{data.llmConfigured ? <Badge tone="green">{t("Configured")}</Badge> : <Badge tone="gold">{t("Not configured — rule-based fallback")}</Badge>}</dd></div>
          </dl>
          {EMBEDDED && <button className="btn-outline text-red-700 mt-4" onClick={resetDemo}><RotateCcw className="h-4 w-4" />{t("Reset demo database")}</button>}
        </Card>
      </div>
    </>
  );
}

export function AdminAI() {
  const { t, fmtNum } = useI18n();
  const { data, error, loading, reload } = useAsync(() => get("/admin/ai"), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const m = data.matching;
  return (
    <>
      <PageHeader title={t("AI system monitoring")} subtitle={t("Health and usage of the matching engine, AI analyst and forecasting.")} crumbs={crumbs(t, t("AI Monitoring"))} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <Kpi icon={BrainCircuit} tone="dark" label={t("Match results stored")} value={fmtNum(m.results)} hint={`${fmtNum(m.requests)} ${t("requests")} · ${t("avg")} ${fmtNum(m.avg_score, 1)}%`} />
        <Kpi icon={CheckCircle2} label={t("Offer acceptance")} value={m.offers ? `${fmtNum((m.accepted / m.offers) * 100, 0)}%` : "—"} hint={`${t("accepted avg score")} ${fmtNum(m.accepted_avg_score, 0)}% · ${t("rejected")} ${fmtNum(m.rejected_avg_score, 0)}%`} tone="gold" />
        <Kpi icon={BrainCircuit} label={t("AI Analyst questions")} value={fmtNum(data.usage.analyst_questions)} />
        <Kpi icon={BrainCircuit} label={t("Forecasts run")} value={fmtNum(data.usage.predictions)} hint={`${fmtNum(data.usage.matching_runs)} ${t("manual matching runs")}`} tone="bronze" />
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Match score distribution")}><ResponsiveContainer width="100%" height={240}><BarChart data={m.distribution.map((d: any) => ({ name: `${d.bucket}–${d.bucket + 9}`, n: d.n }))}>{grid}<XAxis dataKey="name" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="n" fill="#2D6A4F" radius={[6, 6, 0, 0]} name={t("Matches")} /></BarChart></ResponsiveContainer></Card>
        <Card title={t("AI Analyst engine")}>
          <div className="mb-3">{data.llm.configured ? <Badge tone="green">{data.llm.name}</Badge> : <Badge tone="gold">{t(data.llm.name)}</Badge>}</div>
          <div className="text-xs font-semibold text-forest/60 mb-2">{t("Question intents")}</div>
          {data.intents.length ? <div className="flex flex-wrap gap-2">{data.intents.map((i: any) => <Badge key={i.intent}>{i.intent}: {i.n}</Badge>)}</div> : <p className="text-sm text-forest/50">{t("No questions yet.")}</p>}
          <div className="text-xs font-semibold text-forest/60 mt-4 mb-2">{t("Recent questions")}</div>
          <ul className="text-sm space-y-1.5 max-h-48 overflow-auto">{data.recent.map((r: any, i: number) => <li key={i} className="flex justify-between gap-2"><span className="truncate">“{r.details?.question}” <span className="text-forest/40">— {r.name}</span></span>{r.details?.llmError && <Badge tone="red">{t("LLM error")}</Badge>}</li>)}</ul>
        </Card>
        <Card title={t("Latest generated insights")} className="lg:col-span-2">
          {!data.insights.length ? <Empty title={t("No insights generated yet")} body={t("Open AI Predictions → Agricultural insights to generate them.")} /> : <ul className="divide-y divide-cream-200">{data.insights.map((i: any) => <li key={i.id} className="py-2.5 text-sm"><Badge tone={i.severity === "high" ? "red" : i.severity === "medium" ? "gold" : "cream"}>{i.kind}</Badge> <b>{i.title}</b> — <span className="text-forest/65">{i.body}</span></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}

export function AdminMessages() {
  const { t } = useI18n();
  const { data, loading, reload } = useAsync(() => get("/admin/messages"), []);
  return (
    <>
      <PageHeader title={t("Contact messages")} crumbs={crumbs(t, t("Messages"))} />
      {loading && !data ? <Loading /> : !data.items.length ? <div className="card"><Empty icon={Mail} title={t("No messages")} /></div> : (
        <div className="space-y-3">{data.items.map((m: any) => (
          <div key={m.id} className={`card p-5 ${m.handled ? "opacity-60" : ""}`}><div className="flex justify-between gap-3"><div><div className="font-semibold">{m.subject ?? t("(no subject)")}</div><div className="text-xs text-forest/55">{m.name} · {m.email} · {new Date(m.created_at).toLocaleString()}</div></div>{m.handled ? <Badge tone="green">{t("Handled")}</Badge> : <button className="btn-outline btn-sm" onClick={async () => { await post(`/admin/messages/${m.id}/handled`); reload(); }}>{t("Mark handled")}</button>}</div><p className="text-sm text-forest/75 mt-3 whitespace-pre-line">{m.message}</p></div>
        ))}</div>
      )}
    </>
  );
}

export function AdminReports() {
  const { t, fmtMoney, fmtNum } = useI18n();
  const { data, loading } = useAsync(() => get("/admin/report"), []);
  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.monthly), "Monthly");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.orders), "Orders");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.users), "Users");
    XLSX.writeFile(wb, `agrimind-platform-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  if (loading || !data) return <Loading />;
  return (
    <>
      <PageHeader title={t("Platform reports")} subtitle={t("Transactions, revenue and membership — exportable to Excel.")} crumbs={crumbs(t, t("Reports"))} actions={<button className="btn-gold" onClick={exportXlsx}><Download className="h-4 w-4" />{t("Download Excel report")}</button>} />
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t("Monthly GMV & fees")} pad={false}><table className="tbl"><thead><tr><th>{t("Month")}</th><th>{t("Orders")}</th><th>GMV</th><th>{t("Fees")}</th></tr></thead><tbody>{data.monthly.map((m: any) => <tr key={m.month}><td>{m.month}</td><td>{m.orders}</td><td>{fmtMoney(m.gmv)}</td><td>{fmtMoney(m.fees)}</td></tr>)}</tbody></table></Card>
        <Card title={t("Membership")} pad={false}><table className="tbl"><thead><tr><th>{t("Role")}</th><th>{t("Total")}</th><th>{t("Verified")}</th></tr></thead><tbody>{data.users.map((u: any) => <tr key={u.role}><td>{t(ROLE_LABEL[u.role as keyof typeof ROLE_LABEL])}</td><td>{u.total}</td><td>{u.verified}</td></tr>)}</tbody></table></Card>
        <Card title={`${t("All orders")} (${fmtNum(data.orders.length)})`} className="lg:col-span-2" pad={false}><div className="overflow-x-auto max-h-96"><table className="tbl"><thead className="sticky top-0"><tr><th>#</th><th>{t("Date")}</th><th>{t("Crop")}</th><th>{t("Farmer")}</th><th>{t("Factory")}</th><th>{t("Supplier")}</th><th>{t("Total")}</th><th>{t("Fee")}</th><th>{t("Status")}</th></tr></thead><tbody>{data.orders.map((o: any) => <tr key={o.id}><td>{o.id}</td><td className="text-xs">{new Date(o.created_at).toLocaleDateString()}</td><td>{o.crop_name}</td><td>{o.farmer}</td><td>{o.factory}</td><td>{o.supplier ?? "—"}</td><td>{fmtMoney(o.total_amount)}</td><td>{fmtMoney(o.platform_fee)}</td><td><StatusBadge status={o.status} /></td></tr>)}</tbody></table></div></Card>
      </div>
    </>
  );
}
