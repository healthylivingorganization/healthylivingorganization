// POST /api/contact — contact form.
// Body (JSON or form): { name, email, subject, message }
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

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

  await db
    .prepare("INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, subject, message)
    .run();

  await recordLead(db, body, "contact", name, email, subject);
  // Auto-reply (#35), gated: only sends when BREVO_API_KEY is set in the
  // Cloudflare Pages environment (Nikita creates the free Brevo account,
  // verifies healthylivingorganization@outlook.com as sender, pastes the
  // key into Pages settings — never in chat/code). Failure never breaks
  // the form; the message is already saved above.
  let autoReplySent = false;
  if (context.env.BREVO_API_KEY) {
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", "api-key": context.env.BREVO_API_KEY },
        body: JSON.stringify({
          sender: { name: "Healthy Living Organization", email: "healthylivingorganization@outlook.com" },
          to: [{ email, name }],
          replyTo: { email: "healthylivingorganization@outlook.com", name: "Healthy Living Organization" },
          subject: "Thank you for contacting Healthy Living Organization",
          textContent: "Hello " + name + ",\n\nThank you for your message about \"" + subject + "\". We received it and will get back to you by email.\n\nIf you did not send this message, please ignore this email.\n\nHealthy Living Organization, Inc.\nhttps://healthylivingorganization.pages.dev"
        })
      });
      autoReplySent = res.ok;
    } catch (e) { autoReplySent = false; }
  }
  return ok({ message: autoReplySent
    ? "Thank you! Your message was sent and a confirmation email is on its way."
    : "Thank you! Your message was sent — we will get back to you by email." });
}
