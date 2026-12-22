// POST /api/smile-city/new — start a new Alegra City game vs the computer.
// Header: Authorization: Bearer <token>
// Body (JSON): { difficulty: "friendly"|"smart"|"expert", tier: "modest"|"comfortable"|"higher" }
// The SERVER creates the game, picks the seed, and stores the state in
// D1. The client never sees the seed, so it cannot predict a roll.
import { ok, fail, readBody, dbOrFail, getSessionUser } from "../_lib.js";
import { newGameState, newGameId, publicState, validateGameInput } from "./_game.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to play Alegra City.", 401);

  const body = await readBody(context.request);
  const checked = validateGameInput(body);
  if (checked.error) return fail(checked.error, 400);

  const state = newGameState(user.id, checked.difficulty, checked.tier);
  const gameId = newGameId();
  await db
    .prepare(
      "INSERT INTO smile_city_games (id, user_id, difficulty, tier, state, status, winner, turns) " +
        "VALUES (?, ?, ?, ?, ?, 'active', NULL, 0)"
    )
    .bind(gameId, user.id, checked.difficulty, checked.tier, JSON.stringify(state))
    .run();

  return ok({ gameId, state: publicState(state) });
}
