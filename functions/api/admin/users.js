// GET /api/admin/users — list supporters for the moderation page.
// Returns id, name, email, created_at only. Password hashes are NEVER
// returned. Admin only.
import { ok, dbOrFail, requireAdmin } from "../_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const users = await db
    .prepare("SELECT id, name, email, created_at FROM supporters ORDER BY created_at DESC")
    .all();
  return ok({ users: users.results || [] });
}
