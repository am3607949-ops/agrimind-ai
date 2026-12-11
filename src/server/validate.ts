import { bad } from "./http";

type Rule =
  | { type: "string"; required?: boolean; min?: number; max?: number; enum?: string[]; email?: boolean; pattern?: RegExp }
  | { type: "number"; required?: boolean; min?: number; max?: number; int?: boolean }
  | { type: "boolean"; required?: boolean }
  | { type: "date"; required?: boolean }
  | { type: "array"; required?: boolean; max?: number }
  | { type: "object"; required?: boolean };

/** Validate & coerce a request body against a schema. Unknown keys are dropped. */
export function validate<T = any>(body: any, schema: Record<string, Rule>, partial = false): T {
  const out: any = {};
  const errors: Record<string, string> = {};
  const src = body && typeof body === "object" ? body : {};
  for (const [key, rule] of Object.entries(schema)) {
    let v = src[key];
    const missing = v === undefined || v === null || v === "";
    if (missing) {
      if (rule.required && !partial) errors[key] = "is required";
      else if (key in src) out[key] = null;
      continue;
    }
    switch (rule.type) {
      case "string": {
        v = String(v).trim();
        if (rule.min && v.length < rule.min) errors[key] = `must be at least ${rule.min} characters`;
        else if (rule.max && v.length > rule.max) errors[key] = `must be at most ${rule.max} characters`;
        else if (rule.enum && !rule.enum.includes(v)) errors[key] = `must be one of: ${rule.enum.join(", ")}`;
        else if (rule.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) errors[key] = "must be a valid email";
        else if (rule.pattern && !rule.pattern.test(v)) errors[key] = "has an invalid format";
        out[key] = v;
        break;
      }
      case "number": {
        const n = typeof v === "number" ? v : Number(v);
        if (!Number.isFinite(n)) errors[key] = "must be a number";
        else if (rule.int && !Number.isInteger(n)) errors[key] = "must be a whole number";
        else if (rule.min !== undefined && n < rule.min) errors[key] = `must be ≥ ${rule.min}`;
        else if (rule.max !== undefined && n > rule.max) errors[key] = `must be ≤ ${rule.max}`;
        out[key] = n;
        break;
      }
      case "boolean": out[key] = v === true || v === "true" || v === 1; break;
      case "date": {
        const s = String(v).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) errors[key] = "must be a date (YYYY-MM-DD)";
        out[key] = s;
        break;
      }
      case "array":
        if (!Array.isArray(v)) errors[key] = "must be a list";
        else if (rule.max && v.length > rule.max) errors[key] = `must have at most ${rule.max} items`;
        out[key] = v;
        break;
      case "object":
        if (typeof v !== "object" || Array.isArray(v)) errors[key] = "must be an object";
        out[key] = v;
        break;
    }
  }
  if (Object.keys(errors).length) {
    const first = Object.entries(errors)[0];
    throw bad(`${first[0]} ${first[1]}`, errors);
  }
  return out as T;
}

export const GRADES = ["A+", "A", "B", "C"];
export const UNITS = ["kg", "ton", "crate", "bag"];
export const CATEGORIES = ["Vegetables", "Fruits", "Grains", "Legumes", "Industrial Crops", "Herbs & Spices", "Oilseeds"];

export function pageParams(q: Record<string, string>, maxSize = 100) {
  const page = Math.max(1, parseInt(q.page || "1") || 1);
  const pageSize = Math.min(maxSize, Math.max(1, parseInt(q.pageSize || "20") || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
