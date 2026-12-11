import { many, one, type Queryable } from "../db";
import { bad, forbidden, notFound, type AuthUser, type Router } from "../http";
import { fromKg, haversineKm, logActivity, notify, regionCoords, round, toKg, validateImageDataUrl } from "../lib/common";
import { runMatching } from "../lib/matching";
import { CATEGORIES, GRADES, pageParams, UNITS, validate } from "../validate";

const cropSchema = {
  name: { type: "string", required: true, min: 2, max: 80 },
  category: { type: "string", required: true, enum: CATEGORIES },
  variety: { type: "string", max: 80 },
  quantity: { type: "number", required: true, min: 0, max: 1e7 },
  unit: { type: "string", required: true, enum: UNITS },
  expected_price: { type: "number", required: true, min: 0, max: 1e7 },
  quality_grade: { type: "string", required: true, enum: GRADES },
  planting_date: { type: "date" },
  harvest_date: { type: "date" },
  expected_production: { type: "number", min: 0, max: 1e7 },
  location: { type: "string", max: 160 },
  region: { type: "string", max: 80 },
  farm_id: { type: "number", int: true },
  description: { type: "string", max: 2000 },
  status: { type: "string", enum: ["available", "reserved", "sold_out", "archived"] },
} as const;

const requestSchema = {
  crop_name: { type: "string", required: true, min: 2, max: 80 },
  category: { type: "string", enum: CATEGORIES },
  quantity: { type: "number", required: true, min: 0.001, max: 1e7 },
  unit: { type: "string", required: true, enum: UNITS },
  quality_grade: { type: "string", required: true, enum: GRADES },
  max_price: { type: "number", required: true, min: 0, max: 1e7 },
  delivery_location: { type: "string", max: 160 },
  region: { type: "string", max: 80 },
  required_date: { type: "date", required: true },
  specifications: { type: "string", max: 2000 },
} as const;

const tons = (q: number, unit: string) => toKg(q, unit) / 1000;

async function loadOrder(db: Queryable, id: number, user: AuthUser) {
  const o = await one(db, `SELECT * FROM orders WHERE id=$1`, [id]);
  if (!o) throw notFound("Order");
  if (user.role !== "admin" && ![o.factory_id, o.farmer_id, o.supplier_id].includes(user.id)) throw forbidden();
  return o;
}
async function orderEvent(db: Queryable, orderId: number, status: string, note: string, actor: number) {
  await db.query(`INSERT INTO order_events(order_id, status, note, actor_id) VALUES ($1,$2,$3,$4)`, [orderId, status, note, actor]);
}

export function marketRoutes(r: Router) {
  // ================= CROPS =================
  r.get("/crops", async ({ db, user, query }) => {
    const { page, pageSize, offset } = pageParams(query, 100);
    const where: string[] = [], p: unknown[] = [];
    if (user.role === "farmer" && query.scope !== "market") { p.push(user.id); where.push(`c.farmer_id=$${p.length}`); }
    else if (user.role !== "admin") where.push(`c.status='available'`);
    if (query.search) { p.push(`%${query.search}%`); where.push(`(c.name ILIKE $${p.length} OR c.variety ILIKE $${p.length} OR c.region ILIKE $${p.length})`); }
    if (query.category) { p.push(query.category); where.push(`c.category=$${p.length}`); }
    if (query.status) { p.push(query.status); where.push(`c.status=$${p.length}`); }
    if (query.grade) { p.push(query.grade); where.push(`c.quality_grade=$${p.length}`); }
    if (query.region) { p.push(query.region); where.push(`c.region=$${p.length}`); }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const sortMap: Record<string, string> = { newest: "c.created_at DESC", price: "c.expected_price ASC", quantity: "c.quantity DESC", harvest: "c.harvest_date ASC NULLS LAST", name: "c.name ASC" };
    const sort = sortMap[query.sort] ?? sortMap.newest;
    const total = (await one(db, `SELECT COUNT(*)::int AS n FROM crops c ${w}`, p)).n;
    const items = await many(db, `SELECT c.*, u.name AS farmer_name, fp.farm_name,
        (SELECT data_url FROM crop_images ci WHERE ci.crop_id=c.id ORDER BY id LIMIT 1) AS image,
        (SELECT COUNT(*)::int FROM crop_images ci WHERE ci.crop_id=c.id) AS image_count
      FROM crops c JOIN users u ON u.id=c.farmer_id LEFT JOIN farmer_profiles fp ON fp.user_id=c.farmer_id
      ${w} ORDER BY ${sort} LIMIT ${pageSize} OFFSET ${offset}`, p);
    return { items, total, page, pageSize };
  });

  r.get("/crops/:id", async ({ db, user, params }) => {
    const c = await one(db, `SELECT c.*, u.name AS farmer_name, fp.farm_name FROM crops c JOIN users u ON u.id=c.farmer_id LEFT JOIN farmer_profiles fp ON fp.user_id=c.farmer_id WHERE c.id=$1`, [Number(params.id)]);
    if (!c) throw notFound("Crop");
    if (user.role === "farmer" && c.farmer_id !== user.id && c.status !== "available") throw forbidden();
    const images = await many(db, `SELECT id, data_url, created_at FROM crop_images WHERE crop_id=$1 ORDER BY id`, [c.id]);
    const history = await many(db, `SELECT to_char(period,'YYYY-MM') AS period, quantity_tons FROM production_history WHERE farmer_id=$1 AND lower(crop_name)=lower($2) ORDER BY period`, [c.farmer_id, c.name]);
    return { crop: c, images, history };
  });

  r.post("/crops", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, cropSchema as any);
    let region = b.region, lat = null, lng = null;
    if (b.farm_id) {
      const farm = await one(db, `SELECT * FROM farms WHERE id=$1 AND farmer_id=$2`, [b.farm_id, user.id]);
      if (!farm) throw bad("Farm not found");
      region = region ?? farm.region; lat = farm.lat; lng = farm.lng;
    }
    if (!region) region = (await one(db, `SELECT region FROM farmer_profiles WHERE user_id=$1`, [user.id]))?.region ?? null;
    const rc = regionCoords(region);
    if (lat == null && rc) { lat = rc.lat; lng = rc.lng; }
    if (b.planting_date && b.harvest_date && b.harvest_date < b.planting_date) throw bad("Harvest date must be after the planting date");
    const c = await one(db, `INSERT INTO crops(farmer_id, farm_id, name, category, variety, quantity, unit, expected_price, quality_grade, planting_date, harvest_date, expected_production, location, region, lat, lng, description, status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [user.id, b.farm_id ?? null, b.name, b.category, b.variety ?? null, b.quantity, b.unit, b.expected_price, b.quality_grade, b.planting_date ?? null, b.harvest_date ?? null, b.expected_production ?? null, b.location ?? region ?? null, region, lat, lng, b.description ?? null, b.quantity > 0 ? (b.status ?? "available") : "sold_out"]);
    if (Array.isArray(body?.images)) for (const img of body.images.slice(0, 6)) {
      try { await db.query(`INSERT INTO crop_images(crop_id, data_url) VALUES ($1,$2)`, [c.id, validateImageDataUrl(img)]); } catch (e: any) { throw bad(e.message); }
    }
    // Notify factories whose open requests this crop now matches well
    const reqs = await many(db, `SELECT id, factory_id FROM factory_requests WHERE status='open' AND lower(crop_name)=lower($1)`, [c.name]);
    for (const rq of reqs) {
      const res = await runMatching(db, rq.id);
      const m = res.find((x) => x.crop_id === c.id);
      if (m && m.score >= 60) await notify(db, rq.factory_id, "match", `New ${Math.round(m.score)}% match for your ${c.name} request`, `${user.name} listed ${c.quantity} ${c.unit} of grade ${c.quality_grade} ${c.name}.`, `/app/requests/${rq.id}`);
    }
    await logActivity(db, user.id, "crop.create", "crop", c.id, { name: c.name }, ip);
    return { crop: c };
  }, ["farmer"]);

  r.put("/crops/:id", async ({ db, user, params, body, ip }) => {
    const c = await one(db, `SELECT * FROM crops WHERE id=$1`, [Number(params.id)]);
    if (!c) throw notFound("Crop");
    if (user.role !== "admin" && c.farmer_id !== user.id) throw forbidden();
    const b = validate<any>(body, cropSchema as any, true);
    const fields = Object.keys(b).filter((k) => k !== "farm_id");
    if (b.region) { const rc = regionCoords(b.region); if (rc) { b.lat = rc.lat; b.lng = rc.lng; fields.push("lat", "lng"); } }
    if (b.quantity === 0 && !b.status) { b.status = "sold_out"; fields.push("status"); }
    if (b.quantity > 0 && c.status === "sold_out" && !b.status) { b.status = "available"; fields.push("status"); }
    if (!fields.length) return { crop: c };
    const sets = fields.map((f, i) => `${f}=$${i + 2}`).join(", ");
    const updated = await one(db, `UPDATE crops SET ${sets}, updated_at=now() WHERE id=$1 RETURNING *`, [c.id, ...fields.map((f) => b[f])]);
    await logActivity(db, user.id, "crop.update", "crop", c.id, fields, ip);
    return { crop: updated };
  }, ["farmer", "admin"]);

  r.del("/crops/:id", async ({ db, user, params, ip }) => {
    const c = await one(db, `SELECT * FROM crops WHERE id=$1`, [Number(params.id)]);
    if (!c) throw notFound("Crop");
    if (user.role !== "admin" && c.farmer_id !== user.id) throw forbidden();
    const active = await one(db, `SELECT COUNT(*)::int AS n FROM orders WHERE crop_id=$1 AND status NOT IN ('completed','cancelled')`, [c.id]);
    if (active.n) throw bad("This crop has active orders and cannot be deleted. Archive it instead.");
    await db.query(`UPDATE offers SET status='withdrawn' WHERE crop_id=$1 AND status='pending'`, [c.id]);
    await db.query(`DELETE FROM crops WHERE id=$1`, [c.id]);
    await logActivity(db, user.id, "crop.delete", "crop", c.id, { name: c.name }, ip);
    return { ok: true };
  }, ["farmer", "admin"]);

  r.post("/crops/:id/images", async ({ db, user, params, body }) => {
    const c = await one(db, `SELECT farmer_id FROM crops WHERE id=$1`, [Number(params.id)]);
    if (!c) throw notFound("Crop");
    if (user.role !== "admin" && c.farmer_id !== user.id) throw forbidden();
    const n = await one(db, `SELECT COUNT(*)::int AS n FROM crop_images WHERE crop_id=$1`, [Number(params.id)]);
    if (n.n >= 6) throw bad("A crop can have at most 6 images");
    let img: string; try { img = validateImageDataUrl(body?.image); } catch (e: any) { throw bad(e.message); }
    return { image: await one(db, `INSERT INTO crop_images(crop_id, data_url) VALUES ($1,$2) RETURNING id, data_url, created_at`, [Number(params.id), img]) };
  }, ["farmer", "admin"]);

  r.del("/crops/:id/images/:imageId", async ({ db, user, params }) => {
    const c = await one(db, `SELECT farmer_id FROM crops WHERE id=$1`, [Number(params.id)]);
    if (!c) throw notFound("Crop");
    if (user.role !== "admin" && c.farmer_id !== user.id) throw forbidden();
    await db.query(`DELETE FROM crop_images WHERE id=$1 AND crop_id=$2`, [Number(params.imageId), Number(params.id)]);
    return { ok: true };
  }, ["farmer", "admin"]);

  r.get("/farms", async ({ db, user }) => ({ items: await many(db, `SELECT * FROM farms WHERE farmer_id=$1 ORDER BY id`, [user.id]) }), ["farmer"]);
  r.post("/farms", async ({ db, user, body }) => {
    const b = validate<any>(body, { name: { type: "string", required: true, max: 120 }, region: { type: "string", required: true, max: 80 }, city: { type: "string", max: 80 }, area_hectares: { type: "number", min: 0 } });
    const c = regionCoords(b.region);
    return { farm: await one(db, `INSERT INTO farms(farmer_id, name, region, city, lat, lng, area_hectares) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [user.id, b.name, b.region, b.city ?? null, c?.lat ?? null, c?.lng ?? null, b.area_hectares ?? null]) };
  }, ["farmer"]);
  r.get("/farmer/production-history", async ({ db, user }) => ({
    items: await many(db, `SELECT crop_name, to_char(period,'YYYY-MM') AS period, quantity_tons, region, is_demo FROM production_history WHERE farmer_id=$1 ORDER BY period`, [user.id]),
  }), ["farmer"]);

  // ================= FACTORY REQUESTS & MATCHING =================
  r.get("/requests", async ({ db, user, query }) => {
    const { page, pageSize, offset } = pageParams(query, 100);
    const where: string[] = [], p: unknown[] = [];
    if (user.role === "factory") { p.push(user.id); where.push(`fr.factory_id=$${p.length}`); }
    else if (user.role !== "admin") where.push(`fr.status='open'`);
    if (query.status) { p.push(query.status); where.push(`fr.status=$${p.length}`); }
    if (query.search) { p.push(`%${query.search}%`); where.push(`fr.crop_name ILIKE $${p.length}`); }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (await one(db, `SELECT COUNT(*)::int AS n FROM factory_requests fr ${w}`, p)).n;
    const items = await many(db, `SELECT fr.*, u.name AS factory_name, fp.company_name,
        (SELECT COUNT(*)::int FROM matching_results m WHERE m.request_id=fr.id) AS match_count,
        (SELECT MAX(score)::float8 FROM matching_results m WHERE m.request_id=fr.id) AS best_score,
        (SELECT COUNT(*)::int FROM offers o WHERE o.request_id=fr.id) AS offer_count
        ${user.role === "farmer" ? `, (SELECT MAX(score)::float8 FROM matching_results m WHERE m.request_id=fr.id AND m.farmer_id=${Number(user.id)}) AS my_score` : ""}
      FROM factory_requests fr JOIN users u ON u.id=fr.factory_id LEFT JOIN factory_profiles fp ON fp.user_id=fr.factory_id
      ${w} ORDER BY fr.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`, p);
    return { items, total, page, pageSize };
  });

  r.post("/requests", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, requestSchema as any);
    const fp = await one(db, `SELECT region, lat, lng FROM factory_profiles WHERE user_id=$1`, [user.id]);
    const region = b.region ?? fp?.region ?? null;
    const rc = regionCoords(region) ?? (fp?.lat ? { lat: fp.lat, lng: fp.lng } : null);
    const cat = b.category ?? (await one(db, `SELECT category FROM crops WHERE lower(name)=lower($1) LIMIT 1`, [b.crop_name]))?.category ?? null;
    const req = await one(db, `INSERT INTO factory_requests(factory_id, crop_name, category, quantity, unit, quality_grade, max_price, delivery_location, region, lat, lng, required_date, specifications)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [user.id, b.crop_name, cat, b.quantity, b.unit, b.quality_grade, b.max_price, b.delivery_location ?? region, region, rc?.lat ?? null, rc?.lng ?? null, b.required_date, b.specifications ?? null]);
    const matches = await runMatching(db, req.id);
    for (const m of matches.filter((m) => m.score >= 60).slice(0, 10)) {
      await notify(db, m.farmer_id, "opportunity", `New matching opportunity: ${b.quantity} ${b.unit} of ${b.crop_name}`, `A factory request matches your ${m.crop_name} listing at ${Math.round(m.score)}%.`, `/app/opportunities`);
    }
    await db.query(`INSERT INTO demand_history(factory_id, crop_name, region, period, quantity_tons) VALUES ($1,$2,$3,date_trunc('month', now())::date,$4)`, [user.id, b.crop_name, region ?? "Unknown", tons(b.quantity, b.unit)]);
    await logActivity(db, user.id, "request.create", "factory_request", req.id, { crop: b.crop_name, quantity: b.quantity }, ip);
    return { request: req, matches: matches.slice(0, 20) };
  }, ["factory"]);

  const ownRequest = async (db: Queryable, id: number, user: AuthUser) => {
    const req = await one(db, `SELECT fr.*, u.name AS factory_name, fp.company_name FROM factory_requests fr JOIN users u ON u.id=fr.factory_id LEFT JOIN factory_profiles fp ON fp.user_id=fr.factory_id WHERE fr.id=$1`, [id]);
    if (!req) throw notFound("Request");
    if (user.role === "factory" && req.factory_id !== user.id) throw forbidden();
    return req;
  };

  r.get("/requests/:id", async ({ db, user, params }) => {
    const req = await ownRequest(db, Number(params.id), user);
    if (user.role === "supplier") throw forbidden();
    const offers = user.role === "farmer"
      ? await many(db, `SELECT o.*, c.name AS crop_name FROM offers o JOIN crops c ON c.id=o.crop_id WHERE o.request_id=$1 AND o.farmer_id=$2 ORDER BY o.created_at DESC`, [req.id, user.id])
      : await many(db, `SELECT o.*, u.name AS farmer_name, c.name AS crop_name, c.quality_grade FROM offers o JOIN users u ON u.id=o.farmer_id JOIN crops c ON c.id=o.crop_id WHERE o.request_id=$1 ORDER BY o.created_at DESC`, [req.id]);
    return { request: req, offers };
  });

  r.put("/requests/:id", async ({ db, user, params, body, ip }) => {
    const req = await ownRequest(db, Number(params.id), user);
    if (req.status !== "open") throw bad("Only open requests can be edited");
    const b = validate<any>(body, requestSchema as any, true);
    const fields = Object.keys(b);
    if (b.region) { const rc = regionCoords(b.region); if (rc) { b.lat = rc.lat; b.lng = rc.lng; fields.push("lat", "lng"); } }
    if (fields.length) await db.query(`UPDATE factory_requests SET ${fields.map((f, i) => `${f}=$${i + 2}`).join(", ")}, updated_at=now() WHERE id=$1`, [req.id, ...fields.map((f) => b[f])]);
    const matches = await runMatching(db, req.id);
    await logActivity(db, user.id, "request.update", "factory_request", req.id, fields, ip);
    return { request: await one(db, `SELECT * FROM factory_requests WHERE id=$1`, [req.id]), matches };
  }, ["factory", "admin"]);

  r.post("/requests/:id/status", async ({ db, user, params, body, ip }) => {
    const req = await ownRequest(db, Number(params.id), user);
    const b = validate<any>(body, { status: { type: "string", required: true, enum: ["open", "closed", "cancelled"] } });
    await db.query(`UPDATE factory_requests SET status=$2, updated_at=now() WHERE id=$1`, [req.id, b.status]);
    if (b.status !== "open") {
      const pend = await many(db, `UPDATE offers SET status='withdrawn' WHERE request_id=$1 AND status='pending' RETURNING farmer_id`, [req.id]);
      for (const o of pend) await notify(db, o.farmer_id, "offer", `Offer withdrawn`, `The ${req.crop_name} request was ${b.status}.`, "/app/offers");
    }
    await logActivity(db, user.id, `request.${b.status}`, "factory_request", req.id, null, ip);
    return { ok: true };
  }, ["factory", "admin"]);

  r.post("/requests/:id/match", async ({ db, user, params, ip }) => {
    const req = await ownRequest(db, Number(params.id), user);
    const matches = await runMatching(db, req.id);
    await logActivity(db, user.id, "matching.run", "factory_request", req.id, { candidates: matches.length }, ip);
    return { request: req, matches, engine: "AgriMind weighted matching v1" };
  }, ["factory", "admin"]);

  r.get("/requests/:id/matches", async ({ db, user, params }) => {
    const req = await ownRequest(db, Number(params.id), user);
    if (user.role !== "factory" && user.role !== "admin") throw forbidden();
    // Open requests are re-scored on every view so availability and prices are always current
    if (req.status === "open") await runMatching(db, req.id);
    const rows = await many(db, `SELECT m.*, c.name AS crop_name, c.variety, c.category, c.quality_grade, c.quantity AS available_qty, c.unit, c.expected_price AS price_per_unit, c.harvest_date, c.region, c.location, c.status AS crop_status,
        u.name AS farmer_name, fp.farm_name, (SELECT AVG(rating)::float8 FROM reviews r WHERE r.reviewee_id=m.farmer_id) AS farmer_rating,
        (SELECT data_url FROM crop_images ci WHERE ci.crop_id=c.id ORDER BY id LIMIT 1) AS image,
        (SELECT status FROM offers o WHERE o.request_id=m.request_id AND o.crop_id=m.crop_id ORDER BY created_at DESC LIMIT 1) AS offer_status
      FROM matching_results m JOIN crops c ON c.id=m.crop_id JOIN users u ON u.id=m.farmer_id LEFT JOIN farmer_profiles fp ON fp.user_id=m.farmer_id
      WHERE m.request_id=$1 ORDER BY m.score DESC`, [req.id]);
    return { request: req, matches: rows.map((m: any) => ({ ...m, delivery: m.breakdown?.delivery, breakdown: Object.fromEntries(Object.entries(m.breakdown ?? {}).filter(([k]) => k !== "delivery")) })) };
  }, ["factory", "admin"]);

  // Farmer view: open requests matched to my crops
  r.get("/opportunities", async ({ db, user }) => ({
    items: await many(db, `SELECT m.score, m.reasons, m.distance_km, m.crop_id, c.name AS my_crop, c.quantity AS my_qty, c.unit AS my_unit, fr.*, fp.company_name,
        (SELECT status FROM offers o WHERE o.request_id=fr.id AND o.crop_id=m.crop_id ORDER BY created_at DESC LIMIT 1) AS offer_status
      FROM matching_results m JOIN factory_requests fr ON fr.id=m.request_id JOIN crops c ON c.id=m.crop_id LEFT JOIN factory_profiles fp ON fp.user_id=fr.factory_id
      WHERE m.farmer_id=$1 AND fr.status='open' ORDER BY m.score DESC LIMIT 100`, [user.id]),
  }), ["farmer"]);

  // ================= OFFERS =================
  r.post("/offers", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, { request_id: { type: "number", required: true, int: true }, crop_id: { type: "number", required: true, int: true }, quantity: { type: "number", required: true, min: 0.001 }, price_per_unit: { type: "number", required: true, min: 0 }, message: { type: "string", max: 1000 } });
    const req = await one(db, `SELECT * FROM factory_requests WHERE id=$1`, [b.request_id]);
    if (!req) throw notFound("Request");
    if (req.factory_id !== user.id) throw forbidden();
    if (req.status !== "open") throw bad("This request is no longer open");
    const crop = await one(db, `SELECT c.*, u.name AS farmer_name FROM crops c JOIN users u ON u.id=c.farmer_id WHERE c.id=$1`, [b.crop_id]);
    if (!crop || crop.status !== "available") throw bad("This crop is not available");
    if (toKg(b.quantity, req.unit) > toKg(crop.quantity, crop.unit) + 1e-6) throw bad(`Quantity exceeds what the farmer has available (${round(fromKg(toKg(crop.quantity, crop.unit), req.unit))} ${req.unit})`);
    const dup = await one(db, `SELECT id FROM offers WHERE request_id=$1 AND crop_id=$2 AND status='pending'`, [req.id, crop.id]);
    if (dup) throw bad("You already have a pending offer for this crop");
    const m = await one(db, `SELECT score FROM matching_results WHERE request_id=$1 AND crop_id=$2`, [req.id, crop.id]);
    const offer = await one(db, `INSERT INTO offers(request_id, crop_id, factory_id, farmer_id, quantity, unit, price_per_unit, message, match_score) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.id, crop.id, user.id, crop.farmer_id, b.quantity, req.unit, b.price_per_unit, b.message ?? null, m?.score ?? null]);
    await notify(db, crop.farmer_id, "offer", `New offer from ${user.name}`, `${b.quantity} ${req.unit} of ${crop.name} at $${b.price_per_unit}/${req.unit} (total $${round(b.quantity * b.price_per_unit)}).`, "/app/offers");
    await logActivity(db, user.id, "offer.create", "offer", offer.id, { request: req.id, crop: crop.id }, ip);
    return { offer };
  }, ["factory"]);

  r.get("/offers", async ({ db, user, query }) => {
    const p: unknown[] = []; const where: string[] = [];
    if (user.role === "farmer") { p.push(user.id); where.push(`o.farmer_id=$${p.length}`); }
    else if (user.role === "factory") { p.push(user.id); where.push(`o.factory_id=$${p.length}`); }
    else if (user.role !== "admin") throw forbidden();
    if (query.status) { p.push(query.status); where.push(`o.status=$${p.length}`); }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    return { items: await many(db, `SELECT o.*, c.name AS crop_name, c.quality_grade, c.variety, fr.required_date, fr.delivery_location, fr.quality_grade AS required_grade,
        uf.name AS factory_name, fp.company_name, ua.name AS farmer_name, (SELECT id FROM orders WHERE offer_id=o.id) AS order_id
      FROM offers o JOIN crops c ON c.id=o.crop_id JOIN factory_requests fr ON fr.id=o.request_id JOIN users uf ON uf.id=o.factory_id JOIN users ua ON ua.id=o.farmer_id LEFT JOIN factory_profiles fp ON fp.user_id=o.factory_id
      ${w} ORDER BY o.created_at DESC LIMIT 200`, p) };
  });

  r.post("/offers/:id/accept", async ({ db, user, params, env, ip }) => {
    const feeSetting = await one(db, `SELECT value FROM settings WHERE key='platform_fee_rate'`);
    const feeRate = typeof feeSetting?.value === "number" ? feeSetting.value : env.platformFeeRate;
    const result = await db.transaction(async (tx) => {
      const o = (await tx.query(`SELECT * FROM offers WHERE id=$1 FOR UPDATE`, [Number(params.id)])).rows[0];
      if (!o) throw notFound("Offer");
      if (o.farmer_id !== user.id) throw forbidden();
      if (o.status !== "pending") throw bad(`Offer is already ${o.status}`);
      const crop = (await tx.query(`SELECT * FROM crops WHERE id=$1 FOR UPDATE`, [o.crop_id])).rows[0];
      const req = (await tx.query(`SELECT * FROM factory_requests WHERE id=$1`, [o.request_id])).rows[0];
      if (!crop || toKg(o.quantity, o.unit) > toKg(crop.quantity, crop.unit) + 1e-6) throw bad("Not enough crop quantity left to accept this offer");
      const remaining = Math.max(0, fromKg(toKg(crop.quantity, crop.unit) - toKg(o.quantity, o.unit), crop.unit));
      await tx.query(`UPDATE crops SET quantity=$2, status=$3, updated_at=now() WHERE id=$1`, [crop.id, round(remaining, 4), remaining <= 0.0001 ? "sold_out" : crop.status]);
      await tx.query(`UPDATE offers SET status='accepted', responded_at=now() WHERE id=$1`, [o.id]);
      const total = round(o.quantity * o.price_per_unit);
      const order = (await tx.query(`INSERT INTO orders(offer_id, request_id, crop_id, factory_id, farmer_id, crop_name, quantity, unit, price_per_unit, total_amount, platform_fee, delivery_location) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [o.id, o.request_id, crop.id, o.factory_id, o.farmer_id, crop.name, o.quantity, o.unit, o.price_per_unit, total, round(total * feeRate), req.delivery_location])).rows[0];
      await orderEvent(tx, order.id, "confirmed", `Offer accepted by ${user.name}`, user.id);
      const accepted = (await tx.query(`SELECT COALESCE(SUM(quantity),0)::float8 AS q FROM offers WHERE request_id=$1 AND status='accepted'`, [req.id])).rows[0].q;
      if (toKg(accepted, req.unit) >= toKg(req.quantity, req.unit) - 1e-6) await tx.query(`UPDATE factory_requests SET status='fulfilled', updated_at=now() WHERE id=$1`, [req.id]);
      await notify(tx, o.factory_id, "offer_accepted", `Offer accepted — order #${order.id} confirmed`, `${user.name} accepted ${o.quantity} ${o.unit} of ${crop.name}. Assign a transport provider next.`, `/app/orders/${order.id}`);
      await tx.query(`INSERT INTO production_history(farmer_id, crop_name, region, period, quantity_tons) VALUES ($1,$2,$3,date_trunc('month', now())::date,$4)`, [user.id, crop.name, crop.region ?? "Unknown", tons(o.quantity, o.unit)]);
      await tx.query(`INSERT INTO market_prices(crop_name, region, price, unit, recorded_on) VALUES ($1,$2,$3,'ton',CURRENT_DATE)`, [crop.name, crop.region ?? "Unknown", o.price_per_unit / (toKg(1, o.unit) / 1000)]);
      return order;
    });
    await logActivity(db, user.id, "offer.accept", "offer", Number(params.id), { order: result.id }, ip);
    return { order: result };
  }, ["farmer"]);

  r.post("/offers/:id/reject", async ({ db, user, params, body, ip }) => {
    const o = await one(db, `SELECT * FROM offers WHERE id=$1`, [Number(params.id)]);
    if (!o) throw notFound("Offer");
    if (o.farmer_id !== user.id) throw forbidden();
    if (o.status !== "pending") throw bad(`Offer is already ${o.status}`);
    const note = typeof body?.note === "string" ? body.note.slice(0, 500) : null;
    await db.query(`UPDATE offers SET status='rejected', responded_at=now(), response_note=$2 WHERE id=$1`, [o.id, note]);
    await notify(db, o.factory_id, "offer_rejected", `Offer declined by ${user.name}`, note ?? "The farmer declined your offer.", `/app/requests/${o.request_id}`);
    await logActivity(db, user.id, "offer.reject", "offer", o.id, null, ip);
    return { ok: true };
  }, ["farmer"]);

  r.post("/offers/:id/withdraw", async ({ db, user, params, ip }) => {
    const o = await one(db, `SELECT * FROM offers WHERE id=$1`, [Number(params.id)]);
    if (!o) throw notFound("Offer");
    if (o.factory_id !== user.id) throw forbidden();
    if (o.status !== "pending") throw bad(`Offer is already ${o.status}`);
    await db.query(`UPDATE offers SET status='withdrawn', responded_at=now() WHERE id=$1`, [o.id]);
    await notify(db, o.farmer_id, "offer", `Offer withdrawn`, `${user.name} withdrew their offer.`, "/app/offers");
    await logActivity(db, user.id, "offer.withdraw", "offer", o.id, null, ip);
    return { ok: true };
  }, ["factory"]);

  // ================= ORDERS =================
  r.get("/orders", async ({ db, user, query }) => {
    const { page, pageSize, offset } = pageParams(query, 100);
    const p: unknown[] = []; const where: string[] = [];
    if (user.role !== "admin") { p.push(user.id); where.push(`(o.factory_id=$1 OR o.farmer_id=$1 OR o.supplier_id=$1)`); }
    if (query.status) { p.push(query.status); where.push(`o.status=$${p.length}`); }
    if (query.search) { p.push(`%${query.search}%`); where.push(`(o.crop_name ILIKE $${p.length} OR uf.name ILIKE $${p.length} OR ua.name ILIKE $${p.length})`); }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const base = `FROM orders o JOIN users uf ON uf.id=o.factory_id JOIN users ua ON ua.id=o.farmer_id LEFT JOIN users us ON us.id=o.supplier_id LEFT JOIN shipments s ON s.order_id=o.id`;
    const total = (await one(db, `SELECT COUNT(*)::int AS n ${base} ${w}`, p)).n;
    const items = await many(db, `SELECT o.*, uf.name AS factory_name, ua.name AS farmer_name, us.name AS supplier_name, s.status AS shipment_status, s.id AS shipment_id ${base} ${w} ORDER BY o.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`, p);
    return { items, total, page, pageSize };
  });

  r.get("/orders/:id", async ({ db, user, params }) => {
    const o = await loadOrder(db, Number(params.id), user);
    const [factory, farmer, supplier, events, shipment, reviews, crop] = await Promise.all([
      one(db, `SELECT u.id, u.name, u.email, u.phone, fp.company_name, fp.region, fp.city FROM users u LEFT JOIN factory_profiles fp ON fp.user_id=u.id WHERE u.id=$1`, [o.factory_id]),
      one(db, `SELECT u.id, u.name, u.email, u.phone, fp.farm_name, fp.region, fp.city FROM users u LEFT JOIN farmer_profiles fp ON fp.user_id=u.id WHERE u.id=$1`, [o.farmer_id]),
      o.supplier_id ? one(db, `SELECT u.id, u.name, u.email, u.phone, sp.company_name FROM users u LEFT JOIN supplier_profiles sp ON sp.user_id=u.id WHERE u.id=$1`, [o.supplier_id]) : null,
      many(db, `SELECT e.*, u.name AS actor_name FROM order_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.order_id=$1 ORDER BY e.created_at, e.id`, [o.id]),
      one(db, `SELECT s.*, v.name AS vehicle_name, v.vehicle_type, v.plate_number, v.capacity_tons FROM shipments s LEFT JOIN vehicles v ON v.id=s.vehicle_id WHERE s.order_id=$1`, [o.id]),
      many(db, `SELECT r.*, a.name AS reviewer_name, b.name AS reviewee_name FROM reviews r JOIN users a ON a.id=r.reviewer_id JOIN users b ON b.id=r.reviewee_id WHERE r.order_id=$1`, [o.id]),
      o.crop_id ? one(db, `SELECT id, name, variety, quality_grade, region, location FROM crops WHERE id=$1`, [o.crop_id]) : null,
    ]);
    return { order: o, factory, farmer, supplier, events, shipment, reviews, crop };
  });

  r.get("/orders/:id/transport-options", async ({ db, user, params }) => {
    const o = await loadOrder(db, Number(params.id), user);
    const crop = o.crop_id ? await one(db, `SELECT region, lat, lng FROM crops WHERE id=$1`, [o.crop_id]) : null;
    const req = o.request_id ? await one(db, `SELECT region, lat, lng FROM factory_requests WHERE id=$1`, [o.request_id]) : null;
    const from = crop?.lat ? { lat: crop.lat, lng: crop.lng } : regionCoords(crop?.region);
    const to = req?.lat ? { lat: req.lat, lng: req.lng } : regionCoords(req?.region);
    const dist = from && to ? Math.round(haversineKm(from, to) * 1.25) : 150;
    const t = tons(o.quantity, o.unit);
    const vs = await many(db, `SELECT v.*, u.name AS supplier_name, sp.company_name, (SELECT AVG(rating)::float8 FROM reviews r WHERE r.reviewee_id=v.supplier_id) AS rating,
        (SELECT COUNT(*)::int FROM shipments s WHERE s.supplier_id=v.supplier_id AND s.status='delivered') AS deliveries
      FROM vehicles v JOIN users u ON u.id=v.supplier_id LEFT JOIN supplier_profiles sp ON sp.user_id=v.supplier_id
      WHERE v.available=true AND u.status='active' ORDER BY v.capacity_tons`, []);
    const options = vs.map((v: any) => {
      const trips = Math.max(1, Math.ceil(t / v.capacity_tons));
      const serves = !v.regions || [crop?.region, req?.region].some((rg) => rg && v.regions.toLowerCase().includes(String(rg).toLowerCase()));
      return { ...v, trips, distance_km: dist, cost: round((v.base_price + v.price_per_km * dist) * trips), serves_route: serves, eta_days: Math.max(1, Math.ceil(dist / 400)) };
    }).sort((a: any, b: any) => (Number(b.serves_route) - Number(a.serves_route)) || a.cost - b.cost);
    return { distance_km: dist, tons: round(t, 3), options };
  });

  r.post("/orders/:id/assign", async ({ db, user, params, body, ip }) => {
    const o = await loadOrder(db, Number(params.id), user);
    if (user.role !== "admin" && o.factory_id !== user.id) throw forbidden();
    if (o.status !== "confirmed") throw bad("A transport provider can only be assigned to confirmed orders");
    const b = validate<any>(body, { vehicle_id: { type: "number", required: true, int: true } });
    const v = await one(db, `SELECT * FROM vehicles WHERE id=$1 AND available=true`, [b.vehicle_id]);
    if (!v) throw bad("Vehicle is not available");
    const crop = o.crop_id ? await one(db, `SELECT region, lat, lng, location FROM crops WHERE id=$1`, [o.crop_id]) : null;
    const req = o.request_id ? await one(db, `SELECT region, lat, lng, delivery_location FROM factory_requests WHERE id=$1`, [o.request_id]) : null;
    const from = crop?.lat ? { lat: crop.lat, lng: crop.lng } : regionCoords(crop?.region), to = req?.lat ? { lat: req.lat, lng: req.lng } : regionCoords(req?.region);
    const dist = from && to ? Math.round(haversineKm(from, to) * 1.25) : 150;
    const trips = Math.max(1, Math.ceil(tons(o.quantity, o.unit) / v.capacity_tons));
    const cost = round((v.base_price + v.price_per_km * dist) * trips);
    const ship = await db.transaction(async (tx) => {
      const s = (await tx.query(`INSERT INTO shipments(order_id, supplier_id, vehicle_id, origin, destination, distance_km, cost, current_location, eta) VALUES ($1,$2,$3,$4,$5,$6,$7,$4, CURRENT_DATE + $8::int) RETURNING *`,
        [o.id, v.supplier_id, v.id, crop?.location ?? crop?.region ?? "Farm", req?.delivery_location ?? req?.region ?? "Factory", dist, cost, Math.max(1, Math.ceil(dist / 400)) + 1])).rows[0];
      await tx.query(`UPDATE orders SET supplier_id=$2, status='supplier_assigned', updated_at=now() WHERE id=$1`, [o.id, v.supplier_id]);
      await orderEvent(tx, o.id, "supplier_assigned", `Transport assigned: ${v.name} (${v.vehicle_type}), est. cost $${cost}`, user.id);
      await notify(tx, v.supplier_id, "shipment", `New shipment assigned — order #${o.id}`, `${o.quantity} ${o.unit} of ${o.crop_name}, ${dist} km.`, `/app/shipments`);
      await notify(tx, o.farmer_id, "shipment", `Transport assigned for order #${o.id}`, `${v.name} will collect ${o.crop_name}.`, `/app/orders/${o.id}`);
      return s;
    });
    await logActivity(db, user.id, "order.assign_supplier", "order", o.id, { vehicle: v.id }, ip);
    return { shipment: ship };
  }, ["factory", "admin"]);

  r.post("/orders/:id/confirm-delivery", async ({ db, user, params, ip }) => {
    const o = await loadOrder(db, Number(params.id), user);
    if (user.role !== "admin" && o.factory_id !== user.id) throw forbidden();
    if (o.status !== "delivered") throw bad("The shipment must be marked delivered before you confirm receipt");
    await db.query(`UPDATE orders SET status='completed', completed_at=now(), updated_at=now() WHERE id=$1`, [o.id]);
    await orderEvent(db, o.id, "completed", `Delivery confirmed by ${user.name}. Transaction completed.`, user.id);
    for (const uid of [o.farmer_id, o.supplier_id].filter(Boolean)) await notify(db, uid, "order_completed", `Order #${o.id} completed`, `Receipt confirmed. You can now leave a review.`, `/app/orders/${o.id}`);
    await logActivity(db, user.id, "order.complete", "order", o.id, null, ip);
    return { ok: true };
  }, ["factory", "admin"]);

  r.post("/orders/:id/cancel", async ({ db, user, params, body, ip }) => {
    const o = await loadOrder(db, Number(params.id), user);
    if (user.role === "supplier") throw forbidden();
    if (!["confirmed", "supplier_assigned"].includes(o.status)) throw bad("Orders can only be cancelled before the shipment is picked up");
    const reason = typeof body?.reason === "string" ? body.reason.slice(0, 300) : "";
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE orders SET status='cancelled', updated_at=now() WHERE id=$1`, [o.id]);
      await tx.query(`UPDATE shipments SET status='cancelled', updated_at=now() WHERE order_id=$1`, [o.id]);
      if (o.crop_id) {
        const crop = (await tx.query(`SELECT * FROM crops WHERE id=$1`, [o.crop_id])).rows[0];
        if (crop) await tx.query(`UPDATE crops SET quantity=$2, status='available', updated_at=now() WHERE id=$1`, [crop.id, round(crop.quantity + fromKg(toKg(o.quantity, o.unit), crop.unit), 4)]);
      }
      if (o.request_id) await tx.query(`UPDATE factory_requests SET status='open' WHERE id=$1 AND status='fulfilled'`, [o.request_id]);
      await orderEvent(tx, o.id, "cancelled", `Cancelled by ${user.name}${reason ? `: ${reason}` : ""}`, user.id);
      for (const uid of [o.farmer_id, o.factory_id, o.supplier_id].filter((x) => x && x !== user.id)) await notify(tx, uid, "order_cancelled", `Order #${o.id} cancelled`, reason || `Cancelled by ${user.name}`, `/app/orders/${o.id}`);
    });
    await logActivity(db, user.id, "order.cancel", "order", o.id, { reason }, ip);
    return { ok: true };
  });

  r.post("/orders/:id/reviews", async ({ db, user, params, body, ip }) => {
    const o = await loadOrder(db, Number(params.id), user);
    if (o.status !== "completed") throw bad("Reviews open once the order is completed");
    const b = validate<any>(body, { reviewee_id: { type: "number", required: true, int: true }, rating: { type: "number", required: true, int: true, min: 1, max: 5 }, comment: { type: "string", max: 1000 } });
    const parties = [o.factory_id, o.farmer_id, o.supplier_id].filter(Boolean);
    if (!parties.includes(b.reviewee_id) || b.reviewee_id === user.id) throw bad("You can only review the other parties of this order");
    if (await one(db, `SELECT id FROM reviews WHERE order_id=$1 AND reviewer_id=$2 AND reviewee_id=$3`, [o.id, user.id, b.reviewee_id])) throw bad("You already reviewed this party for this order");
    const rv = await one(db, `INSERT INTO reviews(order_id, reviewer_id, reviewee_id, rating, comment) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [o.id, user.id, b.reviewee_id, b.rating, b.comment ?? null]);
    await notify(db, b.reviewee_id, "review", `New ${b.rating}★ review from ${user.name}`, b.comment ?? "", `/app/orders/${o.id}`);
    await logActivity(db, user.id, "review.create", "order", o.id, { rating: b.rating }, ip);
    return { review: rv };
  });

  // ================= SUPPLIERS / FLEET / SHIPMENTS =================
  const vehicleSchema = { name: { type: "string", required: true, max: 120 }, vehicle_type: { type: "string", required: true, max: 60 }, plate_number: { type: "string", max: 30 }, capacity_tons: { type: "number", required: true, min: 0.1, max: 200 }, refrigerated: { type: "boolean" }, base_price: { type: "number", min: 0, max: 1e6 }, price_per_km: { type: "number", min: 0, max: 1e4 }, regions: { type: "string", max: 400 }, available: { type: "boolean" } } as const;
  r.get("/vehicles", async ({ db, user }) => ({
    items: await many(db, user.role === "admin" ? `SELECT v.*, u.name AS supplier_name FROM vehicles v JOIN users u ON u.id=v.supplier_id ORDER BY v.id` : `SELECT v.*, (SELECT COUNT(*)::int FROM shipments s WHERE s.vehicle_id=v.id AND s.status IN ('assigned','picked_up','in_transit')) AS active_shipments FROM vehicles v WHERE supplier_id=$1 ORDER BY id`, user.role === "admin" ? [] : [user.id]),
  }), ["supplier", "admin"]);
  r.post("/vehicles", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, vehicleSchema as any);
    const v = await one(db, `INSERT INTO vehicles(supplier_id, name, vehicle_type, plate_number, capacity_tons, refrigerated, base_price, price_per_km, regions, available) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [user.id, b.name, b.vehicle_type, b.plate_number ?? null, b.capacity_tons, b.refrigerated ?? false, b.base_price ?? 0, b.price_per_km ?? 0, b.regions ?? null, b.available ?? true]);
    await logActivity(db, user.id, "vehicle.create", "vehicle", v.id, null, ip);
    return { vehicle: v };
  }, ["supplier"]);
  r.put("/vehicles/:id", async ({ db, user, params, body }) => {
    const v = await one(db, `SELECT * FROM vehicles WHERE id=$1`, [Number(params.id)]);
    if (!v || (user.role !== "admin" && v.supplier_id !== user.id)) throw notFound("Vehicle");
    const b = validate<any>(body, vehicleSchema as any, true);
    const f = Object.keys(b);
    if (!f.length) return { vehicle: v };
    return { vehicle: await one(db, `UPDATE vehicles SET ${f.map((k, i) => `${k}=$${i + 2}`).join(", ")} WHERE id=$1 RETURNING *`, [v.id, ...f.map((k) => b[k])]) };
  }, ["supplier", "admin"]);
  r.del("/vehicles/:id", async ({ db, user, params }) => {
    const v = await one(db, `SELECT * FROM vehicles WHERE id=$1`, [Number(params.id)]);
    if (!v || (user.role !== "admin" && v.supplier_id !== user.id)) throw notFound("Vehicle");
    const act = await one(db, `SELECT COUNT(*)::int AS n FROM shipments WHERE vehicle_id=$1 AND status IN ('assigned','picked_up','in_transit')`, [v.id]);
    if (act.n) throw bad("Vehicle has active shipments");
    await db.query(`DELETE FROM vehicles WHERE id=$1`, [v.id]);
    return { ok: true };
  }, ["supplier", "admin"]);

  r.get("/shipments", async ({ db, user, query }) => {
    const p: unknown[] = []; const where: string[] = [];
    if (user.role === "supplier") { p.push(user.id); where.push(`s.supplier_id=$1`); }
    if (query.status) { p.push(query.status); where.push(`s.status=$${p.length}`); }
    const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
    return { items: await many(db, `SELECT s.*, o.crop_name, o.quantity, o.unit, o.status AS order_status, v.name AS vehicle_name, v.vehicle_type, uf.name AS factory_name, ua.name AS farmer_name
      FROM shipments s JOIN orders o ON o.id=s.order_id LEFT JOIN vehicles v ON v.id=s.vehicle_id JOIN users uf ON uf.id=o.factory_id JOIN users ua ON ua.id=o.farmer_id ${w} ORDER BY s.updated_at DESC LIMIT 200`, p) };
  }, ["supplier", "admin"]);

  const NEXT: Record<string, string[]> = { assigned: ["picked_up"], picked_up: ["in_transit"], in_transit: ["delivered"] };
  r.post("/shipments/:id/status", async ({ db, user, params, body, ip }) => {
    const s = await one(db, `SELECT * FROM shipments WHERE id=$1`, [Number(params.id)]);
    if (!s || (user.role !== "admin" && s.supplier_id !== user.id)) throw notFound("Shipment");
    const b = validate<any>(body, { status: { type: "string", required: true, enum: ["picked_up", "in_transit", "delivered"] }, current_location: { type: "string", max: 160 }, note: { type: "string", max: 300 } });
    if (!NEXT[s.status]?.includes(b.status)) throw bad(`Cannot move a shipment from ${s.status} to ${b.status}`);
    const o = await one(db, `SELECT * FROM orders WHERE id=$1`, [s.order_id]);
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE shipments SET status=$2, current_location=COALESCE($3, CASE WHEN $2='delivered' THEN destination ELSE current_location END), updated_at=now(), delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END WHERE id=$1`, [s.id, b.status, b.current_location ?? null]);
      const orderStatus = b.status === "delivered" ? "delivered" : "in_transit";
      await tx.query(`UPDATE orders SET status=$2, updated_at=now() WHERE id=$1`, [o.id, orderStatus]);
      const label = { picked_up: "Picked up from farm", in_transit: "In transit", delivered: "Delivered to factory" }[b.status as string];
      await orderEvent(tx, o.id, b.status, `${label}${b.current_location ? ` — ${b.current_location}` : ""}${b.note ? ` (${b.note})` : ""}`, user.id);
      for (const uid of [o.factory_id, o.farmer_id]) await notify(tx, uid, b.status === "delivered" ? "delivery" : "shipment", `Order #${o.id}: ${label}`, b.status === "delivered" && uid === o.factory_id ? "Please confirm receipt to complete the transaction." : `${o.crop_name} shipment update.`, `/app/orders/${o.id}`);
    });
    await logActivity(db, user.id, `shipment.${b.status}`, "shipment", s.id, null, ip);
    return { ok: true };
  }, ["supplier", "admin"]);
}
