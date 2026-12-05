-- Hook tests: 2-3 trial reels of the same video with different hooks; the winner is re-posted as a normal reel.
-- Run once (ALTER TABLE ADD COLUMN is not repeatable).
CREATE TABLE IF NOT EXISTS tests (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  title              TEXT,
  slug               TEXT,
  keyword            TEXT,
  caption            TEXT,               -- caption for the winner post
  decide_after_hours REAL DEFAULT 24,    -- counted from the last trial going live
  winner_at          TEXT,               -- ISO UTC: publish the winner no earlier than this (null = right after deciding)
  auto_publish       INTEGER DEFAULT 1,
  status             TEXT DEFAULT 'running', -- running | decided | failed | cancelled
  decided_at         TEXT,
  winner_post_id     INTEGER,            -- the trial that won
  winner_publish_id  INTEGER,            -- the normal-reel post created from it
  reason             TEXT,
  scores             TEXT,               -- JSON snapshot used for the decision
  created_at         TEXT,
  updated_at         TEXT
);
ALTER TABLE posts ADD COLUMN test_id INTEGER;
ALTER TABLE posts ADD COLUMN hook TEXT;
ALTER TABLE posts ADD COLUMN role TEXT;      -- single | trial | winner
ALTER TABLE media ADD COLUMN total_watch_ms INTEGER;
ALTER TABLE media ADD COLUMN avg_watch_ms INTEGER;
ALTER TABLE media ADD COLUMN likes_i INTEGER;
ALTER TABLE media ADD COLUMN comments_i INTEGER;
CREATE INDEX IF NOT EXISTS posts_test ON posts (test_id);
