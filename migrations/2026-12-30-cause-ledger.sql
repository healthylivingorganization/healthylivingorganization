-- Cause ledger (preview branch preview-cause-ledger-dec30, 2026-12-30).
-- Additive only: three new tables, nothing existing is altered.
-- Public total per cause = SUM(amount_cents) WHERE status='succeeded'
--   AND is_test=0 AND public_counted=1.
-- No card data, no donor email in donations (hash only); the thank-you
-- queue holds the recipient email only until the sender clears it.

CREATE TABLE IF NOT EXISTS donations (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  provider            TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL UNIQUE,
  provider_event_id   TEXT,
  donor_email_hash    TEXT,
  amount_cents        INTEGER NOT NULL,
  currency            TEXT NOT NULL DEFAULT 'USD',
  cause_code          TEXT NOT NULL DEFAULT 'general',
  cause_source        TEXT NOT NULL DEFAULT 'default_general',
  cause_conflict      INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'succeeded',
  is_test             INTEGER NOT NULL DEFAULT 0,
  public_counted      INTEGER NOT NULL DEFAULT 0,
  thankyou_sent_at    TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  livemode     INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'received',
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  processed_at TEXT
);

CREATE TABLE IF NOT EXISTS thankyou_queue (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  donation_id      INTEGER NOT NULL UNIQUE,
  channel          TEXT NOT NULL DEFAULT 'email',
  recipient_email  TEXT,
  status           TEXT NOT NULL DEFAULT 'held_approval',
  template_version TEXT NOT NULL DEFAULT 'v1-awaiting-approval',
  attempts         INTEGER NOT NULL DEFAULT 0,
  last_error       TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at          TEXT,
  FOREIGN KEY (donation_id) REFERENCES donations(id)
);

CREATE INDEX IF NOT EXISTS idx_donations_cause ON donations(cause_code, status, is_test, public_counted);
CREATE INDEX IF NOT EXISTS idx_thankyou_status ON thankyou_queue(status);
