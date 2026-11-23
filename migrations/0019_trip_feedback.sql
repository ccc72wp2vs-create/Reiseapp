-- "Reise abschließen": one feedback entry per member and trip (trip rating,
-- stop ratings, highlights, awards) plus a short app survey (owner-only view).
-- Additive only.
CREATE TABLE trip_feedback (
  trip_id          TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating           INTEGER CHECK (rating BETWEEN 1 AND 5),
  comment          TEXT,
  stops_json       TEXT,
  highlights_json  TEXT,
  awards_json      TEXT,
  app_json         TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  PRIMARY KEY (trip_id, user_id)
);
