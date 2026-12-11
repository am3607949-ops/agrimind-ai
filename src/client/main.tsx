import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { EMBEDDED, ensureBackend, onBootProgress } from "./api";
import { LogoMark } from "./components/Logo";
import App from "./App";

function Boot() {
  const [ready, setReady] = useState(!EMBEDDED);
  const [msg, setMsg] = useState("Preparing AgriMind-AI…");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!EMBEDDED) return;
    onBootProgress(setMsg);
    ensureBackend()!.then(() => setReady(true)).catch((e) => setErr(String(e?.message ?? e)));
  }, []);
  if (ready) return <App />;
  return (
    <div className="min-h-screen grid place-items-center bg-forest-dark text-cream p-6">
      <div className="text-center max-w-sm">
        <LogoMark size={72} className="mx-auto animate-pulse" />
        <h1 className="font-display text-2xl mt-5">AgriMind<span className="text-gold">-AI</span></h1>
        {err ? <p className="mt-4 text-red-300 text-sm">Could not start the in-browser database: {err}</p> : <p className="mt-4 text-cream/70 text-sm">{msg}</p>}
        <p className="mt-6 text-[11px] text-cream/40 leading-relaxed">Live demo mode: a real PostgreSQL database runs inside your browser and stores data on this device. The first visit loads clearly-labelled demo data.</p>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Boot /></StrictMode>);
