// GET/POST /api/admin/contacts — admin-only press & influencer contacts.
// GET: ?category=&q= search; returns contacts + category counts.
// POST: update reply_status / loyal_circle_stage for one contact only.
// There is deliberately NO bulk-send action here: individual pitches only.
import { ok, fail, readBody, str, dbOrFail, requireAdmin, ensureContactsTables } from "../_lib.js";

const REPLY_STATUSES = ["not contacted","sent","not answered","answered","published","declined","bounced"];
const STAGES = ["prospect","contacted","replied","loyal circle","partner","archived"];

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context); if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db); if (error) return error;
  await ensureContactsTables(db);
  const url = new URL(context.request.url);
  const category = str(url.searchParams.get("category") || "", 80);
  const q = str(url.searchParams.get("q") || "", 120).toLowerCase();
  let rows;
  if (category && q) {
    rows = await db.prepare("SELECT * FROM press_contacts WHERE category=? AND (lower(name_department) LIKE ? OR lower(outlet) LIKE ? OR lower(email) LIKE ? OR lower(territory) LIKE ?) ORDER BY priority, outlet, name_department LIMIT 400")
      .bind(category, "%"+q+"%", "%"+q+"%", "%"+q+"%", "%"+q+"%").all();
  } else if (category) {
    rows = await db.prepare("SELECT * FROM press_contacts WHERE category=? ORDER BY priority, outlet, name_department LIMIT 400").bind(category).all();
  } else if (q) {
    rows = await db.prepare("SELECT * FROM press_contacts WHERE lower(name_department) LIKE ? OR lower(outlet) LIKE ? OR lower(email) LIKE ? OR lower(territory) LIKE ? OR lower(category) LIKE ? ORDER BY priority, outlet, name_department LIMIT 400")
      .bind("%"+q+"%", "%"+q+"%", "%"+q+"%", "%"+q+"%", "%"+q+"%").all();
  } else {
    rows = await db.prepare("SELECT * FROM press_contacts ORDER BY priority, category, outlet, name_department LIMIT 400").all();
  }
  const counts = await db.prepare("SELECT category, COUNT(*) AS n, SUM(CASE WHEN email IS NOT NULL AND email<>'' THEN 1 ELSE 0 END) AS with_email FROM press_contacts GROUP BY category ORDER BY n DESC").all();
  const total = await db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN email IS NOT NULL AND email<>'' THEN 1 ELSE 0 END) AS with_email FROM press_contacts").first();
  return ok({ contacts: rows.results || [], categories: counts.results || [], total: total || { n: 0, with_email: 0 } });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context); if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db); if (error) return error;
  await ensureContactsTables(db);
  const body = await readBody(context.request);
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1) return fail("Missing contact id.");
  const reply = str(body.reply_status, 40), stage = str(body.loyal_circle_stage, 40);
  if (reply && !REPLY_STATUSES.includes(reply)) return fail("Unknown reply status.");
  if (stage && !STAGES.includes(stage)) return fail("Unknown loyal-circle stage.");
  if (reply) await db.prepare("UPDATE press_contacts SET reply_status=?, updated_at=datetime('now') WHERE id=?").bind(reply, id).run();
  if (stage) await db.prepare("UPDATE press_contacts SET loyal_circle_stage=?, updated_at=datetime('now') WHERE id=?").bind(stage, id).run();
  return ok({ message: "Contact updated." });
}
