// POST /api/volunteer — volunteer & board interest form.
// Mirrors contact.js: rate limit -> db guard -> honeypot/min-time silent
// drop -> server validation + allowlists -> INSERT -> recordLead ->
// queue mail. Two fixed-template rows go into the shared Outlook queue
// (same pacing/caps as contact): a confirmation to the person and an
// internal notification to the org inbox, both kind/ref_id-tagged so the
// bot reads the detail from volunteer_interest. Spam-status rows queue
// neither. The website never sends mail itself.
import { ok, fail, readBody, isEmail, str, rateLimited, dbOrFail, recordLead,
  queueContactAutoReply, contactEmailBounceInfo, ADMIN_EMAIL,
  VOLUNTEER_CONFIRMATION_SUBJECT, VOLUNTEER_NOTIFICATION_SUBJECT } from "./_lib.js";

const INTEREST_TYPES = ["Volunteer", "Board of directors", "Both volunteer and board", "Not sure yet"];
const CONTACT_PREFS = ["Email", "Text message", "Phone call", "Either email or text"];
const INTERESTS = ["Mobile Sauna Community Hydrotherapy", "Authentic Alternative Health Teachings", "Pro-Bono Law Clinic & CNAP", "Yanik Memorial Scholarships", "Rural Housing & Home Health", "HUD Housing & Homeless Prevention", "Finance Tracker / Cuentas Claras", "Wherever help is needed most"];
const SKILLS = ["Excel / data organizing", "Writing / editing", "Social media", "Graphic design / video", "Website / tech", "Translation (Spanish)", "Translation (other language)", "Bookkeeping / records", "Fundraising / grants", "Community outreach", "Event help", "Hands-on / building"];
const HOURS = ["1–2 hours a month", "About 1 hour a week", "2–4 hours a week", "5+ hours a week", "It varies — ask me"];
const COMMITMENTS = ["One-time project", "Short project (a few weeks)", "Ongoing", "Not sure yet"];
const MODES = ["Remote", "In person (Quincy / South Shore)", "Either remote or in person"];
const STARTS = ["Right away", "Within a month", "Later — keep me in mind"];
export const CONSENT_VERSION = "volunteer-consent-2026-12-30-v1";

export async function ensureVolunteerTable(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS volunteer_interest (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, contact_preference TEXT, city TEXT, state TEXT, " +
    "interest_type TEXT NOT NULL, interests TEXT, skills TEXT, skills_other TEXT, hours TEXT, commitment TEXT, " +
    "mode TEXT, start_timing TEXT, message TEXT, consent_contact INTEGER NOT NULL DEFAULT 0, " +
    "consent_monthly_note INTEGER NOT NULL DEFAULT 0, consent_version TEXT, " +
    "status TEXT NOT NULL DEFAULT 'new', admin_notes TEXT)"
  ).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_volunteer_email_created ON volunteer_interest(email, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_volunteer_status_created ON volunteer_interest(status, created_at)").run();
}

function pick(value, allowed) { return allowed.includes(value) ? value : ""; }
function pickMany(value, allowed) {
  const arr = Array.isArray(value) ? value : (value ? [value] : []);
  return [...new Set(arr.filter((v) => allowed.includes(v)))];
}
function truthy(v) { return v === true || v === "true" || v === "on" || v === "yes" || v === 1; }
function linkCount(s) { return (String(s || "").match(/https?:\/\//gi) || []).length; }

export async function onRequestPost(context) {
  if (rateLimited(context.request, "volunteer")) return fail("Too many attempts — please wait a minute and try again.", 429);
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const body = await readBody(context.request);

  // Silent drops: honeypot filled, or submitted <3s after render.
  const renderedAt = Number(body.rendered_at || 0);
  if (str(body.website, 200) || (renderedAt && Date.now() - renderedAt < 3000)) {
    return ok({ message: "Thank you! Your interest was received.", confirmation_queued: false });
  }

  const name = str(body.name, 100);
  const email = str(body.email, 160).toLowerCase();
  const phone = str(body.phone, 30);
  const contactPreference = pick(str(body.contact_preference, 40), CONTACT_PREFS) || "Email";
  const city = str(body.city, 80);
  const state = str(body.state, 60);
  const interestType = pick(str(body.interest_type, 60), INTEREST_TYPES);
  const interests = pickMany(body.interests, INTERESTS);
  const skills = pickMany(body.skills, SKILLS);
  const skillsOther = str(body.skills_other, 200);
  const hours = pick(str(body.hours, 60), HOURS);
  const commitment = pick(str(body.commitment, 60), COMMITMENTS);
  const mode = pick(str(body.mode, 60), MODES);
  const startTiming = pick(str(body.start_timing, 60), STARTS);
  const message = str(body.message, 1500);

  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (!interestType) return fail("Please choose what you are interested in.");
  if (!hours) return fail("Please choose how many hours you can give.");
  if (!commitment) return fail("Please choose one-time or ongoing.");
  if (!mode) return fail("Please choose remote or in person.");
  if (!truthy(body.consent_contact)) return fail("Please check the box giving us permission to contact you about this inquiry.");
  if (!truthy(body.age_confirm)) return fail("Please confirm you are 18 or older, or have a parent or guardian's permission.");
  if ((contactPreference === "Text message" || contactPreference === "Phone call") && !phone) {
    return fail("Please add a phone number, or choose email as the best way to contact you.");
  }

  await ensureVolunteerTable(db);
  const dup = await db.prepare(
    "SELECT id FROM volunteer_interest WHERE email = ? AND created_at >= datetime('now', '-30 days') LIMIT 1"
  ).bind(email).first();
  const isSpam = linkCount(message) + linkCount(skillsOther) > 2;
  const status = isSpam ? "spam" : "new";
  const adminNotes = dup ? "possible duplicate" : null;

  const inserted = await db.prepare(
    "INSERT INTO volunteer_interest (name, email, phone, contact_preference, city, state, interest_type, interests, skills, skills_other, hours, commitment, mode, start_timing, message, consent_contact, consent_monthly_note, consent_version, status, admin_notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
  ).bind(name, email, phone || null, contactPreference, city || null, state || null, interestType,
    JSON.stringify(interests), JSON.stringify(skills), skillsOther || null, hours, commitment, mode,
    startTiming || null, message || null, 1, truthy(body.consent_monthly_note) ? 1 : 0,
    CONSENT_VERSION, status, adminNotes).run();
  const volunteerId = inserted?.meta?.last_row_id || null;

  await recordLead(db, body, "volunteer", name, email, interestType);

  // Confirmation to the person + notification to HLO. A recently bounced
  // address gets no new confirmation (sender reputation, same rule as
  // contact.js) but HLO is still notified — the address may be a typo.
  let confirmationQueued = false;
  let notificationQueued = false;
  let bounce = { bounced: false, recent: false };
  if (!isSpam) {
    bounce = await contactEmailBounceInfo(db, name, email);
    if (!bounce.recent) {
      confirmationQueued = await queueContactAutoReply(
        db, null, name, email, VOLUNTEER_CONFIRMATION_SUBJECT,
        { kind: "volunteer_confirmation", refId: volunteerId }
      );
    }
    notificationQueued = await queueContactAutoReply(
      db, null, name, ADMIN_EMAIL, VOLUNTEER_NOTIFICATION_SUBJECT,
      { kind: "volunteer_notification", refId: volunteerId, skipPerEmailCap: true }
    );
  }

  const safeSenders = "We will reply from healthylivingorganization@outlook.com — " +
    "please add that address to your contacts and safe senders, and check your " +
    "junk or spam folder if you do not see our reply. You can also text us at (617) 544-9372.";
  let messageOut;
  if (bounce.recent) {
    messageOut = "Thank you! Your volunteer / board interest was received. Please note: " +
      "last time, our confirmation email to " + email + " bounced back as undeliverable, " +
      "so we did not send another one. Please check the spelling, or contact us again " +
      "with a different email address so we can reply to you. " + safeSenders;
  } else if (confirmationQueued) {
    messageOut = "Thank you! Your volunteer / board interest was received and a " +
      "confirmation email is queued. " + safeSenders;
  } else {
    messageOut = "Thank you! Your volunteer / board interest was received. " + safeSenders;
  }
  if (dup) messageOut += " Already registered? Just reply to our email and we will use your newest note.";
  return ok({
    message: messageOut,
    confirmation_queued: confirmationQueued,
    notification_queued: notificationQueued,
    email_bounced_before: bounce.bounced,
  });
}
