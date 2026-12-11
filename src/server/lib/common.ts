import bcrypt from "bcryptjs";
import type { Queryable } from "../db";

// ---------- Geography ----------
export const REGIONS: Record<string, { lat: number; lng: number }> = {
  Beheira: { lat: 30.85, lng: 30.34 },
  Dakahlia: { lat: 31.04, lng: 31.38 },
  Sharqia: { lat: 30.59, lng: 31.5 },
  Gharbia: { lat: 30.79, lng: 31.0 },
  Giza: { lat: 30.01, lng: 31.21 },
  Fayoum: { lat: 29.31, lng: 30.84 },
  Minya: { lat: 28.11, lng: 30.75 },
  Assiut: { lat: 27.18, lng: 31.18 },
  Ismailia: { lat: 30.6, lng: 32.27 },
  Alexandria: { lat: 31.2, lng: 29.92 },
  Cairo: { lat: 30.04, lng: 31.24 },
  "Kafr El Sheikh": { lat: 31.11, lng: 30.94 },
  Qalyubia: { lat: 30.18, lng: 31.2 },
  Sohag: { lat: 26.56, lng: 31.69 },
};
export function regionCoords(region?: string | null) {
  return region ? REGIONS[region] ?? null : null;
}
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- Units ----------
export const KG_PER_UNIT: Record<string, number> = { kg: 1, ton: 1000, crate: 20, bag: 50 };
export const toKg = (q: number, unit: string) => q * (KG_PER_UNIT[unit] ?? 1);
export const fromKg = (kg: number, unit: string) => kg / (KG_PER_UNIT[unit] ?? 1);
/** Convert a price expressed per `from` unit to a price per `to` unit. */
export const convertPrice = (price: number, from: string, to: string) => (price / (KG_PER_UNIT[from] ?? 1)) * (KG_PER_UNIT[to] ?? 1);

// ---------- Security ----------
export function randomToken(bytes = 32) {
  const arr = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}
export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);
export const checkPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
export function passwordProblems(pw: string): string | null {
  if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain letters and numbers";
  if (pw.length > 128) return "Password is too long";
  return null;
}
/** Accept only small base64 images for avatars, logos and crop photos. */
export function validateImageDataUrl(v: unknown, maxBytes = 1_500_000): string {
  if (typeof v !== "string" || !/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new Error("Image must be a PNG, JPEG, WEBP or GIF file");
  const bytes = Math.floor((v.length - v.indexOf(",") - 1) * 0.75);
  if (bytes > maxBytes) throw new Error(`Image is too large (max ${Math.round(maxBytes / 1e6 * 10) / 10} MB)`);
  return v;
}

// ---------- Audit & notifications ----------
export async function logActivity(db: Queryable, userId: number | null, action: string, entity?: string | null, entityId?: number | null, details?: unknown, ip?: string) {
  await db.query(`INSERT INTO activity_logs(user_id, action, entity, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)`, [
    userId, action, entity ?? null, entityId ?? null, details ? JSON.stringify(details) : null, ip ?? null,
  ]);
}
export async function notify(db: Queryable, userId: number, type: string, title: string, body?: string, link?: string) {
  await db.query(`INSERT INTO notifications(user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)`, [userId, type, title, body ?? null, link ?? null]);
}

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string | Date, n: number) => {
  const x = new Date(typeof d === "string" ? d + "T00:00:00Z" : d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
