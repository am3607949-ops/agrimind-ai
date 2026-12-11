import { many, one } from "../db";
import { bad, forbidden, notFound, type Router } from "../http";
import { logActivity, notify, round } from "../lib/common";
import { forecast, monthly } from "../lib/forecast";
import { describe } from "../lib/stats";
import { pageParams, validate } from "../validate";

const TONS = (q = "quantity", u = "unit") => `(CASE ${u} WHEN 'kg' THEN ${q}/1000.0 WHEN 'crate' THEN ${q}*0.02 WHEN 'bag' THEN ${q}*0.05 ELSE ${q} END)`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Small helper that builds a parameterised WHERE clause. */
class Where {
  parts: string[] = []; params: unknown[] = [];
  add(sql: string, v: unknown) { if (v === undefined || v === null || v === "") return this; this.params.push(v); this.parts.push(sql.replace("?", `$${this.params.length}`)); return this; }
  raw(sql: string) { this.parts.push(sql); return this; }
  get sql() { return this.parts.length ? `WHERE ${this.parts.join(" AND ")}` : ""; }
}

export function analyticsRoutes(r: Router) {
  // ================= ROLE DASHBOARDS =================
  r.get("/dashboard", async ({ db, user }) => {
    const id = user.id;
    if (user.role === "farmer") {
      const k = await one(db, `SELECT
        (SELECT COUNT(*)::int FROM crops WHERE farmer_id=$1 AND status<>'archived') AS total_crops,
        (SELECT COALESCE(SUM(${TONS()}),0)::float8 FROM crops WHERE farmer_id=$1 AND status='available') AS available_tons,
        (SELECT COALESCE(SUM(quantity*expected_price),0)::float8 FROM crops WHERE farmer_id=$1 AND status IN ('available','reserved')) AS estimated_value,
        (SELECT COUNT(*)::int FROM offers WHERE farmer_id=$1 AND status='pending') AS pending_offers,
        (SELECT COUNT(*)::int FROM orders WHERE farmer_id=$1 AND status NOT IN ('completed','cancelled')) AS active_orders,
        (SELECT COUNT(*)::int FROM orders WHERE farmer_id=$1 AND status='completed') AS completed_orders,
        (SELECT COALESCE(SUM(total_amount),0)::float8 FROM orders WHERE farmer_id=$1 AND status='completed') AS revenue,
        (SELECT COUNT(*)::int FROM matching_results m JOIN factory_requests fr ON fr.id=m.request_id WHERE m.farmer_id=$1 AND fr.status='open') AS opportunities,
        (SELECT AVG(rating)::float8 FROM reviews WHERE reviewee_id=$1) AS rating`, [id]);
      const cropValue = await many(db, `SELECT name, SUM(quantity*expected_price)::float8 AS value, SUM(${TONS()})::float8 AS tons FROM crops WHERE farmer_id=$1 AND status IN ('available','reserved') GROUP BY name ORDER BY value DESC LIMIT 8`, [id]);
      const production = await many(db, `SELECT to_char(period,'YYYY-MM') AS period, SUM(quantity_tons)::float8 AS tons FROM production_history WHERE farmer_id=$1 GROUP BY 1 ORDER BY 1`, [id]);
      const income = await many(db, `SELECT to_char(completed_at,'YYYY-MM') AS period, SUM(total_amount)::float8 AS value FROM orders WHERE farmer_id=$1 AND status='completed' GROUP BY 1 ORDER BY 1`, [id]);
      const recentOffers = await many(db, `SELECT o.id, o.quantity, o.unit, o.price_per_unit, o.status, o.created_at, c.name AS crop_name, u.name AS factory_name FROM offers o JOIN crops c ON c.id=o.crop_id JOIN users u ON u.id=o.factory_id WHERE o.farmer_id=$1 ORDER BY o.created_at DESC LIMIT 5`, [id]);
      const upcoming = await many(db, `SELECT id, name, harvest_date, quantity, unit FROM crops WHERE farmer_id=$1 AND harvest_date >= CURRENT_DATE ORDER BY harvest_date LIMIT 5`, [id]);
      return { role: "farmer", kpis: k, cropValue, production, income, recentOffers, upcoming };
    }
    if (user.role === "factory") {
      const k = await one(db, `SELECT
        (SELECT COUNT(*)::int FROM factory_requests WHERE factory_id=$1 AND status='open') AS open_requests,
        (SELECT COUNT(*)::int FROM factory_requests WHERE factory_id=$1) AS total_requests,
        (SELECT COUNT(*)::int FROM offers WHERE factory_id=$1 AND status='pending') AS pending_offers,
        (SELECT COUNT(*)::int FROM orders WHERE factory_id=$1 AND status NOT IN ('completed','cancelled')) AS active_orders,
        (SELECT COUNT(*)::int FROM orders WHERE factory_id=$1 AND status='completed') AS completed_orders,
        (SELECT COALESCE(SUM(total_amount),0)::float8 FROM orders WHERE factory_id=$1 AND status<>'cancelled') AS total_spend,
        (SELECT AVG(m.score)::float8 FROM matching_results m JOIN factory_requests fr ON fr.id=m.request_id WHERE fr.factory_id=$1) AS avg_match,
        (SELECT COUNT(*)::int FROM matching_results m JOIN factory_requests fr ON fr.id=m.request_id WHERE fr.factory_id=$1 AND fr.status='open' AND m.score>=70) AS strong_matches`, [id]);
      const spendByCrop = await many(db, `SELECT crop_name AS name, SUM(total_amount)::float8 AS value FROM orders WHERE factory_id=$1 AND status<>'cancelled' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [id]);
      const trend = await many(db, `SELECT to_char(period,'YYYY-MM') AS period, SUM(quantity_tons)::float8 AS tons FROM demand_history WHERE factory_id=$1 GROUP BY 1 ORDER BY 1`, [id]);
      const suppliers = await many(db, `SELECT u.id, u.name, COUNT(DISTINCT o.id)::int AS orders, SUM(o.total_amount)::float8 AS value, (SELECT AVG(rating)::float8 FROM reviews r WHERE r.reviewee_id=u.id) AS rating,
          AVG(CASE WHEN o.completed_at IS NOT NULL THEN EXTRACT(EPOCH FROM (o.completed_at - o.created_at))/86400 END)::float8 AS avg_days
        FROM orders o JOIN users u ON u.id=o.farmer_id WHERE o.factory_id=$1 AND o.status<>'cancelled' GROUP BY u.id, u.name ORDER BY value DESC LIMIT 8`, [id]);
      const recentOrders = await many(db, `SELECT o.id, o.crop_name, o.quantity, o.unit, o.total_amount, o.status, o.created_at, u.name AS farmer_name FROM orders o JOIN users u ON u.id=o.farmer_id WHERE o.factory_id=$1 ORDER BY o.created_at DESC LIMIT 6`, [id]);
      return { role: "factory", kpis: k, spendByCrop, trend, suppliers, recentOrders };
    }
    if (user.role === "supplier") {
      const k = await one(db, `SELECT
        (SELECT COUNT(*)::int FROM vehicles WHERE supplier_id=$1) AS vehicles,
        (SELECT COUNT(*)::int FROM vehicles WHERE supplier_id=$1 AND available) AS available_vehicles,
        (SELECT COALESCE(SUM(capacity_tons),0)::float8 FROM vehicles WHERE supplier_id=$1) AS fleet_capacity,
        (SELECT COUNT(*)::int FROM shipments WHERE supplier_id=$1 AND status IN ('assigned','picked_up','in_transit')) AS active_shipments,
        (SELECT COUNT(*)::int FROM shipments WHERE supplier_id=$1 AND status='delivered') AS delivered,
        (SELECT COALESCE(SUM(cost),0)::float8 FROM shipments WHERE supplier_id=$1 AND status='delivered') AS revenue,
        (SELECT COALESCE(SUM(distance_km),0)::float8 FROM shipments WHERE supplier_id=$1 AND status='delivered') AS km,
        (SELECT AVG(rating)::float8 FROM reviews WHERE reviewee_id=$1) AS rating`, [id]);
      const byStatus = await many(db, `SELECT status AS name, COUNT(*)::int AS value FROM shipments WHERE supplier_id=$1 GROUP BY 1`, [id]);
      const revenue = await many(db, `SELECT to_char(delivered_at,'YYYY-MM') AS period, SUM(cost)::float8 AS value FROM shipments WHERE supplier_id=$1 AND status='delivered' GROUP BY 1 ORDER BY 1`, [id]);
      const active = await many(db, `SELECT s.*, o.crop_name, o.quantity, o.unit, v.name AS vehicle_name FROM shipments s JOIN orders o ON o.id=s.order_id LEFT JOIN vehicles v ON v.id=s.vehicle_id WHERE s.supplier_id=$1 AND s.status IN ('assigned','picked_up','in_transit') ORDER BY s.eta`, [id]);
      return { role: "supplier", kpis: k, byStatus, revenue, active };
    }
    // admin
    const k = await one(db, `SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM users WHERE role='farmer') AS farmers,
      (SELECT COUNT(*)::int FROM users WHERE role='factory') AS factories,
      (SELECT COUNT(*)::int FROM users WHERE role='supplier') AS suppliers,
      (SELECT COUNT(*)::int FROM users WHERE verified=false) AS unverified,
      (SELECT COUNT(*)::int FROM crops) AS crops,
      (SELECT COUNT(*)::int FROM factory_requests) AS requests,
      (SELECT COUNT(*)::int FROM orders) AS orders,
      (SELECT COUNT(*)::int FROM orders WHERE status='completed') AS completed,
      (SELECT COALESCE(SUM(total_amount),0)::float8 FROM orders WHERE status='completed') AS gmv,
      (SELECT COALESCE(SUM(platform_fee),0)::float8 FROM orders WHERE status='completed') AS revenue,
      (SELECT COUNT(*)::int FROM datasets) AS datasets,
      (SELECT COUNT(*)::int FROM contact_messages WHERE handled=false) AS open_messages`);
    const byRole = await many(db, `SELECT role AS name, COUNT(*)::int AS value FROM users GROUP BY 1`);
    const ordersByStatus = await many(db, `SELECT status AS name, COUNT(*)::int AS value FROM orders GROUP BY 1`);
    const signups = await many(db, `SELECT to_char(created_at,'YYYY-MM') AS period, COUNT(*)::int AS value FROM users GROUP BY 1 ORDER BY 1`);
    const gmv = await many(db, `SELECT to_char(created_at,'YYYY-MM') AS period, SUM(total_amount)::float8 AS value, SUM(platform_fee)::float8 AS fee FROM orders WHERE status<>'cancelled' GROUP BY 1 ORDER BY 1`);
    const activity = await many(db, `SELECT a.id, a.action, a.entity, a.entity_id, a.created_at, u.name FROM activity_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 8`);
    return { role: "admin", kpis: k, byRole, ordersByStatus, signups, gmv, activity };
  });

  // ================= POWER BI-STYLE ANALYTICS =================
  r.get("/analytics/filters", async ({ db }) => ({
    crops: (await many(db, `SELECT DISTINCT name FROM (SELECT crop_name AS name FROM production_history UNION SELECT name FROM crops UNION SELECT crop_name FROM market_prices) t ORDER BY 1`)).map((x: any) => x.name),
    regions: (await many(db, `SELECT DISTINCT region FROM (SELECT region FROM production_history UNION SELECT region FROM crops WHERE region IS NOT NULL UNION SELECT region FROM market_prices) t ORDER BY 1`)).map((x: any) => x.region),
    farmers: await many(db, `SELECT id, name FROM users WHERE role='farmer' ORDER BY name`),
    factories: await many(db, `SELECT u.id, COALESCE(fp.company_name, u.name) AS name FROM users u LEFT JOIN factory_profiles fp ON fp.user_id=u.id WHERE role='factory' ORDER BY 2`),
    grades: ["A+", "A", "B", "C"],
    range: await one(db, `SELECT to_char(MIN(period),'YYYY-MM-DD') AS min, to_char(MAX(period),'YYYY-MM-DD') AS max FROM production_history`),
  }));

  r.get("/analytics/overview", async ({ db, query: q }) => {
    const from = q.from || null, to = q.to || null;
    const ph = new Where().add(`period >= ?`, from).add(`period <= ?`, to).add(`lower(crop_name)=lower(?)`, q.crop).add(`region=?`, q.region).add(`farmer_id=?`, q.farmer ? Number(q.farmer) : null);
    const dh = new Where().add(`period >= ?`, from).add(`period <= ?`, to).add(`lower(crop_name)=lower(?)`, q.crop).add(`region=?`, q.region).add(`factory_id=?`, q.factory ? Number(q.factory) : null);
    const mp = new Where().add(`recorded_on >= ?`, from).add(`recorded_on <= ?`, to).add(`lower(crop_name)=lower(?)`, q.crop).add(`region=?`, q.region);
    const cr = new Where().raw(`status='available'`).add(`lower(name)=lower(?)`, q.crop).add(`region=?`, q.region).add(`farmer_id=?`, q.farmer ? Number(q.farmer) : null).add(`quality_grade=?`, q.grade);
    const rq = new Where().raw(`status='open'`).add(`lower(crop_name)=lower(?)`, q.crop).add(`region=?`, q.region).add(`factory_id=?`, q.factory ? Number(q.factory) : null).add(`quality_grade=?`, q.grade);
    const od = new Where().raw(`o.status<>'cancelled'`).add(`o.created_at >= ?`, from).add(`o.created_at <= (?::date + 1)`, to).add(`lower(o.crop_name)=lower(?)`, q.crop).add(`o.farmer_id=?`, q.farmer ? Number(q.farmer) : null).add(`o.factory_id=?`, q.factory ? Number(q.factory) : null);
    const [prod, dem, price, supply, openDemand, trade] = await Promise.all([
      one(db, `SELECT COALESCE(SUM(quantity_tons),0)::float8 AS v, COUNT(*)::int AS n FROM production_history ${ph.sql}`, ph.params),
      one(db, `SELECT COALESCE(SUM(quantity_tons),0)::float8 AS v FROM demand_history ${dh.sql}`, dh.params),
      one(db, `SELECT AVG(price)::float8 AS v FROM market_prices ${mp.sql}`, mp.params),
      one(db, `SELECT COALESCE(SUM(${TONS()}),0)::float8 AS v, COUNT(*)::int AS n FROM crops ${cr.sql}`, cr.params),
      one(db, `SELECT COALESCE(SUM(${TONS()}),0)::float8 AS v, COUNT(*)::int AS n FROM factory_requests ${rq.sql}`, rq.params),
      one(db, `SELECT COALESCE(SUM(o.total_amount),0)::float8 AS v, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE o.status='completed')::int AS completed FROM orders o ${od.sql}`, od.params),
    ]);
    const prodMonthly = await many(db, `SELECT to_char(period,'YYYY-MM') AS period, SUM(quantity_tons)::float8 AS production FROM production_history ${ph.sql} GROUP BY 1 ORDER BY 1`, ph.params);
    const demMonthly = await many(db, `SELECT to_char(period,'YYYY-MM') AS period, SUM(quantity_tons)::float8 AS demand FROM demand_history ${dh.sql} GROUP BY 1 ORDER BY 1`, dh.params);
    const map = new Map<string, any>();
    for (const p of prodMonthly) map.set(p.period, { period: p.period, production: round(p.production, 1), demand: 0 });
    for (const d of demMonthly) map.set(d.period, { ...(map.get(d.period) ?? { period: d.period, production: 0 }), demand: round(d.demand, 1) });
    const supplyDemand = [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
    const cropDist = await many(db, `SELECT crop_name AS name, SUM(quantity_tons)::float8 AS value FROM production_history ${ph.sql} GROUP BY 1 ORDER BY 2 DESC`, ph.params);
    const regional = await many(db, `SELECT region AS name, SUM(quantity_tons)::float8 AS value, COUNT(DISTINCT farmer_id)::int AS farmers FROM production_history ${ph.sql} GROUP BY 1 ORDER BY 2 DESC`, ph.params);
    const prices = await many(db, `SELECT crop_name AS name, AVG(price)::float8 AS value, MIN(price)::float8 AS min, MAX(price)::float8 AS max FROM market_prices ${mp.sql} GROUP BY 1 ORDER BY 2 DESC`, mp.params);
    const priceTrend = await many(db, `SELECT to_char(recorded_on,'YYYY-MM') AS period, crop_name, AVG(price)::float8 AS price FROM market_prices ${mp.sql} GROUP BY 1,2 ORDER BY 1`, mp.params);
    const farmerPerf = await many(db, `SELECT u.name, SUM(p.quantity_tons)::float8 AS value FROM production_history p JOIN users u ON u.id=p.farmer_id ${ph.sql.replace(/\b(period|crop_name|region|farmer_id)\b/g, "p.$1")} GROUP BY u.name ORDER BY 2 DESC LIMIT 10`, ph.params);
    const factoryTrend = await many(db, `SELECT to_char(d.period,'YYYY-MM') AS period, COALESCE(fp.company_name,u.name) AS factory, SUM(d.quantity_tons)::float8 AS tons FROM demand_history d JOIN users u ON u.id=d.factory_id LEFT JOIN factory_profiles fp ON fp.user_id=d.factory_id ${dh.sql.replace(/\b(period|crop_name|region|factory_id)\b/g, "d.$1")} GROUP BY 1,2 ORDER BY 1`, dh.params);
    const supplyVsDemandByCrop = await many(db, `SELECT name, SUM(supply)::float8 AS supply, SUM(demand)::float8 AS demand FROM (
        SELECT name, ${TONS()} AS supply, 0 AS demand FROM crops ${cr.sql}
        UNION ALL SELECT crop_name, 0, ${TONS()} FROM factory_requests ${rq.sql.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + cr.params.length}`)}
      ) t GROUP BY name ORDER BY 3 DESC, 2 DESC`, [...cr.params, ...rq.params]);
    const grades = await many(db, `SELECT quality_grade AS name, SUM(${TONS()})::float8 AS value FROM crops ${cr.sql} GROUP BY 1 ORDER BY 1`, cr.params);
    // Pivot price trend to wide format for the top 5 crops
    const topCrops = prices.slice(0, 5).map((p: any) => p.name);
    const pt = new Map<string, any>();
    for (const row of priceTrend) if (topCrops.includes(row.crop_name)) pt.set(row.period, { ...(pt.get(row.period) ?? { period: row.period }), [row.crop_name]: round(row.price, 0) });
    const demo = await one(db, `SELECT (SELECT COUNT(*) FILTER (WHERE is_demo)::float8 / GREATEST(COUNT(*),1) FROM production_history) AS demo_share`);
    return {
      kpis: { production: prod.v, demand: dem.v, avgPrice: price.v, availableSupply: supply.v, openDemand: openDemand.v, openRequests: openDemand.n, tradeValue: trade.v, orders: trade.n, completed: trade.completed, gap: openDemand.v - supply.v },
      supplyDemand, cropDist, regional, prices, priceTrend: [...pt.values()].sort((a, b) => a.period.localeCompare(b.period)), topCrops,
      farmerPerf, factoryTrend, supplyVsDemandByCrop, grades, demoShare: demo.demo_share,
    };
  });

  // ================= PREDICTIONS =================
  r.get("/predictions/options", async ({ db }) => ({
    priceCrops: (await many(db, `SELECT crop_name AS c, COUNT(DISTINCT to_char(recorded_on,'YYYY-MM'))::int AS months FROM market_prices GROUP BY 1 ORDER BY 1`)),
    productionCrops: (await many(db, `SELECT crop_name AS c, COUNT(DISTINCT period)::int AS months FROM production_history GROUP BY 1 ORDER BY 1`)),
    demandCrops: (await many(db, `SELECT crop_name AS c, COUNT(DISTINCT period)::int AS months FROM demand_history GROUP BY 1 ORDER BY 1`)),
    regions: (await many(db, `SELECT DISTINCT region FROM market_prices ORDER BY 1`)).map((x: any) => x.region),
  }));

  const runForecast = async (db: any, kind: "price" | "production" | "demand", crop: string, region: string | undefined, horizon: number) => {
    const table = kind === "price" ? "market_prices" : kind === "production" ? "production_history" : "demand_history";
    const dcol = kind === "price" ? "recorded_on" : "period", vcol = kind === "price" ? "price" : "quantity_tons";
    const w = new Where().add(`lower(crop_name)=lower(?)`, crop).add(`region=?`, region);
    const rows = await many(db, `SELECT to_char(${dcol},'YYYY-MM-DD') AS d, ${vcol}::float8 AS v, is_demo FROM ${table} ${w.sql}`, w.params);
    const series = monthly(rows.map((x: any) => ({ d: x.d, v: x.v })), kind === "price" ? "avg" : "sum");
    const result = forecast(series, horizon);
    const demoRows = rows.filter((x: any) => x.is_demo).length;
    // Seasonality: average by calendar month
    const byMonth = new Array(12).fill(0).map(() => [] as number[]);
    for (const p of series) byMonth[Number(p.period.slice(5, 7)) - 1].push(p.value);
    const seasonal = byMonth.map((vals, i) => ({ month: MONTHS[i], value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null }));
    return { kind, crop, region: region ?? "All regions", unit: kind === "price" ? "USD / ton" : "tons", observations: rows.length, dataSource: demoRows === rows.length && rows.length ? "demo" : demoRows ? "mixed" : "real", ...result, seasonal };
  };

  for (const kind of ["price", "production", "demand"] as const) {
    r.get(`/predictions/${kind}`, async ({ db, user, query, ip }) => {
      if (!query.crop) throw bad("crop is required");
      const horizon = Math.min(12, Math.max(1, Number(query.horizon) || 6));
      const res = await runForecast(db, kind, query.crop, query.region || undefined, horizon);
      await logActivity(db, user.id, `prediction.${kind}`, null, null, { crop: query.crop, region: query.region, status: res.status }, ip);
      return res;
    });
  }

  r.get("/predictions/insights", async ({ db }) => {
    const insights: { kind: string; title: string; body: string; severity: string; payload?: any }[] = [];
    // Supply-demand gaps per crop (current marketplace)
    const gaps = await many(db, `SELECT name, SUM(supply)::float8 AS supply, SUM(demand)::float8 AS demand FROM (
        SELECT name, ${TONS()} AS supply, 0 AS demand FROM crops WHERE status='available'
        UNION ALL SELECT crop_name, 0, ${TONS()} FROM factory_requests WHERE status='open') t GROUP BY name`);
    for (const g of gaps) {
      if (g.demand > 0 && g.supply < g.demand) insights.push({ kind: "shortage", severity: g.supply < g.demand * 0.5 ? "high" : "medium", title: `Potential ${g.name} shortage`, body: `Open factory demand is ${round(g.demand, 1)} t but only ${round(g.supply, 1)} t is listed (${round((g.supply / g.demand) * 100, 0)}% coverage).`, payload: g });
      else if (g.supply > 0 && g.supply > g.demand * 3 && g.supply > 20) insights.push({ kind: "surplus", severity: "info", title: `${g.name} surplus`, body: `${round(g.supply, 1)} t listed vs ${round(g.demand, 1)} t open demand — farmers may face price pressure; consider promoting to more factories.`, payload: g });
    }
    // Price volatility & seasonality per crop
    const prices = await many(db, `SELECT crop_name, to_char(recorded_on,'YYYY-MM') AS period, AVG(price)::float8 AS price FROM market_prices GROUP BY 1,2 ORDER BY 1,2`);
    const byCrop = new Map<string, { period: string; price: number }[]>();
    for (const p of prices) (byCrop.get(p.crop_name) ?? byCrop.set(p.crop_name, []).get(p.crop_name)!).push(p);
    for (const [crop, s] of byCrop) {
      if (s.length < 6) continue;
      const d = describe(s.map((x) => x.price));
      const cv = d.std && d.mean ? d.std / d.mean : 0;
      if (cv > 0.2) insights.push({ kind: "volatility", severity: cv > 0.3 ? "high" : "medium", title: `${crop} prices are volatile`, body: `Monthly price varies ±${round(cv * 100, 0)}% around the mean of $${round(d.mean!, 0)}/t (range $${round(d.min!, 0)}–$${round(d.max!, 0)}). Forward contracts can reduce risk.`, payload: { crop, cv } });
      if (s.length >= 12) {
        const m = new Array(12).fill(0).map(() => [] as number[]);
        for (const x of s) m[Number(x.period.slice(5)) - 1].push(x.price);
        const avg = m.map((v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN));
        const valid = avg.map((v, i) => ({ v, i })).filter((x) => !isNaN(x.v));
        const hi = valid.reduce((a, b) => (b.v > a.v ? b : a)), lo = valid.reduce((a, b) => (b.v < a.v ? b : a));
        if (hi.v / lo.v > 1.15) insights.push({ kind: "seasonal", severity: "info", title: `${crop}: seasonal price pattern`, body: `Prices peak in ${MONTHS[hi.i]} (avg $${round(hi.v, 0)}/t) and bottom in ${MONTHS[lo.i]} (avg $${round(lo.v, 0)}/t) — a ${round((hi.v / lo.v - 1) * 100, 0)}% swing. Storage-capable farmers can time sales.`, payload: { crop, peak: MONTHS[hi.i], low: MONTHS[lo.i] } });
      }
    }
    // Regional production differences
    const reg = await many(db, `SELECT region, SUM(quantity_tons)::float8 AS t FROM production_history WHERE period >= (CURRENT_DATE - interval '12 months') GROUP BY 1 ORDER BY 2 DESC`);
    if (reg.length >= 2) insights.push({ kind: "regional", severity: "info", title: `${reg[0].region} leads regional production`, body: `${reg[0].region} produced ${round(reg[0].t, 0)} t in the last 12 months vs ${round(reg[reg.length - 1].t, 0)} t in ${reg[reg.length - 1].region}.`, payload: reg });
    // Production trend (last 6 vs previous 6 months)
    const pt = await one(db, `SELECT SUM(quantity_tons) FILTER (WHERE period >= CURRENT_DATE - interval '6 months')::float8 AS recent, SUM(quantity_tons) FILTER (WHERE period < CURRENT_DATE - interval '6 months' AND period >= CURRENT_DATE - interval '12 months')::float8 AS prior FROM production_history`);
    if (pt?.recent && pt?.prior) { const ch = (pt.recent / pt.prior - 1) * 100; insights.push({ kind: "production", severity: ch < -10 ? "medium" : "info", title: `Production ${ch >= 0 ? "up" : "down"} ${round(Math.abs(ch), 0)}% vs prior 6 months`, body: `${round(pt.recent, 0)} t in the last 6 months compared with ${round(pt.prior, 0)} t in the 6 months before.` }); }
    await db.transaction(async (tx) => {
      await tx.query(`DELETE FROM ai_insights`);
      for (const i of insights) await tx.query(`INSERT INTO ai_insights(kind, title, body, severity, payload) VALUES ($1,$2,$3,$4,$5)`, [i.kind, i.title, i.body, i.severity, i.payload ? JSON.stringify(i.payload) : null]);
    });
    const demo = await one(db, `SELECT EXISTS(SELECT 1 FROM market_prices WHERE is_demo) AS d`);
    return { items: insights, generatedAt: new Date().toISOString(), basedOnDemoData: demo.d };
  });

  // ================= ADMIN =================
  r.get("/admin/users", async ({ db, query }) => {
    const { page, pageSize, offset } = pageParams(query, 100);
    const w = new Where().add(`role=?`, query.role).add(`status=?`, query.status);
    if (query.search) w.add(`(name ILIKE ? OR email ILIKE $${w.params.length + 1})`, `%${query.search}%`);
    if (query.verified) w.raw(`verified=${query.verified === "true"}`);
    const total = (await one(db, `SELECT COUNT(*)::int AS n FROM users ${w.sql}`, w.params)).n;
    const items = await many(db, `SELECT id, email, role, name, phone, verified, status, is_demo, created_at, last_login_at, avatar IS NOT NULL AS has_avatar,
        (SELECT COUNT(*)::int FROM orders o WHERE o.farmer_id=users.id OR o.factory_id=users.id OR o.supplier_id=users.id) AS orders
      FROM users ${w.sql} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`, w.params);
    return { items, total, page, pageSize };
  }, ["admin"]);

  r.put("/admin/users/:id", async ({ db, user, params, body, ip }) => {
    const b = validate<any>(body, { verified: { type: "boolean" }, status: { type: "string", enum: ["active", "suspended"] } }, true);
    const target = await one(db, `SELECT * FROM users WHERE id=$1`, [Number(params.id)]);
    if (!target) throw notFound("User");
    if (target.id === user.id && b.status === "suspended") throw bad("You cannot suspend your own account");
    if ("verified" in b) { await db.query(`UPDATE users SET verified=$2 WHERE id=$1`, [target.id, b.verified]); if (b.verified) await notify(db, target.id, "verified", "Your account is verified", "Verified accounts appear with a badge and rank higher in matching results."); }
    if ("status" in b) { await db.query(`UPDATE users SET status=$2 WHERE id=$1`, [target.id, b.status]); if (b.status === "suspended") await db.query(`DELETE FROM sessions WHERE user_id=$1`, [target.id]); }
    await logActivity(db, user.id, "admin.user_update", "user", target.id, b, ip);
    return { ok: true };
  }, ["admin"]);

  r.del("/admin/users/:id", async ({ db, user, params, query, ip }) => {
    if (query.confirm !== "true") throw bad("Deletion must be confirmed");
    const id = Number(params.id);
    if (id === user.id) throw bad("You cannot delete your own account");
    const t = await one(db, `SELECT role, email FROM users WHERE id=$1`, [id]);
    if (!t) throw notFound("User");
    if (t.role === "admin") throw forbidden("Administrators cannot be deleted here");
    await db.query(`DELETE FROM users WHERE id=$1`, [id]);
    await logActivity(db, user.id, "admin.user_delete", "user", id, { email: t.email }, ip);
    return { ok: true };
  }, ["admin"]);

  r.get("/admin/logs", async ({ db, query }) => {
    const { page, pageSize, offset } = pageParams(query, 200);
    const w = new Where().add(`a.action ILIKE ?`, query.action ? `%${query.action}%` : null).add(`a.user_id=?`, query.user ? Number(query.user) : null);
    const total = (await one(db, `SELECT COUNT(*)::int AS n FROM activity_logs a ${w.sql}`, w.params)).n;
    return { total, page, pageSize, items: await many(db, `SELECT a.*, u.name AS user_name, u.role FROM activity_logs a LEFT JOIN users u ON u.id=a.user_id ${w.sql} ORDER BY a.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`, w.params) };
  }, ["admin"]);

  r.get("/admin/settings", async ({ db, env }) => {
    const rows = await many(db, `SELECT key, value FROM settings`);
    const s: Record<string, any> = Object.fromEntries(rows.map((x: any) => [x.key, x.value]));
    return { settings: { platform_fee_rate: s.platform_fee_rate ?? env.platformFeeRate, announcement: s.announcement ?? null, maintenance_note: s.maintenance_note ?? "", registrations_open: s.registrations_open ?? true }, llmConfigured: !!env.llm, mode: env.mode, dbKind: db.kind };
  }, ["admin"]);

  r.put("/admin/settings", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, { platform_fee_rate: { type: "number", min: 0, max: 0.2 }, maintenance_note: { type: "string", max: 300 }, registrations_open: { type: "boolean" } }, true);
    for (const [k, v] of Object.entries(b)) await db.query(`INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [k, JSON.stringify(v)]);
    await logActivity(db, user.id, "admin.settings_update", "settings", null, b, ip);
    return { ok: true };
  }, ["admin"]);

  r.post("/admin/announce", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, { title: { type: "string", required: true, max: 160 }, body: { type: "string", max: 1000 }, role: { type: "string", enum: ["farmer", "factory", "supplier", "admin"] } });
    const users = await many(db, b.role ? `SELECT id FROM users WHERE role=$1 AND status='active'` : `SELECT id FROM users WHERE status='active'`, b.role ? [b.role] : []);
    for (const u of users) await notify(db, u.id, "announcement", b.title, b.body ?? "");
    await db.query(`INSERT INTO settings(key, value) VALUES ('announcement',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [JSON.stringify({ title: b.title, body: b.body ?? "", at: new Date().toISOString() })]);
    await logActivity(db, user.id, "admin.announce", null, null, { title: b.title, recipients: users.length }, ip);
    return { recipients: users.length };
  }, ["admin"]);

  r.get("/admin/ai", async ({ db, env }) => {
    const m = await one(db, `SELECT COUNT(*)::int AS results, AVG(score)::float8 AS avg_score, COUNT(*) FILTER (WHERE score>=70)::int AS strong, COUNT(DISTINCT request_id)::int AS requests FROM matching_results`);
    const runs = await one(db, `SELECT COUNT(*) FILTER (WHERE action='matching.run')::int AS matching_runs, COUNT(*) FILTER (WHERE action='analyst.ask')::int AS analyst_questions, COUNT(*) FILTER (WHERE action LIKE 'prediction.%')::int AS predictions FROM activity_logs`);
    const conv = await one(db, `SELECT COUNT(*)::int AS offers, COUNT(*) FILTER (WHERE status='accepted')::int AS accepted, AVG(match_score) FILTER (WHERE status='accepted')::float8 AS accepted_avg_score, AVG(match_score) FILTER (WHERE status='rejected')::float8 AS rejected_avg_score FROM offers`);
    const dist = await many(db, `SELECT (FLOOR(score/10)*10)::int AS bucket, COUNT(*)::int AS n FROM matching_results GROUP BY 1 ORDER BY 1`);
    const intents = await many(db, `SELECT details->>'intent' AS intent, COUNT(*)::int AS n FROM activity_logs WHERE action='analyst.ask' GROUP BY 1 ORDER BY 2 DESC`);
    const recent = await many(db, `SELECT a.created_at, a.details, u.name FROM activity_logs a LEFT JOIN users u ON u.id=a.user_id WHERE action='analyst.ask' ORDER BY a.created_at DESC LIMIT 10`);
    const insights = await many(db, `SELECT * FROM ai_insights ORDER BY created_at DESC LIMIT 10`);
    return { matching: { ...m, ...conv, distribution: dist }, usage: runs, intents, recent, insights, llm: env.llm ? { configured: true, name: env.llm.name } : { configured: false, name: "Rule-based fallback (no API key)" } };
  }, ["admin"]);

  r.get("/admin/messages", async ({ db }) => ({ items: await many(db, `SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200`) }), ["admin"]);
  r.post("/admin/messages/:id/handled", async ({ db, params }) => { await db.query(`UPDATE contact_messages SET handled=true WHERE id=$1`, [Number(params.id)]); return { ok: true }; }, ["admin"]);

  r.get("/admin/report", async ({ db }) => ({
    orders: await many(db, `SELECT o.id, o.created_at, o.status, o.crop_name, o.quantity, o.unit, o.price_per_unit, o.total_amount, o.platform_fee, uf.name AS factory, ua.name AS farmer, us.name AS supplier FROM orders o JOIN users uf ON uf.id=o.factory_id JOIN users ua ON ua.id=o.farmer_id LEFT JOIN users us ON us.id=o.supplier_id ORDER BY o.created_at DESC`),
    monthly: await many(db, `SELECT to_char(created_at,'YYYY-MM') AS month, COUNT(*)::int AS orders, SUM(total_amount)::float8 AS gmv, SUM(platform_fee)::float8 AS fees FROM orders WHERE status<>'cancelled' GROUP BY 1 ORDER BY 1`),
    users: await many(db, `SELECT role, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE verified)::int AS verified FROM users GROUP BY 1`),
  }), ["admin"]);
}
