// GET /api/admin/donations — admin-only cause ledger review (PREVIEW).
// Shows donations (email as hash only), cause conflicts needing review,
// and thank-you queue status. Read-only: recording happens through the
// Stripe webhook or a future Zeffy/manual import, never from this page.
import { ok, dbOrFail, requireAdmin } from "../_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const donations = await db.prepare(
    `SELECT id, provider, provider_payment_id, amount_cents, currency,
            cause_code, cause_source, cause_conflict, status, is_test,
            public_counted, thankyou_sent_at, created_at
       FROM donations ORDER BY id DESC LIMIT 200`
  ).all();
  const queue = await db.prepare(
    `SELECT q.id, q.donation_id, q.status, q.template_version, q.attempts,
            q.created_at, q.sent_at, (q.recipient_email IS NOT NULL) AS has_recipient
       FROM thankyou_queue q ORDER BY q.id DESC LIMIT 200`
  ).all();
  return ok({ donations: donations.results || [], thankyou_queue: queue.results || [] });
}
