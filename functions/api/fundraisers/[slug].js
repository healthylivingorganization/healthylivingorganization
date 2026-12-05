// GET /api/fundraisers/:slug — one approved campaign by slug.
// Pending, rejected, or unknown slugs return 404, so unapproved
// campaigns are never revealed.
import { fail, str, dbOrFail, ok } from "../_lib.js";

const IMAGES = {
  birthday: "fundraiser-birthday.jpg",
  gathering: "fundraiser-gathering.jpg",
  challenge: "fundraiser-challenge.jpg",
};

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const slug = str(context.params.slug, 80);
  const row = await db
    .prepare(
      "SELECT slug, title, host_name, type, story, goal_cents, image, " +
        "(EXISTS (SELECT 1 FROM fundraiser_images fi WHERE fi.slug = fundraisers.slug)) AS has_upload, created_at " +
        "FROM fundraisers WHERE slug = ? AND status = 'approved'"
    )
    .bind(slug)
    .first();
  if (!row) return fail("That fundraiser was not found. It may not be approved yet.", 404);
  return ok({
    fundraiser: {
      slug: row.slug,
      title: row.title,
      host_name: row.host_name,
      type: row.type,
      story: row.story,
      goal_cents: row.goal_cents,
      raised_cents: 0,
      image: row.has_upload
        ? "/api/fundraisers/" + row.slug + "/image"
        : "/assets/" + (IMAGES[row.image] || IMAGES.birthday),
      image_key: row.image,
      has_upload: !!row.has_upload,
      url: "/fundraise/" + row.slug,
      created_at: row.created_at,
    },
  });
}
