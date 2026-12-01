-- "Freunde einladen": a personal, single-use link to create a TRAVIO account
-- (no trip attached). Additive only.
CREATE TABLE app_invitations (
  id          TEXT PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  created_by  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  used_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at  TEXT
);
CREATE INDEX idx_app_invitations_creator ON app_invitations(created_by);
