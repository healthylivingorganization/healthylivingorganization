// POST /api/register — create an HLO supporter account.
// Body (JSON or form): { name, email, password, interests?, consent }
// Passwords are hashed server-side (SHA-256 + per-user random salt) and
// stored as "salt:hash". Plain passwords are never stored or echoed back.
import { json, ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, hashPassword, recordLead, queueContactAutoReply } from "./_lib.js";
import { awardWelcomeBonus } from "./points/_points.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "register")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "password"]);
  if (missing) return fail(missing);
  if (!body.consent) {
    return fail("Please agree that HLO may store your details to run your account.");
  }

  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2) return fail("Please enter your full name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (password.length < 8) return fail("Your password must be at least 8 characters.");
  if (password.length > 200) return fail("Your password is too long.");

  // Interests arrive as an array (checkboxes) or a single string.
  const interestsRaw = body.interests;
  const interests = Array.isArray(interestsRaw)
    ? interestsRaw.map((v) => str(v, 50)).filter(Boolean).join(",")
    : str(interestsRaw, 200);
  const consent = body.consent === true || body.consent === "on" || body.consent === "true" ? 1 : 0;

  const existing = await db
    .prepare("SELECT id FROM supporters WHERE email = ?")
    .bind(email)
    .first();
  if (existing) {
    return fail("An account with this email already exists. Try signing in instead.", 409);
  }

  const passwordHash = await hashPassword(password);
  let supporterId = null;
  try {
    const inserted = await db
      .prepare("INSERT INTO supporters (name, email, password_hash, interests, consent) VALUES (?, ?, ?, ?, ?)")
      .bind(name, email, passwordHash, interests || null, consent)
      .run();
    supporterId = inserted && inserted.meta ? inserted.meta.last_row_id : null;
  } catch (e) {
    // A race between the check above and the insert hits the UNIQUE constraint.
    if (String(e && e.message).includes("UNIQUE")) {
      return fail("An account with this email already exists. Try signing in instead.", 409);
    }
    return fail("Sorry — something went wrong creating your account. Please try again.", 500);
  }

  // Smile Points: a new supporter starts with a +50 welcome bonus, once.
  // Server-side, so it cannot be faked or missed by the client. If the
  // points table is not there yet (migration not applied) or the award
  // fails for any reason, registration still succeeds — the bonus can
  // be granted later from the moderation page, and the unique index
  // means a later retry never pays twice.
  if (supporterId) {
    try {
      await awardWelcomeBonus(db, supporterId);
    } catch (e) {
      // Registration already succeeded; do not fail it over points.
    }
  }

  await recordLead(db, body, "registration", name, email, interests);
  // Automated welcome email (new registrations only): queued in the same
  // D1 queue the Outlook bot sends from healthylivingorganization@outlook.com,
  // with the same caps (3/email/day, 30/day, one spaced send per run) and
  // fixed template. The subject is the bot's marker for the welcome
  // template. Returning sign-ins queue nothing — their address was
  // confirmed here at registration.
  const welcomeQueued = await queueContactAutoReply(
    db, null, name, email, "Welcome to Healthy Living Organization"
  );
  const firstName = name.split(" ")[0];
  const message = welcomeQueued
    ? "Welcome, " + firstName + "! Your account is created. An automated welcome email will be sent to " + email + ". Please check that this address is correct, and add healthylivingorganization@outlook.com to your contacts so our emails do not go to your spam folder. You can now sign in."
    : "Welcome, " + firstName + "! Your account is created and you can now sign in. If you need us, write to healthylivingorganization@outlook.com.";
  return json({ ok: true, message, welcome_queued: welcomeQueued }, 201);
}
