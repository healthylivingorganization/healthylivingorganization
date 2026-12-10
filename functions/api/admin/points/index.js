// GET /api/admin/points?supporter_id= — one supporter's Smile Points
// balance + full event history. Admin only (healthylivingorganization@
// outlook.com, same check as the other /api/admin/* endpoints).
// supporter_id may also be given as ?email= for convenience.
import { ok, fail, dbOrFail, requireAdmin, str, isEmail } from "../../_lib.js";
import { getBalance, getEvents, computeBadges, describeEvent } from "../../points/_points.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const url = new URL(context.request.url);
  const supporterId = parseInt(url.searchParams.get("supporter_id") || "", 10);
  const email = str(url.searchParams.get("email") || "", 254).toLowerCase();

  let supporter = null;
  if (Number.isInteger(supporterId) && supporterId > 0) {
    supporter = await db
      .prepare("SELECT id, name, email, created_at FROM supporters WHERE id = ?")
      .bind(supporterId)
      .first();
  } else if (email && isEmail(email)) {
    supporter = await db
      .prepare("SELECT id, name, email, created_at FROM supporters WHERE email = ?")
      .bind(email)
      .first();
  }
  if (!supporter) return fail("No supporter found with that id or email.", 404);

  const balance = await getBalance(db, supporter.id);
  const events = await getEvents(db, supporter.id, 50);
  return ok({
    supporter: { id: supporter.id, name: supporter.name, email: supporter.email, created_at: supporter.created_at },
    balance,
    badges: computeBadges(balance),
    events: events.map((e) => ({
      id: e.id,
      delta: e.delta,
      reason: e.reason,
      ref_type: e.ref_type,
      ref_id: e.ref_id,
      note: describeEvent(e),
      created_by: e.created_by,
      created_at: e.created_at,
    })),
  });
}
