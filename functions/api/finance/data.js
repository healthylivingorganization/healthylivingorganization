// DELETE /api/finance/data — delete ALL of the signed-in user's Finance
// Tracker rows (transactions + categories). The account itself is untouched.
// The browser also clears the device's local receipt photos (IndexedDB).
import { ok, fail, dbOrFail, rateLimited } from "../_lib.js";
import { requireFinanceUser } from "./_lib.js";

export async function onRequestDelete(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  if (rateLimited(context.request, "finance-data-delete")) {
    return fail("Too many requests — please wait a moment and try again.", 429);
  }
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const txn = await db
    .prepare("DELETE FROM finance_transactions WHERE user_id = ?")
    .bind(user.id)
    .run();
  const cat = await db
    .prepare("DELETE FROM finance_categories WHERE user_id = ?")
    .bind(user.id)
    .run();
  return ok({
    deleted_transactions: txn.meta.changes || 0,
    deleted_categories: cat.meta.changes || 0,
  });
}
