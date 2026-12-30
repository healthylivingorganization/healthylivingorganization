// Franchise NDA -> offer PDF -> options/financial check -> disclosure review.
// Preview build 2026-12-30. Email rows are queued held_preview until Nikita
// approves the NDA/email wording and the Outlook bot templates are activated.
import { str } from "./_lib.js";

export const FRANCHISE_NDA_SUBJECT = "Mobile Sauna franchise — please sign the confidentiality agreement";
export const FRANCHISE_OFFER_SUBJECT = "Mobile Sauna franchise information pack";
export const FRANCHISE_REVIEW_SUBJECT = "Franchise applicant ready for financial review — Healthy Living Organization";
export const NDA_VERSION = "franchise-nda-draft-2026-12-30-v1";

export async function ensureFranchiseWorkflowTable(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS franchise_workflow (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, inquiry_id INTEGER, " +
    "name TEXT NOT NULL, email TEXT NOT NULL, town TEXT, " +
    "token_hash TEXT NOT NULL UNIQUE, stage TEXT NOT NULL DEFAULT 'nda_pending', " +
    "nda_version TEXT, signed_name TEXT, signed_at TEXT, " +
    "options_json TEXT, financial_json TEXT, disclosure_status TEXT NOT NULL DEFAULT 'not_started', " +
    "created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), " +
    "expires_at TEXT NOT NULL DEFAULT (datetime('now', '+30 days')))"
  ).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_franchise_workflow_email_stage ON franchise_workflow(email, stage)").run();
}

export function newWorkflowToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function tokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token || "")));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function workflowByToken(db, token) {
  if (!/^[a-f0-9]{64}$/i.test(String(token || ""))) return null;
  await ensureFranchiseWorkflowTable(db);
  return db.prepare(
    "SELECT id, inquiry_id, name, email, town, stage, nda_version, signed_name, signed_at, " +
    "options_json, financial_json, disclosure_status, created_at, updated_at, expires_at " +
    "FROM franchise_workflow WHERE token_hash = ? AND expires_at > datetime('now') LIMIT 1"
  ).bind(await tokenHash(token)).first();
}

export function publicWorkflow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    town: row.town,
    stage: row.stage,
    nda_version: row.nda_version,
    signed_at: row.signed_at,
    disclosure_status: row.disclosure_status,
    expires_at: row.expires_at,
  };
}

export function cleanChoice(value, allowed) {
  const v = str(value, 120);
  return allowed.includes(v) ? v : "";
}
