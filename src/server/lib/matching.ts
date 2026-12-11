import type { Queryable } from "../db";
import { addDays, convertPrice, daysBetween, haversineKm, regionCoords, round, toKg, today } from "./common";

/**
 * AgriMind Smart Matching Engine (deterministic, explainable, weighted scoring).
 *
 * Every factory request is compared against every available crop in the
 * database. Each criterion yields a sub-score; the weighted sum is the match %.
 *
 *   criterion        weight   rule
 *   crop type          25     exact name = 25 · same category = 10 · else excluded
 *   quantity           20     20 × min(available / required, 1)
 *   quality grade      15     meets/exceeds = 15 · one grade below = 6 · else 0
 *   price              20     ≤ budget → 14 + 6 × savings ratio · over budget → linear to 0 at +30%
 *   harvest timing     10     ready by required date − transit = 10 · ≤7 days late = 4 · else 0
 *   distance           10     ≤ 50 km = 10 · linear to 0 at 600 km
 *
 * Units and prices are normalised to the request's unit before comparison.
 */
export const WEIGHTS = { cropType: 25, quantity: 20, quality: 15, price: 20, timing: 10, distance: 10 };
const GRADE_RANK: Record<string, number> = { "A+": 4, A: 3, B: 2, C: 1 };
const KM_PER_DAY = 400;

export interface MatchCandidate {
  crop_id: number; farmer_id: number; farmer_name: string; farm_name: string | null;
  crop_name: string; variety: string | null; category: string; quality_grade: string;
  available_qty: number; unit: string; price_per_unit: number; harvest_date: string | null;
  region: string | null; location: string | null; distance_km: number | null;
  score: number; breakdown: Record<string, number>; reasons: { ok: boolean; text: string }[];
  delivery: { ready_date: string; transit_days: number; est_arrival: string; on_time: boolean };
  farmer_rating: number | null;
}

export function scoreCandidate(req: any, crop: any): Omit<MatchCandidate, "farmer_name" | "farm_name" | "farmer_rating"> | null {
  const reasons: { ok: boolean; text: string }[] = [];
  const b: Record<string, number> = {};
  const exact = crop.name.trim().toLowerCase() === req.crop_name.trim().toLowerCase();
  const sameCat = req.category && crop.category === req.category;
  if (!exact && !sameCat) return null;
  b.cropType = exact ? WEIGHTS.cropType : 10;
  reasons.push(exact ? { ok: true, text: `Exact crop match: ${crop.name}${crop.variety ? ` (${crop.variety})` : ""}` } : { ok: false, text: `Substitute in same category (${crop.category}): ${crop.name}` });

  // Quantity (normalised to kg)
  const availKg = toKg(crop.quantity, crop.unit), reqKg = toKg(req.quantity, req.unit);
  const qRatio = reqKg > 0 ? Math.min(availKg / reqKg, 1) : 0;
  b.quantity = WEIGHTS.quantity * qRatio;
  const availInReqUnit = availKg / (reqKg / req.quantity);
  reasons.push(qRatio >= 1
    ? { ok: true, text: `Can supply the full ${req.quantity} ${req.unit} (has ${round(availInReqUnit)} ${req.unit})` }
    : { ok: false, text: `Can cover ${Math.round(qRatio * 100)}% of required quantity (${round(availInReqUnit)} of ${req.quantity} ${req.unit})` });

  // Quality
  const gap = (GRADE_RANK[crop.quality_grade] ?? 0) - (GRADE_RANK[req.quality_grade] ?? 0);
  b.quality = gap >= 0 ? WEIGHTS.quality : gap === -1 ? 6 : 0;
  reasons.push(gap >= 0 ? { ok: true, text: `Grade ${crop.quality_grade} meets the required grade ${req.quality_grade}` } : { ok: false, text: `Grade ${crop.quality_grade} is below the required grade ${req.quality_grade}` });

  // Price (normalised to request unit)
  const price = convertPrice(crop.expected_price, crop.unit, req.unit);
  if (price <= req.max_price) {
    const savings = req.max_price > 0 ? (req.max_price - price) / req.max_price : 0;
    b.price = 14 + 6 * Math.min(savings / 0.2, 1);
    reasons.push({ ok: true, text: `Price $${round(price)}/${req.unit} is within budget ($${req.max_price}/${req.unit})${savings > 0.01 ? `, ${Math.round(savings * 100)}% below max` : ""}` });
  } else {
    const over = (price - req.max_price) / Math.max(req.max_price, 1);
    b.price = Math.max(0, 14 * (1 - over / 0.3));
    reasons.push({ ok: false, text: `Price $${round(price)}/${req.unit} is ${Math.round(over * 100)}% above budget` });
  }

  // Distance
  const from = crop.lat != null ? { lat: crop.lat, lng: crop.lng } : regionCoords(crop.region);
  const to = req.lat != null ? { lat: req.lat, lng: req.lng } : regionCoords(req.region);
  let dist: number | null = null;
  if (from && to) {
    dist = haversineKm(from, to) * 1.25; // road factor
    b.distance = dist <= 50 ? WEIGHTS.distance : Math.max(0, WEIGHTS.distance * (1 - (dist - 50) / 550));
    reasons.push({ ok: dist <= 300, text: `≈${Math.round(dist)} km by road from ${crop.region ?? crop.location}` });
  } else {
    b.distance = WEIGHTS.distance / 2;
    reasons.push({ ok: false, text: "Location unknown — distance estimated as neutral" });
  }

  // Harvest timing & delivery suitability
  const now = today();
  const ready = crop.harvest_date && crop.harvest_date > now ? crop.harvest_date : now;
  const transit = Math.max(1, Math.ceil((dist ?? 200) / KM_PER_DAY));
  const arrival = addDays(ready, transit);
  const late = daysBetween(req.required_date, arrival);
  b.timing = late <= 0 ? WEIGHTS.timing : late <= 7 ? 4 : 0;
  reasons.push(late <= 0
    ? { ok: true, text: `Ready ${ready === now ? "now" : `on ${ready}`}; est. arrival ${arrival} (before ${req.required_date})` }
    : { ok: false, text: `Est. arrival ${arrival} is ${late} day(s) after the required date` });

  for (const k of Object.keys(b)) b[k] = round(b[k], 1);
  const score = round(Object.values(b).reduce((s, v) => s + v, 0), 1);
  return {
    crop_id: crop.id, farmer_id: crop.farmer_id, crop_name: crop.name, variety: crop.variety, category: crop.category,
    quality_grade: crop.quality_grade, available_qty: crop.quantity, unit: crop.unit, price_per_unit: crop.expected_price,
    harvest_date: crop.harvest_date, region: crop.region, location: crop.location, distance_km: dist == null ? null : Math.round(dist),
    score, breakdown: b, reasons, delivery: { ready_date: ready, transit_days: transit, est_arrival: arrival, on_time: late <= 0 },
  };
}

/** Run matching for one request, persist results, return ranked candidates. */
export async function runMatching(db: Queryable, requestId: number): Promise<MatchCandidate[]> {
  const req = (await db.query(`SELECT * FROM factory_requests WHERE id=$1`, [requestId])).rows[0];
  if (!req) return [];
  const crops = (await db.query(
    `SELECT c.*, u.name AS farmer_name, fp.farm_name,
       (SELECT AVG(rating)::float8 FROM reviews r WHERE r.reviewee_id=c.farmer_id) AS farmer_rating
     FROM crops c JOIN users u ON u.id=c.farmer_id LEFT JOIN farmer_profiles fp ON fp.user_id=c.farmer_id
     WHERE c.status='available' AND c.quantity > 0 AND u.status='active'
       AND (lower(c.name)=lower($1) OR c.category=$2)`,
    [req.crop_name, req.category ?? ""],
  )).rows;
  const results: MatchCandidate[] = [];
  for (const c of crops) {
    const s = scoreCandidate(req, c);
    if (s) results.push({ ...s, farmer_name: c.farmer_name, farm_name: c.farm_name, farmer_rating: c.farmer_rating == null ? null : round(c.farmer_rating, 1) });
  }
  results.sort((a, b) => b.score - a.score);
  await db.query(`DELETE FROM matching_results WHERE request_id=$1`, [requestId]);
  for (const r of results) {
    await db.query(
      `INSERT INTO matching_results(request_id, crop_id, farmer_id, score, breakdown, reasons, distance_km) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [requestId, r.crop_id, r.farmer_id, r.score, JSON.stringify({ ...r.breakdown, delivery: r.delivery }), JSON.stringify(r.reasons), r.distance_km],
    );
  }
  return results;
}
