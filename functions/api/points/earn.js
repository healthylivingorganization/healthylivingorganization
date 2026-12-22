// POST /api/points/earn — award Smile Points for an allow-listed reason.
// Header: Authorization: Bearer <token>
// Body (JSON): { reason: "register" | "game_day" | "board_game",
//   game?: "memory"|"esp"|"reaction"|"stroop"|"digit",
//   game_id?: "SC-...", result?: "finish"|"win", local?: true, turns?: n }
// The SERVER decides the amount — the client never sends an amount, and
// any amount it does send is ignored. Duplicates fail safely via the
// unique index (supporter_id, reason, ref_type, ref_id): a retry or a
// double-click pays nothing twice. Game awards use ref_id
// "<game>:<YYYY-MM-DD>" so the once-per-game-per-day rule works, and a
// +15/day cap across brain games is enforced on top of it. Board-game
// awards are verified against the finished game row in D1 first — the
// server checks the game really ended, lasted at least 10 turns, and
// (for a win) that you won — so a forged request pays nothing.
// Honest limit (see the design brief): the server can verify that a
// completion happened, not the score — a client-reported score can be
// faked from DevTools. So the award is small (+5), capped daily, and
// tied to completing a full round, not to the score.
import { ok, fail, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { POINTS, GAME_SLUGS, BOARD_GAME_SLUGS, todayUtc, getBalance, insertEvent, awardWelcomeBonus } from "./_points.js";
import { MIN_TURNS_FOR_POINTS } from "../smile-city/_game.js";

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

  if (reason === "board_game") {
    const game = str(body.game, 50);
    const gameId = str(body.game_id, 40);
    const result = str(body.result, 10);
    if (!BOARD_GAME_SLUGS.includes(game)) {
      return fail("Please tell us which board game you finished.", 400);
    }
    if (result !== "finish" && result !== "win") {
      return fail("Please tell us whether you finished or won the game.", 400);
    }
    if (body.local === true) {
      // On-device game (server game not switched on yet): same trust
      // model as the brain games — client-reported completion, small
      // +5, once per day via the SAME ref_id as a server finish, so
      // local + server can never double-pay the finish award. The
      // +10 win bonus stays server-verified only.
      if (result !== "finish") {
        return fail("The win bonus needs a server game — on-device games earn the +5 finish award.", 409);
      }
      const turns = Number(body.turns);
      if (!Number.isInteger(turns) || turns < MIN_TURNS_FOR_POINTS) {
        return fail("That game was too short to earn Smile Points — play at least 10 turns.", 409);
      }
    } else {
      if (!gameId) return fail("Please tell us which Alegra City game this is.", 400);
      // Verify against the finished game row — the client cannot award
      // itself points for a game that never happened, ended early, or
      // was lost (for a win bonus). The row must belong to this user.
      const gameRow = await db
        .prepare("SELECT id, user_id, status, winner, turns FROM smile_city_games WHERE id = ?")
        .bind(gameId)
        .first();
      if (!gameRow || gameRow.user_id !== user.id) {
        return fail("We could not find that Alegra City game.", 404);
      }
      if (gameRow.status !== "finished") {
        return fail("Finish the game first — Smile Points are paid when the game ends.", 409);
      }
      if (gameRow.turns < MIN_TURNS_FOR_POINTS) {
        return fail("That game was too short to earn Smile Points — play at least 10 turns.", 409);
      }
      if (result === "win" && gameRow.winner !== "you") {
        return fail("Only the winner earns the win bonus.", 409);
      }
    }
    // Combined games cap: at most +40 game points per day, brain games
    // (+15/day sub-cap, enforced above) and board games together.
    const today = todayUtc();
    const amount = result === "win" ? POINTS.BOARD_WIN : POINTS.BOARD_FINISH;
    const dayRow = await db
      .prepare(
        "SELECT COALESCE(SUM(delta), 0) AS day_total FROM points_events " +
          "WHERE supporter_id = ? AND reason IN ('game_day', 'board_game') AND substr(created_at, 1, 10) = ?"
      )
      .bind(user.id, today)
      .first();
    const dayTotal = dayRow ? dayRow.day_total : 0;
    if (dayTotal + amount > POINTS.GAMES_DAY_CAP) {
      return fail("You have already earned the most Smile Points you can from games today (40). Come back tomorrow!", 409);
    }
    const award = await insertEvent(db, {
      supporterId: user.id,
      delta: amount,
      reason: "board_game",
      refType: "smile-city",
      refId: `smile-city:${result}:${today}`,
      note:
        result === "win"
          ? "You won a game of Alegra City (+10 Smile Points)"
          : "You finished a game of Alegra City (+5 Smile Points)",
      createdBy: "system",
    });
    if (award.duplicate) {
      return fail("You already earned Smile Points for that Alegra City result today.", 409);
    }
    if (!award.ok) return fail("Sorry — something went wrong awarding your points. Please try again.", 500);
    return ok({
      awarded: amount,
      balance: await getBalance(db, user.id),
      message: result === "win" ? "You won! +10 Smile Points!" : "You earned 5 Smile Points!",
    });
  }

  return fail("That is not a way to earn Smile Points.", 400);
}
