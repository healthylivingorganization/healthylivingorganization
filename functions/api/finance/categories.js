// GET /api/finance/categories — list the signed-in user's categories.
// POST /api/finance/categories — create one, or { seed: true } to create the
// default set (only when the user has none yet).
// DELETE /api/finance/categories?id= — delete one, only when no transaction
// uses it.
import { ok, fail, json, dbOrFail, readBody, rateLimited, str } from "../_lib.js";
import {
  requireFinanceUser,
  isValidKind,
  PALETTE,
  SEED_CATEGORIES,
  SEED_CATEGORIES_ES,
  categoryRow,
} from "./_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const { results } = await db
    .prepare(
      "SELECT id, name, kind, color FROM finance_categories WHERE user_id = ? ORDER BY kind, name"
    )
    .bind(user.id)
    .all();
  return ok({ categories: (results || []).map(categoryRow) });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  if (rateLimited(context.request, "finance-categories")) {
    return fail("Too many requests — please wait a moment and try again.", 429);
  }
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const body = await readBody(context.request);

  // First-run seed: create the default set, only when the user has none.
  if (body.seed === true || body.seed === "true") {
    const existing = await db
      .prepare("SELECT COUNT(*) AS n FROM finance_categories WHERE user_id = ?")
      .bind(user.id)
      .first();
    if (existing && existing.n > 0) {
      return fail("You already have categories — the defaults are only for first setup.", 400);
    }
    // Spanish UI seeds Spanish categories ("Cuentas Claras para Mamás").
    var seed = str(body.lang, 2) === "es" ? SEED_CATEGORIES_ES : SEED_CATEGORIES;
    for (let i = 0; i < seed.length; i++) {
      const c = seed[i];
      await db
        .prepare(
          "INSERT INTO finance_categories (user_id, name, kind, color) VALUES (?, ?, ?, ?)"
        )
        .bind(user.id, c.name, c.kind, PALETTE[i % PALETTE.length])
        .run();
    }
    const { results } = await db
      .prepare(
        "SELECT id, name, kind, color FROM finance_categories WHERE user_id = ? ORDER BY kind, name"
      )
      .bind(user.id)
      .all();
    return ok({ categories: (results || []).map(categoryRow), seeded: true });
  }

  const name = str(body.name, 80);
  const kind = str(body.kind, 10);
  const color = str(body.color, 20);
  if (!name) return fail("Please give the category a name.", 400);
  if (!isValidKind(kind)) return fail("Category kind must be income or expense.", 400);
  const dupe = await db
    .prepare(
      "SELECT id FROM finance_categories WHERE user_id = ? AND name = ? AND kind = ?"
    )
    .bind(user.id, name, kind)
    .first();
  if (dupe) return fail("You already have a category with that name.", 400);
  const inserted = await db
    .prepare(
      "INSERT INTO finance_categories (user_id, name, kind, color) VALUES (?, ?, ?, ?)"
    )
    .bind(user.id, name, kind, color || PALETTE[0])
    .run();
  const row = await db
    .prepare("SELECT id, name, kind, color FROM finance_categories WHERE id = ?")
    .bind(inserted.meta.last_row_id)
    .first();
  return json({ ok: true, category: categoryRow(row) }, 201);
}

export async function onRequestDelete(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { user, error } = await requireFinanceUser(context.request, db);
  if (error) return error;
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail("Missing category id.", 400);
  const row = await db
    .prepare("SELECT id FROM finance_categories WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first();
  if (!row) return fail("Category not found.", 404);
  const used = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM finance_transactions WHERE category_id = ? AND user_id = ?"
    )
    .bind(id, user.id)
    .first();
  if (used && used.n > 0) {
    return fail(
      "This category is used by one or more transactions. Move or delete those first.",
      400
    );
  }
  await db.prepare("DELETE FROM finance_categories WHERE id = ? AND user_id = ?").bind(id, user.id).run();
  return ok({ deleted: id });
}
