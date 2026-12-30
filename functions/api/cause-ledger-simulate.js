// POST /api/cause-ledger-simulate — PREVIEW dry-run, writes NOTHING.
// Lets Nikita click-test cause resolution (link vs custom dropdown,
// conflict flag), the would-be ledger row, and the held thank-you queue
// row + exact wording, without a Stripe secret, a real payment, or any
// email being sent. Body (all optional):
//   { client_reference_id, custom_value, amount_cents, livemode }
import { ok, readBody, rateLimited } from "./_lib.js";
import {
  resolveCause, thankYouBody, THANKYOU_SUBJECT,
  TEMPLATE_APPROVED, TEMPLATE_VERSION,
} from "./_cause-ledger.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "cause-ledger-simulate")) {
    return ok({ simulated: false, error: "Too many attempts — wait a minute." });
  }
  const body = await readBody(context.request);
  const amountCents = Number.isInteger(body.amount_cents) ? body.amount_cents : 500;
  const livemode = body.livemode === true;
  const session = {
    client_reference_id: typeof body.client_reference_id === "string"
      ? body.client_reference_id : "cause_mobile-sauna",
    custom_fields: body.custom_value
      ? [{ key: "cause", type: "dropdown", dropdown: { value: String(body.custom_value) } }]
      : [],
    amount_total: amountCents, currency: "usd", payment_status: "paid",
  };
  const resolved = resolveCause(session);
  const isTest = livemode ? 0 : 1;
  return ok({
    simulated: true,
    writes_nothing: true,
    sends_nothing: true,
    input: session,
    resolution: resolved,
    would_insert_donation: {
      provider: "stripe", amount_cents: amountCents, currency: "USD",
      cause_code: resolved.cause_code, cause_source: resolved.cause_source,
      cause_conflict: resolved.cause_conflict, status: "succeeded",
      is_test: isTest,
      public_counted: !isTest && !resolved.cause_conflict ? 1 : 0,
    },
    would_queue_thankyou: {
      status: TEMPLATE_APPROVED ? "queued" : "held_approval",
      template_version: TEMPLATE_VERSION,
      subject: THANKYOU_SUBJECT,
      body: thankYouBody({
        amountCents, causeCode: resolved.cause_code,
        dateText: new Date().toISOString().slice(0, 10),
      }),
    },
    wording_gate: TEMPLATE_APPROVED
      ? "approved"
      : "AWAITING NIKITA APPROVAL — exact wording above must be approved before anything sends or goes live",
  });
}
