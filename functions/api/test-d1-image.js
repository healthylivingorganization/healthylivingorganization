// TEMPORARY TEST ENDPOINT — D1 blob storage viability probe. DELETE BEFORE
// MERGE. POST {slug, image_base64, content_type} inserts into the
// fundraiser_images_test table via bound parameters (the production path
// for the image endpoint) and reads the value back, returning the SHA-256
// of the stored bytes so the caller can verify byte-for-byte integrity.
// GET ?slug=... returns the stored hash without re-inserting.
import { ok, fail, str, dbOrFail } from "./_lib.js";

export async function onRequestPost(context) {
  const missing = dbOrFail(context);
  if (missing) return missing;
  const db = context.env.DB;
  let body;
  try {
    body = await context.request.json();
  } catch {
    return fail("Bad JSON.", 400);
  }
  const slug = str(body.slug || "", 80);
  const b64 = str(body.image_base64 || "", 1000000);
  const contentType = str(body.content_type || "image/jpeg", 50);
  if (!/^[a-z0-9-]+$/.test(slug) || !b64) return fail("Bad input.", 400);
  try {
    await db
      .prepare(
        "INSERT OR REPLACE INTO fundraiser_images_test (slug, image_base64, content_type) VALUES (?, ?, ?)"
      )
      .bind(slug, b64, contentType)
      .run();
  } catch (err) {
    return fail("D1 bind insert failed: " + (err && err.message ? err.message : String(err)), 500);
  }
  const row = await db
    .prepare("SELECT image_base64 FROM fundraiser_images_test WHERE slug = ?")
    .bind(slug)
    .first();
  if (!row) return fail("Read-back failed.", 500);
  const bytes = Uint8Array.from(atob(row.image_base64), (c) => c.charCodeAt(0));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return ok({ slug, stored_b64_len: row.image_base64.length, sha256: hex });
}

export async function onRequestGet(context) {
  const missing = dbOrFail(context);
  if (missing) return missing;
  const slug = str(new URL(context.request.url).searchParams.get("slug") || "", 80);
  const row = await context.env.DB.prepare(
    "SELECT image_base64 FROM fundraiser_images_test WHERE slug = ?"
  )
    .bind(slug)
    .first();
  if (!row) return fail("Not found.", 404);
  const bytes = Uint8Array.from(atob(row.image_base64), (c) => c.charCodeAt(0));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return ok({ slug, stored_b64_len: row.image_base64.length, sha256: hex });
}
