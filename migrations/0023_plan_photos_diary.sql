-- Planning the next trip (destination ideas with votes, availability),
-- photos and a short diary per day. Additive only.
CREATE TABLE plan_ideas (
  id           TEXT PRIMARY KEY,
  trip_id      TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  country_iso  TEXT,
  note         TEXT,
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_plan_ideas_trip ON plan_ideas(trip_id);
CREATE TABLE plan_idea_votes (
  idea_id  TEXT NOT NULL REFERENCES plan_ideas(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (idea_id, user_id)
);
CREATE TABLE availability (
  trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ranges      TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (trip_id, user_id)
);
CREATE TABLE photos (
  id              TEXT PRIMARY KEY,
  trip_id         TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  destination_id  TEXT REFERENCES destinations(id) ON DELETE SET NULL,
  user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
  mime            TEXT NOT NULL,
  size            INTEGER NOT NULL,
  data            BLOB NOT NULL,
  caption         TEXT,
  date            TEXT,
  created_at      TEXT NOT NULL
);
CREATE INDEX idx_photos_trip ON photos(trip_id);
CREATE TABLE diary (
  trip_id     TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,
  text        TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (trip_id, user_id, date)
);
