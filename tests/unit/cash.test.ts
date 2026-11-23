import { describe, expect, it } from 'vitest';
import { cashBalances, cashHolders } from '../../shared/cash';
import type { CashEventDto } from '../../shared/types';

const ev = (o: Partial<CashEventDto>): CashEventDto => ({
  id: Math.random().toString(36),
  travelerId: 'john',
  kind: 'withdraw',
  currency: 'THB',
  amountMinor: 0,
  fromCurrency: null,
  fromAmountMinor: null,
  feeExpenseId: null,
  date: '2026-11-20',
  note: null,
  createdBy: null,
  createdAt: '2026-11-20T10:00:00Z',
  ...o,
});
const exp = (id: string, date: string, _minor: number, payers: [string, number][], paidCash = true) => ({
  id,
  title: id,
  date,
  currency: 'THB',
  createdAt: `${date}T12:00:00Z`,
  paidCash,
  payers: payers.map(([travelerId, amountMinor]) => ({ travelerId, amountMinor, baseAmountMinor: 0 })),
});

describe('cash on hand', () => {
  it('withdraw, cash expenses, exchange and count with untracked difference', () => {
    const b = cashBalances(
      [
        ev({ kind: 'count', currency: 'EUR', amountMinor: 10000, date: '2026-11-19' }),
        ev({ kind: 'withdraw', amountMinor: 500000, date: '2026-11-20' }),
        ev({ kind: 'exchange', amountMinor: 190000, fromCurrency: 'EUR', fromAmountMinor: 5000, date: '2026-11-21' }),
        ev({ kind: 'count', amountMinor: 500000, date: '2026-11-22' }),
      ],
      [
        exp('before', '2026-11-18', 99900, [['john', 99900]]), // before tracking started → ignored
        exp('dinner', '2026-11-20', 151000, [['john', 151000]]),
        exp('card', '2026-11-21', 50000, [['john', 50000]], false), // not cash
        exp('split', '2026-11-21', 20000, [['john', 10000], ['lilli', 10000]]), // lilli not tracked → ignored for her
      ],
    );
    const thb = b.find((x) => x.currency === 'THB')!;
    // 5000 - 1510 + 1900 - 100 = 5290 → counted 5000 → 290 unrecorded
    expect(thb.untrackedMinor).toBe(29000);
    expect(thb.balanceMinor).toBe(500000);
    expect(thb.lines.map((l) => l.kind)).toEqual(['withdraw', 'expense', 'exchange-in', 'expense', 'count']);
    expect(b.find((x) => x.currency === 'EUR')!.balanceMinor).toBe(5000);
    expect(b.some((x) => x.travelerId === 'lilli')).toBe(false);
    expect(cashHolders(b, 'THB')).toEqual([{ travelerId: 'john', balanceMinor: 500000 }]);
  });
});
