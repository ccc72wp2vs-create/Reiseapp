/**
 * "Meine Kasse" without a current trip: what each trip cost the viewer (or
 * the viewer's couple), across all trips. Reuses the final report so the
 * numbers always match the Endabrechnung. Pure, unit-tested.
 */
import type { ExpenseCategory } from './constants';
import { hasCouples } from './couples';
import { buildReport, type ReportTransfer } from './report';
import { diffDays } from './trip';
import type { TripSnapshot } from './types';

export interface PersonalTrip {
  tripId: string;
  name: string;
  startDate: string;
  endDate: string;
  days: number;
  currency: string;
  memberIds: string[];
  /** Own share of all expenses (what the trip really cost). */
  consumedMinor: number;
  paidMinor: number;
  balanceMinor: number;
  byCategory: Partial<Record<ExpenseCategory, number>>;
  /** Open transfers this person/couple takes part in. */
  transfers: (ReportTransfer & { direction: 'pay' | 'receive' })[];
}

export function personalTrip(snap: TripSnapshot, userId: string, mode: 'me' | 'couple'): PersonalTrip | null {
  const me = snap.travelers.find((x) => x.userId === userId);
  if (!me) return null;
  const couples = mode === 'couple' && hasCouples(snap.travelers);
  const report = buildReport(snap, couples ? 'couples' : 'persons');
  const group = report.groups.find((g) => g.memberIds.includes(me.id));
  if (!group) return null;
  return {
    tripId: snap.trip.id,
    name: snap.trip.name,
    startDate: snap.trip.startDate,
    endDate: snap.trip.endDate,
    days: diffDays(snap.trip.startDate, snap.trip.endDate) + 1,
    currency: report.baseCurrency,
    memberIds: group.memberIds,
    consumedMinor: group.consumedMinor,
    paidMinor: group.paidMinor,
    balanceMinor: group.balanceMinor,
    byCategory: group.byCategory,
    transfers: report.transfers
      .filter((x) => x.fromKey === group.key || x.toKey === group.key)
      .map((x) => ({ ...x, direction: x.fromKey === group.key ? ('pay' as const) : ('receive' as const) })),
  };
}

export interface PersonalTotals {
  /** Per currency (trips can have different base currencies). */
  totals: { currency: string; minor: number; days: number }[];
  byCategory: { currency: string; category: ExpenseCategory; minor: number; share: number }[];
}

export function personalTotals(trips: readonly PersonalTrip[]): PersonalTotals {
  const totals = new Map<string, { minor: number; days: number }>();
  const cats = new Map<string, Map<ExpenseCategory, number>>();
  for (const t of trips) {
    const cur = totals.get(t.currency) ?? { minor: 0, days: 0 };
    cur.minor += t.consumedMinor;
    cur.days += t.days;
    totals.set(t.currency, cur);
    const m = cats.get(t.currency) ?? new Map<ExpenseCategory, number>();
    for (const [k, v] of Object.entries(t.byCategory) as [ExpenseCategory, number][]) m.set(k, (m.get(k) ?? 0) + v);
    cats.set(t.currency, m);
  }
  const byCategory = [...cats].flatMap(([currency, m]) => {
    const sum = [...m.values()].reduce((a, b) => a + b, 0) || 1;
    return [...m]
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([category, minor]) => ({ currency, category, minor, share: Math.round((minor / sum) * 100) }));
  });
  return { totals: [...totals].map(([currency, v]) => ({ currency, ...v })), byCategory };
}
