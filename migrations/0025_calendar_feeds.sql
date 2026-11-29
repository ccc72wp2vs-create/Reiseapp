-- Personal calendar subscription (Apple Kalender): one secret link per user,
-- stored as a hash. Additive only.
CREATE TABLE calendar_feeds (
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL
);
