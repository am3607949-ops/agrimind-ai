import { coerce, describe, isMissing, toNumber, type ColType, type Row } from "./stats";

// Whitelisted, declarative cleaning operations. Never executes user code.
export type CleanOp =
  | { op: "remove_duplicates" }
  | { op: "fill_missing"; column: string; strategy: "mean" | "median" | "mode" | "value" | "drop_rows"; value?: any }
  | { op: "cast"; column: string; type: ColType }
  | { op: "rename"; column: string; to: string }
  | { op: "drop_columns"; columns: string[] }
  | { op: "filter"; column: string; operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "not_empty"; value?: any }
  | { op: "replace"; column: string; find: string; replace: string }
  | { op: "normalize"; column: string; method: "minmax" | "zscore" }
  | { op: "trim_whitespace" }
  | { op: "drop_invalid"; column: string };

export interface Col { name: string; data_type: ColType }

export function applyOps(rowsIn: Row[], colsIn: Col[], ops: CleanOp[]) {
  let rows = rowsIn.map((r) => ({ ...r }));
  let cols = colsIn.map((c) => ({ ...c }));
  const log: string[] = [];
  const need = (name: string) => { if (!cols.find((c) => c.name === name)) throw new Error(`Unknown column "${name}"`); };

  for (const o of ops) {
    const before = rows.length;
    switch (o.op) {
      case "remove_duplicates": {
        const seen = new Set<string>();
        rows = rows.filter((r) => { const k = JSON.stringify(cols.map((c) => r[c.name] ?? null)); if (seen.has(k)) return false; seen.add(k); return true; });
        log.push(`Removed ${before - rows.length} duplicate row(s)`);
        break;
      }
      case "fill_missing": {
        need(o.column);
        const col = cols.find((c) => c.name === o.column)!;
        if (o.strategy === "drop_rows") { rows = rows.filter((r) => !isMissing(r[o.column])); log.push(`Dropped ${before - rows.length} row(s) with missing ${o.column}`); break; }
        let fill: any = o.value;
        if (o.strategy === "mean" || o.strategy === "median") {
          const d = describe(rows.map((r) => toNumber(r[o.column])).filter((v): v is number => v !== null));
          fill = o.strategy === "mean" ? d.mean : d.median;
          if (fill !== null) fill = Math.round(fill * 1000) / 1000;
        } else if (o.strategy === "mode") {
          const f = new Map<string, number>();
          for (const r of rows) if (!isMissing(r[o.column])) f.set(String(r[o.column]), (f.get(String(r[o.column])) ?? 0) + 1);
          fill = [...f.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
          if (fill !== null && col.data_type === "number") fill = Number(fill);
        }
        if (fill === null || fill === undefined) throw new Error(`Could not compute a fill value for "${o.column}"`);
        let n = 0;
        rows = rows.map((r) => (isMissing(r[o.column]) ? (n++, { ...r, [o.column]: fill }) : r));
        log.push(`Filled ${n} missing value(s) in ${o.column} with ${o.strategy === "value" ? JSON.stringify(fill) : `${o.strategy} (${fill})`}`);
        break;
      }
      case "cast": {
        need(o.column);
        let bad = 0;
        rows = rows.map((r) => { const v = coerce(r[o.column], o.type); if (v === null && !isMissing(r[o.column])) bad++; return { ...r, [o.column]: v }; });
        cols = cols.map((c) => (c.name === o.column ? { ...c, data_type: o.type } : c));
        log.push(`Converted ${o.column} to ${o.type}${bad ? ` (${bad} value(s) could not be converted and became empty)` : ""}`);
        break;
      }
      case "rename": {
        need(o.column);
        const to = String(o.to ?? "").trim();
        if (!to) throw new Error("New column name is required");
        if (cols.find((c) => c.name === to)) throw new Error(`Column "${to}" already exists`);
        cols = cols.map((c) => (c.name === o.column ? { ...c, name: to } : c));
        rows = rows.map((r) => { const { [o.column]: v, ...rest } = r; return { ...rest, [to]: v }; });
        log.push(`Renamed ${o.column} → ${to}`);
        break;
      }
      case "drop_columns": {
        o.columns.forEach(need);
        cols = cols.filter((c) => !o.columns.includes(c.name));
        rows = rows.map((r) => { const x = { ...r }; for (const c of o.columns) delete x[c]; return x; });
        log.push(`Removed column(s): ${o.columns.join(", ")}`);
        break;
      }
      case "filter": {
        need(o.column);
        const col = cols.find((c) => c.name === o.column)!;
        const num = col.data_type === "number";
        rows = rows.filter((r) => {
          const v = r[o.column];
          if (o.operator === "not_empty") return !isMissing(v);
          if (isMissing(v)) return false;
          const a = num ? toNumber(v) : String(v).toLowerCase();
          const b = num ? toNumber(o.value) : String(o.value ?? "").toLowerCase();
          if (a === null || b === null) return false;
          switch (o.operator) {
            case "eq": return a === b; case "neq": return a !== b;
            case "gt": return a > b; case "gte": return a >= b; case "lt": return a < b; case "lte": return a <= b;
            case "contains": return String(a).includes(String(b));
          }
          return true;
        });
        log.push(`Filter ${o.column} ${o.operator} ${o.value ?? ""}: kept ${rows.length} of ${before} rows`);
        break;
      }
      case "replace": {
        need(o.column);
        let n = 0;
        rows = rows.map((r) => {
          if (isMissing(r[o.column]) && o.find !== "") return r;
          const s = String(r[o.column] ?? "");
          if (s === o.find) { n++; return { ...r, [o.column]: o.replace }; }
          return r;
        });
        log.push(`Replaced ${n} value(s) "${o.find}" → "${o.replace}" in ${o.column}`);
        break;
      }
      case "normalize": {
        need(o.column);
        const nums = rows.map((r) => toNumber(r[o.column])).filter((v): v is number => v !== null);
        const d = describe(nums);
        if (d.min === null || d.max === null || d.mean === null) throw new Error(`"${o.column}" has no numeric values to normalize`);
        rows = rows.map((r) => {
          const v = toNumber(r[o.column]);
          if (v === null) return r;
          const nv = o.method === "minmax" ? (d.max! === d.min! ? 0 : (v - d.min!) / (d.max! - d.min!)) : d.std ? (v - d.mean!) / d.std : 0;
          return { ...r, [o.column]: Math.round(nv * 10000) / 10000 };
        });
        cols = cols.map((c) => (c.name === o.column ? { ...c, data_type: "number" } : c));
        log.push(`Normalized ${o.column} using ${o.method === "minmax" ? "min–max scaling (0–1)" : "z-score standardization"}`);
        break;
      }
      case "trim_whitespace": {
        rows = rows.map((r) => { const x: Row = {}; for (const [k, v] of Object.entries(r)) x[k] = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v; return x; });
        log.push("Trimmed whitespace in text values");
        break;
      }
      case "drop_invalid": {
        need(o.column);
        const col = cols.find((c) => c.name === o.column)!;
        rows = rows.filter((r) => isMissing(r[o.column]) || coerce(r[o.column], col.data_type) !== null);
        log.push(`Dropped ${before - rows.length} row(s) with invalid ${col.data_type} values in ${o.column}`);
        break;
      }
      default: throw new Error(`Unsupported operation`);
    }
  }
  return { rows, cols, log };
}
