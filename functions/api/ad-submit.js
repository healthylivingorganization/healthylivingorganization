// POST /api/ad-submit — community board ad submission.
// Body (JSON or form): { title, body, contact_name, contact_email }
// (the blog.html ad form sends the shorter names: title, body, name, email).
// Saved with status 'pending': held for human moderation, NOT published
// automatically.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "ad-submit")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  // Accept both the API names and the shorter form names.
  const title = str(body.title, 200);
  const adBody = str(body.body || body.message, 5000);
  const contactName = str(body.contact_name || body.name, 200);
  const contactEmail = str(body.contact_email || body.email, 254).toLowerCase();
  if (!title || !adBody || !contactName || !contactEmail) {
    return fail("Please fill in the title, ad text, your name, and your email.");
  }
  if (title.length < 2) return fail("Please give your ad a title.");
  if (adBody.length < 10) return fail("Please write a little more for your ad.");
  if (!isEmail(contactEmail)) return fail("Please enter a valid email address.");

  await db
    .prepare("INSERT INTO community_ads (title, body, contact_name, contact_email, status) VALUES (?, ?, ?, ?, 'pending')")
    .bind(title, adBody, contactName, contactEmail)
    .run();

  await recordLead(db, body, "community-ad", contactName, contactEmail, title);
  return ok({ message: "Thank you! Your ad was submitted and is waiting for review before it appears on the community board." });
}
