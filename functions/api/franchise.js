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
  if (body.consent !== "yes" && body.consent !== true) {
    return fail("Please confirm you understand this is an interest application only.");
  }
  const extra = [
    ["Phone", body.phone], ["Timeline", body.timeline],
    ["Experience", body.experience], ["Venues", body.venues],
    ["Hours/week", body.hours],
  ].filter(([, v]) => v).map(([k, v]) => k + ": " + str(v, 1000)).join("\n");
  const message = [body.message ? str(body.message, 5000) : "", extra]
    .filter(Boolean).join("\n\n") || null;
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (town.length < 2) return fail("Please tell us where you would like to run a sauna.");

  await db
    .prepare("INSERT INTO franchise_inquiries (name, email, town, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, town, message)
    .run();

  await recordLead(db, body, "franchise", name, email, town);
  return ok({ message: "Thank you! Your franchise interest application was received — we will contact you as the program is built." });
}
