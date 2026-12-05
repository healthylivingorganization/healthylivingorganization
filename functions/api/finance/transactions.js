// Finance Tracker transactions.
// GET /api/finance/transactions?from=&to=&category_id=&kind= — list the
// signed-in user's transactions, newest first, limit 500.
// POST /api/finance/transactions — create one (numbers only; photos never
// leave the device — photo_id is only the local IndexedDB key).
// PUT /api/finance/transactions?id= — update your own row only.
// DELETE /api/finance/transactions?id= — delete your own row only.
import { ok, fail, json, dbOrFail, readBody, rateLimited, str } from "../_lib.js";
import {
  requireFinanceUser,
  isValidKind,
  isValidDate,
  parseAmountCents,
  parseCurrency,
  transactionRow,
  txnFilters,
} from "./_lib.js";

const SELECT =
  "SELECT t.id, t.category_id, c.name AS category_name, t.kind, t.amount_cents, " +
  "t.currency, t.txn_date, t.vendor, t.note, t.photo_id, t.created_at " +
  "FROM finance_transactions t LEFT JOIN finance_categories c ON c.id = t.category_id ";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const url = new URL(context.request.url);
  const { where, binds } = txnFilters(url, user.id);
  const { results } = await db
    .prepare(SELECT + "WHERE " + where + " ORDER BY t.txn_date DESC, t.id DESC LIMIT 500")
    .bind(...binds)
    .all();
  return ok({ transactions: (results || []).map(transactionRow) });
}

function validateTxn(body, userId, db) {
  return (async () => {
    const kind = str(body.kind, 10);
    if (!isValidKind(kind)) return { error: fail("Kind must be income or expense.", 400) };
    const amountCents = parseAmountCents(body.amount_cents);
    if (amountCents === null) {
      return { error: fail("Amount must be a positive whole number of cents.", 400) };
    }
    const txnDate = str(body.txn_date, 10);
    if (!isValidDate(txnDate)) {
      return { error: fail("Date must be a real date in YYYY-MM-DD format.", 400) };
    }
    const currency = parseCurrency(body.currency);
    const vendor = str(body.vendor, 120);
    const note = str(body.note, 500);
    const photoId = str(body.photo_id, 80);
    let categoryId = null;
    if (body.category_id !== undefined && body.category_id !== null && body.category_id !== "") {
      categoryId = Number(body.category_id);
      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return { error: fail("Category id is not valid.", 400) };
      }
      const cat = await db
        .prepare("SELECT id, kind FROM finance_categories WHERE id = ? AND user_id = ?")
        .bind(categoryId, userId)
        .first();
      if (!cat) return { error: fail("That category does not belong to you.", 400) };
      if (cat.kind !== kind) {
        return { error: fail("That category is for " + cat.kind + ", not " + kind + ".", 400) };
      }
    }
    return {
      values: { kind, amountCents, txnDate, currency, vendor, note, photoId, categoryId },
    };
  })();
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  if (rateLimited(context.request, "finance-transactions")) {
    return fail("Too many requests — please wait a moment and try again.", 429);
  }
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const body = await readBody(context.request);
  const { values, error: vErr } = await validateTxn(body, user.id, db);
  if (vErr) return vErr;
  const inserted = await db
    .prepare(
      "INSERT INTO finance_transactions " +
        "(user_id, category_id, kind, amount_cents, currency, txn_date, vendor, note, photo_id) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(
      user.id,
      values.categoryId,
      values.kind,
      values.amountCents,
      values.currency,
      values.txnDate,
      values.vendor || null,
      values.note || null,
      values.photoId || null
    )
    .run();
  const row = await db
    .prepare(SELECT + "WHERE t.id = ?")
    .bind(inserted.meta.last_row_id)
    .first();
  return json({ ok: true, transaction: transactionRow(row) }, 201);
}

async function ownRow(context, db, user) {
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: fail("Missing transaction id.", 400) };
  const row = await db
    .prepare("SELECT id FROM finance_transactions WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first();
  if (!row) return { error: fail("Transaction not found.", 404) };
  return { id };
}

export async function onRequestPut(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  if (rateLimited(context.request, "finance-transactions")) {
    return fail("Too many requests — please wait a moment and try again.", 429);
  }
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const { id, error: oErr } = await ownRow(context, db, user);
  if (oErr) return oErr;
  const body = await readBody(context.request);
  const { values, error: vErr } = await validateTxn(body, user.id, db);
  if (vErr) return vErr;
  await db
    .prepare(
      "UPDATE finance_transactions SET category_id = ?, kind = ?, amount_cents = ?, " +
        "currency = ?, txn_date = ?, vendor = ?, note = ?, photo_id = ? " +
        "WHERE id = ? AND user_id = ?"
    )
    .bind(
      values.categoryId,
      values.kind,
      values.amountCents,
      values.currency,
      values.txnDate,
      values.vendor || null,
      values.note || null,
      values.photoId || null,
      id,
      user.id
    )
    .run();
  const row = await db.prepare(SELECT + "WHERE t.id = ?").bind(id).first();
  return ok({ transaction: transactionRow(row) });
}

export async function onRequestDelete(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const { id, error: oErr } = await ownRow(context, db, user);
  if (oErr) return oErr;
  await db
    .prepare("DELETE FROM finance_transactions WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .run();
  return ok({ deleted: id });
}
