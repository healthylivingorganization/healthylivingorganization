// POST /api/corporate — corporate wellness enquiry.
// Body (JSON or form): { name, email, company, message }
// Field names match corporate-wellness.html.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "corporate")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "company", "message"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const company = str(body.company, 200);
  const message = str(body.message, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (company.length < 2) return fail("Please enter your company name.");
  if (message.length < 10) return fail("Please tell us a little more about your team and what you have in mind.");

  await db
    .prepare("INSERT INTO corporate_inquiries (name, email, company, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, company, message)
    .run();

  await recordLead(db, body, "corporate", name, email, company);
  return ok({ message: "Thank you! Your enquiry was sent — we will get back to you by email." });
}
