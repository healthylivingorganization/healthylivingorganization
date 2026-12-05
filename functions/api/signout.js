// POST /api/signout — delete the caller's session token.
// Header: Authorization: Bearer <token> (or JSON body { token }).
// Always succeeds — signing out of an already-gone session is fine.
import { ok, readBody, dbOrFail } from "./_lib.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const header = context.request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  let token = match ? match[1] : "";
  if (!token) {
    const body = await readBody(context.request);
    token = typeof body.token === "string" ? body.token : "";
  }
  if (token) {
    await db.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
  }
  return ok({ message: "You have been signed out." });
}
