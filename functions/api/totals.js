// GET /api/totals — public money totals, straight from the admin ledger.
// No auth, no PII: only sums. The Transparency page renders these live, so
// the figures update themselves the day the first gift or expense is recorded.
// A gift recorded in the ledger appears here immediately; nothing is cached.
// Returns: { ok, donations_cents, expenses_cents, balance_cents,
//            by_project: { general, sauna, teachings, law, scholarships,
//                          housing, hud }, as_of }
import { ok, dbOrFail } from "./_lib.js";

const PROJECTS = ["general", "sauna", "teachings", "law", "scholarships", "housing", "hud"];
// The admin ledger stores long project slugs (see admin/ledger.js);
// map them to the short keys the Transparency page renders.
const PROJECT_ALIASES = {
  "mobile-sauna": "sauna",
  "health-teachings": "teachings",
  "law-clinic": "law",
  "rural-housing": "housing",
  "hud-housing": "hud",
};

export async function onRequestGet(context) {
  const dbMissing = dbOrFail(context);
  if (dbMissing) return dbMissing;
  const db = context.env.DB;

  const rows = await db
    .prepare("SELECT type, project, SUM(amount_cents) AS total FROM ledger GROUP BY type, project")
    .all();

  let donations = 0;
  let expenses = 0;
  const byProject = {};
  for (const p of PROJECTS) byProject[p] = 0;
  for (const r of rows.results || []) {
    const total = Number(r.total) || 0;
    const key = PROJECT_ALIASES[r.project] || r.project;
    const project = PROJECTS.includes(key) ? key : "general";
    if (r.type === "donation") {
      donations += total;
      byProject[project] += total;
    } else if (r.type === "expense") {
      expenses += total;
    }
  }

  return ok({
    donations_cents: donations,
    expenses_cents: expenses,
    balance_cents: donations - expenses,
    by_project: byProject,
    as_of: new Date().toISOString().slice(0, 10),
  });
}
