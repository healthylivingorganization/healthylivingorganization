// GET /api/fundraisers/:slug/image — serve a host-uploaded campaign picture.
// POST /api/fundraisers/:slug/image — upload a picture for a pending campaign.
//
// Uploaded pictures live in Cloudflare R2 (binding R2, key
// fundraisers/<slug>.<ext>); the fundraisers row stores that key in
// image_key. A picture only goes live with its campaign: GET serves it
// only for APPROVED campaigns, and POST accepts it only while the
// campaign is still 'pending' (and only once — a picture already
// uploaded cannot be replaced through this endpoint; the moderator can
// reject the campaign instead). The preset picture stays the fallback
// whenever no upload exists.
//
// If the R2 binding is missing (not set up yet), POST answers 503 with a
// plain message and the form falls back to the preset picture — the
// campaign itself is still created. Nothing is faked: the endpoint
// never pretends an upload worked when it did not.
import { ok, fail, str, rateLimited, dbOrFail } from "../../_lib.js";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Server cap: the form resizes pictures to ~300 KB in the browser first;
// this is a safety net for anyone posting to the API directly.
const MAX_BYTES = 1024 * 1024; // 1 MB
const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function r2OrFail(context) {
  const r2 = context.env ? context.env.R2 : null;
  if (!r2) {
    return fail(
      "Image uploads are not set up yet — choose a preset picture for now. Your fundraiser itself was still created.",
      503
    );
  }
  return null;
}

// Real file check: the declared content-type is client-supplied, so the
// first bytes must match the format too. Returns the extension or null.
function sniffType(bytes) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "webp";
  return null;
}

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const slug = str(context.params.slug, 80);
  if (!SLUG_RE.test(slug)) return fail("That fundraiser was not found.", 404);
  const row = await db
    .prepare("SELECT image_key FROM fundraisers WHERE slug = ? AND status = 'approved'")
    .bind(slug)
    .first();
  if (!row || !row.image_key) return fail("That fundraiser was not found.", 404);
  const missing = r2OrFail(context);
  if (missing) return missing;
  const obj = await context.env.R2.get(row.image_key);
  if (!obj) return fail("That fundraiser was not found.", 404);
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": obj.httpMetadata && obj.httpMetadata.contentType ? obj.httpMetadata.contentType : "image/jpeg",
      "Cache-Control": "public, max-age=86400",
    },
  });
}

export async function onRequestPost(context) {
  if (rateLimited(context.request, "fundraiser-image")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const slug = str(context.params.slug, 80);
  if (!SLUG_RE.test(slug)) return fail("That fundraiser was not found, or it is no longer waiting for review.", 404);
  const row = await db
    .prepare("SELECT id, image_key FROM fundraisers WHERE slug = ? AND status = 'pending'")
    .bind(slug)
    .first();
  if (!row) return fail("That fundraiser was not found, or it is no longer waiting for review.", 404);
  if (row.image_key) {
    return fail("A picture has already been uploaded for this fundraiser.", 409);
  }
  const missing = r2OrFail(context);
  if (missing) return missing;

  let file = null;
  try {
    const form = await context.request.formData();
    file = form.get("image");
  } catch {
    return fail("Please choose a picture to upload.", 400);
  }
  if (!file || typeof file.size !== "number" || file.size === 0) {
    return fail("Please choose a picture to upload.", 400);
  }
  if (file.size > MAX_BYTES) {
    return fail("That picture is too large — please use one under 1 MB (the form resizes it for you).", 400);
  }
  const declared = (file.type || "").toLowerCase();
  if (!ALLOWED_TYPES[declared]) {
    return fail("Please upload a JPG, PNG, or WebP picture.", 400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffType(bytes);
  if (!ext || ALLOWED_TYPES[declared] !== ext) {
    return fail("That file does not look like a picture — please upload a real JPG, PNG, or WebP.", 400);
  }

  const key = "fundraisers/" + slug + "." + ext;
  try {
    await context.env.R2.put(key, bytes, {
      httpMetadata: { contentType: "image/" + (ext === "jpg" ? "jpeg" : ext) },
    });
  } catch {
    return fail("Could not store the picture — please try again, or choose a preset picture.", 503);
  }
  // Guard the one-upload rule atomically: only claim the row if it is
  // still pending with no picture. If the claim fails, remove the object
  // we just stored so no orphaned file is left behind.
  const result = await db
    .prepare("UPDATE fundraisers SET image_key = ? WHERE slug = ? AND status = 'pending' AND image_key IS NULL")
    .bind(key, slug)
    .run();
  if (!result || !result.meta || result.meta.changes === 0) {
    try {
      await context.env.R2.delete(key);
    } catch {
      /* best effort cleanup; the orphaned key is never referenced */
    }
    return fail("A picture has already been uploaded for this fundraiser.", 409);
  }
  return ok({
    message: "Your picture was uploaded — it will show on your campaign page once the fundraiser is approved.",
    image_url: "/api/fundraisers/" + slug + "/image",
  });
}
