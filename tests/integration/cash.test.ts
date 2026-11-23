import { beforeEach, describe, expect, it } from 'vitest';
import { cashBalances } from '../../shared/cash';
import { createTestEnv, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('cash on hand', () => {
  it('count, cash expense, withdrawal with fee as personal expense; paid_cash kept on update', async () => {
    const owner = await setupOwner(t);
    const tripId = (await owner.post('/trips', { name: 'R', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR', localCurrency: 'THB' })).body.trip.id;
    const john = (await owner.post(`/trips/${tripId}/travelers`, { name: 'John' })).body.traveler;
    const lilli = (await owner.post(`/trips/${tripId}/travelers`, { name: 'Lilli' })).body.traveler;
    await owner.post(`/trips/${tripId}/exchange-rates`, { currency: 'THB', rate: '0.0268', effectiveDate: '2026-11-01' });

    expect((await owner.post(`/trips/${tripId}/cash`, { travelerId: john.id, kind: 'count', currency: 'THB', amountMinor: 300000, date: '2026-11-20' })).status).toBe(201);
    const e = (
      await owner.post(`/trips/${tripId}/expenses`, {
        title: 'Streetfood',
        amountMinor: 40000,
        currency: 'THB',
        date: '2026-11-21',
        category: 'food',
        paidByTravelerId: john.id,
        splitMethod: 'equal',
        splits: [{ travelerId: john.id }, { travelerId: lilli.id }],
        fxRate: '0.0268',
        fxSource: 'cached',
        paidCash: true,
      })
    ).body.expense;
    expect(e.paidCash).toBe(true);
    const w = await owner.post(`/trips/${tripId}/cash`, { travelerId: john.id, kind: 'withdraw', currency: 'THB', amountMinor: 500000, feeMinor: 22000, date: '2026-11-22' });
    expect(w.status).toBe(201);

    const snap = (await owner.get(`/trips/${tripId}/snapshot`)).body;
    const fee = snap.expenses.find((x: { id: string }) => x.id === w.body.event.feeExpenseId);
    expect(fee).toMatchObject({ title: 'Automatengebühr', amountMinor: 22000, paidCash: false });
    expect(fee.shares).toEqual([expect.objectContaining({ travelerId: john.id, shareMinor: 22000 })]);
    const thb = cashBalances(snap.cashEvents, snap.expenses).find((b) => b.travelerId === john.id && b.currency === 'THB')!;
    expect(thb.balanceMinor).toBe(300000 - 40000 + 500000);

    // update without paidCash keeps the flag
    const { id, version, shares, payers, ...rest } = e;
    void shares;
    void payers;
    const u = await owner.put(`/trips/${tripId}/expenses/${id}`, {
      title: 'Streetfood Markt',
      amountMinor: rest.amountMinor,
      currency: 'THB',
      date: rest.date,
      category: 'food',
      paidByTravelerId: john.id,
      splitMethod: 'equal',
      splits: [{ travelerId: john.id }, { travelerId: lilli.id }],
      fxRate: '0.0268',
      fxSource: 'cached',
      version,
    });
    expect(u.body.expense.paidCash).toBe(true);

    expect((await owner.del(`/trips/${tripId}/cash/${w.body.event.id}`)).status).toBe(200);
    expect((await owner.post(`/trips/${tripId}/cash`, { travelerId: john.id, kind: 'exchange', currency: 'THB', amountMinor: 1000, date: '2026-11-22' })).status).toBe(422);
  });
});
