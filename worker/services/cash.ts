/** Cash on hand: withdrawals, exchanges and counts per traveler. */
import type { z } from 'zod';
import type { cashEventSchema } from '../../shared/schemas';
import type { CashEventDto } from '../../shared/types';
import { ApiError } from '../lib/errors';
import { nowIso, uuid } from '../lib/util';

type Row = Record<string, string | number | null>;

const toDto = (r: Row): CashEventDto => ({
  id: String(r.id),
  travelerId: String(r.traveler_id),
  kind: r.kind as CashEventDto['kind'],
  currency: String(r.currency),
  amountMinor: Number(r.amount_minor),
  fromCurrency: (r.from_currency as string) ?? null,
  fromAmountMinor: (r.from_amount_minor as number) ?? null,
  feeExpenseId: (r.fee_expense_id as string) ?? null,
  date: String(r.date),
  note: (r.note as string) ?? null,
  createdBy: (r.created_by as string) ?? null,
  createdAt: String(r.created_at),
});

export async function listCashEvents(db: D1Database, tripId: string): Promise<CashEventDto[]> {
  const { results } = await db.prepare('SELECT * FROM cash_events WHERE trip_id = ? ORDER BY date, created_at').bind(tripId).all<Row>();
  return results.map(toDto);
}

export async function createCashEvent(
  db: D1Database,
  tripId: string,
  userId: string,
  input: z.infer<typeof cashEventSchema>,
  feeExpenseId: string | null,
): Promise<CashEventDto> {
  const traveler = await db.prepare('SELECT 1 FROM travelers WHERE id = ? AND trip_id = ?').bind(input.travelerId, tripId).first();
  if (!traveler) throw new ApiError('validation_failed', 'Unbekannte Person in dieser Reise');
  const id = uuid();
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO cash_events (id, trip_id, traveler_id, kind, currency, amount_minor, from_currency, from_amount_minor, fee_expense_id, date, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      tripId,
      input.travelerId,
      input.kind,
      input.currency,
      input.amountMinor,
      input.kind === 'exchange' ? input.fromCurrency! : null,
      input.kind === 'exchange' ? input.fromAmountMinor! : null,
      feeExpenseId,
      input.date,
      input.note ?? null,
      userId,
      now,
    )
    .run();
  return toDto((await db.prepare('SELECT * FROM cash_events WHERE id = ?').bind(id).first<Row>())!);
}

/** Removes an entry (the fee expense stays – it is a real cost and can be deleted separately). */
export async function deleteCashEvent(db: D1Database, tripId: string, id: string): Promise<boolean> {
  const r = await db.prepare('DELETE FROM cash_events WHERE id = ? AND trip_id = ?').bind(id, tripId).run();
  return r.meta.changes > 0;
}
