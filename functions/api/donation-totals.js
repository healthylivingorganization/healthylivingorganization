// GET /api/donation-totals — public per-cause totals (PREVIEW branch).
// Aggregate only, no donor data. Public total per cause =
//   SUM(amount_cents) WHERE status='succeeded' AND is_test=0 AND public_counted=1
// Test seeds ($1 Zeffy + $5 Stripe, General) are excluded; they appear only
// under ?preview=1, clearly labelled, so the preview page can prove the
// ledger is alive without inflating any public number.
// Front page rule: show "$X raised of $Y goal" only when X > 0 verified;
// at $0 keep "Be a founding donor — help us get started."
import { fail, dbOrFail } from "./_lib.js";
import { CAUSES } from "./_cause-ledger.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const preview = new URL(context.request.url).searchParams.get("preview") === "1";

  const pub = await db.prepare(
    `SELECT cause_code, COALESCE(SUM(amount_cents),0) AS total, COUNT(*) AS gifts
       FROM donations
      WHERE status = 'succeeded' AND is_test = 0 AND public_counted = 1
      GROUP BY cause_code`
  ).all();
  const pubBy = Object.fromEntries((pub.results || []).map((r) => [r.cause_code, r]));

  const causes = CAUSES.map((c) => {
    const raised = Number(pubBy[c.code]?.total) || 0;
    return {
      code: c.code, label: c.label, goal_cents: c.goal_cents,
      raised_cents: raised, gifts: Number(pubBy[c.code]?.gifts) || 0,
      display: raised > 0 ? "raised" : "founding",
    };
  });

  const body = { ok: true, causes, as_of: new Date().toISOString() };

  if (preview) {
    const test = await db.prepare(
      `SELECT provider, provider_payment_id, amount_cents, currency, cause_code,
              cause_source, status, is_test, public_counted, created_at
         FROM donations WHERE is_test = 1 ORDER BY id`
    ).all();
    const queue = await db.prepare(
      "SELECT status, COUNT(*) AS n FROM thankyou_queue GROUP BY status"
    ).all();
    body.preview_test_ledger = {
      label: "TEST ONLY — excluded from public totals",
      rows: test.results || [],
      thankyou_queue_by_status: queue.results || [],
    };
  }

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": preview ? "no-store" : "public, max-age=300",
    },
  });
}
