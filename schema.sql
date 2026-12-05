-- Healthy Living Organization — D1 database schema (Cloudflare D1 / SQLite)
--
-- Apply with:
--   wrangler d1 execute hlo-db --file=schema.sql
-- or paste into the Cloudflare dashboard: Workers & Pages -> D1 -> hlo-db -> Console.
--
-- Rules baked into this schema:
--   * Passwords are NEVER stored here in plain text. supporters.password_hash
--     holds "salt:hash" (SHA-256 + per-user random salt, made server-side in
--     functions/api/register.js). Never put a plain password in this table.
--   * NEVER store card numbers or any payment data. donation_intents records
--     only the donor's *intent* (amount, frequency, designation, optional
--     name/email) — no payment is taken by this site.
--   * created_at is TEXT in UTC, set by SQLite with datetime('now').
--   * Blog submissions and community ads start as status 'pending' and are
--     only published after a human moderator approves them.

CREATE TABLE IF NOT EXISTS supporters (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  interests     TEXT,
  consent       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES supporters(id)
);
-- A session token is a random 64-hex-character string, issued by
-- POST /api/signin, valid for 30 days (expires_at is epoch seconds).
-- Tokens are checked by GET /api/session and the /api/admin/* endpoints;
-- POST /api/signout deletes the token. No cookies are used.

CREATE TABLE IF NOT EXISTS donation_intents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  amount_cents INTEGER NOT NULL,
  frequency   TEXT NOT NULL,
  designation TEXT NOT NULL,
  name        TEXT,
  email       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS blog_submissions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sauna_preorders (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  accessory  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sauna_waiting_list (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  town       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS community_ads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  contact_name  TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_proposals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  idea       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vendor_inquiries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  company    TEXT,
  offer      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS franchise_inquiries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  town       TEXT NOT NULL,
  message    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS corporate_inquiries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  company    TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS partnership_inquiries (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL,
  organization TEXT NOT NULL,
  message      TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Accounting ledger (the CFO's books). Every real dollar in or out is one
-- row. Amounts are stored in CENTS (integers) — never floats. type is
-- 'donation' (money in) or 'expense' (money out). project is one of the
-- six project slugs or 'general'. The ledger starts EMPTY: HLO has no
-- recorded donations or expenses yet — never seed invented rows.
CREATE TABLE IF NOT EXISTS ledger (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  type         TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency     TEXT NOT NULL DEFAULT 'USD',
  category     TEXT,
  project      TEXT,
  note         TEXT,
  created_by   TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Helpful indexes (lookups moderators/admins will actually run).
CREATE INDEX IF NOT EXISTS idx_supporters_email ON supporters(email);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_blog_submissions_status ON blog_submissions(status);
CREATE INDEX IF NOT EXISTS idx_community_ads_status ON community_ads(status);
CREATE INDEX IF NOT EXISTS idx_donation_intents_created ON donation_intents(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_created ON ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_type ON ledger(type);

-- Peer-to-peer fundraisers. One row per supporter-hosted campaign
-- (birthday, gathering, challenge). Like blog submissions and community
-- ads, a campaign starts as status 'pending' and is only published after
-- a human moderator approves it. goal_cents is NULL when the host sets
-- no goal. image is a preset key (birthday|gathering|challenge) — hosts
-- pick one of HLO's own images, or upload their own. An uploaded picture
-- is stored in D1 itself, in the fundraiser_images table below (base64,
-- about 400 KB per picture); no R2, no extra binding, no card on file.
-- created_by holds the host's email (never shown publicly). raised_cents
-- is NOT stored: HLO has no per-campaign donation tracking yet, so every
-- campaign page honestly shows $0 raised until a real donation is
-- recorded. NOTE: production D1 still carries an unused image_key column
-- on this table, left over from an earlier R2 plan — it is always NULL
-- and nothing reads it; fresh databases do not get it.
CREATE TABLE IF NOT EXISTS fundraisers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  host_name  TEXT NOT NULL,
  type       TEXT NOT NULL,
  story      TEXT NOT NULL,
  goal_cents INTEGER,
  image      TEXT NOT NULL DEFAULT 'birthday',
  status     TEXT NOT NULL DEFAULT 'pending',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Host-uploaded campaign pictures, stored in D1 as base64 (see the note
-- in functions/api/fundraisers/[slug]/image.js for why D1 and not R2,
-- and for the size limits that were tested). One row per campaign; the
-- row only goes live with its campaign, and the moderation page previews
-- it while the campaign is still pending. Backups export this table like
-- any other, so each stored picture adds ~400 KB to a snapshot.
CREATE TABLE IF NOT EXISTS fundraiser_images (
  slug         TEXT PRIMARY KEY,
  image_base64 TEXT NOT NULL,
  content_type TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_fundraisers_slug ON fundraisers(slug);
CREATE INDEX IF NOT EXISTS idx_fundraisers_status ON fundraisers(status);
-- Surveys (Phase 1: on-site surveys only; no email is sent by this MVP).
-- Privacy by design: survey_responses has NO email column and stores no
-- name. user_id is NULL for anonymous responses; name_attached is 1 only
-- when a signed-in respondent ticked "attach my name" for that response.
-- supporters.survey_opt_in is set only from the registration checkbox
-- (unchecked by default); existing users are NOT opted in.
CREATE TABLE IF NOT EXISTS surveys (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'draft',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS survey_questions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  survey_id  INTEGER NOT NULL,
  position   INTEGER NOT NULL,
  question   TEXT NOT NULL,
  type       TEXT NOT NULL,
  options    TEXT,
  FOREIGN KEY (survey_id) REFERENCES surveys(id)
);

CREATE TABLE IF NOT EXISTS survey_responses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  survey_id     INTEGER NOT NULL,
  user_id       INTEGER,
  name_attached INTEGER NOT NULL DEFAULT 0,
  answers       TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (survey_id) REFERENCES surveys(id),
  FOREIGN KEY (user_id) REFERENCES supporters(id)
);

-- One-time migration for databases created before the surveys feature:
-- adds the opt-in flag to existing supporter rows (default 0 = not opted
-- in). If this column already exists, skip this statement — SQLite has no
-- "ADD COLUMN IF NOT EXISTS", so re-running it on a migrated database
-- errors; the CREATE TABLEs and indexes above are safe to re-run.
ALTER TABLE supporters ADD COLUMN survey_opt_in INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_survey_questions_survey ON survey_questions(survey_id);
CREATE INDEX IF NOT EXISTS idx_survey_responses_survey ON survey_responses(survey_id);
CREATE INDEX IF NOT EXISTS idx_survey_responses_user ON survey_responses(survey_id, user_id);
