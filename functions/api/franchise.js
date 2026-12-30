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
  const kind = body.kind === "application" ? "application" : "interest";
  if (kind === "application" && body.consent !== "yes" && body.consent !== true) {
    return fail("Please confirm you understand this is an application to start a conversation only.");
  }
  const extra = [["Phone",body.phone],["Preferred contact",body.preferred_contact],["Timeline",body.timeline],["Applicant type",body.applicant_type],["Role",body.role],["Occupation",body.occupation],["Other business",body.other_business],["Experience",body.experience],["Venues",body.venues],["Markets",body.markets],["Customer/source",body.customer_source],["Languages",body.languages],["Investment range",body.investment_range],["Hours/week",body.hours]]
    .filter(([,v])=>v).map(([k,v])=>k+": "+str(v,1000)).join("\n");
  const message = ["["+kind.toUpperCase()+"]", body.message ? str(body.message,5000) : "", extra].filter(Boolean).join("\n\n");
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (town.length < 2) return fail("Please tell us where you would like to run a sauna.");

  await db
    .prepare("INSERT INTO franchise_inquiries (name, email, town, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, town, message)
    .run();

  await recordLead(db, body, "franchise", name, email, town);
  return ok({ message: kind === "application" ? "Thank you! Your franchise application was received — we will contact you as the program is built." : "Thank you! You are on the franchise interest list." });
}
