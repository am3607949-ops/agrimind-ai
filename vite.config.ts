import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// mode "static" builds a self-contained demo (the API + PostgreSQL run in the
// browser via PGlite) for GitHub Pages. Default mode talks to the Express API.
export default defineConfig(({ mode }) => ({
  base: mode === "static" ? "./" : "/",
  plugins: [react()],
  define: { __EMBEDDED__: JSON.stringify(mode === "static") },
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { port: 5173, proxy: { "/api": "http://localhost:4000" } },
  build: { outDir: "dist", chunkSizeWarningLimit: 4000 },
}));
