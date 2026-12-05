// GET /api/admin/surveys/:id/results — aggregated results for one survey.
// Admin only. Choice questions come back as option -> count (plus how many
// responses answered that question); text questions come back as a list of
// the answers verbatim, admin-only. Counts only — no emails are stored in
// survey responses, and no names are ever returned.
import { ok, fail, dbOrFail, requireAdmin } from "../../../_lib.js";

function safeOptions(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeAnswers(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const surveyId = Number(context.params.id);
  if (!Number.isInteger(surveyId) || surveyId <= 0) {
    return fail("Survey not found.", 404);
  }
  const survey = await db
    .prepare("SELECT id, slug, title, description, status, created_at FROM surveys WHERE id = ?")
    .bind(surveyId)
    .first();
  if (!survey) return fail("Survey not found.", 404);

  const qs = await db
    .prepare(
      "SELECT id, position, question, type, options " +
        "FROM survey_questions WHERE survey_id = ? ORDER BY position ASC, id ASC"
    )
    .bind(surveyId)
    .all();
  const questions = qs.results || [];
  const rs = await db
    .prepare("SELECT user_id, name_attached, answers FROM survey_responses WHERE survey_id = ?")
    .bind(surveyId)
    .all();
  const responses = rs.results || [];

  const results = questions.map((q) => {
    const out = {
      id: q.id,
      position: q.position,
      question: q.question,
      type: q.type,
      options: safeOptions(q.options),
      answered: 0,
    };
    if (q.type === "single" || q.type === "multi") {
      const counts = {};
      for (const opt of out.options) counts[opt] = 0;
      for (const r of responses) {
        const answers = safeAnswers(r.answers);
        const value = answers[String(q.id)];
        if (value === undefined || value === null || value === "") continue;
        out.answered++;
        if (q.type === "single") {
          if (typeof value === "string" && value in counts) counts[value]++;
        } else {
          if (Array.isArray(value)) {
            for (const v of value) if (typeof v === "string" && v in counts) counts[v]++;
          }
        }
      }
      out.counts = counts;
    } else {
      const texts = [];
      for (const r of responses) {
        const answers = safeAnswers(r.answers);
        const value = answers[String(q.id)];
        if (typeof value === "string" && value.trim() !== "") {
          out.answered++;
          texts.push(value);
        }
      }
      out.text_answers = texts;
    }
    return out;
  });

  return ok({
    survey,
    total_responses: responses.length,
    named_responses: responses.filter((r) => r.name_attached === 1).length,
    questions: results,
  });
}
