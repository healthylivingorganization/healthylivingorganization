// Shared helpers for the HLO Pages Functions (functions/api/_lib.js).
// Not an endpoint itself — files starting with "_" are not routed by Pages.

// --- JSON responses ---------------------------------------------------------
// _headers does not apply to Pages Functions, so API replies carry their
// own headers. no-store: replies include session tokens, admin data and
// Finance Tracker records -- none of it may sit in any cache. The CSP
// sandbox only matters if someone navigates straight to an API URL.
export const API_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...API_SECURITY_HEADERS, "Content-Type": "application/json" },
  });
}

export function ok(data = {}) {
  return json({ ok: true, ...data });
}

export function fail(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

// --- Request bodies ---------------------------------------------------------
// Accepts JSON, application/x-www-form-urlencoded, and multipart form data
// (FormData). Returns a plain object; multi-value keys (e.g. checkboxes
// named "interests") come back as arrays.
export async function readBody(request) {
  const type = (request.headers.get("content-type") || "").toLowerCase();
  try {
    if (type.includes("application/json")) {
      const data = await request.json();
      return data && typeof data === "object" ? data : {};
    }
    if (type.includes("application/x-www-form-urlencoded")) {
      const text = await request.text();
      return Object.fromEntries(new URLSearchParams(text));
    }
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      const out = {};
      for (const key of new Set(form.keys())) {
        const values = form.getAll(key);
        out[key] = values.length > 1 ? values : values[0];
      }
      return out;
    }
    // No/unknown content type: try JSON, fall back to empty.
    const text = await request.text();
    if (!text) return {};
    try {
      const data = JSON.parse(text);
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  } catch {
    return {};
  }
}

// --- Validation -------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isEmail(value) {
  return typeof value === "string" && value.length <= 254 && EMAIL_RE.test(value.trim());
}

// Returns a trimmed string, or "" when the value is not a usable string.
export function str(value, max = 1000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

// Checks required fields; returns an error string or null when all are present.
export function requireFields(body, fields) {
  for (const field of fields) {
    const value = body[field];
    if (value === undefined || value === null || String(value).trim() === "") {
      return `Please fill in ${field}.`;
    }
  }
  return null;
}

// --- Rate-limit-lite --------------------------------------------------------
// Best-effort, per-isolate in-memory guard against form spam floods.
// Cloudflare Workers run many isolates, so this is NOT a hard global limit —
// it only slows down a single burst hitting one isolate. Returns true when
// the caller should reject the request with 429.
const hits = new Map(); // key -> array of timestamps (ms)
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 20;

export function rateLimited(request, scope) {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for") ||
    "unknown";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 1000) {
    // Keep memory bounded: drop the oldest entries.
    for (const k of hits.keys()) {
      hits.delete(k);
      if (hits.size <= 500) break;
    }
  }
  return list.length > MAX_PER_WINDOW;
}

// --- Password hashing -------------------------------------------------------
// SHA-256 + a per-user random 16-byte salt, via Web Crypto (available in
// Workers/Pages Functions). Stored form is "saltHex:hashHex" — never plain
// text, and the salt means two users with the same password get different
// stored values. NOTE: SHA-256 is a fast hash, not a purpose-built password
// hash like bcrypt/argon2 (not available in Workers without a dependency);
// it is a reasonable free-tier step up from plain text, and the stored
// format can be upgraded later (e.g. re-hash on next sign-in).
export async function hashPassword(password) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = [...saltBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hashHex = await sha256Hex(saltHex + ":" + password);
  return `${saltHex}:${hashHex}`;
}

export async function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const idx = stored.indexOf(":");
  if (idx < 0) return false;
  const saltHex = stored.slice(0, idx);
  const expected = stored.slice(idx + 1);
  const actual = await sha256Hex(saltHex + ":" + password);
  return timingSafeEqual(actual, expected);
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Constant-time-ish string comparison (avoids early-exit timing leaks).
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// --- D1 guard ---------------------------------------------------------------
// Every endpoint calls this first: if the parent has not yet bound the D1
// database as DB, fail honestly instead of crashing.
export function getDb(context) {
  const db = context && context.env ? context.env.DB : null;
  return db || null;
}

export function dbOrFail(context) {
  const db = getDb(context);
  if (!db) {
    return fail(
      "The database is not connected yet — please try again later or email us directly.",
      503
    );
  }
  return null;
}

// --- Sessions + admin -------------------------------------------------------
// Sessions are opaque random tokens stored in the `sessions` table
// (token, user_id, expires_at, created_at; times are epoch seconds).
// Tokens live 30 days. There are no cookies and no separate roles table:
// the admin is the signed-in user whose email is the org contact address.
export const ADMIN_EMAIL = "healthylivingorganization@outlook.com";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export function newSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSession(db, userId) {
  const token = newSessionToken();
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_TTL_SECONDS;
  await db
    .prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(token, userId, expiresAt, now)
    .run();
  return { token, expiresAt };
}

// Reads "Authorization: Bearer <token>" and returns the signed-in user
// ({ id, name, email, is_admin }) or null. Expired tokens are deleted.
export async function getSessionUser(request, db) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1];
  const row = await db
    .prepare(
      "SELECT s.user_id AS id, u.name AS name, u.email AS email " +
        "FROM sessions s JOIN supporters u ON u.id = s.user_id " +
        "WHERE s.token = ? AND s.expires_at > ?"
    )
    .bind(token, Math.floor(Date.now() / 1000))
    .first();
  if (!row) {
    // Tidy up: drop the token if it exists but has expired.
    await db.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    return null;
  }
  return { id: row.id, name: row.name, email: row.email, is_admin: row.email === ADMIN_EMAIL };
}

// Returns { user } for the signed-in admin, or { error } with a 401/403
// Response otherwise. Use at the top of every /api/admin/* endpoint.
export async function requireAdmin(request, db) {
  const user = await getSessionUser(request, db);
  if (!user) return { error: fail("Please sign in to use the moderation page.", 401) };
  if (!user.is_admin) return { error: fail("Only the site owner can use this.", 403) };
  return { user };
}

// --- Lead source tracking (#35) -------------------------------------------
// Privacy-light: UTM/ref + referrer DOMAIN only + landing/form page paths.
// No IP, fingerprint, or full referrer URL is stored. Table auto-creates so
// no manual migration is needed; schema.sql documents it too.
export async function ensureLeadsTable(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS lead_sources (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_type TEXT NOT NULL, name TEXT, email TEXT, detail TEXT, source TEXT, medium TEXT, campaign TEXT, ref TEXT, referrer_domain TEXT, landing_page TEXT, form_page TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
}
function cleanSrc(v,max=120){ return typeof v==='string'? v.trim().toLowerCase().replace(/[^a-z0-9._\-/ ]/g,'').slice(0,max)||null : null; }
function cleanPath(v){ return typeof v==='string' && v.startsWith('/') ? v.split('?')[0].slice(0,200) : null; }
export async function recordLead(db, body, leadType, name, email, detail){
  try{
    await ensureLeadsTable(db);
    const src=(body&&typeof body._source==='object'&&body._source)||{};
    await db.prepare("INSERT INTO lead_sources (lead_type,name,email,detail,source,medium,campaign,ref,referrer_domain,landing_page,form_page) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .bind(leadType, str(name||'',200)||null, str(email||'',254).toLowerCase()||null, str(detail||'',300)||null,
        cleanSrc(src.source)||'direct', cleanSrc(src.medium), cleanSrc(src.campaign), cleanSrc(src.ref),
        cleanSrc(src.referrer_domain), cleanPath(src.landing_page), cleanPath(src.form_page)).run();
  }catch(e){ /* lead tracking must never break a form */ }
}

// --- Contact auto-reply queue (#35) ---------------------------------------
// The website never sends mail itself. It queues one fixed-template
// confirmation in D1; Muse's Outlook bot claims and sends at most one per
// run, spaced out, from healthylivingorganization@outlook.com. Brevo is not
// used. Caps stop a form flood from turning into an Outlook flood: at most
// 3 queued/sent confirmations per email per day and 30 per day overall.
// Volunteer/board form templates (2026-12-30). The stored queue subject is
// the exact marker the Outlook bot matches on, like the welcome subject.
// Keep these strings identical in contact-autoreply-bot.py.
export const VOLUNTEER_CONFIRMATION_SUBJECT =
  "Thank you for your interest in volunteering with Healthy Living Organization";
export const VOLUNTEER_NOTIFICATION_SUBJECT =
  "New volunteer / board interest — Healthy Living Organization";

export async function ensureContactAutoReplyTable(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS contact_autoreply_queue (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
    "contact_message_id INTEGER UNIQUE, " +
    "name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, " +
    "status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, " +
    "created_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "claimed_at TEXT, sent_at TEXT, last_error TEXT, " +
    "kind TEXT NOT NULL DEFAULT 'contact', ref_id INTEGER)"
  ).run();
  // kind/ref_id were added 2026-12-30 for volunteer confirmation +
  // HLO notification rows (ref_id = volunteer_interest.id).
  const cols = await db.prepare("PRAGMA table_info(contact_autoreply_queue)").all();
  const have = new Set((cols.results || []).map((c) => c.name));
  if (!have.has("kind")) {
    await db.prepare("ALTER TABLE contact_autoreply_queue ADD COLUMN kind TEXT NOT NULL DEFAULT 'contact'").run();
  }
  if (!have.has("ref_id")) {
    await db.prepare("ALTER TABLE contact_autoreply_queue ADD COLUMN ref_id INTEGER").run();
  }
  await db.prepare(
    "CREATE INDEX IF NOT EXISTS idx_contact_autoreply_status_created " +
    "ON contact_autoreply_queue(status, created_at, id)"
  ).run();
}

// --- Contact confirmation bounces (#35) -----------------------------------
// When Outlook returns our automated confirmation as undeliverable, Muse's
// bot records the address here (matched to a sent queue row). If the same
// person enters that address again, the form warns them to check the
// spelling or use a different address. Warnings require the same name as
// the earlier inquiry, so this is not a public lookup of other people's
// addresses. A bounce stops warning after 90 days; confirmations to an
// address that bounced within 7 days are not re-queued (sender reputation),
// after that one retry is allowed in case the mailbox was fixed.
export async function ensureContactBounceTables(db) {
  await ensureContactAutoReplyTable(db);
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS contact_email_bounces (" +
    "email TEXT PRIMARY KEY, bounce_count INTEGER NOT NULL DEFAULT 1, " +
    "first_bounced_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "last_bounced_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "last_queue_id INTEGER, diagnostic_code TEXT)"
  ).run();
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS contact_bounce_processed (" +
    "message_id TEXT PRIMARY KEY, processed_at TEXT NOT NULL DEFAULT (datetime('now')))"
  ).run();
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS contact_bounce_state (" +
    "id INTEGER PRIMARY KEY CHECK (id = 1), last_scan_at TEXT)"
  ).run();
}

// Returns { bounced, recent } for name+email, or both false on any error
// (bounce help must never break the contact form).
export async function contactEmailBounceInfo(db, name, email) {
  try {
    await ensureContactBounceTables(db);
    const row = await db.prepare(
      "SELECT " +
      "CASE WHEN b.last_bounced_at >= datetime('now', '-90 days') THEN 1 ELSE 0 END AS bounced, " +
      "CASE WHEN b.last_bounced_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END AS recent " +
      "FROM contact_email_bounces b WHERE b.email = ? AND EXISTS (" +
      "SELECT 1 FROM contact_autoreply_queue q WHERE q.email = b.email " +
      "AND lower(trim(q.name)) = lower(trim(?)))"
    ).bind(str(email, 254).toLowerCase(), str(name, 200)).first();
    return { bounced: Number(row?.bounced || 0) === 1, recent: Number(row?.recent || 0) === 1 };
  } catch (e) {
    return { bounced: false, recent: false };
  }
}

// opts: { kind, refId, skipPerEmailCap }. The 30/day total always counts
// every kind (Outlook pacing); skipPerEmailCap is only for the internal
// HLO notification, whose recipient is the org inbox itself — the
// 3-per-email cap must not silence it after three submissions in a day.
export async function queueContactAutoReply(db, contactMessageId, name, email, subject, opts = {}) {
  try {
    await ensureContactAutoReplyTable(db);
    const kind = str(opts.kind || "contact", 40) || "contact";
    const refId = Number.isInteger(opts.refId) && opts.refId > 0 ? opts.refId : null;
    if (refId) {
      const existing = await db.prepare(
        "SELECT id FROM contact_autoreply_queue WHERE kind = ? AND ref_id = ? LIMIT 1"
      ).bind(kind, refId).first();
      if (existing) return true; // already queued for this record; no duplicate
    }
    const counts = await db.prepare(
      "SELECT " +
      "SUM(CASE WHEN email = ? THEN 1 ELSE 0 END) AS for_email, COUNT(*) AS total " +
      "FROM contact_autoreply_queue WHERE created_at >= datetime('now', '-1 day') " +
      "AND status IN ('pending', 'sending', 'sent', 'unknown')"
    ).bind(email).first();
    if (Number(counts?.total || 0) >= 30) return false;
    if (!opts.skipPerEmailCap && Number(counts?.for_email || 0) >= 3) return false;
    const result = await db.prepare(
      "INSERT OR IGNORE INTO contact_autoreply_queue " +
      "(contact_message_id, name, email, subject, kind, ref_id) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(contactMessageId || null, str(name, 200), str(email, 254).toLowerCase(),
      str(subject, 200), kind, refId).run();
    return Number(result?.meta?.changes || 0) > 0;
  } catch (e) {
    return false; // auto-reply queueing must never break the contact form
  }
}

// --- Backend contacts + dated communications (2027-01-01 preview) ----------
// Admin-only press/influencer contacts imported from the verified CSV, plus
// an append-only dated log of notes/communications for every person/contact
// type. Tables auto-create (additive only); data is never exposed publicly —
// every endpoint using these must requireAdmin first. No bulk-send exists.
export async function ensureContactsTables(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS press_contacts (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, csv_id TEXT UNIQUE, " +
    "name_department TEXT, outlet TEXT, category TEXT, territory TEXT, " +
    "language TEXT, email TEXT, phone TEXT, source_url TEXT, " +
    "verified_status TEXT, priority TEXT, pitch_angle TEXT, " +
    "reply_status TEXT NOT NULL DEFAULT 'not contacted', " +
    "loyal_circle_stage TEXT NOT NULL DEFAULT 'prospect', notes TEXT, " +
    "created_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "updated_at TEXT NOT NULL DEFAULT (datetime('now')))"
  ).run();
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS admin_communications (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT NOT NULL, " +
    "entity_id TEXT NOT NULL, entity_email_snapshot TEXT, " +
    "action_type TEXT NOT NULL DEFAULT 'note', subject TEXT, note TEXT, " +
    "outcome TEXT, next_step TEXT, follow_up_date TEXT, " +
    "event_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "created_at TEXT NOT NULL DEFAULT (datetime('now')), created_by TEXT)"
  ).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_press_contacts_category ON press_contacts(category, priority)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_admin_comms_entity ON admin_communications(entity_type, entity_id, event_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_admin_comms_email ON admin_communications(entity_email_snapshot, event_at)").run();
}

// --- Messages trash (2027-01-01) -------------------------------------------
// Soft-delete only: contact_messages rows are never hard-deleted by the
// trash button. deleted_at/deleted_by mark a row as trashed; the person's
// name/email/subject/message stay in the same table (the "second database"
// view is Messages + Deleted messages), so anything can be restored.
export async function ensureMessageTrash(db) {
  const info = await db.prepare("PRAGMA table_info(contact_messages)").all();
  const cols = (info.results || []).map((r) => r.name);
  if (!cols.includes("deleted_at")) {
    await db.prepare("ALTER TABLE contact_messages ADD COLUMN deleted_at TEXT").run();
  }
  if (!cols.includes("deleted_by")) {
    await db.prepare("ALTER TABLE contact_messages ADD COLUMN deleted_by TEXT").run();
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_contact_messages_deleted ON contact_messages(deleted_at, created_at)").run();
}
