-- Archiving becomes personal: each member archives a trip for themselves.
-- Existing trip-wide archives are kept only for the member who created the
-- trip (the one who archived it); trips.archived_at is no longer read.
ALTER TABLE trip_members ADD COLUMN archived_at TEXT;
UPDATE trip_members SET archived_at = (SELECT t.archived_at FROM trips t WHERE t.id = trip_members.trip_id)
WHERE user_id = (SELECT t.created_by FROM trips t WHERE t.id = trip_members.trip_id)
  AND (SELECT t.archived_at FROM trips t WHERE t.id = trip_members.trip_id) IS NOT NULL;
