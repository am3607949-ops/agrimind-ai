import type { DB } from "./db";

// Ordered, append-only migrations. Each runs once, tracked in schema_migrations.
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "core_schema",
    sql: `
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('farmer','factory','supplier','admin')),
  name TEXT NOT NULL,
  phone TEXT,
  avatar TEXT,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_role ON users(role);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE password_resets (
  token TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE farmer_profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  farm_name TEXT, region TEXT, city TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  bio TEXT, years_experience INT
);
CREATE TABLE factory_profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT, industry TEXT, region TEXT, city TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  logo TEXT, monthly_capacity_tons DOUBLE PRECISION, bio TEXT
);
CREATE TABLE supplier_profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT, region TEXT, city TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  logo TEXT, service_regions TEXT, bio TEXT
);

CREATE TABLE farms (
  id SERIAL PRIMARY KEY,
  farmer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, region TEXT NOT NULL, city TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  area_hectares DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_farms_farmer ON farms(farmer_id);

CREATE TABLE crops (
  id SERIAL PRIMARY KEY,
  farmer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farm_id INT REFERENCES farms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  variety TEXT,
  quantity DOUBLE PRECISION NOT NULL CHECK (quantity >= 0),
  unit TEXT NOT NULL DEFAULT 'ton',
  expected_price DOUBLE PRECISION NOT NULL CHECK (expected_price >= 0),
  quality_grade TEXT NOT NULL DEFAULT 'A',
  planting_date DATE,
  harvest_date DATE,
  expected_production DOUBLE PRECISION,
  location TEXT, region TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','sold_out','archived')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_crops_farmer ON crops(farmer_id);
CREATE INDEX idx_crops_name ON crops(lower(name));
CREATE INDEX idx_crops_status ON crops(status);

CREATE TABLE crop_images (
  id SERIAL PRIMARY KEY,
  crop_id INT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  data_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_crop_images_crop ON crop_images(crop_id);

CREATE TABLE factory_requests (
  id SERIAL PRIMARY KEY,
  factory_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  category TEXT,
  quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'ton',
  quality_grade TEXT NOT NULL DEFAULT 'A',
  max_price DOUBLE PRECISION NOT NULL CHECK (max_price >= 0),
  delivery_location TEXT,
  region TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION,
  required_date DATE NOT NULL,
  specifications TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','fulfilled','closed','cancelled')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_requests_factory ON factory_requests(factory_id);
CREATE INDEX idx_requests_status ON factory_requests(status);

CREATE TABLE matching_results (
  id SERIAL PRIMARY KEY,
  request_id INT NOT NULL REFERENCES factory_requests(id) ON DELETE CASCADE,
  crop_id INT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  farmer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score DOUBLE PRECISION NOT NULL,
  breakdown JSONB NOT NULL,
  reasons JSONB NOT NULL,
  distance_km DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, crop_id)
);
CREATE INDEX idx_matching_request ON matching_results(request_id);

CREATE TABLE offers (
  id SERIAL PRIMARY KEY,
  request_id INT NOT NULL REFERENCES factory_requests(id) ON DELETE CASCADE,
  crop_id INT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  factory_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  price_per_unit DOUBLE PRECISION NOT NULL CHECK (price_per_unit >= 0),
  message TEXT,
  match_score DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','withdrawn')),
  response_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ
);
CREATE INDEX idx_offers_farmer ON offers(farmer_id);
CREATE INDEX idx_offers_factory ON offers(factory_id);

CREATE TABLE vehicles (
  id SERIAL PRIMARY KEY,
  supplier_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  plate_number TEXT,
  capacity_tons DOUBLE PRECISION NOT NULL CHECK (capacity_tons > 0),
  refrigerated BOOLEAN NOT NULL DEFAULT FALSE,
  base_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  price_per_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  regions TEXT,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vehicles_supplier ON vehicles(supplier_id);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  offer_id INT UNIQUE REFERENCES offers(id) ON DELETE SET NULL,
  request_id INT REFERENCES factory_requests(id) ON DELETE SET NULL,
  crop_id INT REFERENCES crops(id) ON DELETE SET NULL,
  factory_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  supplier_id INT REFERENCES users(id) ON DELETE SET NULL,
  crop_name TEXT NOT NULL,
  quantity DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL,
  price_per_unit DOUBLE PRECISION NOT NULL,
  total_amount DOUBLE PRECISION NOT NULL,
  platform_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
  delivery_location TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','supplier_assigned','in_transit','delivered','completed','cancelled')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX idx_orders_factory ON orders(factory_id);
CREATE INDEX idx_orders_farmer ON orders(farmer_id);
CREATE INDEX idx_orders_supplier ON orders(supplier_id);
CREATE INDEX idx_orders_status ON orders(status);

CREATE TABLE order_events (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  actor_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_events_order ON order_events(order_id);

CREATE TABLE shipments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  supplier_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id INT REFERENCES vehicles(id) ON DELETE SET NULL,
  origin TEXT, destination TEXT,
  distance_km DOUBLE PRECISION,
  cost DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','picked_up','in_transit','delivered','cancelled')),
  current_location TEXT,
  eta DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ
);
CREATE INDEX idx_shipments_supplier ON shipments(supplier_id);

CREATE TABLE reviews (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  reviewer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, reviewer_id, reviewee_id)
);
CREATE INDEX idx_reviews_reviewee ON reviews(reviewee_id);

CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, read);

CREATE TABLE datasets (
  id SERIAL PRIMARY KEY,
  owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id INT REFERENCES datasets(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  source TEXT,
  file_type TEXT NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  col_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('processing','ready','cleaned','error')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_datasets_owner ON datasets(owner_id);

CREATE TABLE dataset_columns (
  id SERIAL PRIMARY KEY,
  dataset_id INT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  position INT NOT NULL,
  name TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (data_type IN ('number','string','date','boolean')),
  UNIQUE (dataset_id, name)
);
CREATE TABLE dataset_records (
  id SERIAL PRIMARY KEY,
  dataset_id INT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  row_index INT NOT NULL,
  data JSONB NOT NULL
);
CREATE INDEX idx_dataset_records_ds ON dataset_records(dataset_id, row_index);

CREATE TABLE analysis_reports (
  id SERIAL PRIMARY KEY,
  owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dataset_id INT REFERENCES datasets(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  question TEXT,
  content JSONB NOT NULL,
  engine TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reports_owner ON analysis_reports(owner_id);

CREATE TABLE ai_insights (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE market_prices (
  id SERIAL PRIMARY KEY,
  crop_name TEXT NOT NULL,
  region TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL DEFAULT 'ton',
  recorded_on DATE NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_market_prices ON market_prices(lower(crop_name), recorded_on);

CREATE TABLE production_history (
  id SERIAL PRIMARY KEY,
  farmer_id INT REFERENCES users(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  region TEXT NOT NULL,
  period DATE NOT NULL,
  quantity_tons DOUBLE PRECISION NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_production_history ON production_history(lower(crop_name), period);

CREATE TABLE demand_history (
  id SERIAL PRIMARY KEY,
  factory_id INT REFERENCES users(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  region TEXT NOT NULL,
  period DATE NOT NULL,
  quantity_tons DOUBLE PRECISION NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_demand_history ON demand_history(lower(crop_name), period);

CREATE TABLE activity_logs (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INT,
  details JSONB,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activity_user ON activity_logs(user_id, created_at DESC);

CREATE TABLE contact_messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT, message TEXT NOT NULL,
  handled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
];

export async function migrate(db: DB, log: (m: string) => void = () => {}) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INT PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ version: number }>(`SELECT version FROM schema_migrations`)).rows.map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await db.exec(`BEGIN; ${m.sql}; INSERT INTO schema_migrations(version, name) VALUES (${m.version}, '${m.name}'); COMMIT;`);
    log(`Applied migration ${m.version}_${m.name}`);
  }
}
