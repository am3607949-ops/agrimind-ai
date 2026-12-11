// Deterministic DEMO data generators (shared by the seed and the sample-file script).
export function rng(seed = 42) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = <T,>(r: () => number, arr: T[]) => arr[Math.floor(r() * arr.length)];

export const CROP_CATALOG: Record<string, { category: string; price: number; peakMonth: number; varieties: string[] }> = {
  Tomato: { category: "Vegetables", price: 430, peakMonth: 7, varieties: ["Super Strain B", "Castle Rock", "Roma"] },
  Potato: { category: "Vegetables", price: 310, peakMonth: 3, varieties: ["Spunta", "Diamant", "Lady Rosetta"] },
  Onion: { category: "Vegetables", price: 260, peakMonth: 5, varieties: ["Giza Red", "Giza 20"] },
  Wheat: { category: "Grains", price: 300, peakMonth: 5, varieties: ["Giza 171", "Sakha 95", "Misr 3"] },
  Rice: { category: "Grains", price: 520, peakMonth: 10, varieties: ["Giza 178", "Sakha 108"] },
  Maize: { category: "Grains", price: 255, peakMonth: 9, varieties: ["Single Cross 10", "Three-Way 324"] },
  Orange: { category: "Fruits", price: 580, peakMonth: 1, varieties: ["Valencia", "Navel"] },
  Mango: { category: "Fruits", price: 920, peakMonth: 8, varieties: ["Keitt", "Ewais", "Zebda"] },
  Strawberry: { category: "Fruits", price: 1750, peakMonth: 2, varieties: ["Festival", "Fortuna"] },
  Cotton: { category: "Industrial Crops", price: 1650, peakMonth: 9, varieties: ["Giza 86", "Giza 94"] },
  "Sugar Beet": { category: "Industrial Crops", price: 52, peakMonth: 4, varieties: ["Kawemira"] },
  Peanut: { category: "Oilseeds", price: 1100, peakMonth: 10, varieties: ["Giza 6"] },
  Garlic: { category: "Herbs & Spices", price: 1250, peakMonth: 5, varieties: ["Balady", "Chinese"] },
};

const REGIONS = ["Beheira", "Dakahlia", "Sharqia", "Giza", "Fayoum", "Minya", "Ismailia", "Kafr El Sheikh"];
const FARMERS = ["Ahmed Hassan", "Mona El-Sayed", "Karim Mostafa", "Fatma Ibrahim", "Omar Khalil", "Youssef Adel", "Hoda Mahmoud", "Tarek Nabil", "Salma Fathy", "Mahmoud Ragab"];
const FACTORIES = ["Delta Tomato Paste Co.", "Nile Juice Industries", "Cairo Flour Mills", "Golden Chips Foods", "Mahalla Cotton Textiles"];

/** Messy agricultural sales dataset for the Data Intelligence Center (DEMO). */
export function salesDataset(n = 600) {
  const r = rng(7);
  const crops = ["Tomato", "Potato", "Wheat", "Orange", "Onion", "Mango", "Rice"];
  const rows: Record<string, any>[] = [];
  const start = Date.UTC(2024, 0, 1);
  for (let i = 0; i < n; i++) {
    const crop = pick(r, crops), cat = CROP_CATALOG[crop];
    const d = new Date(start + Math.floor(r() * 700) * 86400000);
    const m = d.getUTCMonth() + 1;
    const season = 1 + 0.25 * Math.cos(((m - cat.peakMonth) / 12) * 2 * Math.PI);
    const qty = Math.round((5 + r() * 40) * season * 10) / 10;
    const price = Math.round(cat.price * (0.85 + r() * 0.3) * (2 - season) * 0.95);
    const region = pick(r, REGIONS);
    const row: Record<string, any> = {
      Date: d.toISOString().slice(0, 10), Region: region, Crop: crop, Farmer: pick(r, FARMERS), Factory: pick(r, FACTORIES),
      Quality_Grade: pick(r, ["A+", "A", "A", "B", "B", "C"]), Quantity_Tons: qty, Price_per_Ton: price,
      Sales_USD: Math.round(qty * price), Production_Tons: Math.round(qty * (1.1 + r() * 0.4) * 10) / 10,
    };
    // Intentional data-quality issues for the cleaning tools
    if (r() < 0.04) row.Price_per_Ton = null;
    if (r() < 0.03) row.Region = "";
    if (r() < 0.02) row.Quantity_Tons = "n/a";
    if (r() < 0.01) row.Sales_USD = row.Sales_USD * 25; // outlier
    if (r() < 0.015) row.Crop = ` ${crop.toLowerCase()} `;
    rows.push(row);
    if (r() < 0.02) rows.push({ ...row }); // duplicate
  }
  return rows;
}

/** Monthly production by region (DEMO). */
export function productionDataset() {
  const r = rng(11);
  const rows: Record<string, any>[] = [];
  for (let y = 2023; y <= 2025; y++) for (let m = 1; m <= 12; m++) for (const crop of ["Tomato", "Wheat", "Potato", "Orange"]) for (const region of ["Beheira", "Sharqia", "Minya"]) {
    const cat = CROP_CATALOG[crop];
    const season = Math.max(0.15, 1 + 0.8 * Math.cos(((m - cat.peakMonth) / 12) * 2 * Math.PI));
    rows.push({ Month: `${y}-${String(m).padStart(2, "0")}`, Region: region, Crop: crop, Area_Hectares: Math.round(200 + r() * 300), Production_Tons: Math.round(season * (80 + r() * 60) * (1 + (y - 2023) * 0.05)), Avg_Price_USD: Math.round(cat.price * (1.15 - 0.2 * season / 1.8) * (0.95 + r() * 0.1)), Rainfall_mm: Math.round(Math.max(0, 25 * Math.cos(((m - 1) / 12) * 2 * Math.PI) + r() * 10)) });
  }
  return rows;
}
