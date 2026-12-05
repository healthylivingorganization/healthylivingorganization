// GET /api/fundraisers — list approved campaigns (newest first).
// POST /api/fundraisers — create a campaign. Saved with status 'pending':
// it is held for human moderation and is NOT published automatically.
// No payments, no new auth. Raised amounts are NOT stored: HLO has no
// per-campaign donation tracking yet, so every campaign honestly shows
// $0 raised until a real donation is recorded.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail } from "../_lib.js";

const TYPES = { birthday: "Birthday", gathering: "Group gathering", challenge: "Challenge" };
const IMAGES = {
  birthday: "fundraiser-birthday.jpg",
  gathering: "fundraiser-gathering.jpg",
  challenge: "fundraiser-challenge.jpg",
};

// Public shape: never includes created_by (the host's email).
// `image` is the full <img src> path: the uploaded picture when the host
// uploaded one (served by /api/fundraisers/:slug/image), else the preset.
function publicRow(r) {
  return {
    slug: r.slug,
    title: r.title,
    host_name: r.host_name,
    type: r.type,
    story: r.story,
    goal_cents: r.goal_cents,
    raised_cents: 0,
    image: r.has_upload
      ? "/api/fundraisers/" + r.slug + "/image"
      : "/assets/" + (IMAGES[r.image] || IMAGES.birthday),
    image_key: r.image,
    has_upload: !!r.has_upload,
    url: "/fundraise/" + r.slug,
    created_at: r.created_at,
  };
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const rows = await db
    .prepare(
      "SELECT slug, title, host_name, type, story, goal_cents, image, " +
        "(EXISTS (SELECT 1 FROM fundraiser_images fi WHERE fi.slug = fundraisers.slug)) AS has_upload, created_at " +
        "FROM fundraisers WHERE status = 'approved' ORDER BY created_at DESC LIMIT 50"
    )
    .all();
  return ok({ fundraisers: (rows.results || []).map(publicRow) });
}

function slugify(title) {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "fundraiser"
  );
}

export async function onRequestPost(context) {
  if (rateLimited(context.request, "fundraiser-create")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "title", "type", "story"]);
  if (missing) return fail(missing);
  const hostName = str(body.name, 100);
  const email = str(body.email, 254).toLowerCase();
  const title = str(body.title, 100);
  const type = str(body.type, 20).toLowerCase();
  const story = str(body.story, 2000);
  const image = str(body.image, 20).toLowerCase();
  if (hostName.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (title.length < 2) return fail("Please give your fundraiser a title.");
  if (!TYPES[type]) return fail("Please choose a fundraiser type: birthday, gathering, or challenge.");
  if (story.length < 10) return fail("Please write a little more about your fundraiser.");
  const imageKey = IMAGES[image] ? image : "birthday";

  let goalCents = null;
  if (body.goal !== undefined && body.goal !== null && String(body.goal).trim() !== "") {
    const dollars = Number(body.goal);
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > 100000 || Math.floor(dollars) !== dollars) {
      return fail("If you set a goal, enter a whole number of dollars between 1 and 100,000.");
    }
    goalCents = Math.round(dollars * 100);
  }

  // Unique slug from the title; append -2, -3… when taken.
  const base = slugify(title);
  let slug = base;
  for (let n = 2; n <= 20; n++) {
    const taken = await db.prepare("SELECT id FROM fundraisers WHERE slug = ?").bind(slug).first();
    if (!taken) break;
    slug = base + "-" + n;
    if (n === 20) return fail("That title is taken too many times — please change it slightly.");
  }

  await db
    .prepare(
      "INSERT INTO fundraisers (slug, title, host_name, type, story, goal_cents, image, status, created_by) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)"
    )
    .bind(slug, title, hostName, type, story, goalCents, imageKey, email)
    .run();

  return ok({
    message: "Thank you! Your fundraiser was submitted and goes live after review — we will email you when it is approved.",
    slug,
  });
}
