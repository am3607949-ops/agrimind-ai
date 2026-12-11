import { many, one, type Queryable } from "../db";
import { bad, forbidden, notFound, type AuthUser, type Router } from "../http";
import { logActivity } from "../lib/common";
import { applyOps, type CleanOp } from "../lib/dataops";
import { executePlan, planFromQuestion, rankDatasets, validatePlan, type Plan } from "../lib/analyst";
import { aggregate, coerce, describe, groupBy, histogram, inferType, isMissing, pearson, profile, toDate, toNumber, type Agg, type ColType, type Row } from "../lib/stats";
import { validate } from "../validate";

export const MAX_ROWS = 50_000;
export const MAX_COLS = 200;

interface Col { name: string; data_type: ColType }

function cleanColumnNames(names: string[]) {
  const seen = new Set<string>();
  return names.map((n, i) => {
    let base = String(n ?? "").trim().replace(/\s+/g, " ").slice(0, 64) || `column_${i + 1}`;
    if (["__proto__", "constructor", "prototype"].includes(base)) base = `${base}_col`;
    let name = base, k = 2;
    while (seen.has(name.toLowerCase())) name = `${base}_${k++}`;
    seen.add(name.toLowerCase());
    return name;
  });
}

/** Normalise raw parsed rows: rename columns, infer types, coerce valid values. */
export function prepareRows(rawRows: any[], columnOrder?: string[]) {
  if (!Array.isArray(rawRows)) throw bad("rows must be an array");
  if (rawRows.length > MAX_ROWS) throw bad(`Datasets are limited to ${MAX_ROWS.toLocaleString()} rows`);
  const keys = columnOrder?.length ? columnOrder : [...new Set(rawRows.slice(0, 1000).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
  if (!keys.length) throw bad("No columns found in the data");
  if (keys.length > MAX_COLS) throw bad(`Datasets are limited to ${MAX_COLS} columns`);
  const names = cleanColumnNames(keys);
  const cols: Col[] = names.map((name, i) => ({ name, data_type: inferType(rawRows.map((r) => r?.[keys[i]])) }));
  const rows: Row[] = rawRows.map((r) => {
    const o: Row = {};
    cols.forEach((c, i) => {
      const v = r?.[keys[i]];
      if (isMissing(v)) o[c.name] = null;
      else { const cv = coerce(v, c.data_type); o[c.name] = cv === null ? (typeof v === "object" ? JSON.stringify(v) : String(v)) : cv; }
    });
    return o;
  });
  return { cols, rows };
}

async function writeRows(db: Queryable, datasetId: number, rows: Row[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const values = chunk.map((_, j) => `($1, $${j * 2 + 2}, $${j * 2 + 3})`).join(",");
    const params: unknown[] = [datasetId];
    chunk.forEach((r, j) => params.push(i + j, JSON.stringify(r)));
    await db.query(`INSERT INTO dataset_records(dataset_id, row_index, data) VALUES ${values}`, params);
  }
}
async function writeColumns(db: Queryable, datasetId: number, cols: Col[]) {
  for (let i = 0; i < cols.length; i++) await db.query(`INSERT INTO dataset_columns(dataset_id, position, name, data_type) VALUES ($1,$2,$3,$4)`, [datasetId, i, cols[i].name, cols[i].data_type]);
}

export async function createDataset(db: any, ownerId: number, meta: { name: string; description?: string | null; source?: string | null; file_type: string; parent_id?: number | null; status?: string; is_demo?: boolean }, cols: Col[], rows: Row[]) {
  return db.transaction(async (tx: Queryable) => {
    const ds = (await tx.query(`INSERT INTO datasets(owner_id, parent_id, name, description, source, file_type, row_count, col_count, status, is_demo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [ownerId, meta.parent_id ?? null, meta.name, meta.description ?? null, meta.source ?? null, meta.file_type, rows.length, cols.length, meta.status ?? "ready", meta.is_demo ?? false])).rows[0];
    await writeColumns(tx, ds.id, cols);
    await writeRows(tx, ds.id, rows);
    return ds;
  });
}

async function access(db: Queryable, id: number, user: AuthUser, write = false) {
  const ds = await one(db, `SELECT d.*, u.name AS owner_name FROM datasets d JOIN users u ON u.id=d.owner_id WHERE d.id=$1`, [id]);
  if (!ds) throw notFound("Dataset");
  const own = ds.owner_id === user.id || user.role === "admin";
  if (!own && !(ds.is_demo && !write)) throw forbidden("You don't have access to this dataset");
  if (write && !own) throw forbidden("Demo datasets are read-only. Save a cleaned copy to edit.");
  return ds;
}
async function loadData(db: Queryable, id: number) {
  const cols = await many<Col>(db, `SELECT name, data_type FROM dataset_columns WHERE dataset_id=$1 ORDER BY position`, [id]);
  const recs = await many<{ id: number; data: Row }>(db, `SELECT id, data FROM dataset_records WHERE dataset_id=$1 ORDER BY row_index, id`, [id]);
  return { cols, rows: recs.map((r) => r.data), ids: recs.map((r) => r.id) };
}

function applyFilters(rows: Row[], cols: Col[], filters: any[] = [], dateColumn?: string, from?: string, to?: string) {
  let out = rows;
  for (const f of filters.slice(0, 10)) {
    const c = cols.find((x) => x.name === f?.column);
    if (!c) continue;
    out = out.filter((r) => {
      const v = r[c.name];
      if (f.op === "empty") return isMissing(v);
      if (f.op === "not_empty") return !isMissing(v);
      if (isMissing(v)) return false;
      if (c.data_type === "number") { const a = toNumber(v), b = toNumber(f.value); if (a === null || b === null) return false; return f.op === "gt" ? a > b : f.op === "lt" ? a < b : f.op === "gte" ? a >= b : f.op === "lte" ? a <= b : f.op === "neq" ? a !== b : a === b; }
      const a = String(v).toLowerCase(), b = String(f.value ?? "").toLowerCase();
      return f.op === "contains" ? a.includes(b) : f.op === "neq" ? a !== b : a === b;
    });
  }
  if (dateColumn && (from || to)) out = out.filter((r) => { const d = toDate(r[dateColumn]); return !!d && (!from || d >= from) && (!to || d <= to); });
  return out;
}

export function dataRoutes(r: Router) {
  r.get("/datasets", async ({ db, user, query }) => {
    const p: unknown[] = [];
    let w = user.role === "admin" ? "WHERE true" : (p.push(user.id), `WHERE (d.owner_id=$1 OR d.is_demo)`);
    if (query.search) { p.push(`%${query.search}%`); w += ` AND (d.name ILIKE $${p.length} OR d.description ILIKE $${p.length})`; }
    return { items: await many(db, `SELECT d.*, u.name AS owner_name, (d.owner_id=${Number(user.id)} OR ${user.role === "admin"}) AS can_edit FROM datasets d JOIN users u ON u.id=d.owner_id ${w} ORDER BY d.created_at DESC`, p) };
  });

  r.post("/datasets", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, { name: { type: "string", required: true, min: 2, max: 120 }, description: { type: "string", max: 1000 }, source: { type: "string", max: 200 }, file_type: { type: "string", required: true, enum: ["csv", "xlsx", "json", "manual"] }, rows: { type: "array", required: true }, columns: { type: "array" } });
    const { cols, rows } = prepareRows(b.rows, b.columns?.map(String));
    if (!rows.length && b.file_type !== "manual") throw bad("The file contains no data rows");
    const ds = await createDataset(db, user.id, { name: b.name, description: b.description, source: b.source ?? (b.file_type === "manual" ? "Manual entry" : "File upload"), file_type: b.file_type }, cols, rows);
    await logActivity(db, user.id, "dataset.import", "dataset", ds.id, { rows: rows.length, cols: cols.length, type: b.file_type }, ip);
    return { dataset: ds, columns: cols };
  });

  r.get("/datasets/:id", async ({ db, user, params }) => {
    const ds = await access(db, Number(params.id), user);
    const columns = await many(db, `SELECT name, data_type, position FROM dataset_columns WHERE dataset_id=$1 ORDER BY position`, [ds.id]);
    const parent = ds.parent_id ? await one(db, `SELECT id, name FROM datasets WHERE id=$1`, [ds.parent_id]) : null;
    const children = await many(db, `SELECT id, name, created_at FROM datasets WHERE parent_id=$1`, [ds.id]);
    return { dataset: { ...ds, can_edit: ds.owner_id === user.id || user.role === "admin" }, columns, parent, children };
  });

  r.put("/datasets/:id", async ({ db, user, params, body }) => {
    const ds = await access(db, Number(params.id), user, true);
    const b = validate<any>(body, { name: { type: "string", min: 2, max: 120 }, description: { type: "string", max: 1000 }, source: { type: "string", max: 200 } }, true);
    const f = Object.keys(b);
    if (f.length) await db.query(`UPDATE datasets SET ${f.map((k, i) => `${k}=$${i + 2}`).join(", ")}, updated_at=now() WHERE id=$1`, [ds.id, ...f.map((k) => b[k])]);
    return { ok: true };
  });

  r.del("/datasets/:id", async ({ db, user, params, query, ip }) => {
    const ds = await access(db, Number(params.id), user, true);
    if (query.confirm !== "true") throw bad("Deletion must be confirmed");
    await db.query(`DELETE FROM datasets WHERE id=$1`, [ds.id]);
    await logActivity(db, user.id, "dataset.delete", "dataset", ds.id, { name: ds.name }, ip);
    return { ok: true };
  });

  r.get("/datasets/:id/records", async ({ db, user, params, query }) => {
    const ds = await access(db, Number(params.id), user);
    const { cols, rows, ids } = await loadData(db, ds.id);
    let idx = rows.map((_, i) => i);
    if (query.search) { const s = query.search.toLowerCase(); idx = idx.filter((i) => cols.some((c) => String(rows[i][c.name] ?? "").toLowerCase().includes(s))); }
    if (query.fcol) { const keep = new Set(applyFilters(idx.map((i) => ({ ...rows[i], __i: i })), cols, [{ column: query.fcol, op: query.fop || "eq", value: query.fval }]).map((r: any) => r.__i)); idx = idx.filter((i) => keep.has(i)); }
    if (query.only === "missing") idx = idx.filter((i) => cols.some((c) => isMissing(rows[i][c.name])));
    if (query.only === "invalid") idx = idx.filter((i) => cols.some((c) => !isMissing(rows[i][c.name]) && coerce(rows[i][c.name], c.data_type) === null));
    if (query.only === "duplicates") { const seen = new Map<string, number>(); const dup = new Set<number>(); idx.forEach((i) => { const k = JSON.stringify(cols.map((c) => rows[i][c.name] ?? null)); if (seen.has(k)) { dup.add(i); dup.add(seen.get(k)!); } else seen.set(k, i); }); idx = idx.filter((i) => dup.has(i)); }
    const sc = cols.find((c) => c.name === query.sort);
    if (sc) {
      const dir = query.dir === "desc" ? -1 : 1;
      idx.sort((a, b) => {
        const va = rows[a][sc.name], vb = rows[b][sc.name];
        if (isMissing(va)) return 1; if (isMissing(vb)) return -1;
        const na = toNumber(va), nb = toNumber(vb);
        return (sc.data_type === "number" && na !== null && nb !== null ? na - nb : String(va).localeCompare(String(vb))) * dir;
      });
    }
    const page = Math.max(1, Number(query.page) || 1), pageSize = Math.min(500, Math.max(1, Number(query.pageSize) || 100));
    const slice = idx.slice((page - 1) * pageSize, page * pageSize);
    return { columns: cols, total: idx.length, totalRows: rows.length, page, pageSize, rows: slice.map((i) => ({ __id: ids[i], __row: i + 1, ...rows[i] })) };
  });

  r.post("/datasets/:id/records", async ({ db, user, params, body }) => {
    const ds = await access(db, Number(params.id), user, true);
    const cols = await many<Col>(db, `SELECT name, data_type FROM dataset_columns WHERE dataset_id=$1 ORDER BY position`, [ds.id]);
    const row: Row = {};
    for (const c of cols) { const v = body?.data?.[c.name]; row[c.name] = isMissing(v) ? null : coerce(v, c.data_type) ?? String(v); }
    const max = await one(db, `SELECT COALESCE(MAX(row_index), -1)::int AS m FROM dataset_records WHERE dataset_id=$1`, [ds.id]);
    const rec = await one(db, `INSERT INTO dataset_records(dataset_id, row_index, data) VALUES ($1,$2,$3) RETURNING id`, [ds.id, max.m + 1, JSON.stringify(row)]);
    await db.query(`UPDATE datasets SET row_count=row_count+1, updated_at=now() WHERE id=$1`, [ds.id]);
    return { id: rec.id };
  });

  r.put("/datasets/:id/records/:rid", async ({ db, user, params, body, ip }) => {
    const ds = await access(db, Number(params.id), user, true);
    const cols = await many<Col>(db, `SELECT name, data_type FROM dataset_columns WHERE dataset_id=$1`, [ds.id]);
    const rec = await one(db, `SELECT data FROM dataset_records WHERE id=$1 AND dataset_id=$2`, [Number(params.rid), ds.id]);
    if (!rec) throw notFound("Record");
    const data = { ...rec.data };
    for (const c of cols) if (body?.data && c.name in body.data) { const v = body.data[c.name]; data[c.name] = isMissing(v) ? null : coerce(v, c.data_type) ?? String(v); }
    await db.query(`UPDATE dataset_records SET data=$1 WHERE id=$2`, [JSON.stringify(data), Number(params.rid)]);
    await db.query(`UPDATE datasets SET updated_at=now() WHERE id=$1`, [ds.id]);
    await logActivity(db, user.id, "dataset.record_edit", "dataset", ds.id, { record: Number(params.rid) }, ip);
    return { ok: true, data };
  });

  r.del("/datasets/:id/records/:rid", async ({ db, user, params }) => {
    const ds = await access(db, Number(params.id), user, true);
    const del = await many(db, `DELETE FROM dataset_records WHERE id=$1 AND dataset_id=$2 RETURNING id`, [Number(params.rid), ds.id]);
    if (del.length) await db.query(`UPDATE datasets SET row_count=GREATEST(row_count-1,0), updated_at=now() WHERE id=$1`, [ds.id]);
    return { ok: true };
  });

  r.get("/datasets/:id/profile", async ({ db, user, params }) => {
    const ds = await access(db, Number(params.id), user);
    const { cols, rows } = await loadData(db, ds.id);
    return { profile: profile(rows, cols) };
  });

  r.get("/datasets/:id/export", async ({ db, user, params, ip }) => {
    const ds = await access(db, Number(params.id), user);
    const { cols, rows } = await loadData(db, ds.id);
    await logActivity(db, user.id, "dataset.export", "dataset", ds.id, null, ip);
    return { name: ds.name, columns: cols, rows };
  });

  r.post("/datasets/:id/clean", async ({ db, user, params, body, ip }) => {
    const mode = body?.mode ?? "preview";
    const ds = await access(db, Number(params.id), user, mode === "overwrite");
    const ops = Array.isArray(body?.ops) ? (body.ops as CleanOp[]).slice(0, 30) : [];
    if (!ops.length) throw bad("Add at least one cleaning step");
    const { cols, rows } = await loadData(db, ds.id);
    let res;
    try { res = applyOps(rows, cols, ops); } catch (e: any) { throw bad(e.message); }
    const before = profile(rows, cols), after = profile(res.rows, res.cols);
    const summary = { before: { rows: before.rows, columns: before.columns, missingCells: before.missingCells, duplicates: before.duplicates, invalidCells: before.invalidCells }, after: { rows: after.rows, columns: after.columns, missingCells: after.missingCells, duplicates: after.duplicates, invalidCells: after.invalidCells }, log: res.log };
    if (mode === "preview") return { ...summary, preview: { columns: res.cols, rows: res.rows.slice(0, 50) }, original: { columns: cols, rows: rows.slice(0, 50) } };
    if (mode === "save_new") {
      const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 120) : `${ds.name} (cleaned)`;
      const nd = await createDataset(db, user.id, { name, description: `Cleaned from "${ds.name}": ${res.log.join("; ")}`.slice(0, 1000), source: `Derived from dataset #${ds.id}`, file_type: ds.file_type, parent_id: ds.id, status: "cleaned" }, res.cols, res.rows);
      await logActivity(db, user.id, "dataset.clean_save_new", "dataset", nd.id, { from: ds.id, ops: res.log }, ip);
      return { ...summary, dataset: nd };
    }
    if (mode === "overwrite") {
      if (body?.confirm !== true) throw bad("Overwriting the original dataset requires explicit confirmation");
      await db.transaction(async (tx) => {
        await tx.query(`DELETE FROM dataset_records WHERE dataset_id=$1`, [ds.id]);
        await tx.query(`DELETE FROM dataset_columns WHERE dataset_id=$1`, [ds.id]);
        await writeColumns(tx, ds.id, res.cols);
        await writeRows(tx, ds.id, res.rows);
        await tx.query(`UPDATE datasets SET row_count=$2, col_count=$3, status='cleaned', updated_at=now() WHERE id=$1`, [ds.id, res.rows.length, res.cols.length]);
      });
      await logActivity(db, user.id, "dataset.clean_overwrite", "dataset", ds.id, { ops: res.log }, ip);
      return { ...summary, dataset: await one(db, `SELECT * FROM datasets WHERE id=$1`, [ds.id]) };
    }
    throw bad("Unknown mode");
  });

  r.post("/datasets/:id/analyze", async ({ db, user, params, body }) => {
    const ds = await access(db, Number(params.id), user);
    const { cols, rows: all } = await loadData(db, ds.id);
    const rows = applyFilters(all, cols, body?.filters, body?.dateColumn, body?.dateFrom, body?.dateTo);
    const chart = String(body?.chart ?? "bar");
    const agg: Agg = ["sum", "avg", "count", "min", "max", "median"].includes(body?.agg) ? body.agg : "sum";
    const x = cols.find((c) => c.name === body?.x), y = cols.find((c) => c.name === body?.y);
    const numCols = cols.filter((c) => c.data_type === "number");
    const descriptive = numCols.map((c) => {
      const vals = rows.map((r) => toNumber(r[c.name]));
      const present = vals.filter((v): v is number => v !== null);
      return { column: c.name, ...describe(present), missingPct: rows.length ? ((rows.length - present.length) / rows.length) * 100 : 0 };
    });
    let data: any[] = [];
    let note: string | null = null;
    if (chart === "histogram") {
      const target = y ?? x;
      if (!target || target.data_type !== "number") throw bad("A histogram needs a numeric column");
      data = histogram(rows.map((r) => toNumber(r[target.name])).filter((v): v is number => v !== null), Math.min(30, Math.max(4, Number(body?.bins) || 12)));
    } else if (chart === "scatter") {
      if (!x || !y || x.data_type !== "number" || y.data_type !== "number") throw bad("A scatter plot needs two numeric columns");
      const pts = rows.map((r) => ({ x: toNumber(r[x.name]), y: toNumber(r[y.name]) })).filter((p) => p.x !== null && p.y !== null) as { x: number; y: number }[];
      data = pts.length > 2000 ? pts.filter((_, i) => i % Math.ceil(pts.length / 2000) === 0) : pts;
      const c = pearson(pts.map((p) => p.x), pts.map((p) => p.y));
      note = c === null ? null : `Pearson r = ${c.toFixed(3)} across ${pts.length} points`;
    } else if (chart === "kpi") {
      const target = y;
      if (!target) throw bad("Choose a value column for KPI cards");
      const vals = rows.map((r) => toNumber(r[target.name])).filter((v): v is number => v !== null);
      data = (["sum", "avg", "min", "max", "count", "median"] as Agg[]).map((a) => ({ key: a, value: aggregate(vals, a) }));
    } else {
      if (!x) throw bad("Choose an X-axis column");
      if (agg !== "count" && (!y || y.data_type !== "number")) throw bad("Choose a numeric Y-axis column (or use the Count aggregation)");
      data = groupBy(rows, x.name, x.data_type, agg === "count" ? null : y!.name, agg, body?.bucket ?? "month");
      if (x.data_type === "string" && data.length > 30) { note = `Showing the top 30 of ${data.length} categories`; data = data.slice(0, 30); }
      if (x.data_type === "date" || x.data_type === "number") data = data.slice(0, 500);
    }
    let correlation: any = null;
    if (body?.correlation && numCols.length >= 2) {
      const names = numCols.slice(0, 12).map((c) => c.name);
      correlation = { columns: names, matrix: names.map((a) => names.map((b) => { const xs: number[] = [], ys: number[] = []; for (const r of rows) { const va = toNumber(r[a]), vb = toNumber(r[b]); if (va !== null && vb !== null) { xs.push(va); ys.push(vb); } } return a === b ? 1 : pearson(xs, ys); })) };
    }
    return { dataset: { id: ds.id, name: ds.name }, rowsUsed: rows.length, totalRows: all.length, chart, data, note, descriptive, correlation };
  });

  // ================= AI ANALYST =================
  r.post("/analyst/ask", async ({ db, user, body, env, ip }) => {
    const b = validate<any>(body, { question: { type: "string", required: true, min: 3, max: 600 }, dataset_id: { type: "number", int: true } });
    let datasetId = b.dataset_id as number | undefined;
    let selection = "selected by you";
    if (!datasetId) {
      const list = await many(db, user.role === "admin" ? `SELECT id, name FROM datasets ORDER BY created_at DESC LIMIT 50` : `SELECT id, name FROM datasets WHERE owner_id=$1 OR is_demo ORDER BY created_at DESC LIMIT 50`, user.role === "admin" ? [] : [user.id]);
      if (!list.length) return { insufficient: true, answer: "You don't have any datasets yet. Upload a CSV, Excel or JSON file in the Data Intelligence Center first.", recommendations: [], engine: "rules" };
      const withCols = await Promise.all(list.map(async (d: any) => ({ ...d, columns: await many(db, `SELECT name, data_type FROM dataset_columns WHERE dataset_id=$1`, [d.id]) })));
      const ranked = rankDatasets(b.question, withCols);
      datasetId = ranked[0].id;
      selection = ranked[0].score > 0 ? "auto-selected as the best column match for your question" : "auto-selected (most recent — no strong column match; pick a dataset for better results)";
    }
    const ds = await access(db, datasetId!, user);
    const { cols, rows } = await loadData(db, ds.id);
    let plan: Plan = planFromQuestion(b.question, cols, rows);
    let engine = "AgriMind rule-based analytical engine";
    let llmError: string | null = null;
    if (env.llm) {
      try {
        const proposed = await env.llm.planQuery(b.question, cols.map((c) => ({ name: c.name, type: c.data_type })), rows.slice(0, 5));
        plan = validatePlan(proposed, cols);
        engine = `${env.llm.name} (plan) + safe execution layer`;
      } catch (e: any) { llmError = String(e?.message ?? e).slice(0, 200); }
    }
    const result = executePlan(plan, cols, rows);
    let explanation: string | null = null;
    if (env.llm && !llmError) {
      try { explanation = await env.llm.narrate(b.question, { answer: result.answer, stats: result.stats, table: result.table ? { columns: result.table.columns, rows: result.table.rows.slice(0, 15) } : null, rowsAnalyzed: result.rowsAnalyzed }); } catch { /* keep computed answer */ }
    }
    await logActivity(db, user.id, "analyst.ask", "dataset", ds.id, { question: b.question, intent: plan.intent, engine, llmError }, ip);
    return { ...result, explanation, engine, llmError, dataset: { id: ds.id, name: ds.name, rows: rows.length, selection } };
  });

  r.get("/reports", async ({ db, user }) => ({ items: await many(db, `SELECT r.id, r.title, r.question, r.engine, r.created_at, r.dataset_id, d.name AS dataset_name FROM analysis_reports r LEFT JOIN datasets d ON d.id=r.dataset_id WHERE r.owner_id=$1 ORDER BY r.created_at DESC`, [user.id]) }));
  r.get("/reports/:id", async ({ db, user, params }) => {
    const rep = await one(db, `SELECT r.*, d.name AS dataset_name FROM analysis_reports r LEFT JOIN datasets d ON d.id=r.dataset_id WHERE r.id=$1`, [Number(params.id)]);
    if (!rep || (rep.owner_id !== user.id && user.role !== "admin")) throw notFound("Report");
    return { report: rep };
  });
  r.post("/reports", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, { title: { type: "string", required: true, max: 200 }, question: { type: "string", max: 600 }, dataset_id: { type: "number", int: true }, content: { type: "object", required: true }, engine: { type: "string", max: 120 } });
    if (b.dataset_id) await access(db, b.dataset_id, user);
    const json = JSON.stringify(b.content);
    if (json.length > 500_000) throw bad("Report is too large");
    const rep = await one(db, `INSERT INTO analysis_reports(owner_id, dataset_id, title, question, content, engine) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [user.id, b.dataset_id ?? null, b.title, b.question ?? null, json, b.engine ?? "rules"]);
    await logActivity(db, user.id, "report.save", "analysis_report", rep.id, null, ip);
    return { id: rep.id };
  });
  r.del("/reports/:id", async ({ db, user, params }) => {
    await db.query(`DELETE FROM analysis_reports WHERE id=$1 AND (owner_id=$2 OR $3)`, [Number(params.id), user.id, user.role === "admin"]);
    return { ok: true };
  });
}
