// POST /api/admin/points/adjust — grant or revoke Smile Points.
// Admin only (healthylivingorganization@outlook.com).
// Body (JSON): { supporter_id, delta, reason?, note? }
// delta is a whole number, never 0: positive grants, negative revokes.
// Every adjustment is a points_events row with created_by = the admin
// email. Nothing is ever deleted — a mistaken award is fixed with a
// negative row, so the full history stays auditable. A revoke that
// would take the balance below zero is refused (points never go
// negative); grant first, or revoke a smaller amount.
// ref_id is unique per adjustment (admin:<timestamp>:<random>) so the
// unique index never blocks a legitimate second adjustment, while a
// double-click retry with the same body still lands twice only if sent
// twice — the admin page disables its button while working.
import { ok, fail, readBody, str, dbOrFail, requireAdmin } from "../../_lib.js";
import { getBalance, insertEvent } from "../../points/_points.js";

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireAdmin(context.request, db);
  if (error) return error;

  const body = await readBody(context.request);
  const supporterId = parseInt(body.supporter_id, 10);
  const delta = parseInt(body.delta, 10);
  if (!Number.isInteger(supporterId) || supporterId <= 0) {
    return fail("Please choose a supporter first.", 400);
  }
  if (!Number.isInteger(delta) || delta === 0) {
    return fail("Please enter a whole number of points, not zero. Positive grants, negative revokes.", 400);
  }
  if (Math.abs(delta) > 10000) {
    return fail("Please adjust at most 10,000 points at a time.", 400);
  }
  const note = str(body.note, 200);
  const reason = delta > 0 ? "admin_grant" : "admin_revoke";

  const supporter = await db
    .prepare("SELECT id, name, email FROM supporters WHERE id = ?")
    .bind(supporterId)
    .first();
  if (!supporter) return fail("No supporter found with that id.", 404);

  if (delta < 0) {
    const balance = await getBalance(db, supporterId);
    if (balance + delta < 0) {
      return fail(`That would take ${supporter.name} below zero — they have ${balance} Smile Points.`, 409);
    }
  }

  const refId = `admin:${Date.now()}:${Math.floor(Math.random() * 1000000)}`;
  const result = await insertEvent(db, {
    supporterId,
    delta,
    reason,
    refType: "admin",
    refId,
    note: note || (delta > 0 ? `Admin grant (+${delta} Smile Points)` : `Admin revoke (${delta} Smile Points)`),
    createdBy: user.email,
  });
  if (!result.ok) return fail("Sorry — something went wrong recording the adjustment. Please try again.", 500);

  const balanceAfter = await getBalance(db, supporterId);
  return ok({
    supporter: { id: supporter.id, name: supporter.name, email: supporter.email },
    delta,
    balance: balanceAfter,
    message: `${supporter.name} now has ${balanceAfter} Smile Points.`,
  });
}
