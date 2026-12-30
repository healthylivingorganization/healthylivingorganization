// POST /api/franchise — franchise interest list + application.
// Application starts the automated workflow (preview build 2026-12-30):
// inquiry -> NDA email/link -> signed NDA -> offer PDF email + options
// questions -> financial-ability ranges -> HLO review -> disclosure (FDD)
// only after the financial check. Email rows are held_preview until Nikita
// approves the NDA/email wording and activation flips them to pending.
import { ok, fail, readBody, isEmail, str, requireFields, rateLimited, dbOrFail, recordLead, queueContactAutoReply, ADMIN_EMAIL } from "./_lib.js";
import { ensureFranchiseWorkflowTable, newWorkflowToken, tokenHash, FRANCHISE_NDA_SUBJECT, FRANCHISE_REVIEW_SUBJECT } from "./_franchise-workflow.js";

export async function onRequestPost(context) {
  if (rateLimited(context.request, "franchise")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const body = await readBody(context.request);
  const missing = requireFields(body, ["name", "email", "town"]);
  if (missing) return fail(missing);
  const name = str(body.name, 200);
  const email = str(body.email, 254).toLowerCase();
  const town = str(body.town, 200);
  const kind = body.kind === "application" ? "application" : "interest";
  if (kind === "application" && body.consent !== "yes" && body.consent !== true) {
    return fail("Please confirm you understand this is an application to start a conversation only.");
  }
  const extra = [["Phone",body.phone],["Timeline",body.timeline],["Experience",body.experience],["Venues",body.venues],["Hours/week",body.hours]]
    .filter(([,v])=>v).map(([k,v])=>k+": "+str(v,1000)).join("\n");
  const message = ["["+kind.toUpperCase()+"]", body.message ? str(body.message,5000) : "", extra].filter(Boolean).join("\n\n");
  if (name.length < 2) return fail("Please enter your name.");
  if (!isEmail(email)) return fail("Please enter a valid email address.");
  if (town.length < 2) return fail("Please tell us where you would like to run a sauna.");

  const inserted = await db
    .prepare("INSERT INTO franchise_inquiries (name, email, town, message) VALUES (?, ?, ?, ?)")
    .bind(name, email, town, message)
    .run();
  const inquiryId = inserted?.meta?.last_row_id || null;
  await recordLead(db, body, "franchise", name, email, town);

  if (kind !== "application") {
    return ok({ message: "Thank you! You are on the franchise interest list." });
  }

  await ensureFranchiseWorkflowTable(db);
  const token = newWorkflowToken();
  const workflow = await db.prepare(
    "INSERT INTO franchise_workflow (inquiry_id, name, email, town, token_hash, stage) VALUES (?, ?, ?, ?, ?, 'nda_pending')"
  ).bind(inquiryId, name, email, town, await tokenHash(token)).run();
  const workflowId = workflow?.meta?.last_row_id || null;

  const ndaQueued = await queueContactAutoReply(db, null, name, email, FRANCHISE_NDA_SUBJECT,
    { kind: "franchise_nda", refId: workflowId, status: "held_preview" });
  const notifyQueued = await queueContactAutoReply(db, null, "Healthy Living Organization", ADMIN_EMAIL, FRANCHISE_REVIEW_SUBJECT,
    { kind: "franchise_application_notification", refId: workflowId, status: "held_preview", skipPerEmailCap: true });

  return ok({
    message: "Thank you! Your franchise application was received. Next step: sign the confidentiality agreement (NDA). After that, the franchise information pack (PDF offer) and option questions follow by automated email. Please add healthylivingorganization@outlook.com to your contacts and safe senders, and check junk/spam.",
    workflow_url: "/franchise-workflow?token=" + token,
    nda_email_queued: ndaQueued,
    notification_queued: notifyQueued,
  });
}
