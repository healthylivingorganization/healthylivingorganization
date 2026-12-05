// POST /api/signin — check an HLO supporter account's email + password.
// Body (JSON or form): { email, password }
// On failure the message is always the generic "Invalid email or password"
// — it never reveals whether the email exists or the password was wrong.
// On success returns { ok, token, user } — the token is a random session
// token (30-day expiry, stored in the `sessions` table). The browser
// stores it in localStorage and sends it as "Authorization: Bearer <token>".
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, verifyPassword, createSession, ADMIN_EMAIL } from "./_lib.js";

const GENERIC_FAILURE = "Invalid email or password.";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "signin")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["email", "password"]);
  if (missing) return fail(GENERIC_FAILURE, 401);
  const email = str(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!isEmail(email) || password.length === 0) return fail(GENERIC_FAILURE, 401);

  const row = await db
    .prepare("SELECT id, name, email, password_hash FROM supporters WHERE email = ?")
    .bind(email)
    .first();

  // Verify against a dummy hash when no account exists, so the timing does
  // not reveal whether the email is registered.
  const stored = row ? row.password_hash : "00:0000000000000000000000000000000000000000000000000000000000000000";
  const valid = row ? await verifyPassword(password, stored) : false;
  if (!valid) return fail(GENERIC_FAILURE, 401);

  const session = await createSession(db, row.id);
  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    is_admin: row.email === ADMIN_EMAIL,
  };
  return ok({
    token: session.token,
    user,
    message: "Welcome back, " + row.name.split(" ")[0] + "! You are signed in.",
  });
}
