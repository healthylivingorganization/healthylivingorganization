// Shared helpers for the HLO Pages Functions (functions/api/_lib.js).
// Not an endpoint itself — files starting with "_" are not routed by Pages.

// --- JSON responses ---------------------------------------------------------
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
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
