// POST /api/admin/moderate — approve or reject a pending item.
// Body: { type: "blog" | "ad" | "fundraiser", id, action: "approve" | "reject" }
// Admin only. Sets status to 'approved' or 'rejected'.
// NOTE: approving only changes the status in D1. Approved posts/ads are
// published on the site by the owner (blog/ files, community board) —
// this endpoint does not publish anything by itself. Approved fundraisers
// are the exception: their campaign page (/fundraise/<slug>) reads the
// status live, so approving a fundraiser publishes it immediately.
import { ok, fail, readBody, str, rateLimited, dbOrFail, requireAdmin } from "../_lib.js";

const TABLES = {
  blog: { table: "blog_submissions", label: "blog post" },
  ad: { table: "community_ads", label: "community ad" },
  fundraiser: { table: "fundraisers", label: "fundraiser" },
};

export async function onRequestPost(context) {
  if (rateLimited(context.request, "admin")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const { error } = await requireAdmin(context.request, db);
  if (error) return error;

  const body = await readBody(context.request);
  const type = str(body.type, 20);
  const action = str(body.action, 20);
  const id = parseInt(body.id, 10);
  const entry = TABLES[type];
  if (!entry || !Number.isInteger(id) || id <= 0) {
    return fail("Please provide a valid item (blog, ad, or fundraiser) and its id.");
  }
  if (action !== "approve" && action !== "reject") {
    return fail("Action must be approve or reject.");
  }
  const status = action === "approve" ? "approved" : "rejected";
  // The table name comes from the fixed map above, never from user input.
  const result = await db
    .prepare("UPDATE " + entry.table + " SET status = ? WHERE id = ?")
    .bind(status, id)
    .run();
  if (!result || !result.meta || result.meta.changes === 0) {
    return fail("That " + entry.label + " was not found. It may already have been decided.", 404);
  }
  return ok({ message: "The " + entry.label + " was " + status + "." });
}
