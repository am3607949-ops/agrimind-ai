// Descriptive statistics, type inference and aggregation over row objects.
export type ColType = "number" | "string" | "date" | "boolean";
export type Row = Record<string, any>;

export const isMissing = (v: any) => v === null || v === undefined || (typeof v === "string" && (v.trim() === "" || /^(na|n\/a|null|nan|none|-)$/i.test(v.trim())));

export function toNumber(v: any): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean" || isMissing(v)) return null;
  const s = String(v).trim().replace(/[,$€£%\s]/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function toDate(v: any): string | null {
  if (isMissing(v)) return null;
  if (v instanceof Date) return isNaN(+v) ? null : v.toISOString().slice(0, 10);
  const s = String(v).trim();
  if (/^\d{4}-\d{1,2}(-\d{1,2})?([ T].*)?$/.test(s) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(s) || /^[A-Za-z]{3,9} \d{1,2},? \d{4}$/.test(s)) {
    let str = s;
    if (/^\d{4}-\d{1,2}$/.test(s)) str = s + "-01";
    const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) str = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; // day-first
    const d = new Date(str.length === 10 ? str + "T00:00:00Z" : str);
    return isNaN(+d) ? null : d.toISOString().slice(0, 10);
  }
  return null;
}
export const toBool = (v: any): boolean | null => {
  if (typeof v === "boolean") return v;
  const s = String(v ?? "").trim().toLowerCase();
  return ["true", "yes", "y", "1"].includes(s) ? true : ["false", "no", "n", "0"].includes(s) ? false : null;
};

export function inferType(values: any[]): ColType {
  const present = values.filter((v) => !isMissing(v)).slice(0, 500);
  if (!present.length) return "string";
  const share = (fn: (v: any) => any) => present.filter((v) => fn(v) !== null).length / present.length;
  if (present.every((v) => typeof v === "boolean") || (share(toBool) === 1 && present.some((v) => /^(true|false|yes|no)$/i.test(String(v))))) return "boolean";
  if (share(toNumber) >= 0.8) return "number";
  if (share(toDate) >= 0.8) return "date";
  return "string";
}
export function coerce(v: any, t: ColType): any {
  if (isMissing(v)) return null;
  if (t === "number") return toNumber(v);
  if (t === "date") return toDate(v);
  if (t === "boolean") return toBool(v);
  return String(v);
}
export const isValidFor = (v: any, t: ColType) => isMissing(v) || coerce(v, t) !== null;

export function describe(nums: number[]) {
  const n = nums.length;
  if (!n) return { count: 0, sum: 0, mean: null, median: null, mode: null, min: null, max: null, std: null, q1: null, q3: null };
  const s = [...nums].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0), mean = sum / n;
  const q = (p: number) => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const freq = new Map<number, number>();
  let mode = s[0], best = 0;
  for (const v of s) { const c = (freq.get(v) ?? 0) + 1; freq.set(v, c); if (c > best) { best = c; mode = v; } }
  const std = n > 1 ? Math.sqrt(s.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0;
  return { count: n, sum, mean, median: q(0.5), mode: best > 1 ? mode : null, min: s[0], max: s[n - 1], std, q1: q(0.25), q3: q(0.75) };
}

export function pearson(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

export interface ColumnProfile {
  name: string; type: ColType; missing: number; missingPct: number; unique: number; invalid: number;
  stats?: ReturnType<typeof describe>; top?: { value: string; count: number }[]; minDate?: string | null; maxDate?: string | null;
}
export function profile(rows: Row[], columns: { name: string; data_type: ColType }[]) {
  const n = rows.length;
  const cols: ColumnProfile[] = columns.map((c) => {
    const vals = rows.map((r) => r[c.name]);
    const missing = vals.filter(isMissing).length;
    const invalid = vals.filter((v) => !isValidFor(v, c.data_type)).length;
    const uniq = new Set(vals.filter((v) => !isMissing(v)).map(String));
    const p: ColumnProfile = { name: c.name, type: c.data_type, missing, missingPct: n ? (missing / n) * 100 : 0, unique: uniq.size, invalid };
    if (c.data_type === "number") p.stats = describe(vals.map(toNumber).filter((v): v is number => v !== null));
    if (c.data_type === "string" || c.data_type === "boolean") {
      const f = new Map<string, number>();
      for (const v of vals) if (!isMissing(v)) f.set(String(v), (f.get(String(v)) ?? 0) + 1);
      p.top = [...f.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, count]) => ({ value, count }));
    }
    if (c.data_type === "date") {
      const d = vals.map(toDate).filter(Boolean).sort() as string[];
      p.minDate = d[0] ?? null; p.maxDate = d[d.length - 1] ?? null;
    }
    return p;
  });
  const seen = new Set<string>();
  let duplicates = 0;
  for (const r of rows) {
    const key = JSON.stringify(columns.map((c) => r[c.name] ?? null));
    if (seen.has(key)) duplicates++; else seen.add(key);
  }
  const totalCells = n * columns.length;
  const totalMissing = cols.reduce((a, c) => a + c.missing, 0);
  return { rows: n, columns: columns.length, duplicates, missingCells: totalMissing, missingPct: totalCells ? (totalMissing / totalCells) * 100 : 0, invalidCells: cols.reduce((a, c) => a + c.invalid, 0), cols };
}

export type Agg = "sum" | "avg" | "count" | "min" | "max" | "median";
export function aggregate(vals: number[], agg: Agg): number | null {
  if (agg === "count") return vals.length;
  if (!vals.length) return null;
  const d = describe(vals);
  return agg === "sum" ? d.sum : agg === "avg" ? d.mean : agg === "min" ? d.min : agg === "max" ? d.max : d.median;
}

/** Group rows by a key (with optional date bucketing) and aggregate a numeric column. */
export function groupBy(rows: Row[], key: string, keyType: ColType, value: string | null, agg: Agg, bucket: "day" | "month" | "year" = "month") {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    let k: string | null;
    if (keyType === "date") {
      const d = toDate(r[key]);
      k = d ? (bucket === "year" ? d.slice(0, 4) : bucket === "month" ? d.slice(0, 7) : d) : null;
    } else k = isMissing(r[key]) ? null : String(r[key]);
    if (k === null) continue;
    const arr = groups.get(k) ?? [];
    if (agg === "count" && !value) arr.push(1);
    else { const n = value ? toNumber(r[value]) : null; if (n !== null) arr.push(n); else if (agg === "count") arr.push(1); }
    groups.set(k, arr);
  }
  const out = [...groups.entries()].map(([k, vals]) => ({ key: k, value: agg === "count" ? vals.length : aggregate(vals, agg) }));
  if (keyType === "date" || keyType === "number") out.sort((a, b) => (keyType === "number" ? Number(a.key) - Number(b.key) : a.key.localeCompare(b.key)));
  else out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  return out;
}

export function histogram(vals: number[], bins = 12) {
  if (!vals.length) return [];
  const min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) return [{ key: String(min), value: vals.length, from: min, to: max }];
  const w = (max - min) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ from: min + i * w, to: min + (i + 1) * w, value: 0, key: "" }));
  for (const v of vals) out[Math.min(bins - 1, Math.floor((v - min) / w))].value++;
  const fmt = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toString() : n.toFixed(2));
  for (const b of out) b.key = `${fmt(b.from)}–${fmt(b.to)}`;
  return out;
}

export function outliersIQR(vals: number[]) {
  const d = describe(vals);
  if (d.q1 === null || d.q3 === null) return { low: null, high: null, values: [] as number[] };
  const iqr = d.q3 - d.q1, low = d.q1 - 1.5 * iqr, high = d.q3 + 1.5 * iqr;
  return { low, high, values: vals.filter((v) => v < low || v > high) };
}
