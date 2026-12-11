import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, BookmarkPlus, BrainCircuit, Database, Download, FileText, Lightbulb, Send, Sparkles, Trash2 } from "lucide-react";
import { del, get, post } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, Card, CHART_COLORS, downloadBlob, Empty, Modal, PageHeader, Spinner, useAsync, useToast } from "../../components/ui";
import { axis, grid, tip } from "./Dashboard";

const EXAMPLES = [
  "What is the total agricultural production?", "Which crop has the highest sales?", "What is the average tomato price?", "Which farmers have the highest production?",
  "Show me monthly sales trends", "Find missing values in this dataset", "Compare production between different regions", "Which factories have the highest demand?",
  "Identify unusual values", "Generate a report about this dataset",
];

function toMarkdown(q: string, r: any) {
  const lines = [`# AgriMind AI Analyst Report`, ``, `**Question:** ${q}`, `**Dataset:** ${r.dataset?.name} (#${r.dataset?.id}, ${r.rowsAnalyzed} rows analysed)`, `**Engine:** ${r.engine}`, `**Generated:** ${new Date().toLocaleString()}`, ``, `## Findings`, r.answer, ``];
  if (r.explanation) lines.push(`## Explanation`, r.explanation, ``);
  if (r.table) { lines.push(`## Data`, `| ${r.table.columns.join(" | ")} |`, `| ${r.table.columns.map(() => "---").join(" | ")} |`, ...r.table.rows.slice(0, 50).map((row: any[]) => `| ${row.map((v) => v ?? "").join(" | ")} |`), ``); }
  if (r.recommendations?.length) lines.push(`## Recommendations`, ...r.recommendations.map((x: string) => `- ${x}`), ``);
  lines.push(`## Method`, "```json", JSON.stringify(r.plan, null, 2), "```", ``, `_All figures computed directly from the stored dataset by a read-only analytical engine._`);
  return lines.join("\n");
}

function Answer({ q, r, onSave }: { q: string; r: any; onSave: () => void }) {
  const { t, fmtNum } = useI18n();
  const [showPlan, setShowPlan] = useState(false);
  const c = r.chart;
  return (
    <div className="card p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone="dark"><BrainCircuit className="h-3 w-3" />{r.engine}</Badge>
        {r.dataset && <Link to={`/app/data/${r.dataset.id}`}><Badge tone="green"><Database className="h-3 w-3" />{r.dataset.name}</Badge></Link>}
        {r.dataset && <span className="text-forest/50">{fmtNum(r.rowsAnalyzed)} {t("rows analysed")} · {t(r.dataset.selection)}</span>}
      </div>
      {r.insufficient && <div className="flex gap-2 rounded-xl bg-gold/15 text-gold-bronze px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />{t("The data is insufficient to fully answer this question.")}</div>}
      <p className="text-forest whitespace-pre-line leading-relaxed">{r.answer}</p>
      {r.explanation && <div className="rounded-xl bg-cream p-3 text-sm text-forest/80"><span className="font-semibold text-forest-agri">{t("In plain language")}: </span>{r.explanation}</div>}
      {r.llmError && <p className="text-[11px] text-forest/45">{t("LLM unavailable for this question — answered by the rule-based engine.")}</p>}
      {c?.data?.length > 0 && (
        <div className="rounded-xl border border-cream-200 p-3">
          <ResponsiveContainer width="100%" height={260}>
            {c.type === "line" ? <LineChart data={c.data}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Line dataKey="value" name={c.yLabel} stroke="#2D6A4F" strokeWidth={2} dot={false} /></LineChart>
              : c.type === "pie" ? <PieChart><Pie data={c.data} dataKey="value" nameKey="key" outerRadius={95} innerRadius={50}>{c.data.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart>
              : <BarChart data={c.data}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="value" name={c.yLabel} radius={[6, 6, 0, 0]}>{c.data.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Bar></BarChart>}
          </ResponsiveContainer>
        </div>
      )}
      {r.stats && <div className="flex flex-wrap gap-2">{Object.entries(r.stats).map(([k, v]: any) => <span key={k} className="rounded-lg bg-cream-100 px-2.5 py-1 text-xs"><span className="text-forest/55">{t(k)}:</span> <b>{typeof v === "number" ? fmtNum(v, 2) : v ?? "—"}</b></span>)}</div>}
      {r.table && <div className="table-wrap max-h-72"><table className="tbl"><thead className="sticky top-0"><tr>{r.table.columns.map((h: string) => <th key={h}>{h}</th>)}</tr></thead><tbody>{r.table.rows.slice(0, 50).map((row: any[], i: number) => <tr key={i}>{row.map((v, j) => <td key={j} className="whitespace-nowrap text-xs">{v ?? "—"}</td>)}</tr>)}</tbody></table></div>}
      {r.recommendations?.length > 0 && <div><div className="text-xs font-semibold uppercase tracking-wide text-forest/60 mb-2 flex items-center gap-1"><Lightbulb className="h-3.5 w-3.5 text-gold" />{t("Evidence-based recommendations")}</div><ul className="space-y-1">{r.recommendations.map((x: string, i: number) => <li key={i} className="text-sm text-forest/80 flex gap-2"><span className="text-gold">•</span>{x}</li>)}</ul></div>}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-cream-200">
        <button className="btn-outline btn-sm" onClick={() => setShowPlan(!showPlan)}>{t("How this was computed")}</button>
        <button className="btn-outline btn-sm" onClick={() => downloadBlob(toMarkdown(q, r), `agrimind-report-${Date.now()}.md`, "text/markdown")}><Download className="h-3.5 w-3.5" />{t("Export report")}</button>
        {r.table && <button className="btn-outline btn-sm" onClick={() => downloadBlob([r.table.columns.join(","), ...r.table.rows.map((row: any[]) => row.map((v) => (v == null ? "" : `"${String(v).replace(/"/g, '""')}"`)).join(","))].join("\n"), `agrimind-result-${Date.now()}.csv`, "text/csv")}><Download className="h-3.5 w-3.5" />CSV</button>}
        <button className="btn-outline btn-sm" onClick={onSave}><BookmarkPlus className="h-3.5 w-3.5" />{t("Save report")}</button>
      </div>
      {showPlan && <pre className="text-[11px] bg-forest-dark text-gold-light rounded-xl p-3 overflow-x-auto" dir="ltr">{JSON.stringify(r.plan, null, 2)}</pre>}
    </div>
  );
}

export default function Analyst() {
  const { t } = useI18n();
  const toast = useToast();
  const [sp] = useSearchParams();
  const datasets = useAsync(() => get("/datasets"), []);
  const reports = useAsync(() => get("/reports"), []);
  const [dsId, setDsId] = useState<string>(sp.get("dataset") ?? "");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<{ q: string; r?: any; err?: string }[]>([]);
  const [viewing, setViewing] = useState<any>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, busy]);
  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setQ(""); setBusy(true); setMsgs((m) => [...m, { q: question }]);
    try { const r = await post("/analyst/ask", { question, dataset_id: dsId ? Number(dsId) : undefined }); setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, r } : x))); }
    catch (e: any) { setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, err: e.message } : x))); } finally { setBusy(false); }
  };
  const save = async (question: string, r: any) => {
    try { await post("/reports", { title: question.slice(0, 180), question, dataset_id: r.dataset?.id, content: r, engine: r.engine }); toast("success", t("Report saved")); reports.reload(); } catch (e: any) { toast("error", e.message); }
  };
  const openReport = async (id: number) => setViewing((await get(`/reports/${id}`)).report);
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3"><Sparkles className="h-7 w-7 text-gold" />{t("AgriMind AI Analyst")}</span>} subtitle={t("Ask questions about your datasets in plain language. Every number is computed from your stored data by a safe, read-only analytical engine — nothing is invented.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("AI Analyst") }]} />
      <div className="grid xl:grid-cols-[1fr_300px] gap-6">
        <div className="flex flex-col min-h-[60vh]">
          <div className="card p-3 mb-4 flex flex-wrap items-center gap-2">
            <Database className="h-4 w-4 text-forest-agri" />
            <select className="input !w-auto flex-1" value={dsId} onChange={(e) => setDsId(e.target.value)}>
              <option value="">{t("Auto-select the most relevant dataset")}</option>
              {datasets.data?.items.map((d: any) => <option key={d.id} value={d.id}>{d.name} ({d.row_count} {t("rows")})</option>)}
            </select>
          </div>
          <div className="flex-1 space-y-5">
            {!msgs.length && (
              <div className="card p-6">
                <div className="flex items-center gap-3"><div className="h-12 w-12 rounded-2xl bg-forest text-gold-light grid place-items-center"><BrainCircuit className="h-6 w-6" /></div><div><h3 className="font-semibold text-forest">{t("What would you like to know?")}</h3><p className="text-sm text-forest/60">{t("Try one of these questions:")}</p></div></div>
                <div className="flex flex-wrap gap-2 mt-5">{EXAMPLES.map((e) => <button key={e} className="rounded-full border border-cream-200 bg-cream px-3 py-1.5 text-sm hover:border-gold hover:bg-gold/10" onClick={() => ask(e)}>{t(e)}</button>)}</div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className="space-y-3">
                <div className="flex justify-end"><div className="rounded-2xl rounded-ee-sm bg-forest text-cream px-4 py-2.5 max-w-[80%] text-sm">{m.q}</div></div>
                {m.r ? <Answer q={m.q} r={m.r} onSave={() => save(m.q, m.r)} /> : m.err ? <div className="card p-4 text-sm text-red-700">{m.err}</div> : <div className="card p-4 flex items-center gap-3 text-sm text-forest/60"><Spinner />{t("Analysing the dataset…")}</div>}
              </div>
            ))}
            <div ref={end} />
          </div>
          <form className="sticky bottom-4 mt-6 card p-2 flex gap-2 shadow-lg" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
            <input className="input !border-0 !ring-0" placeholder={t("Ask about totals, trends, top crops, missing values…")} value={q} onChange={(e) => setQ(e.target.value)} maxLength={600} />
            <button className="btn-gold" disabled={busy || q.trim().length < 3}><Send className="h-4 w-4 rtl:rotate-180" />{t("Ask")}</button>
          </form>
        </div>
        <div className="space-y-6">
          <Card title={t("Saved reports")}>
            {!reports.data?.items.length ? <p className="text-sm text-forest/50">{t("Save an answer to keep it here.")}</p> : <ul className="space-y-2">{reports.data.items.map((r: any) => <li key={r.id} className="flex items-start gap-2 group"><FileText className="h-4 w-4 text-gold-bronze mt-0.5 shrink-0" /><button className="text-sm text-start flex-1 hover:text-forest-agri line-clamp-2" onClick={() => openReport(r.id)}>{r.title}</button><button className="opacity-0 group-hover:opacity-100" onClick={async () => { await del(`/reports/${r.id}`); reports.reload(); }} aria-label={t("Delete")}><Trash2 className="h-3.5 w-3.5 text-forest/40" /></button></li>)}</ul>}
          </Card>
          <Card title={t("How it works")}>
            <ol className="text-xs text-forest/70 space-y-2 list-decimal ps-4">
              <li>{t("Your question is parsed into a structured analysis plan (intent, columns, filters).")}</li>
              <li>{t("The plan is validated against the dataset's real columns — unknown columns are rejected.")}</li>
              <li>{t("A read-only engine computes the result directly from stored rows. No generated SQL or code is executed.")}</li>
              <li>{t("Findings, charts and recommendations are produced only from those computed numbers.")}</li>
            </ol>
            <p className="text-[11px] text-forest/45 mt-3">{t("When the server has an LLM API key, Claude helps interpret questions and phrase explanations; otherwise the rule-based engine answers on its own.")}</p>
          </Card>
        </div>
      </div>
      <Modal open={!!viewing} onClose={() => setViewing(null)} wide title={viewing?.title ?? ""}>{viewing && <Answer q={viewing.question} r={viewing.content} onSave={() => {}} />}</Modal>
    </>
  );
}
export { Empty };
