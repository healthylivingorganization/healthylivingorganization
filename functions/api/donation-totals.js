// GET /api/donation-totals — public per-cause totals.
// Aggregate only, no donor data.
// Ordinary public total per cause =
//   SUM(amount_cents) WHERE status='succeeded' AND is_test=0 AND public_counted=1
// Explicitly public test gifts are returned separately as test_raised_cents
// (is_test=1 AND public_counted=1) so Nikita can see the ledger working alive
// without presenting a test gift as ordinary fundraising.
import { dbOrFail } from "./_lib.js";
import { CAUSES } from "./_cause-ledger.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const rows = await db.prepare(
    `SELECT cause_code, is_test,
            COALESCE(SUM(amount_cents),0) AS total, COUNT(*) AS gifts
       FROM donations
      WHERE status = 'succeeded' AND public_counted = 1
      GROUP BY cause_code, is_test`
  ).all();

  const byCause = {};
  for (const r of rows.results || []) {
    byCause[r.cause_code] ||= { raised: 0, gifts: 0, testRaised: 0, testGifts: 0 };
    if (Number(r.is_test) === 1) {
      byCause[r.cause_code].testRaised = Number(r.total) || 0;
      byCause[r.cause_code].testGifts = Number(r.gifts) || 0;
    } else {
      byCause[r.cause_code].raised = Number(r.total) || 0;
      byCause[r.cause_code].gifts = Number(r.gifts) || 0;
    }
  }

  const causes = CAUSES.map((c) => {
    const v = byCause[c.code] || { raised: 0, gifts: 0, testRaised: 0, testGifts: 0 };
    return {
      code: c.code, label: c.label, goal_cents: c.goal_cents,
      raised_cents: v.raised, gifts: v.gifts,
      test_raised_cents: v.testRaised, test_gifts: v.testGifts,
      display: v.raised > 0 ? "raised" : (v.testRaised > 0 ? "test" : "founding"),
    };
  });

  return new Response(JSON.stringify({ ok: true, causes, as_of: new Date().toISOString() }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=60",
    },
  });
}
