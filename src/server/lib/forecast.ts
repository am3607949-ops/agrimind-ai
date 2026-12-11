// Time-series forecasting: ordinary-least-squares trend × multiplicative
// monthly seasonality, with a hold-out backtest for honest error metrics.
export interface Point { period: string; value: number } // period = 'YYYY-MM'

export const addMonths = (p: string, n: number) => {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const monthIdx = (p: string) => { const [y, m] = p.split("-").map(Number); return y * 12 + (m - 1); };

function ols(xs: number[], ys: number[]) {
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  return { slope, intercept: my - slope * mx };
}

interface Model { predict: (p: string) => number; residualStd: number; method: string; seasonal: boolean }

function fit(series: Point[]): Model {
  const x0 = monthIdx(series[0].period);
  const xs = series.map((p) => monthIdx(p.period) - x0), ys = series.map((p) => p.value);
  const { slope, intercept } = ols(xs, ys);
  const seasonal = series.length >= 24;
  const idx = new Array(12).fill(1);
  if (seasonal) {
    const sums = new Array(12).fill(0), counts = new Array(12).fill(0);
    series.forEach((p, i) => { const t = intercept + slope * xs[i]; if (t > 0) { const m = monthIdx(p.period) % 12; sums[m] += p.value / t; counts[m]++; } });
    for (let m = 0; m < 12; m++) idx[m] = counts[m] ? sums[m] / counts[m] : 1;
    const mean = idx.reduce((a, b) => a + b, 0) / 12;
    for (let m = 0; m < 12; m++) idx[m] /= mean;
  }
  const predict = (p: string) => { const x = monthIdx(p) - x0; return (intercept + slope * x) * idx[monthIdx(p) % 12]; };
  const res = series.map((p) => p.value - predict(p.period));
  const residualStd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / Math.max(1, res.length - 2));
  return { predict, residualStd, seasonal, method: seasonal ? "Linear trend × monthly seasonal index (OLS)" : "Linear trend (OLS)" };
}

export interface ForecastResult {
  status: "ok" | "insufficient";
  message?: string;
  method?: string;
  history: Point[];
  forecast: { period: string; value: number; lower: number; upper: number }[];
  metrics?: { mape: number | null; mae: number; holdout: number; trainPoints: number; r2: number | null };
  trend?: { direction: "rising" | "falling" | "stable"; monthlyChangePct: number };
}

export const MIN_POINTS = 6;

export function forecast(series: Point[], horizon = 6): ForecastResult {
  const s = [...series].sort((a, b) => a.period.localeCompare(b.period));
  if (s.length < MIN_POINTS) {
    return { status: "insufficient", history: s, forecast: [], message: `Only ${s.length} monthly data point(s) available; at least ${MIN_POINTS} are needed for a trend model.` };
  }
  // Backtest: hold out the last min(6, 20%) points
  const hold = Math.max(1, Math.min(6, Math.floor(s.length * 0.2)));
  const train = s.slice(0, -hold), test = s.slice(-hold);
  let metrics: ForecastResult["metrics"] | undefined;
  if (train.length >= MIN_POINTS) {
    const m = fit(train);
    const errs = test.map((p) => ({ e: Math.abs(p.value - m.predict(p.period)), pct: p.value ? Math.abs((p.value - m.predict(p.period)) / p.value) : null }));
    const pcts = errs.map((e) => e.pct).filter((v): v is number => v !== null);
    metrics = { mae: errs.reduce((a, e) => a + e.e, 0) / errs.length, mape: pcts.length ? (pcts.reduce((a, b) => a + b, 0) / pcts.length) * 100 : null, holdout: hold, trainPoints: train.length, r2: null };
  }
  const model = fit(s);
  const mean = s.reduce((a, p) => a + p.value, 0) / s.length;
  const ssTot = s.reduce((a, p) => a + (p.value - mean) ** 2, 0);
  const ssRes = s.reduce((a, p) => a + (p.value - model.predict(p.period)) ** 2, 0);
  if (metrics) metrics.r2 = ssTot ? 1 - ssRes / ssTot : null;
  const last = s[s.length - 1].period;
  const out = [];
  for (let h = 1; h <= horizon; h++) {
    const p = addMonths(last, h);
    const v = Math.max(0, model.predict(p));
    const band = 1.96 * model.residualStd * Math.sqrt(1 + h / s.length);
    out.push({ period: p, value: v, lower: Math.max(0, v - band), upper: v + band });
  }
  const first = model.predict(s[0].period), lastFit = model.predict(last);
  const monthly = first > 0 ? (Math.pow(Math.max(lastFit, 0.0001) / first, 1 / Math.max(1, s.length - 1)) - 1) * 100 : 0;
  return {
    status: "ok", method: model.method, history: s, forecast: out, metrics,
    trend: { direction: monthly > 0.3 ? "rising" : monthly < -0.3 ? "falling" : "stable", monthlyChangePct: monthly },
  };
}

/** Collapse dated observations into monthly points using the given reducer. */
export function monthly(rows: { d: string; v: number }[], reducer: "avg" | "sum" = "avg"): Point[] {
  const m = new Map<string, number[]>();
  for (const r of rows) { const k = String(r.d).slice(0, 7); (m.get(k) ?? m.set(k, []).get(k)!).push(r.v); }
  return [...m.entries()].map(([period, vs]) => ({ period, value: reducer === "sum" ? vs.reduce((a, b) => a + b, 0) : vs.reduce((a, b) => a + b, 0) / vs.length })).sort((a, b) => a.period.localeCompare(b.period));
}
