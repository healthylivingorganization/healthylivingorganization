// GET/POST /api/admin/communications — admin-only dated notes log.
// GET ?entity_type=&entity_id= (or ?email=) returns timeline newest first.
// POST appends one dated entry. Append-only: no edit/delete endpoint.
import { ok, fail, readBody, str, dbOrFail, requireAdmin, ensureContactsTables } from "../_lib.js";

const ENTITY_TYPES = ["supporter","contact_message","volunteer_interest","press_contact","lead","registered_person"];
const ACTION_TYPES = ["note","email_sent","email_received","follow_up","status_change","publication","call","dm","registration"];
const OUTCOMES = ["","awaiting_reply","answered","not_answered","published","declined","bounced","done"];

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context); if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db); if (error) return error;
  await ensureContactsTables(db);
  const url = new URL(context.request.url);
  const type = str(url.searchParams.get("entity_type") || "", 40);
  const id = str(url.searchParams.get("entity_id") || "", 120);
  const email = str(url.searchParams.get("email") || "", 254).toLowerCase();
  let rows;
  if (type && id && email) {
    rows = await db.prepare("SELECT * FROM admin_communications WHERE (entity_type=? AND entity_id=?) OR entity_email_snapshot=? ORDER BY event_at DESC, id DESC LIMIT 200").bind(type, id, email).all();
  } else if (type && id) {
    rows = await db.prepare("SELECT * FROM admin_communications WHERE entity_type=? AND entity_id=? ORDER BY event_at DESC, id DESC LIMIT 200").bind(type, id).all();
  } else if (email) {
    rows = await db.prepare("SELECT * FROM admin_communications WHERE entity_email_snapshot=? ORDER BY event_at DESC, id DESC LIMIT 200").bind(email).all();
  } else return fail("Missing entity or email.");
  return ok({ communications: rows.results || [] });
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context); if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error, user } = await requireAdmin(context.request, db); if (error) return error;
  await ensureContactsTables(db);
  const body = await readBody(context.request);
  const type = str(body.entity_type, 40), id = str(body.entity_id, 120);
  const action = str(body.action_type || "note", 40), outcome = str(body.outcome, 40);
  const note = str(body.note, 2000), subject = str(body.subject, 300);
  if (!ENTITY_TYPES.includes(type) || !id) return fail("Missing or unknown entity.");
  if (!ACTION_TYPES.includes(action)) return fail("Unknown action type.");
  if (!OUTCOMES.includes(outcome)) return fail("Unknown outcome.");
  if (!note && !subject) return fail("Please write a note.");
  const email = str(body.email, 254).toLowerCase() || null;
  const eventAt = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/.test(str(body.event_at, 30)) ? str(body.event_at, 30) : null;
  const follow = /^\d{4}-\d{2}-\d{2}$/.test(str(body.follow_up_date, 20)) ? str(body.follow_up_date, 20) : null;
  const res = await db.prepare(
    "INSERT INTO admin_communications (entity_type,entity_id,entity_email_snapshot,action_type,subject,note,outcome,next_step,follow_up_date,event_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,COALESCE(?,datetime('now')),?)"
  ).bind(type, id, email, action, subject || null, note || null, outcome || null, str(body.next_step, 500) || null, follow, eventAt, user.email).run();
  return ok({ message: "Note added to dated history.", id: res?.meta?.last_row_id || null });
}
