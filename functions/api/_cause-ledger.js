// Shared cause-ledger logic (preview branch preview-cause-ledger-dec30).
// Plan: hidden_files/donation-cause-tracking-plan-2026-12-30.md
// Underscore file: not routed by Pages. No secrets in code — the Stripe
// webhook secret, when Nikita creates the endpoint, lives only in the
// Cloudflare Pages environment variable STRIPE_WEBHOOK_SECRET.

export const CAUSES = [
  { code: "general", label: "Healthy Living Organization generally", goal_cents: null },
  { code: "mobile-sauna", label: "Mobile Sauna Community Hydrotherapy", goal_cents: 2500000 },
  { code: "health-teachings", label: "Authentic Alternative Health Teachings", goal_cents: 1500000 },
  { code: "law-clinic", label: "Pro-Bono Law Clinic & CNAP Program", goal_cents: 3500000 },
  { code: "scholarships", label: "Yanik Memorial Day Student Scholarships", goal_cents: 2000000 },
  { code: "rural-housing", label: "Rural Housing & Home Health Agency Care", goal_cents: 3000000 },
  { code: "hud-housing", label: "HUD Housing Agency & Homeless Prevention", goal_cents: 2500000 },
];
export const CAUSE_CODES = CAUSES.map((c) => c.code);

// --- Exact wording approval gate -------------------------------------------
// This wording is NOT approved yet. Nothing may send or publish it live
// until Nikita approves this exact text. TEMPLATE_APPROVED stays false and
// every thank-you queue row is created as held_approval until then.
export const TEMPLATE_APPROVED = false;
export const TEMPLATE_VERSION = "v1-awaiting-approval";
export const THANKYOU_SUBJECT = "Thank you for supporting Healthy Living Organization";
export const CAUSE_BACKUP_WORDING =
  "If you meant this gift for a specific HLO cause and did not select it during checkout, " +
  "please reply to healthylivingorganization@outlook.com and tell us the cause name. " +
  "If you do not reply, we will record your gift for Healthy Living Organization generally.";

export function thankYouBody({ amountCents, currency = "USD", causeCode, dateText }) {
  const cause = CAUSES.find((c) => c.code === causeCode) || CAUSES[0];
  const amount = (amountCents / 100).toFixed(2);
  return [
    "Thank you for supporting Healthy Living Organization.",
    "",
    `We recorded your gift of ${amount} ${currency} on ${dateText} for: ${cause.label}.`,
    "",
    CAUSE_BACKUP_WORDING,
    "",
    "You will receive a written receipt for your gift. For questions about the tax " +
      "treatment of your gift, please consult your own tax adviser.",
    "",
    "Please add healthylivingorganization@outlook.com to your contacts or safe " +
      "senders, and check your junk or spam folder if our letter does not arrive.",
    "",
    "Nick Krasilnikov, President",
    "Healthy Living Organization, Inc.",
  ].join("\n");
}

// --- Cause resolution -------------------------------------------------------
// Donor confirmation (Payment Link custom dropdown) wins over the link's
// client_reference_id; a disagreement is flagged for human review and the
// gift is kept out of public totals until reviewed.
const LABEL_TO_CODE = new Map();
for (const c of CAUSES) {
  LABEL_TO_CODE.set(normalize(c.code), c.code);
  LABEL_TO_CODE.set(normalize(c.label), c.code);
}
LABEL_TO_CODE.set(normalize("HLO generally"), "general");
LABEL_TO_CODE.set(normalize("Mobile Sauna"), "mobile-sauna");
LABEL_TO_CODE.set(normalize("Health Teachings"), "health-teachings");
LABEL_TO_CODE.set(normalize("Law Clinic"), "law-clinic");
LABEL_TO_CODE.set(normalize("Scholarships"), "scholarships");
LABEL_TO_CODE.set(normalize("Rural Housing"), "rural-housing");
LABEL_TO_CODE.set(normalize("HUD Housing"), "hud-housing");

function normalize(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function causeFromClientReferenceId(ref) {
  if (typeof ref !== "string") return null;
  const m = ref.trim().match(/^cause_([a-z-]+)$/);
  return m && CAUSE_CODES.includes(m[1]) ? m[1] : null;
}

export function causeFromCustomFields(customFields) {
  if (!Array.isArray(customFields)) return null;
  for (const f of customFields) {
    const raw =
      (f && f.dropdown && f.dropdown.value) ||
      (f && f.text && f.text.value) ||
      (f && f.numeric && f.numeric.value) ||
      null;
    if (!raw) continue;
    const code = LABEL_TO_CODE.get(normalize(raw));
    if (code) return code;
  }
  return null;
}

export function resolveCause(session) {
  const fromLink = causeFromClientReferenceId(session && session.client_reference_id);
  const fromCustom = causeFromCustomFields(session && session.custom_fields);
  if (fromCustom && fromLink && fromCustom !== fromLink) {
    return { cause_code: fromCustom, cause_source: "custom_field", cause_conflict: 1, from_link: fromLink, from_custom: fromCustom };
  }
  if (fromCustom) return { cause_code: fromCustom, cause_source: "custom_field", cause_conflict: 0, from_link: fromLink, from_custom: fromCustom };
  if (fromLink) return { cause_code: fromLink, cause_source: "link", cause_conflict: 0, from_link: fromLink, from_custom: fromCustom };
  return { cause_code: "general", cause_source: "default_general", cause_conflict: 0, from_link: null, from_custom: null };
}

// --- Stripe webhook signature (Stripe-Signature: t=...,v1=...) -------------
export async function verifyStripeSignature(rawBody, header, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300) {
  if (!secret) return { ok: false, reason: "secret_not_configured" };
  if (!header) return { ok: false, reason: "missing_signature_header" };
  let t = null;
  const v1 = [];
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === "t") t = v;
    if (k === "v1") v1.push(v);
  }
  if (!t || v1.length === 0) return { ok: false, reason: "malformed_signature_header" };
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) {
    return { ok: false, reason: "timestamp_outside_tolerance" };
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const match = v1.some((candidate) => timingSafeEqual(candidate, expected));
  return match ? { ok: true } : { ok: false, reason: "signature_mismatch" };
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
