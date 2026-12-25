// POST /api/contact-email-check — did our automated confirmation to this
// name+email bounce back as undeliverable last time? (#35)
// Body (JSON): { name, email } -> { ok: true, bounced: boolean }
// The name must match the earlier inquiry, so this cannot be used to look
// up other people's addresses. Returns no other data.
import { ok, fail, readBody, isEmail, str, rateLimited, dbOrFail, contactEmailBounceInfo } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "contact-email-check")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const body = await readBody(context.request);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  if (name.length < 2 || !isEmail(email)) return ok({ bounced: false });
  const info = await contactEmailBounceInfo(context.env.DB, name, email);
  return ok({ bounced: info.bounced });
}
