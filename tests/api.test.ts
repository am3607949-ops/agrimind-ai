import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { PG_PARSERS, wrapPGlite } from "../src/server/db";
import { createApi } from "../src/server/api";
import { migrate } from "../src/server/migrations";
import { seed, DEMO_PASSWORD } from "../src/server/seed";
import { scoreCandidate } from "../src/server/lib/matching";
import { forecast } from "../src/server/lib/forecast";

let api: ReturnType<typeof createApi>;
let db: ReturnType<typeof wrapPGlite>;
const call = async (method: string, path: string, body?: any, token?: string, query?: Record<string, string>) => api.handle({ method, path, body, token, query, ip: "test" });
const login = async (email: string, password = DEMO_PASSWORD) => (await call("POST", "/auth/login", { email, password })).body.token as string;

before(async () => {
  db = wrapPGlite(new PGlite({ parsers: PG_PARSERS as any }));
  await migrate(db);
  api = createApi(db, { mode: "server", platformFeeRate: 0.02, llm: null });
  await seed(db, api.handle);
});

test("seed creates the required demo volumes", async () => {
  const q = async (sql: string) => (await db.query(sql)).rows[0].n;
  assert.equal(await q(`SELECT COUNT(*)::int n FROM users WHERE role='farmer'`), 10);
  assert.equal(await q(`SELECT COUNT(*)::int n FROM users WHERE role='factory'`), 5);
  assert.equal(await q(`SELECT COUNT(*)::int n FROM users WHERE role='supplier'`), 5);
  assert.equal(await q(`SELECT COUNT(*)::int n FROM crops`), 20);
  assert.equal(await q(`SELECT COUNT(*)::int n FROM factory_requests`), 15);
  assert.ok(await q(`SELECT COUNT(*)::int n FROM orders WHERE status='completed'`) >= 4);
  assert.ok(await q(`SELECT COUNT(*)::int n FROM shipments`) >= 6);
  assert.ok(await q(`SELECT COUNT(*)::int n FROM market_prices`) > 500);
});

test("registration, login, profile and logout", async () => {
  const reg = await call("POST", "/auth/register", { name: "Test Farmer", email: "t@example.com", password: "Secret123", role: "farmer", region: "Giza", company_name: "Test Farm" });
  assert.equal(reg.status, 200, JSON.stringify(reg.body));
  assert.equal(reg.body.user.role, "farmer");
  const weak = await call("POST", "/auth/register", { name: "X", email: "x@example.com", password: "short", role: "farmer" });
  assert.equal(weak.status, 400);
  const dup = await call("POST", "/auth/register", { name: "Test Farmer", email: "t@example.com", password: "Secret123", role: "farmer" });
  assert.equal(dup.status, 409);
  const adminReg = await call("POST", "/auth/register", { name: "Evil", email: "e@example.com", password: "Secret123", role: "admin" });
  assert.equal(adminReg.status, 400, "cannot self-register as admin");
  const bad = await call("POST", "/auth/login", { email: "t@example.com", password: "wrong-pass1" });
  assert.equal(bad.status, 401);
  const token = await login("t@example.com", "Secret123");
  const me = await call("GET", "/auth/me", undefined, token);
  assert.equal(me.body.user.profile.farm_name, "Test Farm");
  const upd = await call("PUT", "/profile", { bio: "Hello" }, token);
  assert.equal(upd.body.user.profile.bio, "Hello");
  await call("POST", "/auth/logout", {}, token);
  assert.equal((await call("GET", "/auth/me", undefined, token)).status, 401);
});

test("password reset flow", async () => {
  const embedded = createApi(db, { mode: "embedded", platformFeeRate: 0.02, llm: null });
  const r = await embedded.handle({ method: "POST", path: "/auth/forgot-password", body: { email: "t@example.com" } });
  assert.ok(r.body.devToken);
  const reset = await embedded.handle({ method: "POST", path: "/auth/reset-password", body: { token: r.body.devToken, password: "NewSecret456" } });
  assert.equal(reset.status, 200);
  assert.ok(await login("t@example.com", "NewSecret456"));
  const reuse = await embedded.handle({ method: "POST", path: "/auth/reset-password", body: { token: r.body.devToken, password: "Another789" } });
  assert.equal(reuse.status, 400);
});

test("role permissions are enforced", async () => {
  const farmer = await login("farmer1@agrimind.ai"), factory = await login("factory1@agrimind.ai");
  assert.equal((await call("POST", "/requests", { crop_name: "Tomato", quantity: 1, unit: "ton", quality_grade: "A", max_price: 1, required_date: "2030-01-01" }, farmer)).status, 403);
  assert.equal((await call("POST", "/crops", { name: "Tomato", category: "Vegetables", quantity: 1, unit: "ton", expected_price: 1, quality_grade: "A" }, factory)).status, 403);
  assert.equal((await call("GET", "/admin/users", undefined, farmer)).status, 403);
  assert.equal((await call("GET", "/dashboard")).status, 401);
  // A farmer cannot edit another farmer's crop
  const other = (await db.query(`SELECT id FROM crops WHERE farmer_id <> (SELECT id FROM users WHERE email='farmer1@agrimind.ai') LIMIT 1`)).rows[0].id;
  assert.equal((await call("PUT", `/crops/${other}`, { quantity: 1 }, farmer)).status, 403);
  // A factory cannot read another factory's request matches
  const f2req = (await db.query(`SELECT id FROM factory_requests WHERE factory_id=(SELECT id FROM users WHERE email='factory2@agrimind.ai') LIMIT 1`)).rows[0].id;
  assert.equal((await call("GET", `/requests/${f2req}/matches`, undefined, factory)).status, 403);
});

test("crop CRUD with validation", async () => {
  const farmer = await login("farmer3@agrimind.ai");
  const bad = await call("POST", "/crops", { name: "Tomato", category: "Nope", quantity: -1, unit: "ton", expected_price: 1, quality_grade: "A" }, farmer);
  assert.equal(bad.status, 400);
  const c = await call("POST", "/crops", { name: "Tomato", category: "Vegetables", variety: "Roma", quantity: 12, unit: "ton", expected_price: 410, quality_grade: "A+", harvest_date: "2026-12-01", region: "Sharqia" }, farmer);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const id = c.body.crop.id;
  const img = await call("POST", `/crops/${id}/images`, { image: "data:image/png;base64,iVBORw0KGgo=" }, farmer);
  assert.equal(img.status, 200);
  const badImg = await call("POST", `/crops/${id}/images`, { image: "data:text/html;base64,PHNjcmlwdD4=" }, farmer);
  assert.equal(badImg.status, 400);
  const u = await call("PUT", `/crops/${id}`, { quantity: 15, expected_price: 400 }, farmer);
  assert.equal(u.body.crop.quantity, 15);
  const list = await call("GET", "/crops", undefined, farmer);
  assert.ok(list.body.items.some((x: any) => x.id === id));
  assert.equal((await call("DELETE", `/crops/${id}`, undefined, farmer)).status, 200);
});

test("matching engine scores deterministically and explains itself", () => {
  const req = { crop_name: "Tomato", category: "Vegetables", quantity: 10, unit: "ton", quality_grade: "A", max_price: 500, required_date: "2099-01-01", region: "Sharqia", lat: 30.59, lng: 31.5 };
  const perfect = scoreCandidate(req, { id: 1, farmer_id: 1, name: "Tomato", category: "Vegetables", quantity: 20, unit: "ton", expected_price: 400, quality_grade: "A+", harvest_date: null, region: "Sharqia", lat: 30.59, lng: 31.5 })!;
  const weak = scoreCandidate(req, { id: 2, farmer_id: 2, name: "Tomato", category: "Vegetables", quantity: 2000, unit: "kg", expected_price: 0.7, quality_grade: "C", harvest_date: "2098-12-30", region: "Assiut", lat: 27.18, lng: 31.18 })!;
  assert.equal(perfect.score, 100);
  assert.ok(weak.score < 50, `weak score ${weak.score}`);
  assert.ok(weak.reasons.some((r) => !r.ok && /below the required grade/.test(r.text)));
  assert.equal(scoreCandidate(req, { id: 3, farmer_id: 3, name: "Wheat", category: "Grains", quantity: 5, unit: "ton", expected_price: 1, quality_grade: "A" }), null);
});

test("full order lifecycle: request → match → offer → accept → ship → complete → review", async () => {
  const factory = await login("factory1@agrimind.ai");
  const req = await call("POST", "/requests", { crop_name: "Onion", category: "Vegetables", quantity: 3, unit: "ton", quality_grade: "B", max_price: 400, required_date: "2027-03-01", region: "Sharqia" }, factory);
  assert.equal(req.status, 200, JSON.stringify(req.body));
  assert.ok(req.body.matches.length > 0);
  const top = req.body.matches[0];
  assert.ok(top.score > 0 && top.reasons.length >= 5);
  const offer = await call("POST", "/offers", { request_id: req.body.request.id, crop_id: top.crop_id, quantity: 3, price_per_unit: 300 }, factory);
  assert.equal(offer.status, 200, JSON.stringify(offer.body));
  const farmerEmail = (await db.query(`SELECT email FROM users WHERE id=$1`, [top.farmer_id])).rows[0].email;
  const farmer = await login(farmerEmail);
  const notif = await call("GET", "/notifications", undefined, farmer);
  assert.ok(notif.body.unread > 0);
  const before = (await db.query(`SELECT quantity FROM crops WHERE id=$1`, [top.crop_id])).rows[0].quantity;
  const acc = await call("POST", `/offers/${offer.body.offer.id}/accept`, {}, farmer);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  const after = (await db.query(`SELECT quantity FROM crops WHERE id=$1`, [top.crop_id])).rows[0].quantity;
  assert.ok(Math.abs(before - after - (top.unit === "kg" ? 3000 : 3)) < 1e-6, "crop quantity decremented");
  const order = acc.body.order;
  assert.equal(order.platform_fee, Math.round(900 * 0.02 * 100) / 100);
  assert.equal((await call("POST", `/offers/${offer.body.offer.id}/accept`, {}, farmer)).status, 400, "double accept blocked");
  const opts = await call("GET", `/orders/${order.id}/transport-options`, undefined, factory);
  assert.ok(opts.body.options.length > 0);
  const ship = await call("POST", `/orders/${order.id}/assign`, { vehicle_id: opts.body.options[0].id }, factory);
  assert.equal(ship.status, 200, JSON.stringify(ship.body));
  const supEmail = (await db.query(`SELECT email FROM users WHERE id=$1`, [ship.body.shipment.supplier_id])).rows[0].email;
  const sup = await login(supEmail);
  assert.equal((await call("POST", `/shipments/${ship.body.shipment.id}/status`, { status: "delivered" }, sup)).status, 400, "cannot skip states");
  for (const s of ["picked_up", "in_transit", "delivered"]) assert.equal((await call("POST", `/shipments/${ship.body.shipment.id}/status`, { status: s }, sup)).status, 200);
  assert.equal((await call("POST", `/orders/${order.id}/confirm-delivery`, {}, factory)).status, 200);
  const detail = await call("GET", `/orders/${order.id}`, undefined, farmer);
  assert.equal(detail.body.order.status, "completed");
  assert.ok(detail.body.events.length >= 5);
  assert.equal((await call("POST", `/orders/${order.id}/reviews`, { reviewee_id: order.factory_id, rating: 5, comment: "Great" }, farmer)).status, 200);
  assert.equal((await call("POST", `/orders/${order.id}/reviews`, { reviewee_id: order.factory_id, rating: 5 }, farmer)).status, 400, "one review per party");
  const outsider = await login("farmer10@agrimind.ai");
  if (top.farmer_id !== (await db.query(`SELECT id FROM users WHERE email='farmer10@agrimind.ai'`)).rows[0].id) assert.equal((await call("GET", `/orders/${order.id}`, undefined, outsider)).status, 403);
});

test("dataset upload, profile, cleaning (non-destructive), analysis and export", async () => {
  const t = await login("factory2@agrimind.ai");
  const rows = [
    { Date: "2025-01-05", Crop: "Tomato", Region: "Giza", Qty: "10", Price: 400 },
    { Date: "2025-01-05", Crop: "Tomato", Region: "Giza", Qty: "10", Price: 400 },
    { Date: "2025-02-11", Crop: "Potato", Region: "", Qty: "abc", Price: 300 },
    { Date: "2025-03-20", Crop: "Tomato", Region: "Minya", Qty: "14", Price: null },
    { Date: "2025-04-02", Crop: "Wheat", Region: "Minya", Qty: "30", Price: 310 },
  ];
  const up = await call("POST", "/datasets", { name: "Test DS", file_type: "csv", rows }, t);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const id = up.body.dataset.id;
  assert.deepEqual(up.body.columns.map((c: any) => c.data_type), ["date", "string", "string", "number", "number"]);
  const prof = (await call("GET", `/datasets/${id}/profile`, undefined, t)).body.profile;
  assert.equal(prof.duplicates, 1);
  assert.equal(prof.cols.find((c: any) => c.name === "Qty").invalid, 1);
  const prev = await call("POST", `/datasets/${id}/clean`, { mode: "preview", ops: [{ op: "remove_duplicates" }, { op: "drop_invalid", column: "Qty" }, { op: "fill_missing", column: "Price", strategy: "median" }] }, t);
  assert.equal(prev.body.after.rows, 3);
  assert.equal((await call("GET", `/datasets/${id}/profile`, undefined, t)).body.profile.rows, 5, "original untouched by preview");
  assert.equal((await call("POST", `/datasets/${id}/clean`, { mode: "overwrite", ops: [{ op: "remove_duplicates" }] }, t)).status, 400, "overwrite requires confirm");
  const saved = await call("POST", `/datasets/${id}/clean`, { mode: "save_new", ops: [{ op: "remove_duplicates" }, { op: "rename", column: "Qty", to: "Quantity" }] }, t);
  assert.equal(saved.body.dataset.row_count, 4);
  const an = await call("POST", `/datasets/${id}/analyze`, { x: "Crop", y: "Price", agg: "avg", chart: "bar" }, t);
  assert.equal(an.body.data.find((d: any) => d.key === "Tomato").value, 400);
  const sc = await call("POST", `/datasets/${id}/analyze`, { x: "Price", y: "Price", chart: "scatter", correlation: true }, t);
  assert.equal(sc.status, 200);
  const exp = await call("GET", `/datasets/${id}/export`, undefined, t);
  assert.equal(exp.body.rows.length, 5);
  const other = await login("factory3@agrimind.ai");
  assert.equal((await call("GET", `/datasets/${id}`, undefined, other)).status, 403, "private dataset");
  assert.equal((await call("DELETE", `/datasets/${id}`, undefined, t)).status, 400, "delete needs confirm");
  assert.equal((await call("DELETE", `/datasets/${id}`, undefined, t, { confirm: "true" })).status, 200);
});

test("AI analyst answers from real data (rule-based engine)", async () => {
  const t = await login("factory1@agrimind.ai");
  const ds = (await db.query(`SELECT id FROM datasets WHERE name LIKE 'Agricultural Sales%'`)).rows[0].id;
  const ask = async (q: string) => (await call("POST", "/analyst/ask", { question: q, dataset_id: ds }, t)).body;
  const total = await ask("What is the total agricultural production?");
  assert.equal(total.plan.intent, "aggregate");
  assert.equal(total.plan.metric, "Production_Tons");
  const expected = (await db.query(`SELECT SUM((data->>'Production_Tons')::float8) s FROM dataset_records WHERE dataset_id=$1`, [ds])).rows[0].s;
  assert.ok(Math.abs(total.stats.total - expected) < 1e-6, "total matches SQL");
  const top = await ask("Which crop has the highest sales?");
  assert.equal(top.plan.intent, "top"); assert.equal(top.plan.groupBy, "Crop"); assert.equal(top.plan.metric, "Sales_USD");
  const avg = await ask("What is the average tomato price?");
  assert.equal(avg.plan.agg, "avg"); assert.equal(avg.plan.filters[0].value, "Tomato");
  const trend = await ask("Show me monthly sales trends");
  assert.equal(trend.plan.intent, "trend"); assert.equal(trend.chart.type, "line");
  const miss = await ask("Find missing values in this dataset");
  assert.equal(miss.plan.intent, "missing"); assert.ok(miss.table.rows.length > 0);
  const cmp = await ask("Compare production between different regions");
  assert.equal(cmp.plan.groupBy, "Region");
  const odd = await ask("Identify unusual values");
  assert.equal(odd.plan.intent, "outliers");
  const report = await ask("Generate a report about this dataset");
  assert.ok(report.answer.includes("rows"));
  const none = await ask("What is the total xyzzy?");
  assert.ok(none.answer.length > 0);
});

test("predictions use history and report backtest error; insufficient data is explained", async () => {
  const t = await login("farmer1@agrimind.ai");
  const p = await call("GET", "/predictions/price", undefined, t, { crop: "Tomato", horizon: "6" });
  assert.equal(p.body.status, "ok");
  assert.equal(p.body.forecast.length, 6);
  assert.ok(p.body.metrics.mape !== null);
  assert.ok(["demo", "mixed"].includes(p.body.dataSource));
  const none = await call("GET", "/predictions/price", undefined, t, { crop: "Dragonfruit" });
  assert.equal(none.body.status, "insufficient");
  const f = forecast([{ period: "2025-01", value: 1 }], 3);
  assert.equal(f.status, "insufficient");
  const ins = await call("GET", "/predictions/insights", undefined, t);
  assert.ok(ins.body.items.length > 0);
});

test("dashboards and analytics respond for every role", async () => {
  for (const e of ["farmer1", "factory1", "supplier1", "admin"]) {
    const t = await login(`${e}@agrimind.ai`);
    const d = await call("GET", "/dashboard", undefined, t);
    assert.equal(d.status, 200, `${e}: ${JSON.stringify(d.body)}`);
  }
  const t = await login("admin@agrimind.ai");
  const all = await call("GET", "/analytics/overview", undefined, t);
  const tom = await call("GET", "/analytics/overview", undefined, t, { crop: "Tomato" });
  assert.ok(all.body.kpis.production > tom.body.kpis.production, "filters change KPIs");
  assert.equal((await call("GET", "/admin/ai", undefined, t)).status, 200);
});
