-- "Erst gemeinsam planen": a plan is a trip without fixed destination/dates
-- yet (members, invitations, ideas and date poll work as for trips).
-- Additive only.
ALTER TABLE trips ADD COLUMN is_plan INTEGER NOT NULL DEFAULT 0;
