// POST /api/register — create an HLO supporter account.
// Body (JSON or form): { name, email, password, interests?, consent }
// Passwords are hashed server-side (SHA-256 + per-user random salt) and
// stored as "salt:hash". Plain passwords are never stored or echoed back.
import { json, ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, hashPassword } from "./_lib.js";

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
  // Survey opt-in: unchecked by default on the form, and never back-filled
  // for existing users. Only an explicit tick opts someone in.
  const surveyOptIn = body.survey_opt_in === true || body.survey_opt_in === "on" || body.survey_opt_in === "true" ? 1 : 0;

  const existing = await db
    .prepare("SELECT id FROM supporters WHERE email = ?")
    .bind(email)
    .first();
  if (existing) {
    return fail("An account with this email already exists. Try signing in instead.", 409);
  }

  const passwordHash = await hashPassword(password);
  try {
    await db
      .prepare("INSERT INTO supporters (name, email, password_hash, interests, consent, survey_opt_in) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(name, email, passwordHash, interests || null, consent, surveyOptIn)
      .run();
  } catch (e) {
    // A race between the check above and the insert hits the UNIQUE constraint.
    if (String(e && e.message).includes("UNIQUE")) {
      return fail("An account with this email already exists. Try signing in instead.", 409);
    }
    return fail("Sorry — something went wrong creating your account. Please try again.", 500);
  }

  return json({ ok: true, message: "Thank you! Your HLO account was created. You can now sign in." }, 201);
}
