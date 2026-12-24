// POST /api/sauna-preorder — sauna accessory pre-order interest.
// Body (JSON or form): { name, email, accessory }
// This is an interest list only: no order is placed and no payment is taken.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "sauna-preorder")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "accessory"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const accessory = str(body.accessory, 200);
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (accessory.length < 2) return fail("Please tell us which accessory you are interested in.");

  await db
    .prepare("INSERT INTO sauna_preorders (name, email, accessory) VALUES (?, ?, ?)")
    .bind(name, email, accessory)
    .run();

  await recordLead(db, body, "sauna-preorder", name, email, accessory);
  return ok({ message: "Thank you! We noted your interest — we will email you when that accessory is available to pre-order." });
}
