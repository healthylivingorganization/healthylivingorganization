// POST /api/franchise — mobile sauna franchise information request.
// Body (JSON or form): { name, email, town, message? }
// Field names match franchise.html: name, email, town, message (optional).
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "franchise")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "town"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const town = str(body.town, 200);
  const message = body.message ? str(body.message, 5000) : null;
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (town.length < 2) return fail("Please tell us where you would like to run a sauna.");

  await db
    .prepare("INSERT INTO franchise_inquiries (name, email, town, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, town, message)
    .run();

  await recordLead(db, body, "franchise", name, email, town);
  return ok({ message: "Thank you! Your request was sent — we will email you the franchise information pack." });
}
