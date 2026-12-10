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
  BOARD_FINISH: 5, // finish a Smile City game (once per day)
  BOARD_WIN: 10, // win a Smile City game vs the computer (once per day)
  GAMES_DAY_CAP: 40, // max points per day from ALL games combined (brain + board)
};

// Board games that can earn points (Smile City, vs the computer).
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
export const PERKS = {
  "early-access": {
    cost: 50,
    name: "Early access",
    description:
      "A new Cuentas Claras lesson, or a new brain game, a week before it opens to everyone. " +
      "We will email you when your early access is ready — the content becomes free for all a week later.",
  },
  "fundraiser-shout-out": {
    cost: 100,
    name: "Fundraiser shout-out",
    description:
      "Your fundraiser is featured in the home page Community slot for one week. " +
      "The listing is still approved by a moderator first, exactly like community ads are today. " +
      "We will email you to arrange it.",
  },
  "workshop-priority": {
    cost: 25,
    name: "Workshop priority booking",
    description:
      "First seats when HLO runs a free workshop. The workshop is free anyway — points buy priority, not the seat. " +
      "We will email you when the next workshop opens.",
  },
};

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
