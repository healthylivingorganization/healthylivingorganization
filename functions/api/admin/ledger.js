// GET /api/admin/ledger — list ledger entries (newest first) with totals.
// POST /api/admin/ledger — add one ledger entry.
//   Body: { type: "donation" | "expense", amount_cents, currency?,
//           category?, project?, note? }
//   amount_cents must be a positive integer; project must be one of the
//   six project slugs or "general". Admin only (signed-in user whose email
//   is the org contact address).
// Amounts are stored in CENTS (integers) — never floats. The ledger starts
// empty; no seed data exists and none is invented.
import { ok, fail, readBody, str, rateLimited, dbOrFail, requireAdmin } from "../_lib.js";

const PROJECTS = [
  "general",
  "mobile-sauna",
  "health-teachings",
  "law-clinic",
  "scholarships",
  "rural-housing",
  "hud-housing",
];

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const entries = await db
    .prepare(
      "SELECT id, type, amount_cents, currency, category, project, note, created_by, created_at " +
        "FROM ledger ORDER BY created_at DESC, id DESC"
    )
    .all();
  const totals = await db
    .prepare("SELECT type, COALESCE(SUM(amount_cents), 0) AS total FROM ledger GROUP BY type")
    .all();
  let donations = 0;
  let expenses = 0;
  for (const row of totals.results || []) {
    if (row.type === "donation") donations = row.total;
    if (row.type === "expense") expenses = row.total;
  }
  return ok({
    entries: entries.results || [],
    totals: {
      donations_cents: donations,
      expenses_cents: expenses,
      balance_cents: donations - expenses,
    },
  });
}

export async function onRequestPost(context) {
  if (rateLimited(context.request, "admin")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireAdmin(context.request, db);
  if (error) return error;

  const body = await readBody(context.request);
  const type = str(body.type, 20);
  if (type !== "donation" && type !== "expense") {
    return fail("Type must be donation or expense.");
  }
  const amountCents = Number(body.amount_cents);
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 100000000) {
    return fail("Amount must be a positive whole number of cents.");
  }
  const project = str(body.project, 40) || "general";
  if (!PROJECTS.includes(project)) {
    return fail("Project must be one of the six projects or general.");
  }
  const currency = (str(body.currency, 10) || "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return fail("Currency must be a 3-letter code.");
  }
  const category = str(body.category, 100) || null;
  const note = str(body.note, 1000) || null;

  const result = await db
    .prepare(
      "INSERT INTO ledger (type, amount_cents, currency, category, project, note, created_by) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(type, amountCents, currency, category, project, note, user.email)
    .run();
  return ok({
    message: "Entry added to the ledger.",
    id: result.meta ? result.meta.last_row_id : null,
  });
}
