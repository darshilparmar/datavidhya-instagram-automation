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
  started_at    TEXT,
  published_at  TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
CREATE INDEX IF NOT EXISTS posts_due ON posts (status, publish_at);
