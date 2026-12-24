// POST /api/proposal — "Launch a Health Initiative" project proposal.
// Body (JSON or form): { name, email, idea }
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "proposal")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "idea"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const idea = str(body.idea, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (idea.length < 10) return fail("Please describe your project idea in a little more detail.");

  await db
    .prepare("INSERT INTO project_proposals (name, email, idea) VALUES (?, ?, ?)")
    .bind(name, email, idea)
    .run();

  await recordLead(db, body, "project-proposal", name, email, idea);
  return ok({ message: "Thank you! Your project proposal was sent — we will get back to you by email." });
}
