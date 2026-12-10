// /api/points/verify — check and use a Smile Points redemption code.
// No sign-in is needed: a venue or workshop organizer is not an HLO
// member, and a code is 20 random characters (about 2^100 possibilities),
// so it cannot be guessed or enumerated. Checking a code reveals only
// the perk name and whether it is valid, already used, or unknown —
// never the supporter's name, email, or balance.
//
// GET  /api/points/verify?code=XXXX  — look a code up (does not use it).
// POST /api/points/verify  { code, by } — mark a code used, exactly once.
//   `by` is an optional free-text name ("workshop desk", "Ana") so HLO
//   can see who marked it used. The UPDATE only touches rows still
//   'issued', so two venues marking the same code at the same moment
//   can only ever succeed once.
// A code is single-use: once used it stays used, and the venue is told
// so plainly. Codes are NOT money and do not change the points rules;
// they only prove a perk was redeemed.
import { ok, fail, json, readBody, str, dbOrFail, rateLimited } from "../_lib.js";
import { PERKS, findRedemption, markRedemptionUsed, normalizeRedemptionCode } from "./_points.js";

function tableMissing() {
  return fail(
    "Redemption codes are not switched on yet — the venue-code table has not been added. " +
      "Please ask HLO, or arrange the perk by email.",
    503
  );
}

function describe(row) {
  const perk = PERKS[row.perk];
  return {
    code: row.code,
    perk: row.perk,
    perk_name: perk ? perk.name : row.perk,
    points_spent: row.points_spent,
    status: row.status,
    valid: row.status === "issued",
    issued_at: row.issued_at,
    redeemed_at: row.redeemed_at,
    redeemed_by: row.redeemed_by,
  };
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const url = new URL(context.request.url);
  const code = normalizeRedemptionCode(url.searchParams.get("code") || url.searchParams.get("c") || "");
  if (!code) return fail("Please enter a code.", 400);

  const row = await findRedemption(db, code);
  if (row && row.missingTable) return tableMissing();
  if (!row) {
    return json({ ok: true, found: false, valid: false, status: "unknown", code }, 200);
  }
  return ok({ found: true, ...describe(row) });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  if (rateLimited(context.request, "points-verify")) {
    return fail("Too many tries — please wait a minute and try again.", 429);
  }

  const body = await readBody(context.request);
  const code = normalizeRedemptionCode(body.code || "");
  if (!code) return fail("Please enter a code.", 400);
  const by = str(body.by, 100);

  const used = await markRedemptionUsed(db, code, by).catch((e) => {
    if (String((e && e.message) || e).includes("no such table")) return "missing-table";
    throw e;
  });
  if (used === "missing-table") return tableMissing();
  if (used) {
    const row = await findRedemption(db, code);
    return ok({ used: true, ...(row ? describe(row) : { code, status: "used", valid: false }) });
  }

  const row = await findRedemption(db, code);
  if (row && row.missingTable) return tableMissing();
  if (!row) {
    return json({ ok: false, error: "That code is not known — check the letters and try again.", status: "unknown", code }, 404);
  }
  return json(
    {
      ok: false,
      error: "That code was already used, so it cannot be used again.",
      status: "used",
      code,
      redeemed_at: row.redeemed_at,
      redeemed_by: row.redeemed_by,
    },
    409
  );
}
