-- DataVidhya Instagram automation — D1 schema (v2)
-- v1 tables held no real data, so they are dropped and recreated.
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS events;

-- Every post/reel we have seen, with its comment-to-DM rule and latest metrics
CREATE TABLE IF NOT EXISTS media (
  media_id      TEXT PRIMARY KEY,
  caption       TEXT,
  keyword       TEXT,               -- rule: which pack this reel sends (null = no DMs)
  keyword_raw   TEXT,               -- word found after "Comment" in the caption, even if unknown
  rule_source   TEXT DEFAULT 'caption', -- caption | manual
  enabled       INTEGER DEFAULT 1,
  permalink     TEXT,
  media_type    TEXT,
  product_type  TEXT,               -- REELS | FEED | STORY
  thumbnail_url TEXT,
  posted_at     TEXT,
  likes INTEGER, comments INTEGER, views INTEGER, reach INTEGER, saves INTEGER, shares INTEGER, interactions INTEGER,
  metrics_at    TEXT,
  updated_at    TEXT,
  total_watch_ms INTEGER,
  avg_watch_ms  INTEGER,
  likes_i       INTEGER,
  comments_i    INTEGER
);

-- Every comment processed (dedupe)
CREATE TABLE IF NOT EXISTS comments (
  comment_id   TEXT PRIMARY KEY,
  media_id     TEXT,
  commenter_id TEXT,
  username     TEXT,
  text         TEXT,
  created_at   TEXT
);

-- One lead per person per reel
CREATE TABLE IF NOT EXISTS leads (
  media_id     TEXT,
  commenter_id TEXT,
  username     TEXT,
  keyword      TEXT,
  comment_id   TEXT,
  comment_text TEXT,
  stage        TEXT,        -- dm_sent | asked_follow | links_sent | links_sent_not_following | dm_failed
  following    INTEGER,
  created_at   TEXT,
  updated_at   TEXT,
  PRIMARY KEY (media_id, commenter_id)
);
CREATE INDEX IF NOT EXISTS leads_created ON leads (created_at);
CREATE INDEX IF NOT EXISTS leads_user ON leads (media_id, username);

CREATE TABLE IF NOT EXISTS sessions (
  igsid      TEXT,
  keyword    TEXT,
  media_id   TEXT,
  stage      TEXT,
  attempts   INTEGER DEFAULT 0,
  updated_at TEXT,
  PRIMARY KEY (igsid, keyword)
);

CREATE TABLE IF NOT EXISTS events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       TEXT,
  igsid    TEXT,
  keyword  TEXT,
  media_id TEXT,
  event    TEXT,   -- private_reply | dm_failed | tapped_following | tapped_not_following | asked_follow | asked_follow_again | followed_after_ask | links_sent[_buttons] | links_sent_after_retry[_buttons] | links_text_failed | links_failed | messaging_error
  username TEXT,
  detail   TEXT    -- error text for *_failed / messaging_error
);
CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
CREATE INDEX IF NOT EXISTS events_media ON events (media_id);

CREATE TABLE IF NOT EXISTS account_snapshots (
  ts          TEXT PRIMARY KEY,
  followers   INTEGER,
  follows     INTEGER,
  media_count INTEGER
);

CREATE TABLE IF NOT EXISTS account_daily (
  day        TEXT PRIMARY KEY,   -- UTC date
  views      INTEGER,
  reach      INTEGER,
  follows    INTEGER,
  unfollows  INTEGER,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- Scheduled reels (Schedule tab). Safe to run more than once.
CREATE TABLE IF NOT EXISTS posts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  video_url     TEXT NOT NULL,      -- public https URL (Vercel Blob)
  caption       TEXT,
  keyword       TEXT,               -- DM pack switched on for this reel once it is live (null = caption decides)
  publish_at    TEXT NOT NULL,      -- ISO UTC
  trial         TEXT,               -- null | MANUAL | SS_PERFORMANCE
  share_to_feed INTEGER DEFAULT 1,
  thumb_offset  INTEGER,            -- cover frame, ms from start
  title         TEXT,               -- internal label, e.g. "Kafka hook B"
  status        TEXT DEFAULT 'scheduled', -- scheduled | processing | published | failed | cancelled
  container_id  TEXT,
  media_id      TEXT,
  permalink     TEXT,
  error         TEXT,
  attempts      INTEGER DEFAULT 0,
  video_deleted INTEGER DEFAULT 0, -- 1 once the file is removed from Vercel Blob after publishing
  test_id       INTEGER,
  hook          TEXT,
  role          TEXT,           -- single | trial | winner
  started_at    TEXT,
  published_at  TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS posts_due ON posts (status, publish_at);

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
CREATE INDEX IF NOT EXISTS posts_test ON posts (test_id);


-- Image posts and carousels (Schedule tab → "Image post / Carousel").
-- Additive: the posts/tests tables for reels and hook tests are untouched. Safe to run more than once.
CREATE TABLE IF NOT EXISTS feed_posts (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  kind                 TEXT NOT NULL,             -- IMAGE | CAROUSEL
  title                TEXT,                      -- internal label
  caption              TEXT,
  keyword              TEXT,                      -- DM pack switched on when the post goes live (null = caption decides)
  publish_at           TEXT NOT NULL,             -- ISO UTC
  status               TEXT NOT NULL DEFAULT 'scheduled',
                       -- scheduled → preparing (containers being made) → ready → publishing → published
                       -- also: failed | cancelled | uncertain (publish result unknown, needs a human look)
  parent_container_id  TEXT,                      -- CAROUSEL container, or the single IMAGE container
  parent_created_at    TEXT,
  publish_attempted_at TEXT,                      -- set BEFORE media_publish is called; never cleared automatically
  publish_attempts     INTEGER DEFAULT 0,
  media_id             TEXT,
  permalink            TEXT,
  error                TEXT,
  attempts             INTEGER DEFAULT 0,         -- transient failures while preparing
  lock_token           TEXT,                      -- lease so overlapping cron runs never work on the same post
  lock_until           INTEGER,                   -- epoch ms
  client_key           TEXT,                      -- idempotency key from the form (double-click / resubmit safe)
  started_at           TEXT,
  published_at         TEXT,
  created_at           TEXT,
  updated_at           TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS feed_posts_client_key ON feed_posts (client_key);
CREATE INDEX IF NOT EXISTS feed_posts_due ON feed_posts (status, publish_at);

CREATE TABLE IF NOT EXISTS feed_items (
  post_id       INTEGER NOT NULL,
  position      INTEGER NOT NULL,                 -- 1 = cover / first slide
  image_url     TEXT NOT NULL,                    -- public https JPEG (Vercel Blob)
  width         INTEGER,
  height        INTEGER,
  bytes         INTEGER,
  alt_text      TEXT,
  container_id  TEXT,                             -- child container (carousel only); kept across transient failures
  status_code   TEXT,
  attempts      INTEGER DEFAULT 0,
  error         TEXT,
  PRIMARY KEY (post_id, position)
);
