// GET /api/contact-autoreply-status — boolean-only signal for Muse's hook.
// Returns no names, emails, subjects, messages, or counts.
// pending: a confirmation is waiting to be sent.
// bounce_scan_due: a confirmation was sent in the last 72 hours and the
// Outlook inbox has not been checked for an undeliverable notice in the
// last hour, so the bot should scan for bounces (#35).
import { ok, dbOrFail, ensureContactBounceTables } from "./_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  await ensureContactBounceTables(db);
  const row = await db.prepare(
    "SELECT " +
    "EXISTS(SELECT 1 FROM contact_autoreply_queue WHERE status = 'pending') AS pending, " +
    "CASE WHEN EXISTS(SELECT 1 FROM contact_autoreply_queue " +
    "  WHERE status = 'sent' AND sent_at >= datetime('now', '-72 hours')) " +
    "AND NOT EXISTS(SELECT 1 FROM contact_bounce_state " +
    "  WHERE id = 1 AND last_scan_at >= datetime('now', '-60 minutes')) " +
    "THEN 1 ELSE 0 END AS bounce_scan_due"
  ).first();
  return ok({
    pending: Number(row?.pending || 0) === 1,
    bounce_scan_due: Number(row?.bounce_scan_due || 0) === 1,
  });
}
