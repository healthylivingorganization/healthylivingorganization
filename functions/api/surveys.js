// GET /api/surveys — list active surveys with their questions (public).
// Only surveys with status 'active' are listed. Questions come back with
// id, position, question, type, and options (a parsed JSON array, [] for
// text questions). No auth needed; responses are never included here.
import { ok, dbOrFail } from "./_lib.js";

function safeOptions(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const surveys = await db
    .prepare(
      "SELECT id, slug, title, description, status, created_at " +
        "FROM surveys WHERE status = 'active' ORDER BY created_at ASC, id ASC"
    )
    .all();
  const list = surveys.results || [];
  for (const survey of list) {
    const qs = await db
      .prepare(
        "SELECT id, position, question, type, options " +
          "FROM survey_questions WHERE survey_id = ? ORDER BY position ASC, id ASC"
      )
      .bind(survey.id)
      .all();
    survey.questions = (qs.results || []).map((q) => ({
      id: q.id,
      position: q.position,
      question: q.question,
      type: q.type,
      options: safeOptions(q.options),
    }));
  }
  return ok({ surveys: list });
}
