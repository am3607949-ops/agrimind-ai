import { describe, groupBy, isMissing, outliersIQR, pearson, profile, toDate, toNumber, type Agg, type ColType, type Row } from "./stats";

/**
 * AgriMind AI Analyst — safe analytical execution layer.
 *
 * A question is turned into a *plan* (a small JSON object with whitelisted
 * intents, columns and operators). The plan is validated against the
 * dataset's real schema and executed here in TypeScript. Neither the rule
 * engine nor the optional LLM can run SQL or code: the LLM may only propose a
 * plan, which goes through the same validator.
 */
export type Intent = "aggregate" | "top" | "bottom" | "trend" | "compare" | "missing" | "duplicates" | "outliers" | "report" | "correlation" | "count" | "describe";
export interface Plan {
  intent: Intent;
  metric?: string | null;
  agg?: Agg;
  groupBy?: string | null;
  dateColumn?: string | null;
  dateBucket?: "month" | "year";
  filters?: { column: string; op: "eq" | "contains" | "gt" | "lt"; value: string | number }[];
  limit?: number;
}
export interface Col { name: string; data_type: ColType }
export const INTENTS: Intent[] = ["aggregate", "top", "bottom", "trend", "compare", "missing", "duplicates", "outliers", "report", "correlation", "count", "describe"];
const AGGS: Agg[] = ["sum", "avg", "count", "min", "max", "median"];

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
const stem = (w: string) => w.length <= 3 ? w : w.replace(/(ies)$/, "y").replace(/(ses|xes|oes)$/, (m) => m.slice(0, -2)).replace(/s$/, "");
const tokens = (s: string) => norm(s).split(" ").filter((w) => w.length > 1).map(stem);
const has = (q: string, re: RegExp) => re.test(q);

const SYNONYMS: Record<string, string[]> = {
  production: ["production", "produce", "yield", "output", "harvest", "tons", "ton", "quantity", "volume", "إنتاج", "انتاج"],
  sales: ["sales", "sale", "revenue", "sold", "amount", "income", "مبيعات"],
  price: ["price", "cost", "rate", "سعر", "أسعار", "اسعار"],
  demand: ["demand", "quantity", "requested", "order", "طلب"],
  region: ["region", "governorate", "area", "location", "province", "منطقة", "مناطق", "محافظة"],
  crop: ["crop", "product", "commodity", "item", "محصول", "محاصيل"],
  farmer: ["farmer", "grower", "producer", "مزارع", "مزارعين"],
  factory: ["factory", "buyer", "plant", "company", "مصنع", "مصانع"],
  date: ["date", "month", "period", "time", "تاريخ", "شهر"],
};

function scoreColumn(q: string, qTokens: string[], col: Col): number {
  const ct = tokens(col.name);
  let s = 0;
  if (norm(q).includes(norm(col.name))) s += 5;
  for (const t of ct) if (qTokens.includes(t)) s += 3;
  for (const [concept, words] of Object.entries(SYNONYMS)) {
    const colHit = ct.some((t) => words.map(stem).includes(t)) || ct.includes(concept);
    const qHit = words.some((w) => qTokens.includes(stem(w)) || q.includes(w));
    if (colHit && qHit) s += 2;
  }
  return s;
}

/** Deterministic natural-language → plan parser (English + basic Arabic). */
export function planFromQuestion(question: string, cols: Col[], rows: Row[]): Plan {
  const q = question.toLowerCase();
  const qt = tokens(q);
  const numeric = cols.filter((c) => c.data_type === "number");
  const cats = cols.filter((c) => c.data_type === "string" || c.data_type === "boolean");
  const dates = cols.filter((c) => c.data_type === "date");

  // Value mentions → filters (e.g. "tomato" in a Crop column)
  const filters: Plan["filters"] = [];
  const filterCols = new Set<string>();
  for (const c of cats) {
    const vals = new Set(rows.slice(0, 5000).map((r) => r[c.name]).filter((v) => !isMissing(v)).map((v) => String(v)));
    if (vals.size > 300) continue;
    for (const v of vals) {
      const lv = v.toLowerCase();
      if (lv.length < 3) continue;
      const re = new RegExp(`(^|[^\\p{L}])${lv.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(es|s)?([^\\p{L}]|$)`, "u");
      if (re.test(q)) { filters.push({ column: c.name, op: "eq", value: v }); filterCols.add(c.name); break; }
    }
  }

  let intent: Intent = "describe";
  let agg: Agg = "sum";
  if (has(q, /missing|null|empty|blank|ناقص|مفقود|فارغ/)) intent = "missing";
  else if (has(q, /duplicate|مكرر/)) intent = "duplicates";
  else if (has(q, /unusual|outlier|anomal|abnormal|strange|شاذ|غير طبيعي|غريب/)) intent = "outliers";
  else if (has(q, /report|summar|overview|تقرير|ملخص/)) intent = "report";
  else if (has(q, /correlat|relationship|related|علاقة|ارتباط/)) intent = "correlation";
  else if (has(q, /trend|monthly|over time|by month|per month|each month|yearly|annual|by year|seasonal|اتجاه|شهري|سنوي/)) intent = "trend";
  else if (has(q, /highest|most|top|best|largest|biggest|maximum|leading|أعلى|أكثر|أكبر|افضل|أفضل/)) intent = "top";
  else if (has(q, /lowest|least|minimum|smallest|worst|fewest|أقل|اقل|أدنى/)) intent = "bottom";
  else if (has(q, /compare|comparison|between|across|by region|by crop|per |each |breakdown|مقارنة|حسب/)) intent = "compare";
  else if (has(q, /how many|count|number of|عدد|كم /)) intent = "count";
  else if (has(q, /average|mean|avg|typical|متوسط|معدل/)) intent = "aggregate";
  else if (has(q, /total|sum|overall|altogether|مجموع|إجمالي|اجمالي/)) intent = "aggregate";
  else if (has(q, /maximum|max\b/)) intent = "aggregate";

  if (has(q, /average|mean|avg|typical|متوسط|معدل/)) agg = "avg";
  else if (has(q, /median|وسيط/)) agg = "median";
  else if (intent === "aggregate" && has(q, /\bmax|maximum|peak/)) agg = "max";
  else if (intent === "aggregate" && has(q, /\bmin|minimum/)) agg = "min";
  else if (intent === "count") agg = "count";

  const rank = (list: Col[]) => list.map((c) => ({ c, s: scoreColumn(q, qt, c) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const metric = rank(numeric)[0]?.c.name ?? null;

  // Grouping column: "which X", "by X", "between regions", etc.
  let groupByCol: string | null = null;
  const which = q.match(/(?:which|what|by|per|each|between (?:different )?|across|among|أي|حسب)\s+([\p{L}_ ]{2,30}?)(?:\s+(?:has|have|had|is|are|with|produce|sold|in|the)|[?.,]|$)/u);
  const catRank = rank(cats.filter((c) => !filterCols.has(c.name)));
  if (which) {
    const wt = tokens(which[1]);
    const hit = cats.filter((c) => !filterCols.has(c.name)).map((c) => ({ c, s: scoreColumn(which[1], wt, c) })).sort((a, b) => b.s - a.s)[0];
    if (hit && hit.s > 0) groupByCol = hit.c.name;
  }
  if (!groupByCol && (intent === "top" || intent === "bottom" || intent === "compare") && catRank[0]) groupByCol = catRank[0].c.name;
  if (["top", "bottom", "compare"].includes(intent) && !has(q, /average|mean|avg|متوسط/)) agg = "sum";

  const dateColumn = (rank(dates)[0]?.c ?? dates[0])?.name ?? null;
  return {
    intent, agg, metric, groupBy: groupByCol, dateColumn,
    dateBucket: has(q, /year|annual|سنوي/) ? "year" : "month",
    filters, limit: (q.match(/top (\d+)/)?.[1] && Number(q.match(/top (\d+)/)![1])) || 10,
  };
}

/** Validate any plan (from rules or an LLM) against the real schema. */
export function validatePlan(p: any, cols: Col[]): Plan {
  const names = new Set(cols.map((c) => c.name));
  if (!p || typeof p !== "object" || !INTENTS.includes(p.intent)) throw new Error("Invalid analysis intent");
  const col = (v: any) => (v == null || v === "" ? null : names.has(String(v)) ? String(v) : (() => { throw new Error(`Unknown column ${v}`); })());
  const filters = Array.isArray(p.filters) ? p.filters.slice(0, 5).map((f: any) => {
    if (!names.has(f?.column) || !["eq", "contains", "gt", "lt"].includes(f?.op)) throw new Error("Invalid filter");
    return { column: f.column, op: f.op, value: typeof f.value === "number" ? f.value : String(f.value ?? "").slice(0, 200) };
  }) : [];
  const metric = col(p.metric);
  if (metric && cols.find((c) => c.name === metric)!.data_type !== "number") throw new Error("Metric must be numeric");
  return {
    intent: p.intent, metric, groupBy: col(p.groupBy), dateColumn: col(p.dateColumn),
    agg: AGGS.includes(p.agg) ? p.agg : "sum", dateBucket: p.dateBucket === "year" ? "year" : "month",
    filters, limit: Math.min(50, Math.max(1, Number(p.limit) || 10)),
  };
}

export interface AnalystResult {
  answer: string;
  insufficient?: boolean;
  table?: { columns: string[]; rows: (string | number | null)[][] };
  chart?: { type: "bar" | "line" | "pie"; data: { key: string; value: number }[]; xLabel: string; yLabel: string };
  stats?: Record<string, number | string | null>;
  recommendations: string[];
  plan: Plan;
  rowsAnalyzed: number;
}

const fmt = (n: number | null | undefined, d = 2) => n == null || !Number.isFinite(n) ? "—" : Math.abs(n) >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toLocaleString("en-US", { maximumFractionDigits: d });
const aggLabel: Record<Agg, string> = { sum: "Total", avg: "Average", count: "Count", min: "Minimum", max: "Maximum", median: "Median" };

export function executePlan(plan: Plan, cols: Col[], allRows: Row[]): AnalystResult {
  let rows = allRows;
  for (const f of plan.filters ?? []) {
    rows = rows.filter((r) => {
      const v = r[f.column];
      if (isMissing(v)) return false;
      if (f.op === "eq") return String(v).toLowerCase() === String(f.value).toLowerCase();
      if (f.op === "contains") return String(v).toLowerCase().includes(String(f.value).toLowerCase());
      const n = toNumber(v), b = toNumber(f.value);
      return n !== null && b !== null && (f.op === "gt" ? n > b : n < b);
    });
  }
  const filt = plan.filters?.length ? ` (filtered to ${plan.filters.map((f) => `${f.column} = ${f.value}`).join(", ")})` : "";
  const base = { plan, rowsAnalyzed: rows.length, recommendations: [] as string[] };
  if (!rows.length) return { ...base, insufficient: true, answer: `No rows match the question${filt}, so there is nothing to analyze.` };
  const numCols = cols.filter((c) => c.data_type === "number");
  const nums = (c: string) => rows.map((r) => toNumber(r[c])).filter((v): v is number => v !== null);
  const needMetric = (): AnalystResult | null => plan.metric ? null : {
    ...base, insufficient: true,
    answer: `I couldn't identify which numeric column the question refers to. Numeric columns in this dataset: ${numCols.map((c) => c.name).join(", ") || "none"}. Try naming one, e.g. "What is the total ${numCols[0]?.name ?? "value"}?"`,
  };

  switch (plan.intent) {
    case "missing": {
      const p = profile(rows, cols);
      const withMissing = p.cols.filter((c) => c.missing > 0).sort((a, b) => b.missing - a.missing);
      const recs = withMissing.slice(0, 4).map((c) => c.type === "number"
        ? `Fill ${c.name} (${c.missing} missing) with the median (${fmt(c.stats?.median)}) — robust to outliers.`
        : `Fill ${c.name} (${c.missing} missing) with the most frequent value or drop those rows if the field is essential.`);
      return {
        ...base,
        answer: withMissing.length ? `${p.missingCells} of ${p.rows * p.columns} cells (${fmt(p.missingPct)}%) are missing across ${withMissing.length} column(s). The most affected column is ${withMissing[0].name} with ${withMissing[0].missing} missing values (${fmt(withMissing[0].missingPct)}%).` : `No missing values found in ${p.rows} rows × ${p.columns} columns.`,
        table: { columns: ["Column", "Type", "Missing", "Missing %"], rows: p.cols.map((c) => [c.name, c.type, c.missing, Number(c.missingPct.toFixed(2))]) },
        chart: withMissing.length ? { type: "bar", data: withMissing.map((c) => ({ key: c.name, value: c.missing })), xLabel: "Column", yLabel: "Missing values" } : undefined,
        recommendations: recs.length ? recs : ["Data completeness is good — no imputation needed."],
      };
    }
    case "duplicates": {
      const p = profile(rows, cols);
      return { ...base, answer: p.duplicates ? `Found ${p.duplicates} exact duplicate row(s) out of ${p.rows} (${fmt((p.duplicates / p.rows) * 100)}%).` : `No exact duplicate rows found among ${p.rows} rows.`, stats: { rows: p.rows, duplicates: p.duplicates }, recommendations: p.duplicates ? ["Use Data Cleaning → Remove duplicates; the original dataset is kept unless you confirm an overwrite."] : [] };
    }
    case "outliers": {
      const targets = plan.metric ? [plan.metric] : numCols.map((c) => c.name);
      if (!targets.length) return { ...base, insufficient: true, answer: "This dataset has no numeric columns, so unusual values cannot be measured." };
      const res = targets.map((c) => ({ c, ...outliersIQR(nums(c)) }));
      const flagged = res.filter((r) => r.values.length);
      const top = flagged.sort((a, b) => b.values.length - a.values.length)[0];
      const sample = top ? rows.filter((r) => { const v = toNumber(r[top.c]); return v !== null && (v < top.low! || v > top.high!); }).slice(0, 15) : [];
      return {
        ...base,
        answer: flagged.length ? `Using the IQR rule (values beyond 1.5×IQR), ${flagged.length} column(s) contain unusual values. ${top.c} has the most: ${top.values.length} value(s) outside ${fmt(top.low)} – ${fmt(top.high)}.` : `No unusual values detected with the IQR rule in: ${targets.join(", ")}.`,
        table: sample.length ? { columns: cols.map((c) => c.name), rows: sample.map((r) => cols.map((c) => r[c.name] ?? null)) } : { columns: ["Column", "Lower fence", "Upper fence", "Outliers"], rows: res.map((r) => [r.c, r.low == null ? null : Number(r.low.toFixed(2)), r.high == null ? null : Number(r.high.toFixed(2)), r.values.length]) },
        chart: { type: "bar", data: res.map((r) => ({ key: r.c, value: r.values.length })), xLabel: "Column", yLabel: "Outliers" },
        recommendations: flagged.length ? [`Review the ${top.values.length} extreme ${top.c} value(s) — confirm whether they are data-entry errors or real events before removing them.`] : [],
      };
    }
    case "correlation": {
      if (numCols.length < 2) return { ...base, insufficient: true, answer: "Correlation needs at least two numeric columns." };
      const pairs: { a: string; b: string; r: number }[] = [];
      for (let i = 0; i < numCols.length; i++) for (let j = i + 1; j < numCols.length; j++) {
        const xs: number[] = [], ys: number[] = [];
        for (const r of rows) { const a = toNumber(r[numCols[i].name]), b = toNumber(r[numCols[j].name]); if (a !== null && b !== null) { xs.push(a); ys.push(b); } }
        const c = pearson(xs, ys);
        if (c !== null) pairs.push({ a: numCols[i].name, b: numCols[j].name, r: c });
      }
      pairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r));
      const s = pairs[0];
      return {
        ...base,
        answer: s ? `The strongest relationship is between ${s.a} and ${s.b} (Pearson r = ${s.r.toFixed(2)}, ${Math.abs(s.r) > 0.7 ? "strong" : Math.abs(s.r) > 0.4 ? "moderate" : "weak"} ${s.r > 0 ? "positive" : "negative"}). Correlation does not imply causation.` : "Not enough paired numeric values to compute correlations.",
        table: { columns: ["Column A", "Column B", "Pearson r"], rows: pairs.map((p) => [p.a, p.b, Number(p.r.toFixed(3))]) },
        recommendations: [],
      };
    }
    case "trend": {
      if (!plan.dateColumn) return { ...base, insufficient: true, answer: "This dataset has no date column, so a trend over time can't be computed." };
      const agg: Agg = plan.metric ? (plan.agg === "count" ? "sum" : plan.agg ?? "sum") : "count";
      const series = groupBy(rows, plan.dateColumn, "date", plan.metric ?? null, agg, plan.dateBucket ?? "month").filter((d) => d.value !== null) as { key: string; value: number }[];
      if (series.length < 2) return { ...base, insufficient: true, answer: `Only ${series.length} time period(s) found in ${plan.dateColumn}; a trend needs at least 2.` };
      const first = series[0], last = series[series.length - 1];
      const change = first.value ? ((last.value - first.value) / Math.abs(first.value)) * 100 : null;
      const peak = series.reduce((a, b) => (b.value > a.value ? b : a));
      const low = series.reduce((a, b) => (b.value < a.value ? b : a));
      const label = plan.metric ? `${aggLabel[agg]} ${plan.metric}` : "Record count";
      return {
        ...base,
        answer: `${label} by ${plan.dateBucket ?? "month"}${filt}: from ${fmt(first.value)} in ${first.key} to ${fmt(last.value)} in ${last.key}${change !== null ? ` (${change >= 0 ? "+" : ""}${fmt(change, 1)}%)` : ""}. Peak: ${fmt(peak.value)} in ${peak.key}; lowest: ${fmt(low.value)} in ${low.key}.`,
        chart: { type: "line", data: series, xLabel: plan.dateBucket === "year" ? "Year" : "Month", yLabel: label },
        table: { columns: ["Period", label], rows: series.map((s) => [s.key, Number(s.value.toFixed(2))]) },
        recommendations: [
          change !== null && change > 10 ? `${label} is growing — plan capacity and logistics for continued increases.` : change !== null && change < -10 ? `${label} is declining — investigate causes (season, pricing, supply).` : `${label} is relatively stable over the period.`,
          `Peak period ${peak.key} is a candidate for advance contracting with factories.`,
        ],
      };
    }
    case "top": case "bottom": case "compare": {
      const m = needMetric(); if (m && plan.groupBy) {
        // No metric → count records per group
        const g = groupBy(rows, plan.groupBy, "string", null, "count").slice(0, plan.limit);
        return { ...base, answer: `Record count by ${plan.groupBy}${filt}: ${g.slice(0, 3).map((x) => `${x.key} (${x.value})`).join(", ")}.`, chart: { type: "bar", data: g as any, xLabel: plan.groupBy, yLabel: "Records" }, table: { columns: [plan.groupBy, "Records"], rows: g.map((x) => [x.key, x.value]) } };
      }
      if (m) return m;
      const metric = plan.metric!;
      if (!plan.groupBy) {
        const d = describe(nums(metric));
        const target = plan.intent === "bottom" ? d.min : d.max;
        const row = rows.find((r) => toNumber(r[metric]) === target);
        return { ...base, answer: `The ${plan.intent === "bottom" ? "lowest" : "highest"} ${metric}${filt} is ${fmt(target)}.`, table: row ? { columns: cols.map((c) => c.name), rows: [cols.map((c) => row[c.name] ?? null)] } : undefined, stats: { min: d.min, max: d.max, mean: d.mean } };
      }
      const agg = plan.agg ?? "sum";
      let g = groupBy(rows, plan.groupBy, "string", metric, agg).filter((x) => x.value !== null) as { key: string; value: number }[];
      if (plan.intent === "bottom") g = [...g].reverse();
      const total = g.reduce((a, b) => a + b.value, 0);
      const top = g[0], shown = g.slice(0, plan.limit);
      const share = agg === "sum" && total ? (top.value / total) * 100 : null;
      const label = `${aggLabel[agg]} ${metric}`;
      const recs: string[] = [];
      if (share !== null && share > 40) recs.push(`${top.key} accounts for ${fmt(share, 1)}% of the total — a concentration risk; consider diversifying sources.`);
      const variants = new Map<string, string[]>();
      for (const x of g) { const k = x.key.trim().toLowerCase(); variants.set(k, [...(variants.get(k) ?? []), x.key]); }
      const dupes = [...variants.values()].filter((v) => v.length > 1);
      if (dupes.length) recs.push(`${dupes.length} ${plan.groupBy} value(s) differ only by spelling/case/spaces (e.g. ${dupes[0].map((v) => `"${v}"`).join(" vs ")}). Clean them (Trim whitespace + Replace values) for accurate totals.`);
      if (g.length > 1) { const last = g[g.length - 1]; recs.push(`Gap between ${plan.intent === "bottom" ? "lowest and highest" : "highest and lowest"} ${plan.groupBy}: ${fmt(Math.abs(top.value - last.value))} (${top.key} vs ${last.key}).`); }
      return {
        ...base,
        answer: plan.intent === "compare"
          ? `${label} by ${plan.groupBy}${filt}: ${shown.slice(0, 5).map((x) => `${x.key} ${fmt(x.value)}`).join(" · ")}${g.length > 5 ? ` (+${g.length - 5} more)` : ""}.`
          : `${top.key} has the ${plan.intent === "bottom" ? "lowest" : "highest"} ${label.toLowerCase()}${filt}: ${fmt(top.value)}${share !== null ? ` (${fmt(share, 1)}% of the total)` : ""}. ${g[1] ? `Next: ${g[1].key} (${fmt(g[1].value)}).` : ""}`,
        chart: { type: g.length <= 6 && agg === "sum" && plan.intent === "compare" ? "pie" : "bar", data: shown, xLabel: plan.groupBy, yLabel: label },
        table: { columns: [plan.groupBy, label, ...(agg === "sum" ? ["Share %"] : [])], rows: shown.map((x) => [x.key, Number(x.value.toFixed(2)), ...(agg === "sum" && total ? [Number(((x.value / total) * 100).toFixed(1))] : [])]) },
        recommendations: recs,
      };
    }
    case "count": {
      if (plan.groupBy) {
        const g = groupBy(rows, plan.groupBy, "string", null, "count");
        return { ...base, answer: `There are ${g.length} distinct ${plan.groupBy} value(s) across ${rows.length} rows${filt}.`, chart: { type: "bar", data: g.slice(0, 15) as any, xLabel: plan.groupBy, yLabel: "Rows" }, table: { columns: [plan.groupBy, "Rows"], rows: g.map((x) => [x.key, x.value]) } };
      }
      return { ...base, answer: `The dataset contains ${rows.length} row(s)${filt}.`, stats: { rows: rows.length } };
    }
    case "aggregate": {
      const m = needMetric(); if (m) return m;
      const d = describe(nums(plan.metric!));
      const agg = plan.agg ?? "sum";
      const val = agg === "sum" ? d.sum : agg === "avg" ? d.mean : agg === "min" ? d.min : agg === "max" ? d.max : agg === "median" ? d.median : d.count;
      const chartByGroup = plan.groupBy ? groupBy(rows, plan.groupBy, "string", plan.metric!, agg).slice(0, 12) as { key: string; value: number }[] : null;
      return {
        ...base,
        answer: `${aggLabel[agg]} ${plan.metric}${filt}: ${fmt(val)} (based on ${d.count} non-empty values).${agg === "avg" ? ` Median ${fmt(d.median)}, range ${fmt(d.min)} – ${fmt(d.max)}.` : ""}`,
        stats: { [aggLabel[agg].toLowerCase()]: val, count: d.count, mean: d.mean, median: d.median, min: d.min, max: d.max, std: d.std },
        chart: chartByGroup ? { type: "bar", data: chartByGroup, xLabel: plan.groupBy!, yLabel: `${aggLabel[agg]} ${plan.metric}` } : undefined,
        recommendations: d.std && d.mean && d.std / Math.abs(d.mean) > 0.5 ? [`${plan.metric} varies widely (coefficient of variation ${fmt((d.std / Math.abs(d.mean)) * 100, 0)}%) — segment the analysis by a category for clearer insight.`] : [],
      };
    }
    case "report": case "describe": default: {
      const p = profile(rows, cols);
      const lines: string[] = [`Dataset has ${p.rows} rows and ${p.columns} columns${filt}. Missing cells: ${fmt(p.missingPct)}%. Duplicate rows: ${p.duplicates}.`];
      for (const c of p.cols.filter((c) => c.type === "number").slice(0, 5)) lines.push(`${c.name}: total ${fmt(c.stats?.sum)}, mean ${fmt(c.stats?.mean)}, range ${fmt(c.stats?.min)} – ${fmt(c.stats?.max)}.`);
      for (const c of p.cols.filter((c) => c.type === "string" && c.top?.length).slice(0, 3)) lines.push(`${c.name}: ${c.unique} distinct values; most common "${c.top![0].value}" (${c.top![0].count}).`);
      for (const c of p.cols.filter((c) => c.type === "date" && c.minDate).slice(0, 1)) lines.push(`${c.name} spans ${c.minDate} → ${c.maxDate}.`);
      const recs: string[] = [];
      if (p.duplicates) recs.push(`Remove ${p.duplicates} duplicate row(s) before reporting totals.`);
      const miss = p.cols.filter((c) => c.missingPct > 5);
      if (miss.length) recs.push(`Columns with >5% missing values: ${miss.map((c) => c.name).join(", ")} — impute or exclude.`);
      if (p.invalidCells) recs.push(`${p.invalidCells} value(s) don't match their column type — review in the Data Quality tab.`);
      const firstNum = p.cols.find((c) => c.type === "number"), firstCat = p.cols.find((c) => c.type === "string" && c.unique <= 30);
      const chart = firstNum && firstCat ? { type: "bar" as const, data: groupBy(rows, firstCat.name, "string", firstNum.name, "sum").slice(0, 10) as { key: string; value: number }[], xLabel: firstCat.name, yLabel: `Total ${firstNum.name}` } : undefined;
      return {
        ...base,
        answer: lines.join("\n"),
        table: { columns: ["Column", "Type", "Missing %", "Unique", "Mean", "Min", "Max"], rows: p.cols.map((c) => [c.name, c.type, Number(c.missingPct.toFixed(1)), c.unique, c.stats?.mean != null ? Number(c.stats.mean.toFixed(2)) : null, c.stats?.min ?? c.minDate ?? null, c.stats?.max ?? c.maxDate ?? null]) },
        chart, recommendations: recs.length ? recs : ["Data quality looks good — ready for analysis and forecasting."],
      };
    }
  }
}

/** Pick the most relevant dataset for a question when none is selected. */
export function rankDatasets(question: string, datasets: { id: number; name: string; columns: Col[] }[]) {
  const q = question.toLowerCase(), qt = tokens(q);
  return datasets.map((d) => ({ id: d.id, score: d.columns.reduce((s, c) => s + scoreColumn(q, qt, c), 0) + tokens(d.name).filter((t) => qt.includes(t)).length * 2 })).sort((a, b) => b.score - a.score);
}

export const toDateSafe = toDate;
