// GET/POST /api/admin/volunteers — admin-only volunteer & board interest.
// GET: newest first, LIMIT 200, optional ?status=. POST: status/admin_notes only.
import { ok, fail, readBody, str, dbOrFail, requireAdmin } from "../_lib.js";
import { ensureVolunteerTable } from "../volunteer.js";

const STATUSES = ["new", "contacted", "matched", "archived", "spam"];

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;
  await ensureVolunteerTable(db);
  const status = new URL(context.request.url).searchParams.get("status") || "";
  const rows = STATUSES.includes(status)
    ? await db.prepare("SELECT * FROM volunteer_interest WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT 200").bind(status).all()
    : await db.prepare("SELECT * FROM volunteer_interest ORDER BY created_at DESC, id DESC LIMIT 200").all();
  return ok({ volunteers: rows.results || [] });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;
  await ensureVolunteerTable(db);
  const body = await readBody(context.request);
  const id = Number(body.id);
  const status = str(body.status, 20);
  if (!Number.isInteger(id) || id < 1) return fail("Missing record id.");
  if (status && !STATUSES.includes(status)) return fail("Unknown status.");
  const notes = body.admin_notes === undefined ? undefined : str(body.admin_notes, 1000);
  if (status) await db.prepare("UPDATE volunteer_interest SET status = ? WHERE id = ?").bind(status, id).run();
  if (notes !== undefined) await db.prepare("UPDATE volunteer_interest SET admin_notes = ? WHERE id = ?").bind(notes || null, id).run();
  return ok({ message: "Updated." });
}
