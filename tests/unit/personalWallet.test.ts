import { describe, expect, it } from 'vitest';
import { personalTotals, personalTrip } from '../../shared/personalWallet';
import type { TripSnapshot } from '../../shared/types';

const exp = (id: string, category: string, payer: string, shares: [string, number][]) => {
  const total = shares.reduce((a, [, v]) => a + v, 0);
  return { id, category, date: '2026-11-10', bookingId: null, baseAmountMinor: total, payers: [{ travelerId: payer, baseAmountMinor: total }], shares: shares.map(([travelerId, baseShareMinor]) => ({ travelerId, baseShareMinor })) };
};
const snap = {
  trip: { id: 't', name: 'Thailand 2026', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' },
  travelers: [
    { id: 'john', name: 'John', userId: 'u-john', partnerId: 'lilli' },
    { id: 'lilli', name: 'Lilli', userId: 'u-lilli', partnerId: 'john' },
    { id: 'tim', name: 'Tim', userId: 'u-tim', partnerId: null },
  ],
  destinations: [],
  bookings: [],
  expenses: [exp('e1', 'food', 'lilli', [['john', 3000], ['lilli', 3000], ['tim', 3000]]), exp('e2', 'accommodation', 'tim', [['john', 1000], ['tim', 1000]])],
  settlements: [],
} as unknown as TripSnapshot;

describe('personal wallet', () => {
  it('own share, paid and open transfers for the viewer', () => {
    const p = personalTrip(snap, 'u-john', 'me')!;
    expect(p).toMatchObject({ consumedMinor: 4000, paidMinor: 0, balanceMinor: -4000, days: 21, currency: 'EUR' });
    expect(p.transfers.every((x) => x.direction === 'pay')).toBe(true);
    expect(p.transfers.reduce((a, x) => a + x.amountMinor, 0)).toBe(4000);
    expect(personalTrip(snap, 'u-unknown', 'me')).toBeNull();
  });
  it('couple view adds the partner', () => {
    const c = personalTrip(snap, 'u-john', 'couple')!;
    expect(c.memberIds.sort()).toEqual(['john', 'lilli']);
    expect(c.consumedMinor).toBe(7000);
    expect(c.paidMinor).toBe(9000);
  });
  it('totals per currency and category shares', () => {
    const tot = personalTotals([personalTrip(snap, 'u-john', 'me')!]);
    expect(tot.totals).toEqual([{ currency: 'EUR', minor: 4000, days: 21 }]);
    expect(tot.byCategory.map((x) => [x.category, x.share])).toEqual([
      ['food', 75],
      ['accommodation', 25],
    ]);
  });
});
