// POST /api/vendor — vendor support inquiry.
// Body (JSON or form): { name, email, company?, offer }
// Field names match vendors.html: name, email, company (optional), offer.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "vendor")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "offer"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const company = body.company ? str(body.company, 200) : null;
  const offer = str(body.offer, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (offer.length < 10) return fail("Please describe what you can offer in a little more detail.");

  await db
    .prepare("INSERT INTO vendor_inquiries (name, email, company, offer) VALUES (?, ?, ?, ?)")
    .bind(name, email, company, offer)
    .run();

  await recordLead(db, body, "vendor", name, email, company);
  return ok({ message: "Thank you! Your offer was sent — we will get back to you by email." });
}
