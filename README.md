# AgriMind-AI

**An AI-powered agricultural platform that connects farmers directly with factories.**

`Farmer → AgriMind-AI → Factory`

AgriMind-AI is a working, database-driven platform with four role-based workspaces (Farmer, Factory, Supplier/Transport, Admin). It includes an explainable smart-matching engine, a full order and shipment lifecycle, a Data Intelligence Center with an AI Data Analyst, predictive analytics, and Power BI-style dashboards. The interface is available in English and Arabic (with RTL layout).

> **Live demo:** see the GitHub Pages link in the repository description. In the live demo the *entire* backend (the same API code and a real PostgreSQL database compiled to WebAssembly via [PGlite](https://pglite.dev)) runs **inside your browser**, and data is stored on your device (IndexedDB). Demo accounts are pre-loaded; demo data is labelled **DEMO** throughout the app.

---

## Demo accounts

All demo accounts use the password **`Demo@1234`**.

| Role | Email |
|---|---|
| Farmer | `farmer1@agrimind.ai` … `farmer10@agrimind.ai` |
| Factory | `factory1@agrimind.ai` … `factory5@agrimind.ai` |
| Supplier / Transport | `supplier1@agrimind.ai` … `supplier5@agrimind.ai` |
| Administrator | `admin@agrimind.ai` |

The login page has one-click buttons for each role.

---

## Features

| Area | What it does |
|---|---|
| **Authentication** | Sign-up, login, bcrypt password hashing, server-side sessions, forgot/reset password with single-use expiring tokens, role-based access control, protected routes, profile and avatar/logo, verification status, per-user activity history, login rate limiting |
| **Farmer workspace** | KPIs (crops, available tons, estimated value, pending offers, active and completed orders, revenue, rating). Crop CRUD with up to 6 images, grade, variety, planting/harvest dates, expected production and location. Matched opportunities, offer inbox (accept/reject), production history |
| **Factory workspace** | Purchase requests (crop, quantity, unit, grade, budget, delivery location and date), ranked matches with explanations, side-by-side comparison, offers, order tracking, purchase history, supplier performance, crop marketplace |
| **Supplier workspace** | Vehicle registry (type, capacity, cold chain, base and per-km pricing, regions), assigned shipments, status updates (picked up → in transit → delivered), revenue and delivery history |
| **Admin** | Platform KPIs and revenue, user management (verify, suspend, delete), crops/requests/orders/shipments oversight, AI system monitoring, Excel reports, activity/audit logs, contact messages, announcements, system settings (fee rate, registrations) |
| **Smart Matching Engine** | A deterministic, weighted scoring model over live crop records. See [Matching algorithm](#matching-algorithm) |
| **Orders & supply chain** | Request → match → offer → accept (reserves stock and creates the order) → assign transport (distance-priced) → pickup → transit → delivered → factory confirms → completed → reviews. Order timeline, cancellations that return stock, notifications at every step |
| **Data Intelligence Center** | Upload Excel/CSV/JSON (parsed in the browser, max 10 MB / 50k rows) or enter data manually. Dataset library, 100-row paginated preview with search/sort/filter/column picker, type detection, missing/duplicate/invalid detection, record editing, cleaning pipeline (dedupe, fill missing, cast, rename, drop, filter, replace, normalize, trim, validate) with a before/after preview. Saving creates a **new** dataset; overwriting the original needs explicit confirmation. Export to CSV/Excel |
| **Data analysis** | Bar, line, area, pie, scatter, histogram and KPI charts with X/Y, aggregation, filters and date ranges. Descriptive statistics (count, sum, mean, median, mode, min, max, std, missing %) and a correlation matrix |
| **AgriMind AI Analyst** | Natural-language questions answered from stored data through a safe execution layer. See [AI Analyst safety](#ai-analyst-safety). Shows the dataset used, the method, charts, tables and evidence-based recommendations. Saved and exportable reports (Markdown/CSV) |
| **AI Predictions** | Crop price, production and factory-demand forecasts (OLS trend × monthly seasonality) with 95% intervals and hold-out backtest MAPE/MAE/R². Too little history gives an explanation instead of a forecast. Agricultural insights: shortages, surpluses, price volatility, seasonality, regional differences |
| **Analytics** | Power BI-style cross-filtered dashboard (date, crop, region, farmer, factory, grade): production, demand, supply-vs-demand, prices, regional and farmer performance, factory purchasing trends |
| **Notifications** | In-app notifications for matches, offers, order and shipment updates, reviews and announcements, with unread counts and a notification center |
| **i18n** | English and Arabic with full RTL layout |

---

## Architecture

```
agrimind-ai/
├── src/
│   ├── server/              # Framework-agnostic API (shared by Node server AND browser demo)
│   │   ├── api.ts           # Router + auth middleware + error handling
│   │   ├── migrations.ts    # Versioned SQL migrations (PostgreSQL)
│   │   ├── seed.ts          # Demo data, created through the real API lifecycle
│   │   ├── routes/          # auth, market (crops/requests/offers/orders/shipments), data, analytics/admin
│   │   └── lib/             # matching, analyst, forecast, stats, dataops, samples
│   └── client/              # React + TypeScript + Tailwind + Recharts + Lucide
│       ├── api.ts           # fetch('/api') in server mode, in-process call in demo mode
│       ├── embedded.ts      # Boots PGlite (IndexedDB) + the same API for the static demo
│       ├── i18n.tsx, ar.ts  # English/Arabic + RTL
│       └── pages/           # public site, auth, role dashboards, data center, analyst, …
├── server/                  # Node entry: Express adapter, pg/PGlite connection, LLM provider, CLI
├── tests/                   # Integration tests (node:test) against an in-memory PostgreSQL
├── scripts/                 # Sample dataset generator
└── public/samples/          # DEMO sample CSV / Excel / JSON files
```

**One codebase, two runtimes.** `src/server` doesn't depend on Express. It exposes `handle({method, path, body, token})`.
- **Server mode** (`npm run dev` / `npm start`): Express → `handle()` → PostgreSQL (`DATABASE_URL`) or embedded PostgreSQL on disk (PGlite, zero setup).
- **Static demo mode** (`npm run build:static`): the browser calls `handle()` directly against PGlite in IndexedDB. This is the build GitHub Pages serves.

### Database schema (normalized, PostgreSQL)

`users`, `sessions`, `password_resets`, `farmer_profiles`, `factory_profiles`, `supplier_profiles`, `farms`, `crops`, `crop_images`, `factory_requests`, `matching_results`, `offers`, `orders`, `order_events`, `vehicles`, `shipments`, `reviews`, `notifications`, `datasets`, `dataset_columns`, `dataset_records` (JSONB rows), `analysis_reports`, `ai_insights`, `market_prices`, `production_history`, `demand_history`, `activity_logs`, `contact_messages`, `settings`, `schema_migrations`.

The schema has primary and foreign keys with cascade rules, CHECK constraints (roles, statuses, grades, non-negative quantities and prices), unique constraints (one review per party per order, one match per request/crop) and indexes on every foreign key and common filter. Every table has timestamps.

### Matching algorithm

Each open request is scored against every available crop with the same name (or the same category, as a substitute):

| Criterion | Weight | Rule |
|---|---|---|
| Crop type | 25 | exact name = 25, same category = 10 |
| Quantity | 20 | 20 × min(available / required, 1), units normalized (kg, ton, crate, bag) |
| Quality grade | 15 | meets or exceeds = 15, one grade below = 6, else 0 |
| Price | 20 | within budget = 14 + up to 6 for savings; over budget falls linearly to 0 at +30% |
| Harvest timing | 10 | arrival (ready date + transit days) by the required date = 10, ≤ 7 days late = 4 |
| Distance | 10 | haversine × 1.25 road factor; ≤ 50 km = 10, falls linearly to 0 at 600 km |

Results are stored in `matching_results` with the breakdown, the delivery estimate and plain-language reasons. Open requests are re-scored whenever they are viewed and whenever a new crop is listed.

### AI Analyst safety

1. The question becomes a **plan**: a small JSON object with whitelisted intents (aggregate, top, bottom, compare, trend, missing, duplicates, outliers, correlation, count, report) and column names.
2. `validatePlan()` checks the plan against the dataset's real columns and rejects unknown columns and operators.
3. A read-only TypeScript engine runs the plan over the stored rows. **No SQL or code generated by a model is ever executed.**
4. If `ANTHROPIC_API_KEY` is set on the **server**, Claude (`claude-opus-5-5`) proposes the plan through structured outputs and writes a plain-language explanation using only the computed numbers. Without a key, or in the browser demo, the rule-based engine answers on its own, and the UI shows which engine was used.
5. When the data can't answer the question, the analyst says so.

### Forecasting

Monthly series come from `market_prices`, `production_history` and `demand_history`. The model is an ordinary-least-squares trend multiplied by a monthly seasonal index (used when there are at least 24 months of history). The last 20% of points (at most 6) are held out to compute MAPE/MAE, and R² is reported on the full fit. Series with fewer than 6 months show an "insufficient data" explanation instead of a forecast. Forecasts trained on demo history are labelled as such.

> **About Python/Pandas/scikit-learn:** the brief listed Python for analytics. Here the statistics, cleaning, matching and forecasting are written in TypeScript so they run in both the Node server and the browser-only live demo (GitHub Pages can't host a Python backend). The methods match their Pandas/NumPy/scikit-learn equivalents (descriptive stats, IQR outliers, Pearson correlation, OLS regression with seasonal decomposition), and the code is in `src/server/lib`.

---

## Running locally (no Docker)

**Requirements:** Node.js 20+ (22 recommended) and npm. PostgreSQL is **optional**.

```bash
git clone https://github.com/<you>/agrimind-ai.git
cd agrimind-ai
npm install
cp .env.example .env        # optional — defaults work out of the box
npm run dev
```

- Web app: http://localhost:5173 (Vite, proxies `/api` to the server)
- API: http://localhost:4000/api/health

On first start the server runs the migrations and loads the demo data automatically (set `SEED_ON_START=false` to turn this off).

### Database options

| Option | How |
|---|---|
| **Embedded PostgreSQL (default)** | Leave `DATABASE_URL` empty. Data is stored in `./data/pglite`. No installation needed. |
| **Your own PostgreSQL / Supabase** | Create a database, e.g. `createdb agrimind`, and set `DATABASE_URL=postgres://user:pass@localhost:5432/agrimind` (Supabase: use the connection string with `?sslmode=require`). |

### Database commands

```bash
npm run db:migrate   # apply pending migrations
npm run db:seed      # load demo data (only into an empty database)
npm run db:reset     # drop everything, migrate and re-seed
```

### Environment variables (`.env`)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `DATABASE_URL` | *(empty)* | PostgreSQL connection string; empty means embedded PGlite |
| `ANTHROPIC_API_KEY` | *(empty)* | Enables the Claude layer of the AI Analyst (server-side only) |
| `PLATFORM_FEE_RATE` | `0.02` | Default platform fee (admins can change it in Settings) |
| `MAX_BODY_MB` | `15` | Maximum JSON request size (uploads) |
| `SEED_ON_START` | `true` | Load demo data into an empty database at startup |

API keys are read only on the server and are never sent to the browser.

### Tests

```bash
npm test          # 11 integration suites against an in-memory PostgreSQL
npm run typecheck
```

The tests cover registration and login, password reset, role permissions, crop CRUD and image validation, the matching engine, the full order lifecycle (including blocked double-accepts and skipped shipment states), dataset upload, profiling, non-destructive cleaning, analysis, export and privacy, AI Analyst answers checked against SQL, predictions (including the insufficient-data case), and dashboards for every role.

### Build and production

```bash
npm run build     # type-check + build the web app into dist/
npm start         # Express serves the API and dist/ on PORT
```

Static live demo (no server):

```bash
npm run build:static   # dist/ is fully self-contained (API + PostgreSQL in the browser)
```

### Deployment

- **GitHub Pages (live demo):** `.github/workflows/pages.yml` runs the tests, builds `build:static` and deploys on every push to `main`. Enable it under *Settings → Pages → Source: GitHub Actions*.
- **Full stack on any Node host** (Render, Railway, Fly.io, a VPS, …): build command `npm ci && npm run build`, start command `npm start`, and set `DATABASE_URL` (managed PostgreSQL or Supabase) and optionally `ANTHROPIC_API_KEY`. Migrations run automatically on boot. No Docker is needed.

---

## Security

- bcrypt password hashing. Opaque 256-bit session tokens stored server-side with a 7-day expiry, revoked on logout, password change and suspension
- Role checks on every route and ownership checks on every record (orders, crops, requests, datasets, reports)
- Validation and type coercion on every request body. All SQL is parameterized
- Upload validation: file type and size limits, image MIME and size checks, row and column limits, safe column names
- Login rate limiting, security headers and a JSON body size limit
- Audit log (`activity_logs`) of authentication, data, transaction and AI events
- Destructive actions (dataset or user delete, dataset overwrite) need explicit confirmation on both client and server

## Data honesty

- Every seeded record is flagged `is_demo` and shows a **DEMO** badge. Homepage statistics are live database counts
- Forecasts show the data source (real, demo or mixed) and their measured error
- The AI Analyst never invents values and says when the data can't answer a question
- The browser demo has no email service, so the password-reset link is shown on screen and labelled as demo behavior. In server mode it is written to the server log until an email provider is configured
