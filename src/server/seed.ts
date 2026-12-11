import type { DB } from "./db";
import type { ApiRequest, ApiResponse } from "./http";
import { addDays, hashPassword, randomToken, REGIONS, today } from "./lib/common";
import { CROP_CATALOG, productionDataset, rng, salesDataset } from "./lib/samples";
import { createDataset, prepareRows } from "./routes/data";

export const DEMO_PASSWORD = "Demo@1234";

/**
 * Seeds clearly-labelled DEMO data (is_demo = true) through the same API the
 * app uses, so requests, matching, offers, orders and shipments follow the
 * real business rules. Historical series are generated deterministically.
 */
export async function seed(db: DB, handle: (r: ApiRequest) => Promise<ApiResponse>, log: (m: string) => void = () => {}) {
  const exists = await db.query(`SELECT COUNT(*)::int AS n FROM users`);
  if (exists.rows[0].n > 0) { log("Database already has users — skipping seed."); return false; }
  const r = rng(2026);
  const hash = await hashPassword(DEMO_PASSWORD);
  const ins = async (sql: string, p: unknown[]) => (await db.query(sql, p)).rows[0];
  const now = today();

  const mkUser = async (email: string, role: string, name: string, phone: string, verified = true, monthsAgo = 0) =>
    (await ins(`INSERT INTO users(email, password_hash, role, name, phone, verified, is_demo, created_at) VALUES ($1,$2,$3,$4,$5,$6,true, now() - ($7 || ' days')::interval) RETURNING id`, [email, hash, role, name, phone, verified, String(Math.round(monthsAgo * 30))])).id as number;

  const admin = await mkUser("admin@agrimind.ai", "admin", "Platform Admin", "+20 100 000 0000", true, 14);

  const farmerDefs = [
    ["Ahmed Hassan", "Hassan Green Fields", "Beheira", "Damanhour", ["Tomato", "Potato"]],
    ["Mona El-Sayed", "Delta Harvest Farm", "Dakahlia", "Mansoura", ["Rice", "Tomato"]],
    ["Karim Mostafa", "Sharqia Sun Farms", "Sharqia", "Zagazig", ["Tomato", "Onion"]],
    ["Fatma Ibrahim", "Nile Valley Orchards", "Beheira", "Nubaria", ["Orange", "Mango"]],
    ["Omar Khalil", "Fayoum Organic Co-op", "Fayoum", "Fayoum City", ["Tomato", "Garlic"]],
    ["Youssef Adel", "Minya Wheat Estates", "Minya", "Minya City", ["Wheat", "Sugar Beet"]],
    ["Hoda Mahmoud", "Ismailia Fresh Farms", "Ismailia", "Ismailia", ["Strawberry", "Mango"]],
    ["Tarek Nabil", "Giza Highlands Farm", "Giza", "Kerdasa", ["Potato", "Onion"]],
    ["Salma Fathy", "Kafr Cotton Growers", "Kafr El Sheikh", "Desouk", ["Cotton", "Rice"]],
    ["Mahmoud Ragab", "Assiut Grain Fields", "Assiut", "Assiut", ["Wheat", "Maize"]],
  ] as const;
  const farmers: { id: number; region: string; crops: readonly string[]; farmId: number }[] = [];
  for (const [i, f] of farmerDefs.entries()) {
    const id = await mkUser(`farmer${i + 1}@agrimind.ai`, "farmer", f[0], `+20 10${i} 555 01${i}${i}`, i !== 7, 12 - i * 0.8);
    const c = REGIONS[f[2]];
    await db.query(`INSERT INTO farmer_profiles(user_id, farm_name, region, city, lat, lng, bio, years_experience) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, f[1], f[2], f[3], c.lat, c.lng, `Family farm in ${f[2]} specialising in ${f[4].join(" and ").toLowerCase()}. (Demo profile)`, 5 + i * 2]);
    const farm = await ins(`INSERT INTO farms(farmer_id, name, region, city, lat, lng, area_hectares) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [id, f[1], f[2], f[3], c.lat + (r() - 0.5) * 0.2, c.lng + (r() - 0.5) * 0.2, Math.round(10 + r() * 90)]);
    farmers.push({ id, region: f[2], crops: f[4], farmId: farm.id });
  }

  const factoryDefs = [
    ["Delta Tomato Paste Co.", "Food Processing — Tomato paste & sauces", "Sharqia", "10th of Ramadan", 800],
    ["Nile Juice Industries", "Beverages — Fresh & concentrated juices", "Beheira", "Sadat City", 500],
    ["Cairo Flour Mills", "Milling — Flour & semolina", "Giza", "6th of October", 2500],
    ["Golden Chips Foods", "Snacks — Potato chips & frozen fries", "Qalyubia", "Obour City", 600],
    ["Mahalla Cotton Textiles", "Textiles — Cotton spinning", "Gharbia", "El-Mahalla El-Kubra", 400],
  ] as const;
  const factories: number[] = [];
  for (const [i, f] of factoryDefs.entries()) {
    const id = await mkUser(`factory${i + 1}@agrimind.ai`, "factory", `${f[0].split(" ")[0]} Procurement Team`, `+20 12${i} 777 02${i}${i}`, true, 11 - i);
    const c = REGIONS[f[2]];
    await db.query(`INSERT INTO factory_profiles(user_id, company_name, industry, region, city, lat, lng, monthly_capacity_tons, bio) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, f[0], f[1], f[2], f[3], c.lat, c.lng, f[4], `${f[1]}. (Demo company)`]);
    factories.push(id);
  }

  const supplierDefs = [
    ["Delta Cold Chain Logistics", "Dakahlia", "Dakahlia, Sharqia, Beheira, Gharbia, Kafr El Sheikh, Qalyubia", [["Reefer Truck 1", "Refrigerated truck", 12, true, 60, 1.6], ["Reefer Van", "Refrigerated van", 4, true, 35, 1.1]]],
    ["Upper Egypt Haulage", "Assiut", "Assiut, Minya, Sohag, Fayoum, Giza", [["Flatbed 20T", "Flatbed trailer", 20, false, 80, 1.4], ["Grain Hopper", "Bulk grain trailer", 30, false, 120, 1.8]]],
    ["Canal FreshMove", "Ismailia", "Ismailia, Sharqia, Cairo, Qalyubia", [["Reefer Truck 2", "Refrigerated truck", 10, true, 55, 1.5]]],
    ["Cairo Agri Transport", "Giza", "Giza, Cairo, Qalyubia, Fayoum, Beheira", [["Box Truck", "Box truck", 8, false, 40, 1.0], ["Heavy Truck", "Heavy truck", 25, false, 90, 1.5]]],
    ["Nile Delta Trucking", "Beheira", "Beheira, Alexandria, Gharbia, Kafr El Sheikh, Giza", [["Tipper 15T", "Tipper truck", 15, false, 70, 1.3], ["Reefer Truck 3", "Refrigerated truck", 14, true, 65, 1.7]]],
  ] as const;
  const vehicles: number[] = [];
  const suppliers: number[] = [];
  for (const [i, s] of supplierDefs.entries()) {
    const id = await mkUser(`supplier${i + 1}@agrimind.ai`, "supplier", s[0], `+20 11${i} 888 03${i}${i}`, true, 10 - i);
    const c = REGIONS[s[1]];
    await db.query(`INSERT INTO supplier_profiles(user_id, company_name, region, city, lat, lng, service_regions, bio) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, s[0], s[1], s[1], c.lat, c.lng, s[2], "Agricultural transport provider. (Demo company)"]);
    for (const v of s[3]) vehicles.push((await ins(`INSERT INTO vehicles(supplier_id, name, vehicle_type, plate_number, capacity_tons, refrigerated, base_price, price_per_km, regions) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [id, v[0], v[1], `${["ق", "ب", "د", "س"][i % 4]} ${1000 + i * 137 + vehicles.length * 11}`, v[2], v[3], v[4], v[5], s[2]])).id);
    suppliers.push(id);
  }
  log("Users, profiles, farms and vehicles created");

  // ---------- 20 crops ----------
  const cropPlan: [number, string, string, number, string, number, number][] = [
    // farmerIdx, crop, grade, qty, unit, price multiplier, harvest offset days
    [0, "Tomato", "A", 18, "ton", 1.0, -5], [0, "Potato", "A", 40, "ton", 0.95, 10],
    [1, "Rice", "A+", 60, "ton", 1.05, 20], [1, "Tomato", "A+", 9, "ton", 1.12, 2],
    [2, "Tomato", "B", 25, "ton", 0.82, -10], [2, "Onion", "A", 30, "ton", 1.0, 0],
    [3, "Orange", "A+", 35, "ton", 1.04, -3], [3, "Mango", "A", 12, "ton", 0.98, 40],
    [4, "Tomato", "A", 14000, "kg", 0.95, 6], [4, "Garlic", "A+", 6, "ton", 1.1, 15],
    [5, "Wheat", "A", 120, "ton", 0.97, -20], [5, "Sugar Beet", "B", 300, "ton", 0.9, 25],
    [6, "Strawberry", "A+", 4, "ton", 1.08, -2], [6, "Mango", "A+", 10, "ton", 1.06, 35],
    [7, "Potato", "B", 55, "ton", 0.85, -7], [7, "Onion", "B", 22, "ton", 0.88, 12],
    [8, "Cotton", "A+", 15, "ton", 1.02, 30], [8, "Rice", "B", 45, "ton", 0.9, 18],
    [9, "Wheat", "A+", 90, "ton", 1.03, -12], [9, "Maize", "A", 70, "ton", 1.0, 8],
  ];
  const cropIds: number[] = [];
  for (const [fi, name, grade, qty, unit, mult, off] of cropPlan) {
    const f = farmers[fi], cat = CROP_CATALOG[name], c = REGIONS[f.region];
    const perUnit = unit === "kg" ? (cat.price * mult) / 1000 : cat.price * mult;
    const id = (await ins(`INSERT INTO crops(farmer_id, farm_id, name, category, variety, quantity, unit, expected_price, quality_grade, planting_date, harvest_date, expected_production, location, region, lat, lng, description, is_demo, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,true, now() - interval '${Math.floor(r() * 40) + 5} days') RETURNING id`,
      [f.id, f.farmId, name, cat.category, cat.varieties[Math.floor(r() * cat.varieties.length)], qty, unit, Math.round(perUnit * 100) / 100, grade, addDays(now, off - 110), addDays(now, off), Math.round(qty * 1.1), `${f.region} — ${farmerDefs[fi][3]}`, f.region, c.lat, c.lng, `${grade} grade ${name.toLowerCase()} from ${farmerDefs[fi][1]}. Demo listing.`])).id;
    cropIds.push(id);
  }
  log("20 demo crops created");

  // ---------- Historical series (36 months) ----------
  const months: string[] = [];
  const base = new Date(); base.setUTCDate(1);
  for (let i = 36; i >= 1; i--) { const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 15)); months.push(d.toISOString().slice(0, 10)); }
  const batch = async (table: string, cols: string[], rows: unknown[][]) => {
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300);
      const vals = chunk.map((row, j) => `(${row.map((_, k) => `$${j * cols.length + k + 1}`).join(",")})`).join(",");
      await db.query(`INSERT INTO ${table}(${cols.join(",")}) VALUES ${vals}`, chunk.flat());
    }
  };
  const priceRows: unknown[][] = [];
  for (const [crop, cat] of Object.entries(CROP_CATALOG)) {
    for (const region of ["Beheira", "Sharqia", "Minya", "Dakahlia"].slice(0, 2 + Math.floor(r() * 3))) {
      months.forEach((d, i) => {
        const m = Number(d.slice(5, 7));
        const season = -0.18 * Math.cos(((m - cat.peakMonth) / 12) * 2 * Math.PI); // cheaper at harvest peak
        const trend = 1 + i * 0.006;
        const noise = 1 + (r() - 0.5) * 0.08;
        priceRows.push([crop, region, Math.round(cat.price * (1 + season) * trend * noise * 100) / 100, "ton", d, true]);
      });
    }
  }
  await batch("market_prices", ["crop_name", "region", "price", "unit", "recorded_on", "is_demo"], priceRows);

  const prodRows: unknown[][] = [];
  farmers.forEach((f, fi) => f.crops.forEach((crop) => {
    const cat = CROP_CATALOG[crop];
    const scale = crop === "Sugar Beet" ? 120 : ["Wheat", "Rice", "Maize"].includes(crop) ? 40 : ["Strawberry", "Garlic"].includes(crop) ? 3 : 15;
    months.slice(-24).forEach((d, i) => {
      const m = Number(d.slice(5, 7));
      const s = Math.max(0, Math.cos(((m - cat.peakMonth) / 12) * 2 * Math.PI));
      if (s < 0.15) return;
      prodRows.push([f.id, crop, f.region, d.slice(0, 8) + "01", Math.round(scale * s * (0.85 + r() * 0.3) * (1 + i * 0.008) * 10) / 10, true]);
    });
  }));
  await batch("production_history", ["farmer_id", "crop_name", "region", "period", "quantity_tons", "is_demo"], prodRows);

  const demandDefs: [number, string, number][] = [[0, "Tomato", 60], [1, "Orange", 40], [1, "Mango", 15], [1, "Strawberry", 5], [2, "Wheat", 180], [3, "Potato", 70], [4, "Cotton", 25]];
  const demRows: unknown[][] = [];
  for (const [fi, crop, scale] of demandDefs) {
    const cat = CROP_CATALOG[crop];
    months.slice(-24).forEach((d, i) => {
      const m = Number(d.slice(5, 7));
      const s = 0.7 + 0.3 * Math.cos(((m - cat.peakMonth) / 12) * 2 * Math.PI);
      demRows.push([factories[fi], crop, factoryDefs[fi][2], d.slice(0, 8) + "01", Math.round(scale * s * (0.85 + r() * 0.3) * (1 + i * 0.01) * 10) / 10, true]);
    });
  }
  await batch("demand_history", ["factory_id", "crop_name", "region", "period", "quantity_tons", "is_demo"], demRows);
  log(`Historical series: ${priceRows.length} prices, ${prodRows.length} production, ${demRows.length} demand records`);

  // ---------- Sessions to drive real API flows ----------
  const tokens = new Map<number, string>();
  const tok = async (uid: number) => {
    if (!tokens.has(uid)) { const t = randomToken(); await db.query(`INSERT INTO sessions(token, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [t, uid]); tokens.set(uid, t); }
    return tokens.get(uid)!;
  };
  const call = async (uid: number, method: string, path: string, body?: any) => {
    const res = await handle({ method, path, body, token: await tok(uid), ip: "seed" });
    if (res.status !== 200) throw new Error(`Seed call ${method} ${path} failed: ${JSON.stringify(res.body)}`);
    return res.body;
  };

  // ---------- 15 factory requests (matching runs automatically) ----------
  const reqDefs: [number, string, number, string, string, number, number, string?][] = [
    [0, "Tomato", 10, "ton", "A", 500, 14, "Brix ≥ 4.5, firm, deep red. For paste line."],
    [0, "Tomato", 30, "ton", "B", 380, 25, "Processing grade acceptable."],
    [0, "Onion", 8, "ton", "A", 300, 20],
    [1, "Orange", 20, "ton", "A", 650, 10, "Juice-grade Valencia preferred."],
    [1, "Mango", 8, "ton", "A", 1000, 45],
    [1, "Strawberry", 2, "ton", "A+", 2000, 7, "Cold chain required."],
    [2, "Wheat", 100, "ton", "A", 330, 21, "Moisture < 13%, protein ≥ 11%."],
    [2, "Wheat", 50, "ton", "A+", 340, 30],
    [2, "Maize", 40, "ton", "A", 280, 20],
    [3, "Potato", 25, "ton", "A", 350, 18, "Chipping variety (Lady Rosetta / Spunta)."],
    [3, "Potato", 30, "ton", "B", 300, 28],
    [3, "Onion", 5, "ton", "B", 260, 15],
    [4, "Cotton", 10, "ton", "A+", 1800, 40, "Long-staple Giza cotton."],
    [4, "Rice", 20, "ton", "A", 560, 30],
    [2, "Rice", 15, "ton", "B", 500, 35],
  ];
  const reqIds: number[] = [];
  for (const [fi, crop, qty, unit, grade, max, days, spec] of reqDefs) {
    const res = await call(factories[fi], "POST", "/requests", { crop_name: crop, category: CROP_CATALOG[crop].category, quantity: qty, unit, quality_grade: grade, max_price: max, required_date: addDays(now, days), delivery_location: `${factoryDefs[fi][3]}, ${factoryDefs[fi][2]}`, region: factoryDefs[fi][2], specifications: spec });
    reqIds.push(res.request.id);
  }
  await db.query(`UPDATE factory_requests SET is_demo=true`);
  log("15 factory requests created and matched");

  // ---------- Offers & orders through the real lifecycle ----------
  const best = async (reqIdx: number, rank = 0) => (await call(factories[reqDefs[reqIdx][0]], "POST", `/requests/${reqIds[reqIdx]}/match`)).matches[rank];
  const offer = async (reqIdx: number, rank: number, qty: number, priceAdj = 0.98) => {
    const m = await best(reqIdx, rank);
    const avail = m.unit === "kg" ? m.available_qty / 1000 : m.available_qty;
    qty = Math.min(qty, Math.floor(avail * 100) / 100);
    const unitPrice = Math.round(Math.min(reqDefs[reqIdx][5], (m.price_per_unit / (m.unit === "kg" ? 0.001 : 1)) * priceAdj) * 100) / 100;
    return (await call(factories[reqDefs[reqIdx][0]], "POST", "/offers", { request_id: reqIds[reqIdx], crop_id: m.crop_id, quantity: qty, price_per_unit: unitPrice, message: "We'd like to source from your farm. (Demo offer)" })).offer;
  };
  const accept = async (o: any) => (await call(o.farmer_id, "POST", `/offers/${o.id}/accept`)).order;
  const assign = async (order: any) => {
    const opts = (await call(order.factory_id, "GET", `/orders/${order.id}/transport-options`)).options;
    return (await call(order.factory_id, "POST", `/orders/${order.id}/assign`, { vehicle_id: opts[0].id })).shipment;
  };
  const move = async (ship: any, status: string, loc?: string) => call(ship.supplier_id, "POST", `/shipments/${ship.id}/status`, { status, current_location: loc });

  // Completed orders (full lifecycle + reviews)
  const completed: any[] = [];
  for (const [ri, rank, q] of [[6, 0, 60], [3, 0, 20], [9, 0, 25], [12, 0, 10]] as [number, number, number][]) {
    const o = await accept(await offer(ri, rank, q));
    const s = await assign(o);
    await move(s, "picked_up"); await move(s, "in_transit", "Cairo–Alex Desert Road"); await move(s, "delivered");
    await call(o.factory_id, "POST", `/orders/${o.id}/confirm-delivery`);
    completed.push({ ...o, supplier_id: s.supplier_id });
  }
  const comments = ["Excellent quality and on-time delivery.", "Good produce, communication could be faster.", "Very professional, will work with again.", "Fair price and well packed."];
  for (const [i, o] of completed.entries()) {
    await call(o.factory_id, "POST", `/orders/${o.id}/reviews`, { reviewee_id: o.farmer_id, rating: 5 - (i % 2), comment: comments[i] });
    await call(o.farmer_id, "POST", `/orders/${o.id}/reviews`, { reviewee_id: o.factory_id, rating: 5, comment: "Paid promptly. Recommended buyer." });
    await call(o.factory_id, "POST", `/orders/${o.id}/reviews`, { reviewee_id: o.supplier_id, rating: 4 + (i % 2), comment: "Cold chain maintained, driver was punctual." });
  }
  // Delivered (awaiting confirmation), in transit, supplier assigned, confirmed
  { const o = await accept(await offer(0, 0, 10)); const s = await assign(o); await move(s, "picked_up"); await move(s, "in_transit"); await move(s, "delivered"); }
  { const o = await accept(await offer(13, 0, 20)); const s = await assign(o); await move(s, "picked_up"); await move(s, "in_transit", "Tanta ring road"); }
  { const o = await accept(await offer(4, 0, 8)); await assign(o); }
  { await accept(await offer(8, 0, 40)); }
  // Pending & rejected offers
  await offer(1, 0, 15, 0.97);
  await offer(10, 0, 30, 0.96);
  await offer(2, 0, 8, 0.99);
  { const o = await offer(5, 0, 2, 0.9); await call(o.farmer_id, "POST", `/offers/${o.id}/reject`, { note: "Price too low for A+ strawberries this week." }); }
  // Backdate completed orders across recent months so trends look realistic
  for (const [i, o] of completed.entries()) {
    const days = 20 + i * 35;
    await db.query(`UPDATE orders SET created_at = now() - interval '${days + 6} days', completed_at = now() - interval '${days} days', updated_at = now() - interval '${days} days', is_demo=true WHERE id=$1`, [o.id]);
    await db.query(`UPDATE order_events SET created_at = (SELECT created_at FROM orders WHERE id=$1) + (id - (SELECT MIN(id) FROM order_events WHERE order_id=$1)) * interval '1 day' WHERE order_id=$1`, [o.id]);
    await db.query(`UPDATE shipments SET delivered_at = now() - interval '${days + 1} days', created_at = now() - interval '${days + 5} days' WHERE order_id=$1`, [o.id]);
  }
  await db.query(`UPDATE orders SET is_demo=true`);
  await db.query(`DELETE FROM sessions WHERE token = ANY($1)`, [[...tokens.values()]]);
  log("Offers, orders, shipments and reviews created through the order lifecycle");

  // ---------- Data Intelligence Center demo datasets ----------
  for (const [name, desc, rows, owner] of [
    ["Agricultural Sales 2024–2025 (Demo)", "DEMO dataset: crop sales transactions with intentional quality issues (missing values, duplicates, invalid entries, outliers) for testing cleaning & analysis.", salesDataset(), admin],
    ["Monthly Production by Region (Demo)", "DEMO dataset: monthly production, area, average price and rainfall by crop and region, 2023–2025.", productionDataset(), admin],
  ] as [string, string, any[], number][]) {
    const p = prepareRows(rows);
    await createDataset(db, owner, { name, description: desc, source: "AgriMind demo generator", file_type: "csv", is_demo: true }, p.cols, p.rows);
  }
  await db.query(`INSERT INTO settings(key, value) VALUES ('announcement', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify({ title: "Welcome to AgriMind-AI", body: "This environment contains clearly-labelled DEMO data so you can explore every feature.", at: new Date().toISOString() })]);
  await db.query(`INSERT INTO notifications(user_id, type, title, body) SELECT id, 'announcement', 'Platform announcement', 'This environment is pre-loaded with demo data (marked DEMO). Your own records are stored separately.' FROM users`);
  log("Demo datasets loaded. Seed complete.");
  return true;
}
