// GET /api/donation-totals — public per-cause totals.
// Aggregate only, no donor data. Public total per cause =
//   SUM(amount_cents) WHERE status='succeeded' AND is_test=0 AND public_counted=1
// Test seeds are excluded and never exposed by this endpoint.
// Front page rule: show "$X raised of $Y goal" only when X > 0 verified;
// at $0 keep "Be a founding donor — help us get started."
import { dbOrFail } from "./_lib.js";
import { CAUSES } from "./_cause-ledger.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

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

  return new Response(JSON.stringify({ ok: true, causes, as_of: new Date().toISOString() }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
