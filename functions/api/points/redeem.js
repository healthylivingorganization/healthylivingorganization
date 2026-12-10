// POST /api/points/redeem — spend Smile Points on a site-only perk.
// Header: Authorization: Bearer <token>
// Body (JSON): { perk: "early-access" | "fundraiser-shout-out" | "workshop-priority" }
// The server checks the balance FIRST; insufficient balance returns an
// error and the balance never goes negative. Redeeming writes a negative
// points_events row (reason 'redeem', ref_id = the perk).
// Fulfilment is MANUAL / admin-approved for now: the redemption is
// recorded and HLO follows up by email. The response says so plainly —
// no automation is invented. Redeemed points are not refunded except by
// an admin reversal row (see /api/admin/points/adjust).
import { ok, fail, readBody, str, dbOrFail, getSessionUser } from "../_lib.js";
import { PERKS, getBalance, insertEvent } from "./_points.js";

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
    return fail(`You need ${perk.cost} Smile Points for ${perk.name} — you have ${balance}.`, 409);
  }

  const result = await insertEvent(db, {
    supporterId: user.id,
    delta: -perk.cost,
    reason: "redeem",
    refType: "perk",
    // One redemption per perk per day: ref_id carries the date, so the
    // unique index blocks an accidental double-click, while a later day
    // can redeem the same perk again.
    refId: `${perkKey}:${new Date().toISOString().slice(0, 10)}`,
    note: `You used ${perk.cost} Smile Points — ${perk.name}`,
    createdBy: "system",
  });
  if (result.duplicate) {
    return fail(`You already redeemed ${perk.name} today.`, 409);
  }
  if (!result.ok) return fail("Sorry — something went wrong. Your points were not spent; please try again.", 500);

  return ok({
    perk: perkKey,
    spent: perk.cost,
    balance: await getBalance(db, user.id),
    message:
      `Done — ${perk.cost} Smile Points used for ${perk.name}. ` +
      "This is recorded and HLO will follow up with you by email to arrange it. " +
      "Redemption is manual for now; nothing happens automatically yet.",
  });
}
