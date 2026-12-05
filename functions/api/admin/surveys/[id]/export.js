// GET /api/admin/surveys/:id/export — CSV download of aggregated results.
// Admin only. The CSV has one row per question/option with its count, then
// a text-answers section (question, answer). Counts only — survey
// responses store no emails, and no names are ever included.
import { fail, dbOrFail, requireAdmin } from "../../../_lib.js";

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

// One CSV field: quote it when it contains a comma, quote, or newline.
function csvField(value) {
  const text = String(value === undefined || value === null ? "" : value);
  if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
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
    .prepare("SELECT id, slug, title, status FROM surveys WHERE id = ?")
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
    .prepare("SELECT answers FROM survey_responses WHERE survey_id = ?")
    .bind(surveyId)
    .all();
  const responses = rs.results || [];

  const lines = [];
  lines.push(["question", "option", "count"].map(csvField).join(","));
  for (const q of questions) {
    if (q.type === "single" || q.type === "multi") {
      const options = safeOptions(q.options);
      const counts = {};
      for (const opt of options) counts[opt] = 0;
      for (const r of responses) {
        const answers = safeAnswers(r.answers);
        const value = answers[String(q.id)];
        if (value === undefined || value === null || value === "") continue;
        if (q.type === "single") {
          if (typeof value === "string" && value in counts) counts[value]++;
        } else if (Array.isArray(value)) {
          for (const v of value) if (typeof v === "string" && v in counts) counts[v]++;
        }
      }
      for (const opt of options) {
        lines.push([q.question, opt, counts[opt]].map(csvField).join(","));
      }
    }
  }

  // Text answers, verbatim, in their own section.
  const textQuestions = questions.filter((q) => q.type === "text");
  if (textQuestions.length) {
    lines.push("");
    lines.push("Text answers");
    lines.push(["question", "answer"].map(csvField).join(","));
    for (const q of textQuestions) {
      for (const r of responses) {
        const answers = safeAnswers(r.answers);
        const value = answers[String(q.id)];
        if (typeof value === "string" && value.trim() !== "") {
          lines.push([q.question, value].map(csvField).join(","));
        }
      }
    }
  }

  const filename = "survey-" + String(survey.slug).replace(/[^a-z0-9-]/g, "") + "-results.csv";
  return new Response(lines.join("\r\n") + "\r\n", {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + filename + '"',
    },
  });
}
