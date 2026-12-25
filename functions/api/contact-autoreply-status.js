// GET /api/contact-autoreply-status — boolean-only signal for Muse's hook.
// Returns no names, emails, subjects, messages, or counts.
import { ok, dbOrFail, ensureContactAutoReplyTable } from "./_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  await ensureContactAutoReplyTable(db);
  const row = await db.prepare(
    "SELECT EXISTS(SELECT 1 FROM contact_autoreply_queue WHERE status = 'pending') AS pending"
  ).first();
  return ok({ pending: Number(row?.pending || 0) === 1 });
}
