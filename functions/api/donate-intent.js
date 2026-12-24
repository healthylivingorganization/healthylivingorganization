// POST /api/donate-intent — record a donor's *intent* to give.
// Body (JSON or form): { amount, frequency, designation, name?, email? }
//   amount: dollars (number or numeric string), frequency: "one-time"|"monthly"
//   designation: general | sauna | teachings | law | scholarships | housing | hud
// This records an INTENT only. It takes NO payment and stores NO card or
// payment data. Card payments are still being set up (Stripe Payment Links
// are a next step) — donate.html has no form wired to this endpoint yet, so
// nothing calls it today. It is ready for when a form or the Stripe flow
// wants to remember what a donor intended.
import { ok, fail, readBody, isEmail, str, rateLimited, dbOrFail, recordLead } from "./_lib.js";

const DESIGNATIONS = ["general", "sauna", "teachings", "law", "scholarships", "housing", "hud"];

export async function onRequestPost(context) {
  if (rateLimited(context.request, "donate-intent")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
    return fail("Please choose a donation amount greater than $0.");
  }
  const frequency = str(body.frequency, 20) || "one-time";
  if (frequency !== "one-time" && frequency !== "monthly") {
    return fail("Donation frequency must be one-time or monthly.");
  }
  const designation = str(body.designation, 20) || "general";
  if (!DESIGNATIONS.includes(designation)) {
    return fail("Please choose where your gift should go.");
  }
  const name = body.name ? str(body.name, 200) : null;
  const email = body.email ? str(body.email, 254).toLowerCase() : null;
  if (email && !isEmail(email)) return fail("Please enter a valid email address.");

  const amountCents = Math.round(amount * 100);
  await db
    .prepare("INSERT INTO donation_intents (amount_cents, frequency, designation, name, email) VALUES (?, ?, ?, ?, ?)")
    .bind(amountCents, frequency, designation, name, email)
    .run();

  await recordLead(db, body, "donation-intent", name, email, designation);
  return ok({ message: "Thank you — your donation intent was saved. Card payments are still being set up, so no payment was taken." });
}
