// POST /api/surveys/:id/respond — submit answers to an active survey.
// Auth is optional: a valid Bearer token attaches the signed-in user;
// without one the response is anonymous. A response stores NO email and
// NO name. name_attached is 1 only when the respondent is signed in AND
// sent attach_name=true; otherwise it is 0 and anonymous responses keep
// user_id NULL. One response per signed-in user per survey (409 on a
// repeat). Anonymous submissions are rate-limited.
//   Body: { answers: { <questionId>: answer }, attach_name?: boolean }
//   single -> a string that is one of the question's options
//   multi  -> an array of the question's options (at least one)
//   text   -> a string of at most 1000 characters (optional question)
import { json, fail, readBody, str, rateLimited, dbOrFail, getSessionUser } from "../../_lib.js";

function safeOptions(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function onRequestPost(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const surveyId = Number(context.params.id);
  if (!Number.isInteger(surveyId) || surveyId <= 0) {
    return fail("Survey not found.", 404);
  }
  const survey = await db
    .prepare("SELECT id, slug, title, status FROM surveys WHERE id = ?")
    .bind(surveyId)
    .first();
  if (!survey || survey.status !== "active") {
    return fail("Survey not found.", 404);
  }

  // Optional auth: a valid token attaches the user; anything else stays
  // anonymous (an invalid/expired token is simply not a signed-in user).
  const user = await getSessionUser(context.request, db);
  if (!user && rateLimited(context.request, "survey-respond")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  if (user) {
    const existing = await db
      .prepare("SELECT id FROM survey_responses WHERE survey_id = ? AND user_id = ?")
      .bind(surveyId, user.id)
      .first();
    if (existing) {
      return fail("You have already answered this survey. Thank you!", 409);
    }
  }

  const body = await readBody(context.request);
  const answers = body.answers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
    return fail("Please answer the survey questions.");
  }

  const qs = await db
    .prepare(
      "SELECT id, question, type, options " +
        "FROM survey_questions WHERE survey_id = ? ORDER BY position ASC, id ASC"
    )
    .bind(surveyId)
    .all();
  const questions = qs.results || [];
  const byId = {};
  for (const q of questions) byId[String(q.id)] = q;

  // Validate every submitted answer against its real question.
  const cleaned = {};
  for (const key of Object.keys(answers)) {
    const q = byId[key];
    if (!q) {
      return fail("One of the answers does not match a question in this survey.");
    }
    const value = answers[key];
    if (q.type === "single") {
      const options = safeOptions(q.options);
      if (typeof value !== "string" || !options.includes(value)) {
        return fail("Please choose one of the listed options for each question.");
      }
      cleaned[key] = value;
    } else if (q.type === "multi") {
      const options = safeOptions(q.options);
      if (
        !Array.isArray(value) ||
        value.length === 0 ||
        value.some((v) => typeof v !== "string" || !options.includes(v))
      ) {
        return fail("Please choose at least one of the listed options for each question.");
      }
      cleaned[key] = value;
    } else if (q.type === "text") {
      if (value !== undefined && value !== null && typeof value !== "string") {
        return fail("Text answers must be text.");
      }
      if (typeof value === "string" && value.length > 1000) {
        return fail("Text answers must be at most 1000 characters.");
      }
      cleaned[key] = str(value || "", 1000);
    } else {
      return fail("One of the questions in this survey has an unknown type.");
    }
  }
  // Single/multi questions are required; text questions are optional.
  for (const q of questions) {
    if (q.type !== "text" && !(String(q.id) in cleaned)) {
      return fail("Please answer all the multiple-choice questions.");
    }
  }

  const attachName =
    user && (body.attach_name === true || body.attach_name === "on" || body.attach_name === "true")
      ? 1
      : 0;
  const userId = user ? user.id : null;

  try {
    await db
      .prepare(
        "INSERT INTO survey_responses (survey_id, user_id, name_attached, answers) " +
          "VALUES (?, ?, ?, ?)"
      )
      .bind(surveyId, userId, attachName, JSON.stringify(cleaned))
      .run();
  } catch (e) {
    return fail("Sorry — something went wrong recording your answers. Please try again.", 500);
  }

  return json({ ok: true, message: "Thank you! Your answers were recorded." }, 201);
}
