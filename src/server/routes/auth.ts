import { many, one } from "../db";
import { bad, forbidden, HttpError, notFound, type Router } from "../http";
import { checkPassword, hashPassword, logActivity, notify, passwordProblems, randomToken, regionCoords, validateImageDataUrl } from "../lib/common";
import { pageParams, validate } from "../validate";

const SESSION_DAYS = 7;
const loginAttempts = new Map<string, { n: number; until: number }>();

export async function publicUser(db: any, id: number) {
  const u = await one(db, `SELECT id, email, role, name, phone, avatar, verified, status, is_demo, created_at, last_login_at FROM users WHERE id=$1`, [id]);
  if (!u) return null;
  const table = u.role === "farmer" ? "farmer_profiles" : u.role === "factory" ? "factory_profiles" : u.role === "supplier" ? "supplier_profiles" : null;
  const profile = table ? await one(db, `SELECT * FROM ${table} WHERE user_id=$1`, [id]) : null;
  const rating = await one(db, `SELECT AVG(rating)::float8 AS avg, COUNT(*)::int AS count FROM reviews WHERE reviewee_id=$1`, [id]);
  return { ...u, profile, rating: { avg: rating?.avg ?? null, count: rating?.count ?? 0 } };
}

async function createSession(db: any, userId: number) {
  const token = randomToken();
  await db.query(`INSERT INTO sessions(token, user_id, expires_at) VALUES ($1,$2, now() + interval '${SESSION_DAYS} days')`, [token, userId]);
  await db.query(`UPDATE users SET last_login_at=now() WHERE id=$1`, [userId]);
  return token;
}

export function authRoutes(r: Router) {
  r.public("POST", "/auth/register", async ({ db, body, ip }) => {
    const b = validate<any>(body, {
      name: { type: "string", required: true, min: 2, max: 120 },
      email: { type: "string", required: true, email: true, max: 160 },
      password: { type: "string", required: true },
      role: { type: "string", required: true, enum: ["farmer", "factory", "supplier"] },
      phone: { type: "string", max: 40 },
      company_name: { type: "string", max: 160 },
      region: { type: "string", max: 80 },
      city: { type: "string", max: 80 },
    });
    const pw = passwordProblems(b.password);
    if (pw) throw bad(pw);
    const reg = await one(db, `SELECT value FROM settings WHERE key='registrations_open'`);
    if (reg && reg.value === false) throw forbidden("New registrations are temporarily closed");
    const email = b.email.toLowerCase();
    if (await one(db, `SELECT id FROM users WHERE email=$1`, [email])) throw new HttpError(409, "An account with this email already exists");
    const hash = await hashPassword(b.password);
    const userId = await db.transaction(async (tx) => {
      const u = (await tx.query<{ id: number }>(`INSERT INTO users(email, password_hash, role, name, phone) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [email, hash, b.role, b.name, b.phone ?? null])).rows[0];
      const c = regionCoords(b.region);
      if (b.role === "farmer") await tx.query(`INSERT INTO farmer_profiles(user_id, farm_name, region, city, lat, lng) VALUES ($1,$2,$3,$4,$5,$6)`, [u.id, b.company_name ?? `${b.name}'s Farm`, b.region ?? null, b.city ?? null, c?.lat ?? null, c?.lng ?? null]);
      if (b.role === "factory") await tx.query(`INSERT INTO factory_profiles(user_id, company_name, region, city, lat, lng) VALUES ($1,$2,$3,$4,$5,$6)`, [u.id, b.company_name ?? b.name, b.region ?? null, b.city ?? null, c?.lat ?? null, c?.lng ?? null]);
      if (b.role === "supplier") await tx.query(`INSERT INTO supplier_profiles(user_id, company_name, region, city, lat, lng, service_regions) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [u.id, b.company_name ?? b.name, b.region ?? null, b.city ?? null, c?.lat ?? null, c?.lng ?? null, b.region ?? null]);
      if (b.role === "farmer" && b.region) await tx.query(`INSERT INTO farms(farmer_id, name, region, city, lat, lng) VALUES ($1,$2,$3,$4,$5,$6)`, [u.id, b.company_name ?? `${b.name}'s Farm`, b.region, b.city ?? null, c?.lat ?? null, c?.lng ?? null]);
      await notify(tx, u.id, "welcome", "Welcome to AgriMind-AI", "Complete your profile so the matching engine can find the best partners for you.", "/app/profile");
      const admins = (await tx.query<{ id: number }>(`SELECT id FROM users WHERE role='admin'`)).rows;
      for (const a of admins) await notify(tx, a.id, "new_user", `New ${b.role} registered`, `${b.name} (${email}) is awaiting verification.`, "/app/admin/users");
      await logActivity(tx, u.id, "auth.register", "user", u.id, { role: b.role }, ip);
      return u.id;
    });
    const token = await createSession(db, userId);
    return { token, user: await publicUser(db, userId) };
  });

  r.public("POST", "/auth/login", async ({ db, body, ip }) => {
    const b = validate<any>(body, { email: { type: "string", required: true, max: 160 }, password: { type: "string", required: true, max: 200 } });
    const key = `${ip}|${b.email.toLowerCase()}`;
    const att = loginAttempts.get(key);
    if (att && att.until > Date.now()) throw new HttpError(429, "Too many failed attempts. Try again in a few minutes.");
    const u = await one(db, `SELECT id, password_hash, status FROM users WHERE email=$1`, [b.email.toLowerCase()]);
    if (!u || !(await checkPassword(b.password, u.password_hash))) {
      const n = (att?.n ?? 0) + 1;
      loginAttempts.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
      if (u) await logActivity(db, u.id, "auth.login_failed", "user", u.id, null, ip);
      throw new HttpError(401, "Invalid email or password");
    }
    if (u.status === "suspended") throw forbidden("This account has been suspended. Contact support.");
    loginAttempts.delete(key);
    const token = await createSession(db, u.id);
    await logActivity(db, u.id, "auth.login", "user", u.id, null, ip);
    return { token, user: await publicUser(db, u.id) };
  });

  r.post("/auth/logout", async ({ db, token, user, ip }) => {
    await db.query(`DELETE FROM sessions WHERE token=$1`, [token]);
    await logActivity(db, user.id, "auth.logout", "user", user.id, null, ip);
    return { ok: true };
  });

  r.public("POST", "/auth/forgot-password", async ({ db, body, env, ip }) => {
    const b = validate<any>(body, { email: { type: "string", required: true, email: true } });
    const u = await one(db, `SELECT id FROM users WHERE email=$1`, [b.email.toLowerCase()]);
    let devToken: string | undefined;
    if (u) {
      const token = randomToken(24);
      await db.query(`INSERT INTO password_resets(token, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [token, u.id]);
      await logActivity(db, u.id, "auth.password_reset_requested", "user", u.id, null, ip);
      // No email provider is configured: the link is logged on the server and,
      // in the browser demo, shown on screen so the flow can be completed.
      if (env.mode === "embedded") devToken = token;
      else console.log(`[password-reset] ${b.email}: /#/reset-password?token=${token}`);
    }
    return { ok: true, message: "If an account exists for this email, a reset link has been issued.", devToken };
  });

  r.public("POST", "/auth/reset-password", async ({ db, body, ip }) => {
    const b = validate<any>(body, { token: { type: "string", required: true, max: 100 }, password: { type: "string", required: true } });
    const pw = passwordProblems(b.password);
    if (pw) throw bad(pw);
    const rr = await one(db, `SELECT * FROM password_resets WHERE token=$1 AND used=false AND expires_at > now()`, [b.token]);
    if (!rr) throw bad("This reset link is invalid or has expired");
    await db.query(`UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2`, [await hashPassword(b.password), rr.user_id]);
    await db.query(`UPDATE password_resets SET used=true WHERE token=$1`, [b.token]);
    await db.query(`DELETE FROM sessions WHERE user_id=$1`, [rr.user_id]);
    await logActivity(db, rr.user_id, "auth.password_reset", "user", rr.user_id, null, ip);
    return { ok: true };
  });

  r.get("/auth/me", async ({ db, user }) => ({ user: await publicUser(db, user.id) }));

  r.put("/profile", async ({ db, user, body, ip }) => {
    const b = validate<any>(body, {
      name: { type: "string", min: 2, max: 120 }, phone: { type: "string", max: 40 },
      company_name: { type: "string", max: 160 }, farm_name: { type: "string", max: 160 }, industry: { type: "string", max: 120 },
      region: { type: "string", max: 80 }, city: { type: "string", max: 80 }, bio: { type: "string", max: 1000 },
      years_experience: { type: "number", min: 0, max: 80, int: true }, monthly_capacity_tons: { type: "number", min: 0 },
      service_regions: { type: "string", max: 400 },
    }, true);
    if (b.name) await db.query(`UPDATE users SET name=$1, updated_at=now() WHERE id=$2`, [b.name, user.id]);
    if ("phone" in b) await db.query(`UPDATE users SET phone=$1 WHERE id=$2`, [b.phone, user.id]);
    const c = regionCoords(b.region);
    if (user.role === "farmer") await db.query(`UPDATE farmer_profiles SET farm_name=COALESCE($2,farm_name), region=COALESCE($3,region), city=COALESCE($4,city), bio=COALESCE($5,bio), years_experience=COALESCE($6,years_experience), lat=COALESCE($7,lat), lng=COALESCE($8,lng) WHERE user_id=$1`, [user.id, b.farm_name ?? null, b.region ?? null, b.city ?? null, b.bio ?? null, b.years_experience ?? null, c?.lat ?? null, c?.lng ?? null]);
    if (user.role === "factory") await db.query(`UPDATE factory_profiles SET company_name=COALESCE($2,company_name), industry=COALESCE($3,industry), region=COALESCE($4,region), city=COALESCE($5,city), bio=COALESCE($6,bio), monthly_capacity_tons=COALESCE($7,monthly_capacity_tons), lat=COALESCE($8,lat), lng=COALESCE($9,lng) WHERE user_id=$1`, [user.id, b.company_name ?? null, b.industry ?? null, b.region ?? null, b.city ?? null, b.bio ?? null, b.monthly_capacity_tons ?? null, c?.lat ?? null, c?.lng ?? null]);
    if (user.role === "supplier") await db.query(`UPDATE supplier_profiles SET company_name=COALESCE($2,company_name), region=COALESCE($3,region), city=COALESCE($4,city), bio=COALESCE($5,bio), service_regions=COALESCE($6,service_regions), lat=COALESCE($7,lat), lng=COALESCE($8,lng) WHERE user_id=$1`, [user.id, b.company_name ?? null, b.region ?? null, b.city ?? null, b.bio ?? null, b.service_regions ?? null, c?.lat ?? null, c?.lng ?? null]);
    await logActivity(db, user.id, "profile.update", "user", user.id, Object.keys(b), ip);
    return { user: await publicUser(db, user.id) };
  });

  r.put("/profile/avatar", async ({ db, user, body, ip }) => {
    let img: string | null = null;
    if (body?.image) { try { img = validateImageDataUrl(body.image, 800_000); } catch (e: any) { throw bad(e.message); } }
    await db.query(`UPDATE users SET avatar=$1, updated_at=now() WHERE id=$2`, [img, user.id]);
    if (body?.asLogo && (user.role === "factory" || user.role === "supplier")) await db.query(`UPDATE ${user.role}_profiles SET logo=$1 WHERE user_id=$2`, [img, user.id]);
    await logActivity(db, user.id, "profile.avatar", "user", user.id, null, ip);
    return { user: await publicUser(db, user.id) };
  });

  r.put("/profile/password", async ({ db, user, body, token, ip }) => {
    const b = validate<any>(body, { current: { type: "string", required: true }, password: { type: "string", required: true } });
    const u = await one(db, `SELECT password_hash FROM users WHERE id=$1`, [user.id]);
    if (!(await checkPassword(b.current, u.password_hash))) throw bad("Current password is incorrect");
    const pw = passwordProblems(b.password); if (pw) throw bad(pw);
    await db.query(`UPDATE users SET password_hash=$1 WHERE id=$2`, [await hashPassword(b.password), user.id]);
    await db.query(`DELETE FROM sessions WHERE user_id=$1 AND token<>$2`, [user.id, token]);
    await logActivity(db, user.id, "profile.password_change", "user", user.id, null, ip);
    return { ok: true };
  });

  r.get("/profile/activity", async ({ db, user, query }) => {
    const { pageSize, offset } = pageParams(query, 100);
    return { items: await many(db, `SELECT id, action, entity, entity_id, details, created_at FROM activity_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [user.id, pageSize, offset]) };
  });

  r.get("/users/:id", async ({ db, params }) => {
    const u = await publicUser(db, Number(params.id));
    if (!u || u.status !== "active") throw notFound("User");
    const reviews = await many(db, `SELECT r.rating, r.comment, r.created_at, u.name AS reviewer FROM reviews r JOIN users u ON u.id=r.reviewer_id WHERE r.reviewee_id=$1 ORDER BY r.created_at DESC LIMIT 10`, [u.id]);
    const { email, phone, last_login_at, ...safe } = u as any;
    return { user: safe, reviews };
  });

  // ---------- Notifications ----------
  r.get("/notifications", async ({ db, user, query }) => {
    const { pageSize, offset } = pageParams(query, 100);
    const unreadOnly = query.unread === "1";
    const items = await many(db, `SELECT * FROM notifications WHERE user_id=$1 ${unreadOnly ? "AND read=false" : ""} ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [user.id, pageSize, offset]);
    const c = await one(db, `SELECT COUNT(*) FILTER (WHERE read=false)::int AS unread, COUNT(*)::int AS total FROM notifications WHERE user_id=$1`, [user.id]);
    return { items, unread: c.unread, total: c.total };
  });
  r.post("/notifications/:id/read", async ({ db, user, params }) => {
    await db.query(`UPDATE notifications SET read=true WHERE id=$1 AND user_id=$2`, [Number(params.id), user.id]);
    return { ok: true };
  });
  r.post("/notifications/read-all", async ({ db, user }) => {
    await db.query(`UPDATE notifications SET read=true WHERE user_id=$1`, [user.id]);
    return { ok: true };
  });
  r.del("/notifications/:id", async ({ db, user, params }) => {
    await db.query(`DELETE FROM notifications WHERE id=$1 AND user_id=$2`, [Number(params.id), user.id]);
    return { ok: true };
  });

  // ---------- Public ----------
  r.public("GET", "/public/stats", async ({ db }) => {
    const s = await one(db, `SELECT
      (SELECT COUNT(*)::int FROM users WHERE role='farmer' AND status='active') AS farmers,
      (SELECT COUNT(*)::int FROM users WHERE role='factory' AND status='active') AS factories,
      (SELECT COUNT(*)::int FROM users WHERE role='supplier' AND status='active') AS suppliers,
      (SELECT COUNT(*)::int FROM crops WHERE status<>'archived') AS crops,
      (SELECT COALESCE(SUM(CASE unit WHEN 'kg' THEN quantity/1000 WHEN 'crate' THEN quantity*0.02 WHEN 'bag' THEN quantity*0.05 ELSE quantity END),0)::float8 FROM crops WHERE status='available') AS available_tons,
      (SELECT COUNT(*)::int FROM factory_requests) AS requests,
      (SELECT COUNT(*)::int FROM orders WHERE status='completed') AS completed_orders,
      (SELECT COALESCE(SUM(total_amount),0)::float8 FROM orders WHERE status<>'cancelled') AS trade_value,
      (SELECT COUNT(*)::int FROM matching_results) AS matches,
      (SELECT COUNT(DISTINCT region)::int FROM crops) AS regions,
      (SELECT EXISTS(SELECT 1 FROM users WHERE is_demo)) AS has_demo`);
    return s;
  });
  r.public("POST", "/public/contact", async ({ db, body }) => {
    const b = validate<any>(body, { name: { type: "string", required: true, max: 120 }, email: { type: "string", required: true, email: true }, subject: { type: "string", max: 200 }, message: { type: "string", required: true, min: 5, max: 4000 } });
    await db.query(`INSERT INTO contact_messages(name, email, subject, message) VALUES ($1,$2,$3,$4)`, [b.name, b.email, b.subject ?? null, b.message]);
    const admins = await many(db, `SELECT id FROM users WHERE role='admin'`);
    for (const a of admins) await notify(db, a.id, "contact", "New contact message", `${b.name}: ${b.subject ?? b.message.slice(0, 60)}`, "/app/admin/messages");
    return { ok: true };
  });
  r.public("GET", "/public/announcements", async ({ db }) => {
    const s = await one(db, `SELECT value FROM settings WHERE key='announcement'`);
    return { announcement: s?.value ?? null };
  });
}
