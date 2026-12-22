// GET /api/fundraisers/:slug/image — serve a host-uploaded campaign picture.
// POST /api/fundraisers/:slug/image — upload a picture for a pending campaign.
//
// Uploaded pictures live in D1 itself, in the fundraiser_images table
// (slug, image_base64, content_type) — no R2, no extra binding, no card
// on file anywhere, no dashboard step: the D1 binding the site already
// has is all this needs. The client resizes pictures to ~300 KB JPEG in
// the browser first, so a stored picture is about 400 KB of base64.
// A picture only goes live with its campaign: GET serves it to everyone
// once the campaign is approved, and to the site owner only while it is
// still waiting for review (so the moderation page can preview it).
// POST accepts it only while the campaign is still 'pending' and only
// once — a picture already uploaded cannot be replaced through this
// endpoint; the moderator can reject the campaign instead. The preset
// picture stays the fallback whenever no upload exists.
//
// Why D1 and not R2: Cloudflare R2 needs a payment method on file to
// activate, even at its $0 free tier, and HLO keeps no card on file.
// The D1 write path was tested for real (December 2026): a 421 KB JPEG
// and a 738 KB JPEG both round-tripped byte-for-byte through bound
// parameters (SHA-256 matched). Note the D1 REST API itself refuses SQL
// statements over ~50–100 KB, so big pictures can only be written by
// this endpoint (bound parameters), never by a raw-SQL admin query —
// reads through the REST API work fine, so backups still export them.
import { ok, fail, str, rateLimited, dbOrFail, requireAdmin } from "../../_lib.js";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Server cap: the form resizes pictures to ~300 KB in the browser first;
// this is a safety net for anyone posting to the API directly.
const MAX_BYTES = 1024 * 1024; // 1 MB
const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function bytesToBase64(bytes) {
  let binary = "";
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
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
  const campaign = await db
    .prepare("SELECT status FROM fundraisers WHERE slug = ?")
    .bind(slug)
    .first();
  if (!campaign) return fail("That fundraiser was not found.", 404);
  if (campaign.status !== "approved") {
    // Still waiting for review (or rejected): only the site owner may
    // see the picture, so the moderation page can preview it. Anyone
    // else gets the same 404 as for an unknown fundraiser.
    const { error } = await requireAdmin(context.request, db);
    if (error) return fail("That fundraiser was not found.", 404);
  }
  const row = await db
    .prepare("SELECT image_base64, content_type FROM fundraiser_images WHERE slug = ?")
    .bind(slug)
    .first();
  if (!row || !row.image_base64) return fail("That fundraiser was not found.", 404);
  let bytes;
  try {
    bytes = base64ToBytes(row.image_base64);
  } catch {
    return fail("That fundraiser was not found.", 404);
  }
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": row.content_type || "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // Approved pictures are public; a pending/rejected one was served
      // only to the admin above and must never enter a shared cache.
      "Cache-Control":
        campaign.status === "approved"
          ? "public, max-age=86400"
          : "private, no-store",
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
    .prepare("SELECT id FROM fundraisers WHERE slug = ? AND status = 'pending'")
    .bind(slug)
    .first();
  if (!row) return fail("That fundraiser was not found, or it is no longer waiting for review.", 404);
  const existing = await db
    .prepare("SELECT slug FROM fundraiser_images WHERE slug = ?")
    .bind(slug)
    .first();
  if (existing) {
    return fail("A picture has already been uploaded for this fundraiser.", 409);
  }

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

  // Atomic claim: insert only if the campaign is still pending. A second
  // upload for the same slug hits the primary key and is a 409.
  const b64 = bytesToBase64(bytes);
  const contentType = "image/" + (ext === "jpg" ? "jpeg" : ext);
  let result;
  try {
    result = await db
      .prepare(
        "INSERT INTO fundraiser_images (slug, image_base64, content_type) " +
          "SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM fundraisers WHERE slug = ? AND status = 'pending')"
      )
      .bind(slug, b64, contentType, slug)
      .run();
  } catch {
    return fail("A picture has already been uploaded for this fundraiser.", 409);
  }
  if (!result || !result.meta || result.meta.changes === 0) {
    return fail("A picture has already been uploaded for this fundraiser, or it is no longer waiting for review.", 409);
  }
  return ok({
    message: "Your picture was uploaded — it will show on your campaign page once the fundraiser is approved.",
    image_url: "/api/fundraisers/" + slug + "/image",
  });
}
