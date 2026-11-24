-- Who takes part in an activity (JSON array of traveler ids). NULL = everyone,
-- so all existing activities keep applying to the whole group. Additive only.
ALTER TABLE activities ADD COLUMN traveler_ids TEXT;
