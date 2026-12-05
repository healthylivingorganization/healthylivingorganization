// /api/admin/surveys — admin only (signed-in org owner).
// GET  — list ALL surveys including drafts, with question counts and
//        response counts.
// POST — create a survey with its questions in one go. Returns 201.
//   Body: { slug, title, description?, status?, questions: [
//           { question, type: "single"|"multi"|"text", options?: [...] } ] }
//   slug: lowercase letters, numbers, hyphens. Choice questions need at
//   least 2 options. No email is ever involved in a survey.
import { json, ok, fail, readBody, str, rateLimited, dbOrFail, requireAdmin } from "../_lib.js";

const SLUG_RE = /^[a-z0-9-]+$/;
const STATUSES = ["draft", "active", "closed"];

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const rows = await db
    .prepare(
      "SELECT s.id, s.slug, s.title, s.description, s.status, s.created_at, " +
        "(SELECT COUNT(*) FROM survey_questions q WHERE q.survey_id = s.id) AS question_count, " +
        "(SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS response_count " +
        "FROM surveys s ORDER BY s.created_at DESC, s.id DESC"
    )
    .all();
  return ok({ surveys: rows.results || [] });
}

export async function onRequestPost(context) {
  if (rateLimited(context.request, "admin")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const body = await readBody(context.request);
  const slug = str(body.slug, 100).toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return fail("Slug must use only lowercase letters, numbers, and hyphens.");
  }
  const title = str(body.title, 200);
  if (!title) return fail("Please enter a survey title.");
  const description = str(body.description, 1000) || null;
  const status = str(body.status, 20) || "draft";
  if (!STATUSES.includes(status)) {
    return fail("Status must be draft, active, or closed.");
  }
  const questions = body.questions;
  if (!Array.isArray(questions) || questions.length === 0) {
    return fail("A survey needs at least one question.");
  }
  if (questions.length > 50) {
    return fail("A survey can have at most 50 questions.");
  }

  // Validate every question before inserting anything.
  const cleaned = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i] || {};
    const question = str(q.question, 500);
    if (!question) return fail("Question " + (i + 1) + " needs some text.");
    const type = str(q.type, 20);
    if (type !== "single" && type !== "multi" && type !== "text") {
      return fail("Question " + (i + 1) + " must be single, multi, or text.");
    }
    let optionsJson = null;
    if (type === "single" || type === "multi") {
      const options = q.options;
      if (!Array.isArray(options) || options.length < 2) {
        return fail("Question " + (i + 1) + " needs at least 2 options.");
      }
      if (options.length > 20) {
        return fail("Question " + (i + 1) + " can have at most 20 options.");
      }
      const cleanOptions = options.map((o) => str(o, 200)).filter(Boolean);
      if (cleanOptions.length < 2) {
        return fail("Question " + (i + 1) + " needs at least 2 options.");
      }
      optionsJson = JSON.stringify(cleanOptions);
    }
    cleaned.push({ question, type, optionsJson });
  }

  const existing = await db
    .prepare("SELECT id FROM surveys WHERE slug = ?")
    .bind(slug)
    .first();
  if (existing) {
    return fail("A survey with that slug already exists.", 409);
  }

  const result = await db
    .prepare(
      "INSERT INTO surveys (slug, title, description, status) VALUES (?, ?, ?, ?)"
    )
    .bind(slug, title, description, status)
    .run();
  const surveyId = result.meta ? result.meta.last_row_id : null;
  if (!surveyId) {
    return fail("Sorry — something went wrong creating the survey. Please try again.", 500);
  }
  for (let i = 0; i < cleaned.length; i++) {
    await db
      .prepare(
        "INSERT INTO survey_questions (survey_id, position, question, type, options) " +
          "VALUES (?, ?, ?, ?, ?)"
      )
      .bind(surveyId, i + 1, cleaned[i].question, cleaned[i].type, cleaned[i].optionsJson)
      .run();
  }

  return json(
    { ok: true, message: "Survey created.", id: surveyId, slug },
    201
  );
}
