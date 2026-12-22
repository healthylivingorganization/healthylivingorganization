// Shared helpers for the Smile Points endpoints (functions/api/points/).
// Not an endpoint itself — files starting with "_" are not routed by Pages.
// Points are a number in HLO's own database, tied to the supporter
// account. They are NOT money: no cash value, non-transferable,
// non-convertible, not property. Balance is always SUM(delta).

// --- Rules (server decides every amount; the client never sends one) ---
export const POINTS = {
  REGISTER: 50, // once per account, at registration
  GAME_DAY: 5, // per completed brain game, per day
  GAME_DAY_CAP: 15, // max brain-game points per day
  BOARD_FINISH: 5, // finish a Alegra City game (once per day)
  BOARD_WIN: 10, // win a Alegra City game vs the computer (once per day)
  GAMES_DAY_CAP: 40, // max points per day from ALL games combined (brain + board)
};

// Board games that can earn points (Alegra City, vs the computer).
export const BOARD_GAME_SLUGS = ["smile-city"];

// Games that can earn points. Calm Breathing is a relaxation exercise,
// not a game, so it earns nothing.
export const GAME_SLUGS = ["memory", "esp", "reaction", "stroop", "digit"];

// --- Badges (display only — no money, no privilege beyond the badge) ---
export const BADGES = [
  { threshold: 100, name: "First Steps", description: "You earned your first 100 Smile Points." },
  { threshold: 500, name: "Steady Saver", description: "You earned 500 Smile Points." },
  { threshold: 1000, name: "Circle Builder", description: "You earned 1,000 Smile Points." },
];

export function computeBadges(balance) {
  return BADGES.map((b) => ({ ...b, earned: balance >= b.threshold }));
}

// --- Perks (v1: recognition and experience only — never a discount on
// anything with a dollar price, never cash, never a gift card) ---
// Fulfilment is manual / admin-approved for now: redeeming records the
// request; a human at HLO follows up. No automation is invented here.
// `benefit` is the plain-language "what you just got and what happens
// next" shown in the popup right after a successful redeem.
export const PERKS = {
  "early-access": {
    cost: 50,
    name: "Early access",
    description:
      "A new Cuentas Claras lesson, or a new brain game, a week before it opens to everyone. " +
      "We will email you when your early access is ready — the content becomes free for all a week later.",
    benefit:
      "You get the next new Cuentas Claras lesson, or the next new brain game, a week before it opens to everyone. " +
      "We will email you when it is ready. A week later it becomes free for all.",
  },
  "fundraiser-shout-out": {
    cost: 100,
    name: "Fundraiser shout-out",
    description:
      "Your fundraiser is featured in the home page Community slot for one week. " +
      "The listing is still approved by a moderator first, exactly like community ads are today. " +
      "We will email you to arrange it.",
    benefit:
      "Your fundraiser will be featured in the home page Community slot for one week, after a moderator approves it — " +
      "the same quick check as community ads. We will email you to arrange it. Tell us which fundraiser when we write back.",
  },
  "workshop-priority": {
    cost: 25,
    name: "Workshop priority booking",
    description:
      "First seats when HLO runs a free workshop. The workshop is free anyway — points buy priority, not the seat. " +
      "We will email you when the next workshop opens.",
    benefit:
      "You are first in line for a seat at the next free HLO workshop. The workshop itself is free — " +
      "your points bought priority, not the seat. We will email you when the next workshop opens. " +
      "Show the code below at the door if we ask for it.",
  },
};

// --- Redemption codes (venue proof for a redeemed perk) --------------------
// A code is 20 characters from the Crockford base-32 alphabet (no I, L,
// O or U, so a code read out loud cannot be confused). 32^20 is about
// 2^100 — far too many to guess. Codes are single-use: the venue marks
// one used, and it can never be used again. Codes are NOT money and do
// not change the points rules; they only prove a perk was redeemed.
export const REDEMPTION_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const REDEMPTION_CODE_LENGTH = 20;

export function newRedemptionCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(REDEMPTION_CODE_LENGTH));
  let code = "";
  for (let i = 0; i < bytes.length; i++) {
    code += REDEMPTION_CODE_ALPHABET[bytes[i] % REDEMPTION_CODE_ALPHABET.length];
  }
  return code;
}

// Tidy a code typed or scanned by a venue: upper-case, no spaces/hyphens.
export function normalizeRedemptionCode(value) {
  if (typeof value !== "string") return "";
  return value.toUpperCase().replace(/[\s-]/g, "").slice(0, 64);
}

// Insert one redemption row. Returns { ok: true, code } or
// { ok: false, missingTable: true } when the points_redemptions table
// has not been created yet (the migration is applied separately), or
// { ok: false, duplicate: true } when the code already exists (retry
// with a fresh code — with 2^100 codes this should never happen).
export async function insertRedemption(db, { supporterId, perk, pointsSpent, eventRef }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newRedemptionCode();
    try {
      await db
        .prepare(
          "INSERT INTO points_redemptions (code, supporter_id, perk, points_spent, event_ref, status) " +
            "VALUES (?, ?, ?, ?, ?, 'issued')"
        )
        .bind(code, supporterId, perk, pointsSpent, eventRef)
        .run();
      return { ok: true, code };
    } catch (e) {
      const message = String((e && e.message) || e);
      if (message.includes("no such table")) return { ok: false, missingTable: true };
      if (message.includes("UNIQUE")) continue;
      throw e;
    }
  }
  return { ok: false, duplicate: true };
}

// Look one code up. Returns the row or null; { missingTable: true }
// when the table does not exist yet.
export async function findRedemption(db, code) {
  try {
    const row = await db
      .prepare(
        "SELECT code, supporter_id, perk, points_spent, status, issued_at, redeemed_at, redeemed_by " +
          "FROM points_redemptions WHERE code = ?"
      )
      .bind(code)
      .first();
    return row || null;
  } catch (e) {
    if (String((e && e.message) || e).includes("no such table")) return { missingTable: true };
    throw e;
  }
}

// Mark a code used — exactly once. The UPDATE only touches rows that
// are still 'issued', so two venues marking the same code at the same
// moment can only ever succeed once: the second update changes 0 rows.
export async function markRedemptionUsed(db, code, redeemedBy) {
  const result = await db
    .prepare(
      "UPDATE points_redemptions SET status = 'used', redeemed_at = datetime('now'), redeemed_by = ? " +
        "WHERE code = ? AND status = 'issued'"
    )
    .bind(redeemedBy || null, code)
    .run();
  const changed = result && result.meta ? result.meta.changes : 0;
  return changed === 1;
}

// --- Dates (UTC day, matching SQLite datetime('now')) ---
export function todayUtc() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

// --- Balance + history (the only way a balance is ever read) ---
export async function getBalance(db, supporterId) {
  const row = await db
    .prepare("SELECT COALESCE(SUM(delta), 0) AS balance FROM points_events WHERE supporter_id = ?")
    .bind(supporterId)
    .first();
  return row ? row.balance : 0;
}

export async function getEvents(db, supporterId, limit = 20) {
  const result = await db
    .prepare(
      "SELECT id, delta, reason, ref_type, ref_id, note, created_by, created_at " +
        "FROM points_events WHERE supporter_id = ? ORDER BY id DESC LIMIT ?"
    )
    .bind(supporterId, limit)
    .all();
  return result.results || [];
}

// Plain-words description of one event, for the points page.
export function describeEvent(event) {
  if (event.note) return event.note;
  const sign = event.delta > 0 ? "+" : "";
  return `${sign}${event.delta} Smile Points`;
}

// --- Insert one event. Returns { ok: true } or { ok: false, duplicate: true }
// when the unique index blocks a second award for the same reason/ref.
// delta must never be 0; ref_type/ref_id must never be NULL (SQLite
// treats NULLs in a unique index as distinct, so a NULL ref would not
// block a duplicate).
export async function insertEvent(db, { supporterId, delta, reason, refType, refId, note, createdBy }) {
  if (!delta || !Number.isInteger(delta)) return { ok: false, error: "Points amount must be a whole number, not zero." };
  try {
    await db
      .prepare(
        "INSERT INTO points_events (supporter_id, delta, reason, ref_type, ref_id, note, created_by) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(supporterId, delta, reason, refType, refId, note || null, createdBy || "system")
      .run();
    return { ok: true };
  } catch (e) {
    if (String((e && e.message) || e).includes("UNIQUE")) return { ok: false, duplicate: true };
    throw e;
  }
}

// Award the +50 welcome bonus, once per account. Safe to call again:
// the unique index makes a second call a no-op that reports duplicate.
export async function awardWelcomeBonus(db, supporterId) {
  return insertEvent(db, {
    supporterId,
    delta: POINTS.REGISTER,
    reason: "register",
    refType: "welcome",
    refId: "welcome",
    note: "Welcome — you joined HLO (+50 Smile Points)",
    createdBy: "system",
  });
}
