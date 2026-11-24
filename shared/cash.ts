/**
 * Cash on hand per traveler and currency. Pure and unit-tested.
 *
 * Timeline (sorted by date, then entry time):
 *  - withdraw / exchange: + received amount (exchange also − the given amount),
 *  - expense marked "bar bezahlt": − what this traveler paid,
 *  - count: sets the balance to the counted amount; the difference to the
 *    computed balance is kept as "nicht erfasst" (forgotten cash expenses).
 * Tracking per currency starts with the first entry for it – earlier cash
 * expenses are ignored (nobody knew the starting amount).
 */
import type { CashEventDto, ExpenseDto } from './types';

export interface CashLine {
  key: string;
  date: string;
  kind: 'withdraw' | 'exchange-in' | 'exchange-out' | 'expense' | 'count';
  title: string | null;
  currency: string;
  /** Change of the balance (for 'count': counted − computed). */
  deltaMinor: number;
  balanceMinor: number;
  refId: string;
}

export interface CashBalance {
  travelerId: string;
  currency: string;
  balanceMinor: number;
  /** Sum of negative count differences (cash that went somewhere unrecorded). */
  untrackedMinor: number;
  lastCountDate: string | null;
  lines: CashLine[];
}

type Ev = { sort: string; apply: (get: (t: string, c: string) => State | null, start: (t: string, c: string) => State) => void };
interface State {
  balance: number;
  untracked: number;
  lastCount: string | null;
  lines: CashLine[];
}

export function cashBalances(events: readonly CashEventDto[], expenses: readonly Pick<ExpenseDto, 'id' | 'title' | 'date' | 'currency' | 'createdAt' | 'payers' | 'paidCash'>[]): CashBalance[] {
  const states = new Map<string, State>();
  const k = (t: string, c: string) => `${t}|${c}`;
  const get = (t: string, c: string) => states.get(k(t, c)) ?? null;
  const start = (t: string, c: string) => {
    let s = states.get(k(t, c));
    if (!s) states.set(k(t, c), (s = { balance: 0, untracked: 0, lastCount: null, lines: [] }));
    return s;
  };
  const evs: Ev[] = [];
  for (const e of events) {
    evs.push({
      sort: `${e.date}|${e.createdAt}`,
      apply: (g, st) => {
        if (e.kind === 'count') {
          const s = st(e.travelerId, e.currency);
          const diff = e.amountMinor - s.balance;
          if (diff < 0 && s.lines.length) s.untracked += -diff;
          s.balance = e.amountMinor;
          s.lastCount = e.date;
          s.lines.push({ key: e.id, date: e.date, kind: 'count', title: e.note, currency: e.currency, deltaMinor: diff, balanceMinor: s.balance, refId: e.id });
          return;
        }
        const s = st(e.travelerId, e.currency);
        s.balance += e.amountMinor;
        s.lines.push({ key: e.id, date: e.date, kind: e.kind === 'withdraw' ? 'withdraw' : 'exchange-in', title: e.note, currency: e.currency, deltaMinor: e.amountMinor, balanceMinor: s.balance, refId: e.id });
        if (e.kind === 'exchange' && e.fromCurrency && e.fromAmountMinor) {
          const f = g(e.travelerId, e.fromCurrency);
          if (f) {
            f.balance -= e.fromAmountMinor;
            f.lines.push({ key: `${e.id}-out`, date: e.date, kind: 'exchange-out', title: e.note, currency: e.fromCurrency, deltaMinor: -e.fromAmountMinor, balanceMinor: f.balance, refId: e.id });
          }
        }
      },
    });
  }
  for (const x of expenses) {
    if (!x.paidCash) continue;
    evs.push({
      sort: `${x.date}|${x.createdAt}`,
      apply: (g) => {
        for (const p of x.payers) {
          const s = g(p.travelerId, x.currency);
          if (!s) continue;
          s.balance -= p.amountMinor;
          s.lines.push({ key: `${x.id}-${p.travelerId}`, date: x.date, kind: 'expense', title: x.title, currency: x.currency, deltaMinor: -p.amountMinor, balanceMinor: s.balance, refId: x.id });
        }
      },
    });
  }
  evs.sort((a, b) => a.sort.localeCompare(b.sort));
  for (const e of evs) e.apply(get, start);
  return [...states].map(([key, s]) => {
    const [travelerId, currency] = key.split('|');
    return { travelerId, currency, balanceMinor: s.balance, untrackedMinor: s.untracked, lastCountDate: s.lastCount, lines: s.lines };
  });
}

/** Who has enough cash in this currency (for "Wer hat noch Bargeld?"), richest first. */
export function cashHolders(balances: readonly CashBalance[], currency: string): { travelerId: string; balanceMinor: number }[] {
  return balances
    .filter((b) => b.currency === currency)
    .map((b) => ({ travelerId: b.travelerId, balanceMinor: b.balanceMinor }))
    .sort((a, b) => b.balanceMinor - a.balanceMinor);
}

/**
 * Hidden for the rest of the day after dismissing. It only comes back earlier
 * when the cash halves again – which needs something left at dismissal time
 * (at 0 ฿ or less it stays hidden until tomorrow).
 */
export function isDismissed(d: { date: string; balance: number } | undefined, balanceMinor: number, today: string): boolean {
  if (!d || d.date !== today) return false;
  if (d.balance <= 0) return true;
  return balanceMinor > Math.floor(d.balance / 2);
}
