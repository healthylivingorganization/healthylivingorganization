// GET /api/admin/pending — list pending blog submissions, community ads,
// and fundraiser campaigns for the moderation page. Admin only
// (signed-in user whose email is the org contact address).
// Fundraisers are shaped like blog posts (id, name, title, body) so the
// moderation page renders them with the same list.
import { ok, dbOrFail, requireAdmin } from "../_lib.js";

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const blog = await db
    .prepare(
      "SELECT id, name, title, body, created_at FROM blog_submissions " +
        "WHERE status = 'pending' ORDER BY created_at DESC"
    )
    .all();
  const ads = await db
    .prepare(
      "SELECT id, title, body, contact_name, contact_email, created_at FROM community_ads " +
        "WHERE status = 'pending' ORDER BY created_at DESC"
    )
    .all();
  const fundraisers = await db
    .prepare(
      "SELECT id, slug, host_name AS name, title, story AS body, type, goal_cents, image, " +
        "(EXISTS (SELECT 1 FROM fundraiser_images fi WHERE fi.slug = fundraisers.slug)) AS has_upload, created_at FROM fundraisers " +
        "WHERE status = 'pending' ORDER BY created_at DESC"
    )
    .all();
  return ok({ blog: blog.results || [], ads: ads.results || [], fundraisers: fundraisers.results || [] });
}
