// POST /api/admin/reset-password — set a new password for a supporter.
// Body: { user_id, new_password }
// Admin only. The owner gives the new (temporary) password to the user
// directly — for example by email from the org inbox — and tells them to
// sign in with it.
//
// LIMITATION (honest): there is NO self-service reset by email on this
// free setup. HLO has no custom domain for sending mail, so the site
// cannot email a reset link to anyone. This admin-only reset is the
// whole flow — do not build an email-sending flow here and do not claim
// one exists.
import { ok, fail, readBody, rateLimited, dbOrFail, requireAdmin, hashPassword } from "../_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "admin")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const body = await readBody(context.request);
  const userId = parseInt(body.user_id, 10);
  const newPassword = typeof body.new_password === "string" ? body.new_password : "";
  if (!Number.isInteger(userId) || userId <= 0) return fail("Please provide a valid user.");
  if (newPassword.length < 8) return fail("The new password must be at least 8 characters.");
  if (newPassword.length > 200) return fail("The new password is too long.");

  const passwordHash = await hashPassword(newPassword);
  const result = await db
    .prepare("UPDATE supporters SET password_hash = ? WHERE id = ?")
    .bind(passwordHash, userId)
    .run();
  if (!result || !result.meta || result.meta.changes === 0) {
    return fail("That user was not found.", 404);
  }
  // Invalidate any existing sessions for this user — a session made
  // with the old password must stop working.
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
  return ok({
    message:
      "The password was changed. Give the new temporary password to the user directly (for example by email from the org inbox).",
  });
}
