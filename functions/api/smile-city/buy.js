// POST /api/smile-city/buy — decide on a property you landed on.
// Header: Authorization: Bearer <token>
// Body (JSON): { game_id: "SC-...", decision: "buy"|"pass" }
// The SERVER checks that a decision is actually waiting, that you can
// afford the property, and then plays the computer's turn. Buying is
// the only way money leaves your hand by choice — the server, not the
// client, moves the money.
import { ok, fail, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { BOARD, WIN_PROPERTIES, playBotTurn, publicState, loadGame, saveGame, addExpense } from "./_game.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to play Alegra City.", 401);

  const body = await readBody(context.request);
  const gameId = str(body.game_id, 40);
  const decision = str(body.decision, 10);
  if (!gameId) return fail("Please tell us which game this is.", 400);
  if (decision !== "buy" && decision !== "pass") return fail("Please choose buy or pass.", 400);

  const loaded = await loadGame(db, gameId, user.id);
  if (!loaded) return fail("We could not find that game.", 404);
  if (loaded.forbidden) return fail("That game belongs to someone else.", 403);
  const state = loaded.state;

  if (state.status !== "active") return fail("That game is already finished.", 409);
  if (!state.pending) return fail("There is no property waiting for a decision.", 409);

  const spaceIdx = state.pending.space;
  const space = BOARD[spaceIdx];
  const events = [];

  if (decision === "buy") {
    const player = state.players.you;
    if (player.cash < space.price) {
      return fail("You do not have enough play money to buy that property.", 409);
    }
    player.cash -= space.price;
    player.props.push(spaceIdx);
    addExpense(state, "Rent & Housing", space.price);
    events.push({ type: "buy", who: "you", space: spaceIdx, price: space.price });
    if (player.props.length >= WIN_PROPERTIES) {
      state.status = "finished";
      state.winner = "you";
      state.endReason = "properties";
      events.push({ type: "end", winner: "you", reason: "properties" });
    }
  } else {
    events.push({ type: "pass", who: "you", space: spaceIdx, price: space.price });
  }
  state.pending = null;

  if (state.status === "active") {
    events.push(...playBotTurn(state));
    state.turn = "you";
  }
  state.log.push(...events);
  await saveGame(db, gameId, state);

  return ok({ gameId, events, state: publicState(state) });
}
