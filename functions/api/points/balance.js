// GET /api/points/balance — my own Smile Points balance + recent events.
// Header: Authorization: Bearer <token>
// Scoped by the session's user_id: a supporter can only ever see their
// own points. Returns { ok, balance, badges, events }.
import { ok, fail, dbOrFail, getSessionUser } from "../_lib.js";
import { getBalance, getEvents, computeBadges, describeEvent } from "./_points.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to see your Smile Points.", 401);

  const balance = await getBalance(db, user.id);
  const events = await getEvents(db, user.id, 20);
  return ok({
    balance,
    badges: computeBadges(balance),
    events: events.map((e) => ({
      delta: e.delta,
      reason: e.reason,
      note: describeEvent(e),
      created_at: e.created_at,
    })),
  });
}
