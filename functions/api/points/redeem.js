// POST /api/points/redeem — spend Smile Points on a site-only perk.
// Header: Authorization: Bearer <token>
// Body (JSON): { perk: "early-access" | "fundraiser-shout-out" | "workshop-priority" }
// The server checks the balance FIRST; insufficient balance returns a
// 409 with the real numbers (balance, cost, shortBy) and the balance
// never goes negative. Redeeming writes a negative points_events row
// (reason 'redeem', ref_id = the perk) and a single-use redemption code
// in points_redemptions, so the supporter can prove the perk at a venue
// with a QR code. If the points_redemptions table does not exist yet
// (its migration is applied separately), the spend still succeeds and
// the response says code_pending: true — the perk itself is still
// recorded and HLO follows up by email, exactly as before.
// Fulfilment is MANUAL / admin-approved for now: the redemption is
// recorded and HLO follows up by email. The response says so plainly —
// no automation is invented. Redeemed points are not refunded except by
// an admin reversal row (see /api/admin/points/adjust).
import { ok, fail, json, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { PERKS, getBalance, insertEvent, insertRedemption } from "./_points.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const user = await getSessionUser(context.request, db);
  if (!user) return fail("Please sign in to use your Smile Points.", 401);

  const body = await readBody(context.request);
  const perkKey = str(body.perk, 50);
  const perk = PERKS[perkKey];
  if (!perk) return fail("That perk does not exist.", 400);

  const balance = await getBalance(db, user.id);
  if (balance < perk.cost) {
    // Structured numbers, so the page can show a small popup with the
    // real figures instead of a bare error line.
    return json(
      {
        ok: false,
        error: `You need ${perk.cost} Smile Points for ${perk.name} — you have ${balance}.`,
        perk: perkKey,
        cost: perk.cost,
        balance,
        shortBy: perk.cost - balance,
      },
      409
    );
  }

  const eventRef = `${perkKey}:${new Date().toISOString().slice(0, 10)}`;
  const result = await insertEvent(db, {
    supporterId: user.id,
    delta: -perk.cost,
    reason: "redeem",
    refType: "perk",
    // One redemption per perk per day: ref_id carries the date, so the
    // unique index blocks an accidental double-click, while a later day
    // can redeem the same perk again.
    refId: eventRef,
    note: `You used ${perk.cost} Smile Points — ${perk.name}`,
    createdBy: "system",
  });
  if (result.duplicate) {
    return fail(`You already redeemed ${perk.name} today.`, 409);
  }
  if (!result.ok) return fail("Sorry — something went wrong. Your points were not spent; please try again.", 500);

  const newBalance = await getBalance(db, user.id);

  // Single-use venue code for this redemption. If the table is missing
  // the spend still stands; the code simply is not available yet.
  const redemption = await insertRedemption(db, {
    supporterId: user.id,
    perk: perkKey,
    pointsSpent: perk.cost,
    eventRef,
  });
  let code = null;
  let verifyUrl = null;
  if (redemption.ok) {
    code = redemption.code;
    const origin = new URL(context.request.url).origin;
    verifyUrl = `${origin}/verify?c=${code}`;
  }

  return ok({
    perk: perkKey,
    spent: perk.cost,
    balance: newBalance,
    benefit: perk.benefit,
    code,
    verify_url: verifyUrl,
    code_pending: !redemption.ok,
    message:
      `Done — ${perk.cost} Smile Points used for ${perk.name}. ` +
      "This is recorded and HLO will follow up with you by email to arrange it. " +
      "Redemption is manual for now; nothing happens automatically yet.",
  });
}
