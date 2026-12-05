// GET /api/finance/summary?from=&to= — totals in/out/balance plus
// per-category totals for the signed-in user over the given date range.
// Defaults to the current month. Numbers only — no advice of any kind.
import { ok, fail, dbOrFail } from "../_lib.js";
import { requireFinanceUser, isValidDate, txnFilters } from "./_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const url = new URL(context.request.url);
  let from = url.searchParams.get("from") || "";
  let to = url.searchParams.get("to") || "";
  if (!isValidDate(from) || !isValidDate(to)) {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const lastDay = new Date(Date.UTC(y, now.getUTCMonth() + 1, 0)).getUTCDate();
    from = `${y}-${m}-01`;
    to = `${y}-${m}-${String(lastDay).padStart(2, "0")}`;
  }
  const { where, binds } = txnFilters(
    new URL(`https://x/?from=${from}&to=${to}`),
    user.id
  );
  const totals = await db
    .prepare(
      "SELECT kind, COALESCE(SUM(amount_cents), 0) AS total " +
        "FROM finance_transactions t WHERE " + where + " GROUP BY kind"
    )
    .bind(...binds)
    .all();
  let incomeCents = 0;
  let expenseCents = 0;
  for (const r of totals.results || []) {
    if (r.kind === "income") incomeCents = r.total;
    if (r.kind === "expense") expenseCents = r.total;
  }
  const byCategory = await db
    .prepare(
      "SELECT t.category_id, c.name AS category_name, t.kind, " +
        "COALESCE(SUM(t.amount_cents), 0) AS total, COUNT(*) AS count " +
        "FROM finance_transactions t LEFT JOIN finance_categories c ON c.id = t.category_id " +
        "WHERE " + where + " GROUP BY t.category_id, t.kind ORDER BY total DESC"
    )
    .bind(...binds)
    .all();
  return ok({
    from,
    to,
    income_cents: incomeCents,
    expense_cents: expenseCents,
    balance_cents: incomeCents - expenseCents,
    by_category: (byCategory.results || []).map((r) => ({
      category_id: r.category_id,
      category_name: r.category_name || "Uncategorized",
      kind: r.kind,
      total_cents: r.total,
      count: r.count,
    })),
  });
}
