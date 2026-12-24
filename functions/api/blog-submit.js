// POST /api/blog-submit — a visitor's blog post submission.
// Body (JSON or form): { name, title, body }
// Saved with status 'pending': it is held for human moderation and is NOT
// published automatically.
import { ok, fail, readBody, str, requireFields, rateLimited, dbOrFail, recordLead } from "./_lib.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "blog-submit")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "title", "body"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const title = str(body.title, 200);
  const postBody = str(body.body, 5000);
  if (name.length < 2) return fail("Please enter your name.");
  if (title.length < 2) return fail("Please give your post a title.");
  if (postBody.length < 10) return fail("Please write a little more for your post.");

  await db
    .prepare("INSERT INTO blog_submissions (name, title, body, status) VALUES (?, ?, ?, 'pending')")
    .bind(name, title, postBody)
    .run();

  await recordLead(db, body, "blog-submission", name, '', title);
  return ok({ message: "Thank you! Your post was submitted and is waiting for review before it appears on the blog." });
}
