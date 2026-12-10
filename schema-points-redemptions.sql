CREATE TABLE IF NOT EXISTS points_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  supporter_id INTEGER NOT NULL,
  perk TEXT NOT NULL,
  points_spent INTEGER NOT NULL,
  event_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  redeemed_at TEXT,
  redeemed_by TEXT,
  FOREIGN KEY (supporter_id) REFERENCES supporters(id)
);
CREATE INDEX IF NOT EXISTS idx_redemptions_code ON points_redemptions(code);
CREATE INDEX IF NOT EXISTS idx_redemptions_supporter ON points_redemptions(supporter_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_status ON points_redemptions(status);
