// POST /api/points/earn — award Smile Points for an allow-listed reason.
// Header: Authorization: Bearer <token>
// Body (JSON): { reason: "register" | "game_day", game?: "memory"|"esp"|"reaction"|"stroop"|"digit" }
// The SERVER decides the amount — the client never sends an amount, and
// any amount it does send is ignored. Duplicates fail safely via the
// unique index (supporter_id, reason, ref_type, ref_id): a retry or a
// double-click pays nothing twice. Game awards use ref_id
// "<game>:<YYYY-MM-DD>" so the once-per-game-per-day rule works, and a
// +15/day cap across games is enforced on top of it.
// Honest limit (see the design brief): the server can verify that a
// completion happened, not the score — a client-reported score can be
// faked from DevTools. So the award is small (+5), capped daily, and
// tied to completing a full round, not to the score.
import { ok, fail, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { POINTS, GAME_SLUGS, todayUtc, getBalance, insertEvent, awardWelcomeBonus } from "./_points.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to earn Smile Points.", 401);

  const body = await readBody(context.request);
  const reason = str(body.reason, 50);

  if (reason === "register") {
    // One welcome bonus per account, ever.
    const result = await awardWelcomeBonus(db, user.id);
    if (result.duplicate) {
      return fail("You already received your welcome Smile Points.", 409);
    }
    if (!result.ok) return fail("Sorry — something went wrong awarding your points. Please try again.", 500);
    return ok({ awarded: POINTS.REGISTER, balance: await getBalance(db, user.id), message: "Welcome! You earned 50 Smile Points." });
  }

  if (reason === "game_day") {
    const game = str(body.game, 50);
    if (!GAME_SLUGS.includes(game)) {
      return fail("Please tell us which game you finished.", 400);
    }
    // Daily cap: at most +15 game points per day, across all games.
    const today = todayUtc();
    const dayRow = await db
      .prepare(
        "SELECT COALESCE(SUM(delta), 0) AS day_total FROM points_events " +
          "WHERE supporter_id = ? AND reason = 'game_day' AND substr(created_at, 1, 10) = ?"
      )
      .bind(user.id, today)
      .first();
    const dayTotal = dayRow ? dayRow.day_total : 0;
    if (dayTotal >= POINTS.GAME_DAY_CAP) {
      return fail("You have already earned the most Smile Points you can from games today (15). Come back tomorrow!", 409);
    }
    const result = await insertEvent(db, {
      supporterId: user.id,
      delta: POINTS.GAME_DAY,
      reason: "game_day",
      refType: "game",
      refId: `${game}:${today}`,
      note: `You finished a game of ${game} (+5 Smile Points)`,
      createdBy: "system",
    });
    if (result.duplicate) {
      return fail("You already earned Smile Points for this game today.", 409);
    }
    if (!result.ok) return fail("Sorry — something went wrong awarding your points. Please try again.", 500);
    return ok({ awarded: POINTS.GAME_DAY, balance: await getBalance(db, user.id), message: "You earned 5 Smile Points!" });
  }

  return fail("That is not a way to earn Smile Points.", 400);
}
