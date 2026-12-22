// POST /api/smile-city/move — roll the dice for your turn.
// Header: Authorization: Bearer <token>
// Body (JSON): { game_id: "SC-..." }
// The SERVER rolls the dice (seeded PRNG), moves your token, resolves
// the space, and then immediately plays the computer's turn — unless you
// landed on a property you can buy, in which case it waits for your
// decision (POST /api/smile-city/buy). Every move is validated here
// before it counts; the client only renders what comes back.
import { ok, fail, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { playTurn, playBotTurn, publicState, loadGame, saveGame } from "./_game.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to play Alegra City.", 401);

  const body = await readBody(context.request);
  const gameId = str(body.game_id, 40);
  if (!gameId) return fail("Please tell us which game this is.", 400);

  const loaded = await loadGame(db, gameId, user.id);
  if (!loaded) return fail("We could not find that game.", 404);
  if (loaded.forbidden) return fail("That game belongs to someone else.", 403);
  const state = loaded.state;

  if (state.status !== "active") return fail("That game is already finished.", 409);
  if (state.pending) return fail("Please decide whether to buy the property first.", 409);
  if (state.turn !== "you") return fail("It is not your turn.", 409);

  const events = playTurn(state, "you");
  state.turn = "bot";
  if (state.status === "active" && !state.pending) {
    events.push(...playBotTurn(state));
    state.turn = "you";
  }
  state.log.push(...events);
  await saveGame(db, gameId, state);

  return ok({ gameId, events, state: publicState(state) });
}
