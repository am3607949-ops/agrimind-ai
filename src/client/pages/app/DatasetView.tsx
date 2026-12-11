import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { Area, AreaChart, Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { AlertTriangle, ArrowDown, ArrowUp, BarChart3, Columns3, Copy, Download, Eraser, FileSpreadsheet, Pencil, Play, Plus, Save, ShieldCheck, Sparkles, Table2, Trash2, X } from "lucide-react";
import { del, get, post, put } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, Card, CHART_COLORS, DemoBadge, downloadBlob, Empty, ErrorBox, Field, Kpi, Loading, Modal, PageHeader, Pagination, StatusBadge, Tabs, useAsync, useConfirm, useToast } from "../../components/ui";
import { axis, grid, tip } from "./Dashboard";

const isMissing = (v: any) => v === null || v === undefined || (typeof v === "string" && (v.trim() === "" || /^(na|n\/a|null|nan|none|-)$/i.test(v.trim())));
const invalidFor = (v: any, type: string) => {
  if (isMissing(v)) return false;
  if (type === "number") return typeof v !== "number";
  if (type === "date") return !/^\d{4}-\d{2}-\d{2}$/.test(String(v));
  if (type === "boolean") return typeof v !== "boolean";
  return false;
};

export async function exportDataset(id: number, kind: "csv" | "xlsx") {
  const d = await get(`/datasets/${id}/export`);
  const ws = XLSX.utils.json_to_sheet(d.rows, { header: d.columns.map((c: any) => c.name) });
  const base = d.name.replace(/[^\w\- ]+/g, "").trim() || "dataset";
  if (kind === "csv") downloadBlob(XLSX.utils.sheet_to_csv(ws), `${base}.csv`, "text/csv;charset=utf-8");
  else { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Data"); XLSX.writeFile(wb, `${base}.xlsx`); }
}

export default function DatasetView() {
  const { id } = useParams();
  const { t, fmtNum, fmtDate } = useI18n();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState("data");
  const meta = useAsync(() => get(`/datasets/${id}`), [id]);
  const [editMeta, setEditMeta] = useState(false);
  if (meta.loading && !meta.data) return <Loading />;
  if (meta.error) return <ErrorBox error={meta.error} retry={meta.reload} />;
  const ds = meta.data.dataset;
  const columns = meta.data.columns;
  const remove = async () => {
    if (!(await confirm({ title: t("Delete dataset?"), body: <>{t("This permanently deletes")} <b>{ds.name}</b>. {t("This cannot be undone.")}</>, danger: true, confirmText: t("Delete") }))) return;
    await del(`/datasets/${ds.id}`, { confirm: "true" }); toast("success", t("Dataset deleted")); nav("/app/data");
  };
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3">{ds.name}{ds.is_demo && <DemoBadge />}</span>} subtitle={ds.description}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Data Center"), to: "/app/data" }, { label: ds.name }]}
        actions={<>
          <Link to={`/app/analyst?dataset=${ds.id}`} className="btn-gold"><Sparkles className="h-4 w-4" />{t("Ask AI Analyst")}</Link>
          <button className="btn-outline" onClick={() => exportDataset(ds.id, "csv")}><Download className="h-4 w-4" />CSV</button>
          <button className="btn-outline" onClick={() => exportDataset(ds.id, "xlsx")}><FileSpreadsheet className="h-4 w-4" />Excel</button>
          {ds.can_edit && <><button className="btn-outline" onClick={() => setEditMeta(true)} aria-label={t("Edit")}><Pencil className="h-4 w-4" /></button><button className="btn-outline text-red-700" onClick={remove} aria-label={t("Delete")}><Trash2 className="h-4 w-4" /></button></>}
        </>} />
      <div className="flex flex-wrap gap-2 mb-5 text-xs">
        <Badge tone="dark">{fmtNum(ds.row_count)} {t("rows")}</Badge><Badge>{ds.col_count} {t("columns")}</Badge><Badge>{ds.file_type.toUpperCase()}</Badge><StatusBadge status={ds.status} />
        <span className="text-forest/55">{t("Owner")}: {ds.owner_name} · {t("Source")}: {ds.source ?? "—"} · {t("Uploaded")} {fmtDate(ds.created_at)}</span>
        {meta.data.parent && <span className="text-forest/55">· {t("Derived from")} <Link to={`/app/data/${meta.data.parent.id}`} className="text-forest-agri font-semibold">{meta.data.parent.name}</Link></span>}
        {!ds.can_edit && <Badge tone="gold">{t("Read-only — save a cleaned copy to edit")}</Badge>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "data", label: t("Data preview"), icon: Table2 }, { id: "quality", label: t("Data quality"), icon: ShieldCheck }, { id: "clean", label: t("Data cleaning"), icon: Eraser }, { id: "analyze", label: t("Analysis"), icon: BarChart3 }]} />
      {tab === "data" && <DataTab ds={ds} columns={columns} />}
      {tab === "quality" && <QualityTab id={ds.id} />}
      {tab === "clean" && <CleanTab ds={ds} columns={columns} onSaved={(nid) => { meta.reload(); if (nid) nav(`/app/data/${nid}`); }} />}
      {tab === "analyze" && <AnalyzeTab id={ds.id} columns={columns} />}
      {editMeta && <MetaModal ds={ds} onClose={() => setEditMeta(false)} onSaved={meta.reload} />}
    </>
  );
}

function MetaModal({ ds, onClose, onSaved }: { ds: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [f, setF] = useState({ name: ds.name, description: ds.description ?? "", source: ds.source ?? "" });
  const save = async () => { await put(`/datasets/${ds.id}`, f); onSaved(); onClose(); };
  return <Modal open onClose={onClose} title={t("Edit dataset details")} footer={<button className="btn-green" onClick={save}>{t("Save")}</button>}><div className="space-y-3"><Field label={t("Name")}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label={t("Description")}><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label={t("Source")}><input className="input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field></div></Modal>;
}

function DataTab({ ds, columns }: { ds: any; columns: any[] }) {
  const { t, fmtNum } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState<any>({ page: 1, search: "", sort: "", dir: "asc", fcol: "", fop: "eq", fval: "", only: "" });
  const [visible, setVisible] = useState<string[]>(columns.map((c) => c.name));
  const [colPicker, setColPicker] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const { data, error, loading, reload } = useAsync(() => get(`/datasets/${ds.id}/records`, { ...q, pageSize: 100 }), [ds.id, JSON.stringify(q)]);
  const sortBy = (c: string) => setQ({ ...q, sort: c, dir: q.sort === c && q.dir === "asc" ? "desc" : "asc", page: 1 });
  const saveRow = async () => {
    try {
      const { __id, __row, ...data } = editing;
      if (__id) await put(`/datasets/${ds.id}/records/${__id}`, { data }); else await post(`/datasets/${ds.id}/records`, { data });
      toast("success", t("Record saved")); setEditing(null); reload();
    } catch (e: any) { toast("error", e.message); }
  };
  const delRow = async (r: any) => { if (!(await confirm({ title: t("Delete this record?"), danger: true }))) return; await del(`/datasets/${ds.id}/records/${r.__id}`); reload(); };
  const cols = columns.filter((c) => visible.includes(c.name));
  return (
    <Card pad={false}>
      <div className="p-3 flex flex-wrap gap-2 border-b border-cream-200">
        <input className="input !w-56" placeholder={t("Search all columns")} value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} />
        <select className="input !w-auto" value={q.fcol} onChange={(e) => setQ({ ...q, fcol: e.target.value, page: 1 })}><option value="">{t("Filter column…")}</option>{columns.map((c) => <option key={c.name}>{c.name}</option>)}</select>
        {q.fcol && <><select className="input !w-auto" value={q.fop} onChange={(e) => setQ({ ...q, fop: e.target.value, page: 1 })}>{[["eq", "="], ["neq", "≠"], ["gt", ">"], ["lt", "<"], ["gte", "≥"], ["lte", "≤"], ["contains", t("contains")], ["empty", t("is empty")], ["not_empty", t("not empty")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><input className="input !w-40" value={q.fval} onChange={(e) => setQ({ ...q, fval: e.target.value, page: 1 })} placeholder={t("value")} /></>}
        <select className="input !w-auto" value={q.only} onChange={(e) => setQ({ ...q, only: e.target.value, page: 1 })}><option value="">{t("All rows")}</option><option value="missing">{t("Rows with missing values")}</option><option value="invalid">{t("Rows with invalid values")}</option><option value="duplicates">{t("Duplicate rows")}</option></select>
        <div className="relative"><button className="btn-outline" onClick={() => setColPicker(!colPicker)}><Columns3 className="h-4 w-4" />{t("Columns")} ({visible.length})</button>
          {colPicker && <div className="absolute z-20 mt-1 card p-3 w-64 max-h-72 overflow-auto">{columns.map((c) => <label key={c.name} className="flex items-center gap-2 text-sm py-1"><input type="checkbox" className="accent-forest-agri" checked={visible.includes(c.name)} onChange={(e) => setVisible(e.target.checked ? [...visible, c.name] : visible.filter((x) => x !== c.name))} />{c.name}<span className="text-[10px] text-forest/40 ms-auto">{c.data_type}</span></label>)}</div>}
        </div>
        {ds.can_edit && <button className="btn-outline ms-auto" onClick={() => setEditing(Object.fromEntries(columns.map((c) => [c.name, ""])))}><Plus className="h-4 w-4" />{t("Add record")}</button>}
      </div>
      {error && <div className="p-3"><ErrorBox error={error} retry={reload} /></div>}
      {loading && !data ? <Loading /> : (
        <>
          <div className="px-3 py-2 text-xs text-forest/55">{fmtNum(data?.total)} {t("matching rows of")} {fmtNum(data?.totalRows)} · {t("showing 100 per page")} · <span className="text-gold-bronze">∅ {t("missing")}</span> · <span className="text-red-600">{t("red = invalid for column type")}</span></div>
          <div className={`overflow-auto max-h-[65vh] ${loading ? "opacity-60" : ""}`}><table className="tbl">
            <thead className="sticky top-0 z-10"><tr><th>#</th>{cols.map((c) => <th key={c.name}><button className="flex items-center gap-1" onClick={() => sortBy(c.name)}>{c.name}<span className="text-[9px] text-forest/40 normal-case">{c.data_type}</span>{q.sort === c.name && (q.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button></th>)}{ds.can_edit && <th></th>}</tr></thead>
            <tbody>{data?.rows.map((r: any) => (
              <tr key={r.__id}><td className="text-forest/40 text-xs">{r.__row}</td>{cols.map((c) => { const v = r[c.name]; return <td key={c.name} className={`whitespace-nowrap ${invalidFor(v, c.data_type) ? "text-red-600 bg-red-50/60" : ""}`}>{isMissing(v) ? <span className="text-gold-bronze/70 italic">∅</span> : String(v)}</td>; })}
                {ds.can_edit && <td className="whitespace-nowrap"><button className="btn-ghost btn-sm" onClick={() => setEditing(r)} aria-label={t("Edit")}><Pencil className="h-3.5 w-3.5" /></button><button className="btn-ghost btn-sm text-red-700" onClick={() => delRow(r)} aria-label={t("Delete")}><Trash2 className="h-3.5 w-3.5" /></button></td>}</tr>
            ))}</tbody>
          </table></div>
          {data && <div className="px-3 pb-3"><Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} /></div>}
        </>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} wide title={editing?.__id ? t("Edit record") : t("Add record")} footer={<button className="btn-green" onClick={saveRow}><Save className="h-4 w-4" />{t("Save")}</button>}>
        <div className="grid sm:grid-cols-2 gap-3">{editing && columns.map((c) => <Field key={c.name} label={`${c.name} (${c.data_type})`}><input className="input" value={editing[c.name] ?? ""} onChange={(e) => setEditing({ ...editing, [c.name]: e.target.value })} /></Field>)}</div>
      </Modal>
    </Card>
  );
}

function QualityTab({ id }: { id: number }) {
  const { t, fmtNum } = useI18n();
  const { data, error, loading, reload } = useAsync(() => get(`/datasets/${id}/profile`), [id]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const p = data.profile;
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi label={t("Total rows")} value={fmtNum(p.rows)} tone="dark" /><Kpi label={t("Total columns")} value={p.columns} />
        <Kpi label={t("Missing cells")} value={`${fmtNum(p.missingCells)} (${fmtNum(p.missingPct, 1)}%)`} tone="gold" />
        <Kpi label={t("Duplicate rows")} value={fmtNum(p.duplicates)} tone="bronze" /><Kpi label={t("Invalid values")} value={fmtNum(p.invalidCells)} tone="bronze" />
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {p.cols.map((c: any) => (
          <div key={c.name} className="card p-4">
            <div className="flex justify-between items-start"><div className="font-semibold text-forest">{c.name}</div><Badge tone="dark">{c.type}</Badge></div>
            <div className="mt-3 h-2 rounded-full bg-forest-agri/80 overflow-hidden flex"><div className="bg-gold h-2" style={{ width: `${c.missingPct}%` }} /><div className="bg-red-500 h-2" style={{ width: `${p.rows ? (c.invalid / p.rows) * 100 : 0}%` }} /></div>
            <div className="grid grid-cols-3 gap-2 text-xs mt-3"><div><div className="text-forest/50">{t("Missing")}</div><div className="font-semibold">{c.missing} ({fmtNum(c.missingPct, 1)}%)</div></div><div><div className="text-forest/50">{t("Unique")}</div><div className="font-semibold">{fmtNum(c.unique)}</div></div><div><div className="text-forest/50">{t("Invalid")}</div><div className={`font-semibold ${c.invalid ? "text-red-600" : ""}`}>{c.invalid}</div></div></div>
            {c.stats && <div className="grid grid-cols-3 gap-2 text-xs mt-3 pt-3 border-t border-cream-200">{[["Mean", c.stats.mean], ["Median", c.stats.median], ["Std", c.stats.std], ["Min", c.stats.min], ["Max", c.stats.max], ["Sum", c.stats.sum]].map(([k, v]) => <div key={k as string}><div className="text-forest/50">{t(k as string)}</div><div className="font-semibold">{fmtNum(v as number, 2)}</div></div>)}</div>}
            {c.top && <div className="mt-3 pt-3 border-t border-cream-200 space-y-1">{c.top.slice(0, 4).map((x: any) => <div key={x.value} className="flex justify-between text-xs"><span className="truncate">{x.value}</span><span className="text-forest/50">{x.count}</span></div>)}</div>}
            {c.minDate && <div className="mt-3 pt-3 border-t border-cream-200 text-xs text-forest/60">{c.minDate} → {c.maxDate}</div>}
            {(c.missing > 0 || c.invalid > 0) && <div className="mt-3 text-[11px] text-gold-bronze flex gap-1"><AlertTriangle className="h-3.5 w-3.5" />{c.invalid ? t("Contains values that don't match the column type.") : t("Has missing values — consider imputation.")}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

const OPS = [["remove_duplicates", "Remove duplicate rows"], ["trim_whitespace", "Trim whitespace"], ["fill_missing", "Handle missing values"], ["cast", "Change column data type"], ["rename", "Rename column"], ["drop_columns", "Remove columns"], ["filter", "Filter records"], ["replace", "Replace values"], ["normalize", "Normalize numeric column"], ["drop_invalid", "Remove invalid values (validate)"]] as const;

function CleanTab({ ds, columns, onSaved }: { ds: any; columns: any[]; onSaved: (newId?: number) => void }) {
  const { t, fmtNum } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [ops, setOps] = useState<any[]>([]);
  const [adding, setAdding] = useState("remove_duplicates");
  const [prev, setPrev] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState(`${ds.name} (cleaned)`);
  useEffect(() => setPrev(null), [JSON.stringify(ops)]);
  const col0 = columns[0]?.name ?? "";
  const add = () => {
    const defaults: Record<string, any> = { fill_missing: { column: col0, strategy: "median", value: "" }, cast: { column: col0, type: "number" }, rename: { column: col0, to: "" }, drop_columns: { columns: [] }, filter: { column: col0, operator: "not_empty", value: "" }, replace: { column: col0, find: "", replace: "" }, normalize: { column: columns.find((c) => c.data_type === "number")?.name ?? col0, method: "minmax" }, drop_invalid: { column: col0 } };
    setOps([...ops, { op: adding, ...(defaults[adding] ?? {}) }]);
  };
  const upd = (i: number, patch: any) => setOps(ops.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const run = async (mode: "preview" | "save_new" | "overwrite") => {
    if (mode === "overwrite" && !(await confirm({ title: t("Overwrite the original dataset?"), body: t("The original rows will be replaced by the cleaned version. This cannot be undone. Consider 'Save as new dataset' instead."), danger: true, confirmText: t("Overwrite") }))) return;
    setBusy(true);
    try {
      const r = await post(`/datasets/${ds.id}/clean`, { ops, mode, name: newName, confirm: mode === "overwrite" ? true : undefined });
      if (mode === "preview") setPrev(r); else { toast("success", mode === "save_new" ? t("Cleaned dataset saved as a new dataset") : t("Original dataset overwritten")); onSaved(mode === "save_new" ? r.dataset.id : undefined); }
    } catch (e: any) { toast("error", e.message); } finally { setBusy(false); }
  };
  const ColSel = ({ v, on }: { v: string; on: (v: string) => void }) => <select className="input !w-auto !py-1.5" value={v} onChange={(e) => on(e.target.value)}>{columns.map((c) => <option key={c.name}>{c.name}</option>)}</select>;
  return (
    <div className="grid xl:grid-cols-[420px_1fr] gap-6">
      <Card title={t("Cleaning pipeline")} subtitle={t("Steps run in order. The original dataset is never modified unless you confirm an overwrite.")}>
        <div className="flex gap-2"><select className="input" value={adding} onChange={(e) => setAdding(e.target.value)}>{OPS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select><button className="btn-green" onClick={add}><Plus className="h-4 w-4" /></button></div>
        <ol className="mt-4 space-y-3">
          {ops.map((o, i) => (
            <li key={i} className="rounded-xl border border-cream-200 p-3 bg-cream/40">
              <div className="flex justify-between items-center mb-2"><span className="text-xs font-semibold">{i + 1}. {t(OPS.find(([v]) => v === o.op)![1])}</span><button onClick={() => setOps(ops.filter((_, j) => j !== i))} aria-label="Remove step"><X className="h-4 w-4 text-forest/40" /></button></div>
              <div className="flex flex-wrap gap-2 text-sm">
                {o.op === "fill_missing" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><select className="input !w-auto !py-1.5" value={o.strategy} onChange={(e) => upd(i, { strategy: e.target.value })}>{[["mean", "Mean"], ["median", "Median"], ["mode", "Most frequent"], ["value", "Fixed value"], ["drop_rows", "Drop rows"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>{o.strategy === "value" && <input className="input !w-28 !py-1.5" value={o.value} onChange={(e) => upd(i, { value: e.target.value })} />}</>}
                {o.op === "cast" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><select className="input !w-auto !py-1.5" value={o.type} onChange={(e) => upd(i, { type: e.target.value })}>{["number", "string", "date", "boolean"].map((x) => <option key={x}>{x}</option>)}</select></>}
                {o.op === "rename" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><input className="input !w-36 !py-1.5" placeholder={t("new name")} value={o.to} onChange={(e) => upd(i, { to: e.target.value })} /></>}
                {o.op === "drop_columns" && <div className="flex flex-wrap gap-1">{columns.map((c) => <label key={c.name} className={`btn-sm rounded-full border cursor-pointer ${o.columns.includes(c.name) ? "bg-red-50 border-red-200 text-red-700" : "border-cream-200 bg-white"}`}><input type="checkbox" className="hidden" checked={o.columns.includes(c.name)} onChange={(e) => upd(i, { columns: e.target.checked ? [...o.columns, c.name] : o.columns.filter((x: string) => x !== c.name) })} />{c.name}</label>)}</div>}
                {o.op === "filter" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><select className="input !w-auto !py-1.5" value={o.operator} onChange={(e) => upd(i, { operator: e.target.value })}>{[["not_empty", t("not empty")], ["eq", "="], ["neq", "≠"], ["gt", ">"], ["gte", "≥"], ["lt", "<"], ["lte", "≤"], ["contains", t("contains")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{o.operator !== "not_empty" && <input className="input !w-28 !py-1.5" value={o.value} onChange={(e) => upd(i, { value: e.target.value })} />}</>}
                {o.op === "replace" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><input className="input !w-24 !py-1.5" placeholder={t("find")} value={o.find} onChange={(e) => upd(i, { find: e.target.value })} /><input className="input !w-24 !py-1.5" placeholder={t("replace with")} value={o.replace} onChange={(e) => upd(i, { replace: e.target.value })} /></>}
                {o.op === "normalize" && <><ColSel v={o.column} on={(v) => upd(i, { column: v })} /><select className="input !w-auto !py-1.5" value={o.method} onChange={(e) => upd(i, { method: e.target.value })}><option value="minmax">Min–max (0–1)</option><option value="zscore">Z-score</option></select></>}
                {o.op === "drop_invalid" && <ColSel v={o.column} on={(v) => upd(i, { column: v })} />}
              </div>
            </li>
          ))}
        </ol>
        {!ops.length && <p className="text-sm text-forest/50 mt-4">{t("Add steps such as removing duplicates or filling missing values.")}</p>}
        <button className="btn-gold w-full mt-4" disabled={!ops.length || busy} onClick={() => run("preview")}><Play className="h-4 w-4" />{t("Preview result")}</button>
      </Card>
      <div className="space-y-6">
        {!prev ? <Card><Empty icon={Eraser} title={t("Before-and-after preview")} body={t("Build a pipeline and click Preview to compare the original and cleaned data.")} /></Card> : (
          <>
            <Card title={t("Before vs after")}>
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th></th><th>{t("Rows")}</th><th>{t("Columns")}</th><th>{t("Missing cells")}</th><th>{t("Duplicates")}</th><th>{t("Invalid values")}</th></tr></thead><tbody>
                {(["before", "after"] as const).map((k) => <tr key={k}><td className="font-semibold">{t(k === "before" ? "Before" : "After")}</td><td>{fmtNum(prev[k].rows)}</td><td>{prev[k].columns}</td><td>{fmtNum(prev[k].missingCells)}</td><td>{prev[k].duplicates}</td><td>{prev[k].invalidCells}</td></tr>)}
              </tbody></table></div>
              <ul className="mt-3 text-sm space-y-1">{prev.log.map((l: string, i: number) => <li key={i} className="flex gap-2"><span className="text-forest-agri">✓</span>{l}</li>)}</ul>
              <div className="mt-4 flex flex-wrap gap-2 items-end border-t border-cream-200 pt-4">
                <Field label={t("New dataset name")}><input className="input !w-72" value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
                <button className="btn-green" disabled={busy} onClick={() => run("save_new")}><Copy className="h-4 w-4" />{t("Save as new dataset")}</button>
                {ds.can_edit && <button className="btn-outline text-red-700" disabled={busy} onClick={() => run("overwrite")}><AlertTriangle className="h-4 w-4" />{t("Overwrite original")}</button>}
              </div>
            </Card>
            <div className="grid 2xl:grid-cols-2 gap-6">
              {[["Original (first 50 rows)", prev.original], ["Cleaned (first 50 rows)", prev.preview]].map(([l, d]: any) => (
                <Card key={l} title={t(l)} pad={false}><div className="overflow-auto max-h-96"><table className="tbl"><thead className="sticky top-0"><tr>{d.columns.map((c: any) => <th key={c.name}>{c.name}</th>)}</tr></thead><tbody>{d.rows.map((r: any, i: number) => <tr key={i}>{d.columns.map((c: any) => <td key={c.name} className="whitespace-nowrap text-xs">{isMissing(r[c.name]) ? <span className="text-gold-bronze/70 italic">∅</span> : String(r[c.name])}</td>)}</tr>)}</tbody></table></div></Card>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AnalyzeTab({ id, columns }: { id: number; columns: any[] }) {
  const { t, fmtNum } = useI18n();
  const toast = useToast();
  const num = columns.filter((c) => c.data_type === "number"), cat = columns.filter((c) => c.data_type !== "number"), dates = columns.filter((c) => c.data_type === "date");
  const [cfg, setCfg] = useState<any>({ chart: "bar", x: cat[0]?.name ?? columns[0]?.name, y: num[0]?.name ?? "", agg: "sum", bucket: "month", dateColumn: dates[0]?.name ?? "", dateFrom: "", dateTo: "", fcol: "", fop: "eq", fval: "", correlation: true });
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { setRes(await post(`/datasets/${id}/analyze`, { ...cfg, filters: cfg.fcol ? [{ column: cfg.fcol, op: cfg.fop, value: cfg.fval }] : [] })); }
    catch (e: any) { toast("error", e.message); } finally { setBusy(false); }
  };
  useEffect(() => { run(); /* eslint-disable-next-line */ }, []);
  const set = (k: string) => (e: any) => setCfg({ ...cfg, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const yLabel = cfg.agg === "count" ? t("Count") : `${cfg.agg}(${cfg.y})`;
  const chart = () => {
    if (!res?.data?.length) return <Empty title={t("No data for this selection")} />;
    const d = res.data;
    switch (res.chart) {
      case "line": return <ResponsiveContainer width="100%" height={340}><LineChart data={d}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Line dataKey="value" name={yLabel} stroke="#2D6A4F" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>;
      case "area": return <ResponsiveContainer width="100%" height={340}><AreaChart data={d}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Area dataKey="value" name={yLabel} stroke="#2D6A4F" fill="#2D6A4F33" /></AreaChart></ResponsiveContainer>;
      case "pie": return <ResponsiveContainer width="100%" height={340}><PieChart><Pie data={d.slice(0, 12)} dataKey="value" nameKey="key" outerRadius={120} innerRadius={60}>{d.slice(0, 12).map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer>;
      case "scatter": return <ResponsiveContainer width="100%" height={340}><ScatterChart>{grid}<XAxis dataKey="x" type="number" name={cfg.x} {...axis} /><YAxis dataKey="y" type="number" name={cfg.y} {...axis} /><ZAxis range={[30, 30]} /><Tooltip {...tip} /><Scatter data={d} fill="#2D6A4F" fillOpacity={0.6} /></ScatterChart></ResponsiveContainer>;
      case "histogram": return <ResponsiveContainer width="100%" height={340}><BarChart data={d}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="value" name={t("Frequency")} fill="#D6AD60" /></BarChart></ResponsiveContainer>;
      case "kpi": return <div className="grid grid-cols-2 md:grid-cols-3 gap-4">{d.map((k: any) => <Kpi key={k.key} label={`${t(k.key)} · ${cfg.y}`} value={fmtNum(k.value, 2)} tone="dark" />)}</div>;
      default: return <ResponsiveContainer width="100%" height={340}><BarChart data={d}>{grid}<XAxis dataKey="key" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="value" name={yLabel} radius={[6, 6, 0, 0]}>{d.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Bar></BarChart></ResponsiveContainer>;
    }
  };
  const heat = (v: number | null) => v == null ? "#F5F0E3" : v >= 0 ? `rgba(45,106,79,${Math.abs(v)})` : `rgba(166,124,53,${Math.abs(v)})`;
  return (
    <div className="space-y-6">
      <Card title={t("Analysis builder")}>
        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Field label={t("Chart type")}><select className="input" value={cfg.chart} onChange={set("chart")}>{[["bar", "Bar chart"], ["line", "Line chart"], ["area", "Area chart"], ["pie", "Pie chart"], ["scatter", "Scatter plot"], ["histogram", "Histogram"], ["kpi", "KPI cards"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></Field>
          {!["histogram", "kpi"].includes(cfg.chart) && <Field label={t("X-axis")}><select className="input" value={cfg.x} onChange={set("x")}>{(cfg.chart === "scatter" ? num : columns).map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>}
          <Field label={cfg.chart === "histogram" || cfg.chart === "kpi" ? t("Value column") : t("Y-axis")}><select className="input" value={cfg.y} onChange={set("y")}><option value="">—</option>{num.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          {!["scatter", "histogram", "kpi"].includes(cfg.chart) && <Field label={t("Aggregation")}><select className="input" value={cfg.agg} onChange={set("agg")}>{["sum", "avg", "count", "min", "max", "median"].map((a) => <option key={a} value={a}>{t(a)}</option>)}</select></Field>}
          {columns.find((c) => c.name === cfg.x)?.data_type === "date" && !["scatter", "histogram", "kpi"].includes(cfg.chart) && <Field label={t("Date grouping")}><select className="input" value={cfg.bucket} onChange={set("bucket")}><option value="day">{t("Day")}</option><option value="month">{t("Month")}</option><option value="year">{t("Year")}</option></select></Field>}
          <Field label={t("Filter")}><select className="input" value={cfg.fcol} onChange={set("fcol")}><option value="">{t("None")}</option>{columns.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          {cfg.fcol && <Field label={t("Filter value")}><div className="flex gap-1"><select className="input !w-16 !px-1" value={cfg.fop} onChange={set("fop")}>{[["eq", "="], ["neq", "≠"], ["gt", ">"], ["lt", "<"], ["contains", "∋"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><input className="input" value={cfg.fval} onChange={set("fval")} /></div></Field>}
          {dates.length > 0 && <><Field label={t("Date from")}><input type="date" className="input" value={cfg.dateFrom} onChange={set("dateFrom")} /></Field><Field label={t("Date to")}><input type="date" className="input" value={cfg.dateTo} onChange={set("dateTo")} /></Field></>}
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-4"><button className="btn-green" onClick={run} disabled={busy}><Play className="h-4 w-4" />{busy ? t("Running…") : t("Run analysis")}</button><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-forest-agri" checked={cfg.correlation} onChange={set("correlation")} />{t("Correlation analysis")}</label>{res && <span className="text-xs text-forest/55">{t("Rows used")}: {fmtNum(res.rowsUsed)} / {fmtNum(res.totalRows)} {res.note && `· ${res.note}`}</span>}</div>
      </Card>
      <Card title={t("Chart")} subtitle={t("Generated from the stored dataset rows")}>{chart()}</Card>
      {res?.descriptive?.length > 0 && (
        <Card title={t("Descriptive statistics")} pad={false}><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Column")}</th>{["Count", "Sum", "Mean", "Median", "Mode", "Min", "Max", "Std. deviation", "Missing %"].map((h) => <th key={h}>{t(h)}</th>)}</tr></thead><tbody>
          {res.descriptive.map((d: any) => <tr key={d.column}><td className="font-semibold">{d.column}</td><td>{fmtNum(d.count)}</td><td>{fmtNum(d.sum, 2)}</td><td>{fmtNum(d.mean, 2)}</td><td>{fmtNum(d.median, 2)}</td><td>{d.mode == null ? "—" : fmtNum(d.mode, 2)}</td><td>{fmtNum(d.min, 2)}</td><td>{fmtNum(d.max, 2)}</td><td>{fmtNum(d.std, 2)}</td><td>{fmtNum(d.missingPct, 1)}%</td></tr>)}
        </tbody></table></div></Card>
      )}
      {res?.correlation && (
        <Card title={t("Correlation matrix (Pearson r)")} subtitle={t("Green = positive, bronze = negative")} pad={false}><div className="overflow-x-auto p-4"><table className="text-xs"><thead><tr><th></th>{res.correlation.columns.map((c: string) => <th key={c} className="px-2 py-1 font-semibold text-forest/70 whitespace-nowrap">{c}</th>)}</tr></thead><tbody>
          {res.correlation.matrix.map((row: (number | null)[], i: number) => <tr key={i}><th className="px-2 py-1 text-start font-semibold text-forest/70 whitespace-nowrap">{res.correlation.columns[i]}</th>{row.map((v, j) => <td key={j} className="px-3 py-2 text-center font-medium rounded" style={{ background: heat(v), color: v != null && Math.abs(v) > 0.5 ? "white" : "#12372A" }}>{v == null ? "—" : v.toFixed(2)}</td>)}</tr>)}
        </tbody></table></div></Card>
      )}
    </div>
  );
}
