-- Cash on hand ("Bargeld"): expenses can be marked as paid in cash, plus
-- withdrawals / exchanges / counts per traveler. Additive only – existing
-- expenses stay "not cash" and nothing about amounts or balances changes.
ALTER TABLE expenses ADD COLUMN paid_cash INTEGER NOT NULL DEFAULT 0;

CREATE TABLE cash_events (
  id                 TEXT PRIMARY KEY,
  trip_id            TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  traveler_id        TEXT NOT NULL REFERENCES travelers(id) ON DELETE CASCADE,
  kind               TEXT NOT NULL CHECK (kind IN ('withdraw', 'exchange', 'count')),
  currency           TEXT NOT NULL,
  amount_minor       INTEGER NOT NULL,
  from_currency      TEXT,
  from_amount_minor  INTEGER,
  fee_expense_id     TEXT REFERENCES expenses(id) ON DELETE SET NULL,
  date               TEXT NOT NULL,
  note               TEXT,
  created_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL
);
CREATE INDEX idx_cash_events_trip ON cash_events(trip_id, traveler_id);
