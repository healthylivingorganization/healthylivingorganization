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
CREATE INDEX IF NOT EXISTS idx_supporters_email ON supporters(email);CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_blog_submissions_status ON blog_submissions(status);
CREATE INDEX IF NOT EXISTS idx_community_ads_status ON community_ads(status);
CREATE INDEX IF NOT EXISTS idx_donation_intents_created ON donation_intents(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_created ON ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_type ON ledger(type);

-- Smile Points (site-internal loyalty points, v1 — Dec 2026).
-- Points are a number in HLO's own database, tied to the supporter
-- account. They are NOT money, NOT a token, NOT crypto: they have no
-- cash value, cannot be transferred between supporters, cannot be
-- cashed out, and are not property. They NEVER touch the `ledger`
-- table (real dollars only) or the Donate flow.
-- Balance is always SUM(delta) for a supporter — there is no cached
-- balance column to drift. Nothing is ever deleted: a mistaken award
-- is fixed with a negative row (reason 'admin_revoke').
-- The unique index is the anti-double-award lock. NOTE: ref_type and
-- ref_id must ALWAYS be non-NULL — SQLite treats NULLs in a unique
-- index as distinct, so a NULL ref would not block a duplicate.
-- ref_id MUST include the date for daily awards (e.g. 'memory:2026-12-10')
-- or a player could only ever earn once per game, ever.
CREATE TABLE IF NOT EXISTS points_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  supporter_id INTEGER NOT NULL,
  delta        INTEGER NOT NULL,          -- +50 earn, -100 spend; never 0
  reason       TEXT NOT NULL,             -- 'register', 'game_day', 'redeem', 'admin_grant', 'admin_revoke'
  ref_type     TEXT NOT NULL,             -- 'welcome', 'game', 'perk', 'admin'
  ref_id       TEXT NOT NULL,             -- e.g. 'welcome', 'memory:2026-12-10', 'early-access'
  note         TEXT,                      -- human-readable, shown on the points page
  created_by   TEXT,                      -- 'system' or the admin email that granted/revoked it
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (supporter_id) REFERENCES supporters(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_points_once
  ON points_events(supporter_id, reason, ref_type, ref_id);
CREATE INDEX IF NOT EXISTS idx_points_supporter ON points_events(supporter_id);
CREATE INDEX IF NOT EXISTS idx_points_created ON points_events(created_at);

-- Smile City games (board game, v1 — Dec 2026). One row per game vs the
-- computer. The server is authoritative: the full game state (positions,
-- cash, properties, finance summary, seed) lives here as JSON, and the
-- client only renders what the server returns. Dice rolls use the stored
-- seed + a counter, so the client can never predict or forge a roll.
-- state never leaves the server except through publicState(), which
-- strips the seed. Points are paid only by /api/points/earn (reason
-- 'board_game') after it checks this row: finished, >= 10 turns, and
-- (for a win) winner = 'you'.
CREATE TABLE IF NOT EXISTS smile_city_games (
  id         TEXT PRIMARY KEY,            -- e.g. 'SC-A1B2C3D4E5F6'
  user_id    INTEGER NOT NULL,
  difficulty TEXT NOT NULL,              -- 'friendly' | 'smart' | 'expert'
  tier       TEXT NOT NULL,              -- 'modest' | 'comfortable' | 'higher'
  state      TEXT NOT NULL,              -- JSON game state
  status     TEXT NOT NULL DEFAULT 'active', -- 'active' | 'finished'
  winner     TEXT,                       -- 'you' | 'bot' | 'draw' | NULL
  turns      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES supporters(id)
);
CREATE INDEX IF NOT EXISTS idx_smile_city_user ON smile_city_games(user_id);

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
-- Finance Tracker app (free, for everyone). Users' own income/expense
-- records. Amounts are stored in CENTS (integers) — never floats.
-- Receipt/invoice PHOTOS never reach D1: they stay in the user's browser
-- (IndexedDB). photo_id is only the local IndexedDB key, never a URL.
-- Every row carries user_id; every query must filter by it.
CREATE TABLE IF NOT EXISTS finance_categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL,
  color      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, name, kind)
);

CREATE TABLE IF NOT EXISTS finance_transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  category_id  INTEGER,
  kind         TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency     TEXT NOT NULL DEFAULT 'USD',
  txn_date     TEXT NOT NULL,
  vendor       TEXT,
  note         TEXT,
  photo_id     TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES finance_categories(id)
);

CREATE INDEX IF NOT EXISTS idx_finance_categories_user ON finance_categories(user_id);
CREATE INDEX IF NOT EXISTS idx_finance_txn_user_date ON finance_transactions(user_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_finance_txn_user_category ON finance_transactions(user_id, category_id);
