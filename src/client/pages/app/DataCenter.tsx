import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { Database, Download, FileJson, FileSpreadsheet, Keyboard, Plus, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { del, get, post } from "../../api";
import { useI18n } from "../../i18n";
import { Badge, DemoBadge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";

const MAX_FILE = 10 * 1024 * 1024;
const BASE = import.meta.env.BASE_URL;

/** Parse an uploaded file entirely in the browser into row objects. */
export async function parseFile(file: File): Promise<{ rows: any[]; columns: string[]; type: "csv" | "xlsx" | "json" }> {
  if (file.size > MAX_FILE) throw new Error("File is larger than 10 MB");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "json") {
    let data: any;
    try { data = JSON.parse(await file.text()); } catch { throw new Error("Invalid JSON file"); }
    const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.rows) ? data.rows : null;
    if (!rows || !rows.every((r: any) => r && typeof r === "object" && !Array.isArray(r))) throw new Error("JSON must be an array of objects (or { data: [...] })");
    const columns = [...new Set(rows.slice(0, 1000).flatMap((r: any) => Object.keys(r)))] as string[];
    return { rows: rows.map((r: any) => Object.fromEntries(columns.map((c) => [c, typeof r[c] === "object" && r[c] !== null ? JSON.stringify(r[c]) : r[c] ?? null]))), columns, type: "json" };
  }
  if (ext === "csv" || ext === "txt") {
    const wb = XLSX.read(await file.text(), { type: "string", raw: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { defval: null, raw: true });
    const columns = (XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 })[0] ?? []).map(String);
    return { rows, columns, type: "csv" };
  }
  if (ext === "xlsx" || ext === "xls") {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<any>(ws, { defval: null, raw: true }).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString().slice(0, 10) : v])));
    const columns = (XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 })[0] ?? []).map(String);
    return { rows, columns, type: "xlsx" };
  }
  throw new Error("Unsupported file type. Use .xlsx, .csv or .json");
}

function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: (id: number) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [parsed, setParsed] = useState<Awaited<ReturnType<typeof parseFile>> | null>(null);
  const [meta, setMeta] = useState({ name: "", description: "", source: "" });
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const load = async (file?: File) => {
    if (!file) return;
    try { const p = await parseFile(file); if (!p.rows.length) throw new Error("The file has no data rows"); setParsed(p); setMeta((m) => ({ ...m, name: m.name || file.name.replace(/\.[^.]+$/, ""), source: m.source || file.name })); }
    catch (e: any) { toast("error", e.message); }
  };
  const save = async () => {
    setBusy(true);
    try { const r = await post("/datasets", { ...meta, file_type: parsed!.type, rows: parsed!.rows, columns: parsed!.columns }); toast("success", t("Dataset imported: {n} rows", { n: r.dataset.row_count })); onDone(r.dataset.id); }
    catch (e: any) { toast("error", e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide="xl" title={t("Upload dataset")} footer={parsed && <><button className="btn-outline" onClick={() => setParsed(null)}>{t("Choose another file")}</button><button className="btn-green" disabled={busy || !meta.name} onClick={save}><Upload className="h-4 w-4" />{busy ? t("Importing…") : t("Import dataset")}</button></>}>
      {!parsed ? (
        <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-12 cursor-pointer transition ${drag ? "border-gold bg-gold/10" : "border-cream-200 hover:border-gold"}`}>
          <Upload className="h-10 w-10 text-gold-bronze" />
          <div className="font-semibold mt-3">{t("Drop a file here or click to browse")}</div>
          <div className="text-xs text-forest/55 mt-1">Excel (.xlsx) · CSV · JSON — {t("max 10 MB, 50,000 rows")}</div>
          <input type="file" className="hidden" accept=".xlsx,.xls,.csv,.json,.txt" onChange={(e) => load(e.target.files?.[0])} />
          <div className="flex gap-3 mt-6 text-xs" onClick={(e) => e.stopPropagation()}>
            <a className="btn-outline btn-sm" href={`${BASE}samples/agri-sales-demo.csv`} download><Download className="h-3.5 w-3.5" />{t("Sample CSV")}</a>
            <a className="btn-outline btn-sm" href={`${BASE}samples/crop-production-demo.xlsx`} download><Download className="h-3.5 w-3.5" />{t("Sample Excel")}</a>
            <a className="btn-outline btn-sm" href={`${BASE}samples/farm-inputs-demo.json`} download><Download className="h-3.5 w-3.5" />{t("Sample JSON")}</a>
          </div>
        </label>
      ) : (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label={t("Dataset name")}><input className="input" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
            <Field label={t("Source")}><input className="input" value={meta.source} onChange={(e) => setMeta({ ...meta, source: e.target.value })} /></Field>
            <Field label={t("Description")}><input className="input" value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
          </div>
          <div className="flex gap-2 text-xs"><Badge tone="dark">{parsed.type.toUpperCase()}</Badge><Badge>{parsed.rows.length.toLocaleString()} {t("rows")}</Badge><Badge>{parsed.columns.length} {t("columns")}</Badge><span className="text-forest/50">{t("Preview of the first 100 rows — types are detected on import.")}</span></div>
          <div className="table-wrap max-h-[45vh]"><table className="tbl"><thead className="sticky top-0"><tr>{parsed.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{parsed.rows.slice(0, 100).map((r, i) => <tr key={i}>{parsed.columns.map((c) => <td key={c} className="whitespace-nowrap">{r[c] == null || r[c] === "" ? <span className="text-gold-bronze/70 italic">∅</span> : String(r[c])}</td>)}</tr>)}</tbody></table></div>
        </div>
      )}
    </Modal>
  );
}

function ManualModal({ onClose, onDone }: { onClose: () => void; onDone: (id: number) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [name, setName] = useState("");
  const [cols, setCols] = useState<string[]>(["Crop", "Region", "Quantity_Tons", "Price_per_Ton"]);
  const [rows, setRows] = useState<string[][]>([["", "", "", ""]]);
  const save = async () => {
    const clean = cols.map((c) => c.trim()).filter(Boolean);
    if (!clean.length) return toast("error", t("Add at least one column"));
    const data = rows.filter((r) => r.some((v) => v.trim())).map((r) => Object.fromEntries(clean.map((c, i) => [c, r[i] ?? ""])));
    try { const res = await post("/datasets", { name, file_type: "manual", columns: clean, rows: data, source: "Manual entry" }); toast("success", t("Dataset created")); onDone(res.dataset.id); } catch (e: any) { toast("error", e.message); }
  };
  return (
    <Modal open onClose={onClose} wide="xl" title={t("Create dataset manually")} footer={<><button className="btn-outline" onClick={onClose}>{t("Cancel")}</button><button className="btn-green" onClick={save} disabled={!name}>{t("Save dataset")}</button></>}>
      <Field label={t("Dataset name")}><input className="input mb-4" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="table-wrap"><table className="tbl">
        <thead><tr>{cols.map((c, i) => <th key={i} className="!p-1.5"><div className="flex gap-1"><input className="input !py-1 !text-xs font-semibold" value={c} onChange={(e) => setCols(cols.map((x, j) => (j === i ? e.target.value : x)))} /><button onClick={() => { setCols(cols.filter((_, j) => j !== i)); setRows(rows.map((r) => r.filter((_, j) => j !== i))); }} className="text-forest/40 hover:text-red-600" aria-label="Remove column"><Trash2 className="h-3.5 w-3.5" /></button></div></th>)}<th className="!p-1.5"><button className="btn-outline btn-sm" onClick={() => { setCols([...cols, `Column_${cols.length + 1}`]); setRows(rows.map((r) => [...r, ""])); }}><Plus className="h-3.5 w-3.5" /></button></th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((_, j) => <td key={j} className="!p-1"><input className="input !py-1 !text-xs" value={r[j] ?? ""} onChange={(e) => setRows(rows.map((x, k) => (k === i ? x.map((v, m) => (m === j ? e.target.value : v)) : x)))} /></td>)}<td className="!p-1"><button onClick={() => setRows(rows.filter((_, k) => k !== i))} className="text-forest/40 hover:text-red-600" aria-label="Remove row"><Trash2 className="h-3.5 w-3.5" /></button></td></tr>)}</tbody>
      </table></div>
      <button className="btn-outline btn-sm mt-3" onClick={() => setRows([...rows, cols.map(() => "")])}><Plus className="h-3.5 w-3.5" />{t("Add row")}</button>
    </Modal>
  );
}

export default function DataCenter() {
  const { t, fmtNum, fmtDate } = useI18n();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<"upload" | "manual" | null>(null);
  const { data, error, loading, reload } = useAsync(() => get("/datasets", { search }), [search]);
  const icon = (ft: string) => (ft === "json" ? FileJson : ft === "manual" ? Keyboard : FileSpreadsheet);
  const remove = async (d: any) => {
    if (!(await confirm({ title: t("Delete dataset?"), body: <>{t("This permanently deletes")} <b>{d.name}</b> ({fmtNum(d.row_count)} {t("rows")}). {t("This cannot be undone.")}</>, danger: true, confirmText: t("Delete") }))) return;
    try { await del(`/datasets/${d.id}`, { confirm: "true" }); toast("success", t("Dataset deleted")); reload(); } catch (e: any) { toast("error", e.message); }
  };
  return (
    <>
      <PageHeader title={t("Data Intelligence Center")} subtitle={t("Upload, explore, clean, analyse and export agricultural, financial, operational and supply-chain datasets.")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Data Center") }]}
        actions={<><Link to="/app/analyst" className="btn-outline"><Sparkles className="h-4 w-4" />{t("Ask AI Analyst")}</Link><button className="btn-outline" onClick={() => setModal("manual")}><Keyboard className="h-4 w-4" />{t("Manual entry")}</button><button className="btn-gold" onClick={() => setModal("upload")}><Upload className="h-4 w-4" />{t("Upload data")}</button></>} />
      <div className="card p-3 mb-5"><div className="relative"><Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" /><input className="input ps-9" placeholder={t("Search datasets")} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : !data?.items.length ? <div className="card"><Empty icon={Database} title={t("No datasets yet")} body={t("Upload an Excel, CSV or JSON file to get started.")} action={<button className="btn-gold" onClick={() => setModal("upload")}><Upload className="h-4 w-4" />{t("Upload data")}</button>} /></div> : (
        <div className="card overflow-hidden"><div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>{t("Dataset")}</th><th>{t("Source")}</th><th>{t("Rows")}</th><th>{t("Columns")}</th><th>{t("Type")}</th><th>{t("Owner")}</th><th>{t("Uploaded")}</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>{data.items.map((d: any) => { const I = icon(d.file_type); return (
            <tr key={d.id} className="cursor-pointer" onClick={() => nav(`/app/data/${d.id}`)}>
              <td><div className="flex items-center gap-3"><I className="h-5 w-5 text-forest-agri shrink-0" /><div><div className="font-semibold text-forest flex items-center gap-2">{d.name}{d.is_demo && <DemoBadge />}</div><div className="text-xs text-forest/50 line-clamp-1 max-w-md">{d.description}</div></div></div></td>
              <td className="text-xs">{d.source}</td><td>{fmtNum(d.row_count)}</td><td>{d.col_count}</td><td><Badge>{d.file_type.toUpperCase()}</Badge></td><td className="text-xs">{d.owner_name}</td><td className="text-xs">{fmtDate(d.created_at)}</td><td><StatusBadge status={d.status} /></td>
              <td onClick={(e) => e.stopPropagation()}>{d.can_edit && <button className="btn-ghost btn-sm text-red-700" onClick={() => remove(d)} aria-label={t("Delete")}><Trash2 className="h-4 w-4" /></button>}</td>
            </tr>
          ); })}</tbody>
        </table></div></div>
      )}
      {modal === "upload" && <UploadModal onClose={() => setModal(null)} onDone={(id) => nav(`/app/data/${id}`)} />}
      {modal === "manual" && <ManualModal onClose={() => setModal(null)} onDone={(id) => nav(`/app/data/${id}`)} />}
    </>
  );
}
