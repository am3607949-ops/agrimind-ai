// Writes clearly-labelled DEMO sample files for testing the Data Intelligence Center.
import fs from "node:fs";
import * as XLSX from "xlsx";
import { productionDataset, rng, salesDataset } from "../src/server/lib/samples";

fs.mkdirSync("public/samples", { recursive: true });
const sales = salesDataset();
const ws = XLSX.utils.json_to_sheet(sales);
fs.writeFileSync("public/samples/agri-sales-demo.csv", XLSX.utils.sheet_to_csv(ws));

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(productionDataset()), "Production");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["DEMO DATA — generated for testing AgriMind-AI. Not real statistics."]]), "README");
fs.writeFileSync("public/samples/crop-production-demo.xlsx", XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

const r = rng(99);
const inputs = Array.from({ length: 150 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 0, 1 + i * 2));
  const input = ["Fertilizer NPK", "Urea", "Seeds", "Pesticide", "Irrigation water"][i % 5];
  return { date: d.toISOString().slice(0, 10), farm: ["Hassan Green Fields", "Delta Harvest Farm", "Sharqia Sun Farms", "Fayoum Organic Co-op"][i % 4], region: ["Beheira", "Dakahlia", "Sharqia", "Fayoum"][i % 4], input, quantity: Math.round((20 + r() * 80) * 10) / 10, unit: input === "Irrigation water" ? "m3" : "kg", cost_usd: Math.round(50 + r() * 450), supplier: ["Nile Agro Inputs", "Delta Supplies", "Green Grow Co."][i % 3] };
});
fs.writeFileSync("public/samples/farm-inputs-demo.json", JSON.stringify({ note: "DEMO DATA for testing AgriMind-AI", data: inputs }, null, 2));
console.log("Wrote public/samples/: agri-sales-demo.csv, crop-production-demo.xlsx, farm-inputs-demo.json");
