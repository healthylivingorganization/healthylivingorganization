// GET /api/admin/messages — list contact-form messages (including
// website-improvement suggestions) for the moderation page. Read-only,
// admin only (signed-in user whose email is the org contact address).
// Newest first.
import { ok, dbOrFail, requireAdmin } from "../_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const messages = await db
    .prepare(
      "SELECT id, name, email, subject, message, created_at FROM contact_messages " +
        "ORDER BY created_at DESC, id DESC LIMIT 200"
    )
    .all();
  return ok({ messages: messages.results || [] });
}
