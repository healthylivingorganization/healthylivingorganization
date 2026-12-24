// POST /api/sauna-waitlist — mobile sauna session waiting list.
// Body (JSON or form): { name, email, town }
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "sauna-waitlist")) {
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
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (town.length < 2) return fail("Please enter your town.");

  await db
    .prepare("INSERT INTO sauna_waiting_list (name, email, town) VALUES (?, ?, ?)")
    .bind(name, email, town)
    .run();

  await recordLead(db, body, "sauna-waitlist", name, email, town);
  return ok({ message: "Thank you! You are on the waiting list — we will email you as soon as sauna sessions are available." });
}
