// GET /api/session — who is signed in right now?
// Header: Authorization: Bearer <token>
// Returns { ok, user } or 401 when there is no valid session.
import { ok, fail, dbOrFail, getSessionUser } from "./_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const user = await getSessionUser(context.request, context.env.DB);
  if (!user) return fail("You are not signed in.", 401);
  return ok({ user });
}
