// GET /api/finance/export?format=csv|json — download ALL of the signed-in
// user's Finance Tracker data: every transaction plus every category.
// CSV has a header row. No other user's data is ever included.
import { fail, dbOrFail, API_SECURITY_HEADERS } from "../_lib.js";
import { requireFinanceUser, categoryRow, transactionRow, txnFilters } from "./_lib.js";

const SELECT =
  "SELECT t.id, t.category_id, c.name AS category_name, t.kind, t.amount_cents, " +
  "t.currency, t.txn_date, t.vendor, t.note, t.photo_id, t.created_at " +
  "FROM finance_transactions t LEFT JOIN finance_categories c ON c.id = t.category_id ";

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const url = new URL(context.request.url);
  const format = (url.searchParams.get("format") || "csv").toLowerCase();
  if (format !== "csv" && format !== "json") {
    return fail("Format must be csv or json.", 400);
  }
  const { results: cats } = await db
    .prepare(
      "SELECT id, name, kind, color FROM finance_categories WHERE user_id = ? ORDER BY kind, name"
    )
    .bind(user.id)
    .all();
  const { where, binds } = txnFilters(new URL("https://x/"), user.id);
  const { results: txns } = await db
    .prepare(SELECT + "WHERE " + where + " ORDER BY t.txn_date DESC, t.id DESC")
    .bind(...binds)
    .all();
  const categories = (cats || []).map(categoryRow);
  const transactions = (txns || []).map(transactionRow);

  if (format === "json") {
    return new Response(JSON.stringify({ exported_at: new Date().toISOString(), categories, transactions }, null, 2), {
      headers: {
        ...API_SECURITY_HEADERS,
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="hlo-finance-export.json"',
      },
    });
  }

  const header = [
    "id", "txn_date", "kind", "category", "amount_cents", "amount",
    "currency", "vendor", "note", "photo_id", "created_at",
  ];
  const lines = [header.join(",")];
  for (const t of transactions) {
    lines.push(
      [
        t.id,
        t.txn_date,
        t.kind,
        t.category_name,
        t.amount_cents,
        (t.amount_cents / 100).toFixed(2),
        t.currency,
        t.vendor,
        t.note,
        t.photo_id,
        t.created_at,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      ...API_SECURITY_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="hlo-finance-export.csv"',
    },
  });
}
