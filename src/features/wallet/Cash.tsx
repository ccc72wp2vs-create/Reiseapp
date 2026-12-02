/**
 * "Bargeld": cash on hand per person. Cash expenses lower it automatically;
 * withdrawals, exchanges and counts are entered here.
 */
import { ArrowRight, Banknote, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router';
import { useMemo, useState } from 'react';
import { cashBalances, isDismissed, type CashBalance } from '../../../shared/cash';
import { todayIn } from '../../../shared/trip';
import type { TripSnapshot } from '../../../shared/types';
import { useTrip } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Button, Card, Field, Input, Segmented, SelectField, Sheet, TextField } from '../../components/ui';
import { t } from '../../i18n';
import { errorMessage, http } from '../../lib/api';
import { convertMinor, minorToInput, parseAmount } from '../../../shared/money';
import { formatDateShort, money } from '../../lib/format';
import { storedRateFor } from '../../lib/rates';
import { tripStore, useOnline } from '../../lib/store';

export const useCash = (snap: TripSnapshot) => useMemo(() => cashBalances(snap.cashEvents ?? [], snap.expenses), [snap.cashEvents, snap.expenses]);

/** Approximate value in the base currency (for totals and thresholds). */
export function toBase(snap: TripSnapshot, minor: number, currency: string): number | null {
  const base = snap.trip.baseCurrency;
  if (currency === base) return minor;
  const r = storedRateFor(snap.exchangeRates, currency, todayIn(snap.trip.homeTimezone));
  if (!r) return null;
  try {
    return convertMinor(minor, currency, base, r.rate);
  } catch {
    return null;
  }
}

const LIMIT_KEY = 'travio.cashLow';
export function lowLimit(currency: string, fallback: number): number {
  try {
    const v = JSON.parse(localStorage.getItem(LIMIT_KEY) ?? '{}')[currency];
    return typeof v === 'number' ? v : fallback;
  } catch {
    return fallback;
  }
}
function setLowLimit(currency: string, v: number) {
  try {
    const all = JSON.parse(localStorage.getItem(LIMIT_KEY) ?? '{}');
    localStorage.setItem(LIMIT_KEY, JSON.stringify({ ...all, [currency]: v }));
  } catch {
    /* storage unavailable */
  }
}
/** Default warning limit: about 30 € in the cash currency. */
export function defaultLimit(snap: TripSnapshot, currency: string): number {
  const base = snap.trip.baseCurrency;
  if (currency === base) return 3000;
  const r = storedRateFor(snap.exchangeRates, currency, todayIn(snap.trip.homeTimezone));
  if (!r) return 0;
  try {
    return convertMinor(3000, base, currency, (1 / Number(r.rate)).toFixed(6));
  } catch {
    return 0;
  }
}

export function CashCard({ snap }: { snap: TripSnapshot }) {
  const { canEdit, me } = useTrip();
  const balances = useCash(snap);
  const [adding, setAdding] = useState<{ travelerId: string; kind: 'withdraw' | 'exchange' | 'count'; currency?: string } | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const travelers = [...snap.travelers].sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id));
  const total = new Map<string, number>();
  for (const b of balances) total.set(b.currency, (total.get(b.currency) ?? 0) + b.balanceMinor);
  const local = snap.trip.localCurrency ?? snap.trip.baseCurrency;

  return (
    <section aria-label={t.cash.title} className="mb-4">
      <Card className="p-4">
        <div className="mb-1 flex items-center gap-2">
          <Banknote size={18} className="text-accent" />
          <h2 className="flex-1 text-[16px] font-semibold">{t.cash.title}</h2>
          {total.size > 0 && (
            <span className="text-[13px] text-text-3">
              {t.cash.total}: {[...total].map(([c, m]) => money(m, c)).join(' · ')}
            </span>
          )}
        </div>
        <p className="mb-3 text-[13px] text-text-3">{t.cash.intro}</p>
        <ul className="divide-y divide-line">
          {travelers.map((x) => {
            const mine = balances.filter((b) => b.travelerId === x.id);
            const untracked = mine.reduce((a, b) => a + (b.untrackedMinor ? 1 : 0), 0);
            return (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => (mine.length ? setHistory(x.id) : canEdit && setAdding({ travelerId: x.id, kind: 'count', currency: local }))}>
                  <span className="block truncate font-medium">{x.name}</span>
                  <span className="block text-[13px] text-text-3">
                    {mine.length ? mine.map((b) => money(b.balanceMinor, b.currency)).join(' · ') : t.cash.start}
                    {untracked > 0 && <span className="text-warn"> · ⚠︎</span>}
                  </span>
                </button>
                {canEdit && (
                  <Button size="sm" variant="secondary" icon={<Plus size={15} />} onClick={() => setAdding({ travelerId: x.id, kind: mine.length ? 'withdraw' : 'count', currency: local })}>
                    {mine.length ? t.cash.withdraw : t.cash.count}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {adding && <CashEventSheet snap={snap} preset={adding} onClose={() => setAdding(null)} />}
      {history && (
        <CashHistorySheet
          snap={snap}
          travelerId={history}
          balances={balances.filter((b) => b.travelerId === history)}
          onAdd={(kind, currency) => {
            setHistory(null);
            setAdding({ travelerId: history, kind, currency });
          }}
          onClose={() => setHistory(null)}
        />
      )}
    </section>
  );
}

function CashEventSheet({ snap, preset, onClose }: { snap: TripSnapshot; preset: { travelerId: string; kind: 'withdraw' | 'exchange' | 'count'; currency?: string }; onClose: () => void }) {
  const online = useOnline();
  const base = snap.trip.baseCurrency;
  const local = snap.trip.localCurrency ?? base;
  const currencies = [...new Set([local, base])];
  const [kind, setKind] = useState(preset.kind);
  const [travelerId, setTravelerId] = useState(preset.travelerId);
  const [currency, setCurrency] = useState(preset.currency ?? local);
  const [amount, setAmount] = useState('');
  const [fromCurrency, setFromCurrency] = useState(currencies.find((c) => c !== (preset.currency ?? local)) ?? base);
  const [fromAmount, setFromAmount] = useState('');
  const [fee, setFee] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const date = todayIn(snap.destinations[0]?.timezone ?? snap.trip.homeTimezone);
  const limitCur = currency;
  const [limit, setLimit] = useState(() => minorToInput(lowLimit(limitCur, defaultLimit(snap, limitCur)), limitCur));

  async function save() {
    setError(null);
    const amountMinor = parseAmount(amount || (kind === 'count' ? '0' : ''), currency);
    if (amountMinor == null || (kind !== 'count' && amountMinor <= 0)) return setError(t.errors.invalidAmount);
    const fromMinor = kind === 'exchange' ? parseAmount(fromAmount, fromCurrency) : null;
    if (kind === 'exchange' && (!fromMinor || fromMinor <= 0)) return setError(t.errors.invalidAmount);
    const feeCur = kind === 'exchange' ? fromCurrency : currency;
    const feeMinor = fee.trim() ? parseAmount(fee, feeCur) : null;
    if (fee.trim() && (!feeMinor || feeMinor <= 0)) return setError(t.errors.invalidAmount);
    setBusy(true);
    try {
      await tripStore.mutate(() =>
        http.post(`/trips/${snap.trip.id}/cash`, {
          travelerId,
          kind,
          currency,
          amountMinor,
          ...(kind === 'exchange' ? { fromCurrency, fromAmountMinor: fromMinor } : {}),
          ...(feeMinor && kind !== 'count' ? { feeMinor } : {}),
          date,
          note: note.trim() || null,
        }),
      );
      const lim = parseAmount(limit, limitCur);
      if (lim != null && travelerId === preset.travelerId) setLowLimit(limitCur, lim);
      toast(t.cash.saved);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.cash.add}
      footer={
        <>
          <Button variant="secondary" block onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button block loading={busy} disabled={!online} onClick={save}>
            {t.common.save}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Segmented
          label={t.cash.kindLabel}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'withdraw', label: t.cash.withdraw },
            { value: 'exchange', label: t.cash.exchange },
            { value: 'count', label: t.cash.count },
          ]}
        />
        <SelectField label={t.cash.who} value={travelerId} onChange={(e) => setTravelerId(e.target.value)}>
          {snap.travelers.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </SelectField>
        {kind === 'count' && <p className="text-[13px] leading-snug text-text-3">{t.cash.countHint}</p>}
        <Field label={kind === 'count' ? t.cash.counted : t.cash.received}>
          <div className="flex gap-2">
            <Input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 min-w-0 flex-1 text-right tabular" aria-label={kind === 'count' ? t.cash.counted : t.cash.received} />
            <select aria-label={t.wallet.currency} value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-12 rounded-2xl border border-line bg-surface px-3 font-semibold focus:border-accent focus:ring-[3px] focus:ring-accent/35">
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </Field>
        {kind === 'exchange' && (
          <Field label={t.cash.given}>
            <div className="flex gap-2">
              <Input inputMode="decimal" placeholder="0" value={fromAmount} onChange={(e) => setFromAmount(e.target.value)} className="h-12 min-w-0 flex-1 text-right tabular" aria-label={t.cash.given} />
              <select aria-label={`${t.cash.given} ${t.wallet.currency}`} value={fromCurrency} onChange={(e) => setFromCurrency(e.target.value)} className="h-12 rounded-2xl border border-line bg-surface px-3 font-semibold focus:border-accent focus:ring-[3px] focus:ring-accent/35">
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </Field>
        )}
        {kind !== 'count' && (
          <TextField label={`${t.cash.fee} (${kind === 'exchange' ? fromCurrency : currency})`} optional inputMode="decimal" hint={t.cash.feeHint} value={fee} onChange={(e) => setFee(e.target.value)} />
        )}
        <TextField label={t.cash.note} optional value={note} onChange={(e) => setNote(e.target.value)} />
        <TextField label={`${t.cash.lowLimit} (${limitCur})`} inputMode="decimal" hint={t.cash.lowLimitHint} value={limit} onChange={(e) => setLimit(e.target.value)} />
        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] text-danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function CashHistorySheet({
  snap,
  travelerId,
  balances,
  onAdd,
  onClose,
}: {
  snap: TripSnapshot;
  travelerId: string;
  balances: CashBalance[];
  onAdd: (kind: 'withdraw' | 'exchange' | 'count', currency: string) => void;
  onClose: () => void;
}) {
  const { canEdit } = useTrip();
  const online = useOnline();
  const name = snap.travelers.find((x) => x.id === travelerId)?.name ?? '?';
  async function remove(id: string) {
    try {
      await tripStore.mutate(() => http.del(`/trips/${snap.trip.id}/cash/${id}`));
    } catch (e) {
      toast.error(e);
    }
  }
  return (
    <Sheet open onClose={onClose} title={`${t.cash.title} · ${name}`}>
      <div className="space-y-5">
        {balances.map((b) => (
          <section key={b.currency}>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="font-display text-[28px] font-semibold tabular">{money(b.balanceMinor, b.currency)}</p>
              {b.lastCountDate && <p className="text-[12px] text-text-3">{t.cash.lastCount(formatDateShort(b.lastCountDate))}</p>}
            </div>
            {b.untrackedMinor > 0 && (
              <p className="mb-2 rounded-2xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
                <span className="font-semibold">{t.cash.untracked(money(b.untrackedMinor, b.currency))}</span> – {t.cash.untrackedHint}
              </p>
            )}
            {canEdit && (
              <div className="mb-3 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => onAdd('withdraw', b.currency)}>
                  {t.cash.withdraw}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onAdd('exchange', b.currency)}>
                  {t.cash.exchange}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onAdd('count', b.currency)}>
                  {t.cash.count}
                </Button>
              </div>
            )}
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.cash.history}</p>
            <ul className="divide-y divide-line">
              {[...b.lines].reverse().map((l) => (
                <li key={l.key} className="flex items-center gap-2 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{l.kind === 'expense' ? l.title : t.cash.lines[l.kind]}</span>
                    <span className="block text-[12px] text-text-3">
                      {formatDateShort(l.date)}
                      {l.kind !== 'expense' && l.title ? ` · ${l.title}` : ''}
                      {l.kind === 'count' && l.deltaMinor !== 0 ? ` · ${t.cash.countedDiff(money(l.deltaMinor, l.currency))}` : ''}
                    </span>
                  </span>
                  <span className="text-right tabular">
                    <span className={l.kind === 'count' ? 'block text-[14px] font-semibold' : l.deltaMinor < 0 ? 'block text-[14px]' : 'block text-[14px] font-semibold text-success'}>
                      {l.kind === 'count' ? money(l.balanceMinor, l.currency) : `${l.deltaMinor > 0 ? '+' : ''}${money(l.deltaMinor, l.currency)}`}
                    </span>
                    {l.kind !== 'count' && <span className="block text-[11px] text-text-3">{money(l.balanceMinor, l.currency)}</span>}
                  </span>
                  {canEdit && l.kind !== 'expense' && l.kind !== 'exchange-out' && online && (
                    <button type="button" aria-label={t.cash.remove} onClick={() => remove(l.refId)} className="p-1 text-text-3">
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}

const DISMISS_KEY = 'travio.cashLowDismissed';
type Dismissed = Record<string, { date: string; balance: number }>;
function readDismissed(): Dismissed {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? '{}') as Dismissed;
  } catch {
    return {};
  }
}

/**
 * Home: "Dein Bargeld wird knapp" for the viewer (own limit, set in the cash form).
 * Can be dismissed: stays hidden for the rest of the day – unless the cash
 * drops to half of what it was when dismissed.
 */
export function LowCashHint({ snap, travelerId }: { snap: TripSnapshot; travelerId: string | null }) {
  const balances = useCash(snap);
  const [dismissed, setDismissed] = useState<Dismissed>(readDismissed);
  if (!travelerId) return null;
  const today = todayIn(snap.destinations[0]?.timezone ?? snap.trip.homeTimezone);
  const low = balances.find((b) => {
    if (b.travelerId !== travelerId || b.currency === snap.trip.baseCurrency) return false;
    if (b.balanceMinor >= lowLimit(b.currency, defaultLimit(snap, b.currency))) return false;
    return !isDismissed(dismissed[`${snap.trip.id}|${b.travelerId}|${b.currency}`], b.balanceMinor, today);
  });
  if (!low) return null;
  const dismiss = () => {
    const next = { ...dismissed, [`${snap.trip.id}|${low.travelerId}|${low.currency}`]: { date: today, balance: low.balanceMinor } };
    setDismissed(next);
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable – hidden for this session only */
    }
  };
  return (
    <div className="mt-3 flex items-center gap-1 rounded-[1.25rem] border border-warn/35 bg-warn-soft">
      <Link to="/kasse" className="flex min-w-0 flex-1 items-center gap-3 py-4 pl-4">
        <Banknote size={20} className="shrink-0 text-warn" />
        <span className="flex-1 text-[14px] font-semibold">{t.cash.low(money(Math.max(0, low.balanceMinor), low.currency))}</span>
        <ArrowRight size={18} className="shrink-0 text-warn" />
      </Link>
      <button type="button" aria-label={t.cash.dismissLow} onClick={dismiss} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-warn">
        <X size={18} />
      </button>
    </div>
  );
}
