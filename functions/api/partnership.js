// POST /api/partnership — community partnership proposal.
// Body (JSON or form): { name, email, organization, message }
// Field names match partners.html.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "partnership")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "organization", "message"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const organization = str(body.organization, 200);
  const message = str(body.message, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (organization.length < 2) return fail("Please enter your organization name.");
  if (message.length < 10) return fail("Please describe how you would like to partner with HLO in a little more detail.");

  await db
    .prepare("INSERT INTO partnership_inquiries (name, email, organization, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, organization, message)
    .run();

  await recordLead(db, body, "partnership", name, email, organization);
  return ok({ message: "Thank you! Your partnership proposal was sent — we will get back to you by email." });
}
