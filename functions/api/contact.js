// POST /api/contact — contact form.
// Body (JSON or form): { name, email, subject, message }
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead, queueContactAutoReply } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "contact")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "subject", "message"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const subject = str(body.subject, 200);
  const message = str(body.message, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (subject.length < 2) return fail("Please enter a subject.");
  if (message.length < 10) return fail("Please write a little more in your message.");

  const inserted = await db
    .prepare("INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, subject, message)
    .run();

  await recordLead(db, body, "contact", name, email, subject);
  // Auto-reply (#35): queue only. Muse's Outlook bot sends the fixed
  // confirmation from the org mailbox, one at a time and spaced out.
  // No Brevo/third-party sender and no mail credential on the website.
  const queued = await queueContactAutoReply(
    db, inserted?.meta?.last_row_id || null, name, email, subject
  );
  return ok({ message: queued
    ? "Thank you! Your message was sent and a confirmation email is queued."
    : "Thank you! Your message was sent — we will get back to you by email." });
}
