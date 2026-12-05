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
