// POST /api/stripe-webhook — Stripe webhook for the cause ledger (PREVIEW).
//
// Safety gates, in order:
//  1. No STRIPE_WEBHOOK_SECRET env var -> 503, nothing recorded. The secret
//     is created by Nikita in the Stripe dashboard when he registers this
//     endpoint and is set only in Cloudflare Pages env vars, never in code.
//  2. Stripe-Signature HMAC verified (tolerance 300s) before any DB write.
//  3. Event-id dedupe (stripe_webhook_events) + provider_payment_id UNIQUE,
//     so Stripe retries / duplicate deliveries record one gift, one queue row.
//  4. Thank-you is only QUEUED (thankyou_queue, held_approval while the
//     exact wording awaits Nikita's approval). This endpoint never sends
//     email; a separate sender with caps/spacing will drain the queue later.
//  5. Test-mode events (livemode=false) are is_test=1, public_counted=0.
//     Cause conflicts are public_counted=0 until a human reviews them.
import { json, fail, dbOrFail } from "./_lib.js";
import {
  resolveCause, verifyStripeSignature, sha256Hex,
  TEMPLATE_APPROVED, TEMPLATE_VERSION,
} from "./_cause-ledger.js";

export async function onRequestPost(context) {
  const secret = context.env && context.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return fail("Stripe webhook secret is not configured yet — nothing was recorded.", 503);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const rawBody = await context.request.text();
  const verdict = await verifyStripeSignature(
    rawBody, context.request.headers.get("stripe-signature"), secret
  );
  if (!verdict.ok) return fail(`Webhook signature rejected: ${verdict.reason}.`, 400);

  let event;
  try { event = JSON.parse(rawBody); } catch { return fail("Webhook body is not JSON.", 400); }
  if (!event || !event.id || !event.type) return fail("Webhook event is missing id/type.", 400);

  // Dedupe: first delivery inserts 'received'; a retry of a 'processed'
  // event is acknowledged without re-recording. A 'received'/'failed' row
  // (crash mid-processing) is reprocessed — the UNIQUE keys below make the
  // re-run idempotent.
  const existing = await db
    .prepare("SELECT status FROM stripe_webhook_events WHERE event_id = ?")
    .bind(event.id).first();
  if (existing && existing.status === "processed") {
    return json({ ok: true, duplicate: true, event_id: event.id });
  }
  if (!existing) {
    await db.prepare(
      "INSERT OR IGNORE INTO stripe_webhook_events (event_id, event_type, livemode, status) VALUES (?, ?, ?, 'received')"
    ).bind(event.id, event.type, event.livemode ? 1 : 0).run();
  }

  try {
    const result = await handleEvent(db, event);
    await db.prepare(
      "UPDATE stripe_webhook_events SET status = 'processed', processed_at = datetime('now') WHERE event_id = ?"
    ).bind(event.id).run();
    return json({ ok: true, event_id: event.id, ...result });
  } catch (err) {
    await db.prepare(
      "UPDATE stripe_webhook_events SET status = 'failed' WHERE event_id = ?"
    ).bind(event.id).run();
    // 500 makes Stripe retry; dedupe + UNIQUE keys keep the retry safe.
    return fail("Webhook processing failed; safe to retry.", 500);
  }
}

async function handleEvent(db, event) {
  const obj = (event.data && event.data.object) || {};

  if (event.type === "checkout.session.completed") {
    const isTest = event.livemode ? 0 : 1;
    const paid = obj.payment_status === "paid" || obj.payment_status === "no_payment_required";
    const status = paid ? "succeeded" : "pending";
    const { cause_code, cause_source, cause_conflict } = resolveCause(obj);
    const publicCounted = paid && !isTest && !cause_conflict ? 1 : 0;
    const paymentId = obj.payment_intent || obj.id;
    const email = ((obj.customer_details && obj.customer_details.email) || obj.customer_email || "").trim().toLowerCase() || null;
    const emailHash = email ? await sha256Hex(email) : null;

    const ins = await db.prepare(
      `INSERT OR IGNORE INTO donations
         (provider, provider_payment_id, provider_event_id, donor_email_hash,
          amount_cents, currency, cause_code, cause_source, cause_conflict,
          status, is_test, public_counted)
       VALUES ('stripe', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      paymentId, event.id, emailHash,
      Number(obj.amount_total) || 0, String(obj.currency || "usd").toUpperCase(),
      cause_code, cause_source, cause_conflict, status, isTest, publicCounted
    ).run();

    if (!ins.meta || ins.meta.changes === 0) {
      return { recorded: false, duplicate_payment: true, cause_code };
    }
    const donationId = ins.meta.last_row_id;

    // Queue the HLO thank-you; never send from here. Held until the exact
    // wording is approved. Recipient email lives only in the queue row so
    // the ledger itself holds just a hash; the sender must clear it after
    // sending (retention rule to confirm with the wording approval).
    const queueStatus = !email ? "held_no_email" : TEMPLATE_APPROVED ? "queued" : "held_approval";
    await db.prepare(
      `INSERT OR IGNORE INTO thankyou_queue
         (donation_id, channel, recipient_email, status, template_version)
       VALUES (?, 'email', ?, ?, ?)`
    ).bind(donationId, email, queueStatus, TEMPLATE_VERSION).run();

    return { recorded: true, donation_id: donationId, cause_code, cause_source, cause_conflict, is_test: isTest, public_counted: publicCounted, thankyou: queueStatus };
  }

  if (event.type === "charge.refunded") {
    const paymentId = obj.payment_intent || obj.id;
    const upd = await db.prepare(
      "UPDATE donations SET status = 'refunded' WHERE provider = 'stripe' AND provider_payment_id = ?"
    ).bind(paymentId).run();
    return { refund_applied: !!(upd.meta && upd.meta.changes > 0), provider_payment_id: paymentId };
  }

  return { ignored: true, type: event.type };
}
