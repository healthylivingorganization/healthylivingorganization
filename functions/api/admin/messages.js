// GET/POST /api/admin/messages — admin-only contact messages with trash.
// GET returns { messages (active), deleted_messages (trashed) } newest first.
// POST { id, action: "delete"|"restore" } soft-deletes/restores one row:
// the row, name and email are kept, only deleted_at/deleted_by change, and
// a dated admin_communications entry records who did it and when.
import { ok, fail, readBody, str, dbOrFail, requireAdmin, ensureContactsTables, ensureMessageTrash } from "../_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;
  await ensureMessageTrash(db);
  const active = await db.prepare(
    "SELECT id, name, email, subject, message, created_at, deleted_at, deleted_by FROM contact_messages " +
    "WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 200"
  ).all();
  const deleted = await db.prepare(
    "SELECT id, name, email, subject, message, created_at, deleted_at, deleted_by FROM contact_messages " +
    "WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC LIMIT 200"
  ).all();
  return ok({ messages: active.results || [], deleted_messages: deleted.results || [] });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error, user } = await requireAdmin(context.request, db);
  if (error) return error;
  await ensureMessageTrash(db);
  await ensureContactsTables(db);
  const body = await readBody(context.request);
  const id = Number(body.id);
  const action = str(body.action, 20);
  if (!Number.isInteger(id) || id <= 0) return fail("Missing message id.");
  if (action !== "delete" && action !== "restore") return fail("Unknown action.");
  const row = await db.prepare(
    "SELECT id, name, email, subject, deleted_at FROM contact_messages WHERE id = ?"
  ).bind(id).first();
  if (!row) return fail("Message not found.", 404);
  if (action === "delete" && row.deleted_at) return fail("Message is already in Deleted messages.");
  if (action === "restore" && !row.deleted_at) return fail("Message is not deleted.");
  if (action === "delete") {
    await db.prepare(
      "UPDATE contact_messages SET deleted_at = datetime('now'), deleted_by = ? WHERE id = ? AND deleted_at IS NULL"
    ).bind(user.email, id).run();
  } else {
    await db.prepare(
      "UPDATE contact_messages SET deleted_at = NULL, deleted_by = NULL WHERE id = ? AND deleted_at IS NOT NULL"
    ).bind(id).run();
  }
  await db.prepare(
    "INSERT INTO admin_communications (entity_type,entity_id,entity_email_snapshot,action_type,subject,note,outcome,next_step,event_at,created_by) " +
    "VALUES ('contact_message',?,?,?,?,?,?,NULL,datetime('now'),?)"
  ).bind(
    String(id), String(row.email || "").toLowerCase(), "status_change",
    action === "delete" ? "Message moved to Deleted messages" : "Message restored from Deleted messages",
    (action === "delete"
      ? "Soft-deleted from Messages by admin. Row, name and email kept in Deleted messages; can be restored."
      : "Restored to Messages by admin from Deleted messages."),
    "done", user.email
  ).run();
  return ok({ message: action === "delete" ? "Moved to Deleted messages. Contact info kept; restore anytime below." : "Message restored to Messages." });
}
