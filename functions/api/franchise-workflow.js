// POST /api/franchise-workflow
// Actions: status | sign_nda | submit_options_financial
// Token comes from the automated email link (or, in preview, the form
// success screen). Only its SHA-256 hash is stored.
import { ok, fail, readBody, str, rateLimited, dbOrFail, queueContactAutoReply, ADMIN_EMAIL } from "./_lib.js";
import {
  ensureFranchiseWorkflowTable, workflowByToken, publicWorkflow, cleanChoice,
  FRANCHISE_OFFER_SUBJECT, FRANCHISE_REVIEW_SUBJECT, NDA_VERSION,
} from "./_franchise-workflow.js";

const UNIT_OPTIONS = ["One Mobile Sauna", "More than one Mobile Sauna", "Not sure yet"];
const OPERATOR_OPTIONS = ["Operate it myself", "Hire an operator/manager", "Partner with someone", "Not sure yet"];
const TIMELINES = ["Just learning", "Within 1 year", "1-3 years", "Later / not sure"];
const CAPITAL_RANGES = ["Under $25,000", "$25,000-$50,000", "$50,000-$100,000", "$100,000-$250,000", "Over $250,000", "Prefer to discuss"];
const NET_WORTH_RANGES = ["Under $50,000", "$50,000-$100,000", "$100,000-$250,000", "$250,000-$500,000", "Over $500,000", "Prefer to discuss"];
const FINANCING = ["Cash available", "Part cash, part financing", "Financing needed", "Not sure yet"];

export async function onRequestPost(context) {
  if (rateLimited(context.request, "franchise-workflow")) {
    return fail("Too many attempts — please wait a minute and try again.", 429);
  }
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;
  const body = await readBody(context.request);
  const action = str(body.action, 40);
  const row = await workflowByToken(db, body.token);
  if (!row) return fail("This link is not valid or has expired. Please email healthylivingorganization@outlook.com for a new link.", 404);

  if (action === "status") return ok({ workflow: publicWorkflow(row) });

  if (action === "sign_nda") {
    if (row.stage !== "nda_pending") return ok({ workflow: publicWorkflow(row), message: "The confidentiality agreement is already signed." });
    const signedName = str(body.signed_name, 160);
    if (signedName.length < 2) return fail("Please type your full legal name as your electronic signature.");
    if (body.agree !== "yes" && body.agree !== true) return fail("Please check the box agreeing to the confidentiality agreement.");
    await db.prepare(
      "UPDATE franchise_workflow SET stage='nda_signed', nda_version=?, signed_name=?, signed_at=datetime('now'), updated_at=datetime('now') WHERE id=?"
    ).bind(NDA_VERSION, signedName, row.id).run();
    // Automated next email: offer PDF attached by the Outlook bot.
    // held_preview = built and queued, but the bot will not send it until
    // Nikita approves the NDA/email wording and activation flips it pending.
    const queued = await queueContactAutoReply(db, null, row.name, row.email, FRANCHISE_OFFER_SUBJECT,
      { kind: "franchise_offer", refId: row.id, status: "held_preview" });
    const updated = await workflowByToken(db, body.token);
    return ok({
      workflow: publicWorkflow(updated),
      offer_email_queued: queued,
      message: "Thank you — the confidentiality agreement is signed. The Mobile Sauna franchise information pack (PDF offer) is the next automated email, with questions about the franchise options you want. Please add healthylivingorganization@outlook.com to your contacts and safe senders, and check junk/spam.",
    });
  }

  if (action === "submit_options_financial") {
    if (!["nda_signed", "offer_sent", "options_submitted"].includes(row.stage)) {
      return fail("Please sign the confidentiality agreement first.");
    }
    const options = {
      units: cleanChoice(body.units, UNIT_OPTIONS),
      operator: cleanChoice(body.operator, OPERATOR_OPTIONS),
      territory: str(body.territory, 200),
      timeline: cleanChoice(body.timeline, TIMELINES),
      venues: str(body.venues, 1000),
      questions: str(body.questions, 2000),
    };
    const financial = {
      liquid_capital_range: cleanChoice(body.liquid_capital_range, CAPITAL_RANGES),
      net_worth_range: cleanChoice(body.net_worth_range, NET_WORTH_RANGES),
      financing: cleanChoice(body.financing, FINANCING),
      experience: str(body.financial_experience, 1000),
    };
    if (!options.units || !options.territory || !financial.liquid_capital_range || !financial.financing) {
      return fail("Please answer the unit, territory, liquid-capital range, and financing questions.");
    }
    if (body.financial_consent !== "yes" && body.financial_consent !== true) {
      return fail("Please confirm these ranges are a good-faith self-report for review only.");
    }
    await db.prepare(
      "UPDATE franchise_workflow SET stage='financial_submitted', options_json=?, financial_json=?, disclosure_status='awaiting_hlo_financial_review', updated_at=datetime('now') WHERE id=?"
    ).bind(JSON.stringify(options), JSON.stringify(financial), row.id).run();
    const queued = await queueContactAutoReply(db, null, "Healthy Living Organization", ADMIN_EMAIL, FRANCHISE_REVIEW_SUBJECT,
      { kind: "franchise_review", refId: row.id, status: "held_preview", skipPerEmailCap: true });
    const updated = await workflowByToken(db, body.token);
    return ok({
      workflow: publicWorkflow(updated),
      review_notification_queued: queued,
      message: "Thank you. HLO will check financial ability from these ranges first. The formal disclosure documents (FDD) are shared only after that check, before any real franchise offer or payment. No bank, tax, or ID documents are asked at this stage.",
    });
  }

  return fail("Unknown action.");
}
