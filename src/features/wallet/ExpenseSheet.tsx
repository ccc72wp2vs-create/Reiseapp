import { SlidersHorizontal, Trash2 } from 'lucide-react';
import { LegacyDocuments } from '../documents/DocumentList';
import { useMemo, useState, type FormEvent } from 'react';
import { guessCategory, lastParticipants } from '../../../shared/quickfill';
import { changedExpense, deletedExpense } from '../../lib/undo';
import { EXPENSE_CATEGORIES, type ExpenseCategory, type FxSource, type SplitMethod } from '../../../shared/constants';
import { convertMinor, minorToInput, normalizeRate, parseAmount, sum } from '../../../shared/money';
import { todayIn } from '../../../shared/trip';
import { bookingsMatchingExpense } from '../../../shared/match';
import { Link2 } from 'lucide-react';
import type { ExpenseDto } from '../../../shared/types';
import { useTrip } from '../../components/AppShell';
import { MoneyField } from '../../components/inputs';
import { toast } from '../../components/toast';
import { Badge, Button, ConfirmDialog, Field, Input, Segmented, SelectField, Sheet, TextAreaField, TextField, Toggle, cx } from '../../components/ui';
import { t } from '../../i18n';
import { errorMessage, http } from '../../lib/api';
import { formatDate, formatRate, money } from '../../lib/format';
import { isOnline, tripStore, useOnline } from '../../lib/store';
import type { ExpenseCreateInput } from '../../../shared/offlineExpense';

export { storedRateFor, suggestedRate, type SuggestedRate } from '../../lib/rates';
import { storedRateFor, suggestedRate } from '../../lib/rates';
import Comments from '../comments/Comments';
import { cashBalances, cashHolders } from '../../../shared/cash';

export interface SplitPreset {
  key: string;
  label: string;
  ids: string[];
}

/**
 * One-tap "für wen?" presets: everyone, the pairs that already appear in the
 * trip (two-person expenses or bookings) and "everyone except X".
 */
export function splitPresets(
  travelers: { id: string; name: string }[],
  expenses: Pick<ExpenseDto, 'shares'>[],
  bookings: { travelerIds: string[] }[],
): SplitPreset[] {
  const order = (ids: string[]) => travelers.filter((x) => ids.includes(x.id)).map((x) => x.id);
  const name = (id: string) => travelers.find((x) => x.id === id)?.name ?? '?';
  const out: SplitPreset[] = [{ key: 'all', label: t.wallet.presetAll(travelers.length), ids: travelers.map((x) => x.id) }];
  if (travelers.length > 2) {
    const pairs = new Map<string, string[]>();
    for (const ids of [...expenses.map((e) => e.shares.map((x) => x.travelerId)), ...bookings.map((b) => b.travelerIds)]) {
      if (ids.length !== 2 || !ids.every((id) => travelers.some((x) => x.id === id))) continue;
      const o = order(ids);
      pairs.set(o.join('|'), o);
    }
    for (const [key, ids] of [...pairs].slice(0, 4)) out.push({ key, label: ids.map(name).join(' & '), ids });
    for (const x of travelers) out.push({ key: `not-${x.id}`, label: t.wallet.presetExcept(x.name), ids: travelers.filter((y) => y.id !== x.id).map((y) => y.id) });
  }
  return out;
}

export interface ExpensePrefill {
  title?: string;
  amountMinor?: number | null;
  currency?: string | null;
  date?: string;
  category?: ExpenseCategory | null;
  payerId?: string | null;
  participantIds?: string[] | null;
  paidCash?: boolean;
}

export default function ExpenseSheet({
  open,
  onClose,
  expense,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  expense?: ExpenseDto | null;
  /** Start values for a new expense (e.g. proposed by "Frag TRAVIO"); nothing is saved without the user. */
  prefill?: ExpensePrefill | null;
}) {
  const { snap, me } = useTrip();
  // New expenses start in the quick form (amount, who paid, for whom).
  const [quick, setQuick] = useState(!expense);
  const online = useOnline();
  const { trip, travelers, exchangeRates, expenses } = snap!;
  const base = trip.baseCurrency;
  const pf = expense ? null : prefill;
  const defaultCurrency = expense?.currency ?? pf?.currency ?? trip.localCurrency ?? base;
  const [form, setForm] = useState(() => {
    const date = expense?.date ?? pf?.date ?? todayIn(snap!.destinations[0]?.timezone ?? trip.homeTimezone);
    const sugg = defaultCurrency !== base ? suggestedRate(exchangeRates, expenses, defaultCurrency, date) : null;
    const initialRate = expense ? (expense.fxSource === 'identity' ? '' : expense.fxRate) : (sugg?.rate ?? '');
    return {
      title: expense?.title ?? pf?.title ?? '',
      amount: expense ? minorToInput(expense.amountMinor, expense.currency) : pf?.amountMinor != null ? minorToInput(pf.amountMinor, defaultCurrency) : '',
      currency: defaultCurrency,
      date,
      category: (expense?.category ?? pf?.category ?? guessCategory(pf?.title ?? '') ?? 'food') as ExpenseCategory,
      payers: expense ? expense.payers.map((p) => p.travelerId) : [pf?.payerId ?? me?.id ?? travelers[0]?.id ?? ''],
      payerValues: Object.fromEntries((expense?.payers ?? []).map((p) => [p.travelerId, minorToInput(p.amountMinor, expense!.currency)])) as Record<string, string>,
      // New: the group from the prefill, else the same people as in my last expense, else everyone.
      participants: expense
        ? expense.shares.map((s) => s.travelerId)
        : (pf?.participantIds?.filter((id) => travelers.some((x) => x.id === id)) ?? lastParticipants(expenses, me?.id ?? null) ?? travelers.map((x) => x.id)),
      method: (expense?.splitMethod ?? 'equal') as SplitMethod,
      values: Object.fromEntries(
        (expense?.shares ?? []).map((s) => [
          s.travelerId,
          expense!.splitMethod === 'exact' ? minorToInput(s.shareMinor, expense!.currency) : expense!.splitMethod === 'percent' && s.weight != null ? minorToInput(s.weight, 'EUR') : '',
        ]),
      ) as Record<string, string>,
      rate: initialRate.replace('.', ','),
      rateSource: (expense ? (expense.fxSource === 'identity' ? 'manual' : expense.fxSource) : initialRate ? 'cached' : 'manual') as FxSource,
      rateDate: expense?.fxDate ?? (initialRate ? (sugg?.effectiveDate ?? null) : null),
      notes: expense?.notes ?? '',
      // Local currency is usually paid in cash; card payments can switch it off.
      paidCash: expense ? !!expense.paidCash : (pf?.paidCash ?? defaultCurrency !== base),
    };
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  // Same cost already planned as a booking? Offer to link instead of counting twice.
  const [linkTo, setLinkTo] = useState<string | null>(null);
  const [noLink, setNoLink] = useState<string[]>([]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  // The category follows the title ("Taxi" → Transport) until it is chosen by hand.
  const [catTouched, setCatTouched] = useState(!!expense || !!prefill?.category);
  const setTitle = (v: string) =>
    setForm((f) => ({ ...f, title: v, category: catTouched ? f.category : (guessCategory(v) ?? f.category) }));
  const pickCategory = (c: ExpenseCategory) => {
    setCatTouched(true);
    set('category', c);
  };
  const presets = useMemo(() => splitPresets(travelers, expenses, snap!.bookings), [travelers, expenses, snap]);
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

  const amountMinor = form.amount.trim() ? parseAmount(form.amount, form.currency) : null;
  const holders = useMemo(
    () => (form.paidCash ? cashHolders(cashBalances(snap!.cashEvents ?? [], expenses), form.currency) : []),
    [form.paidCash, form.currency, snap, expenses],
  );
  const bookingMatch = useMemo(
    () =>
      bookingsMatchingExpense(
        { title: form.title, amountMinor: amountMinor ?? 0, currency: form.currency, date: form.date, category: form.category, bookingId: expense?.bookingId ?? null },
        snap!.bookings,
      ).find((m) => !noLink.includes(m.item.id)) ?? null,
    [form.title, amountMinor, form.currency, form.date, form.category, expense?.bookingId, snap, noLink],
  );
  const needsRate = form.currency !== base;
  const rateNorm = needsRate ? normalizeRate(form.rate) : '1';
  const stored = needsRate ? suggestedRate(exchangeRates, expenses, form.currency, form.date) : null;
  const [saveRate, setSaveRate] = useState(true);
  const hasStoredRate = needsRate && !!storedRateFor(exchangeRates, form.currency, form.date);
  const offerSave = needsRate && form.rateSource === 'manual' && !!rateNorm && (!hasStoredRate || stored?.rate !== rateNorm);
  const converted = amountMinor && rateNorm ? convertMinor(amountMinor, form.currency, base, rateNorm) : null;

  // Split preview & validation
  const split = useMemo(() => {
    const ps = form.participants;
    if (form.method === 'exact') {
      const vals = ps.map((id) => (form.values[id]?.trim() ? parseAmount(form.values[id], form.currency) : 0));
      const bad = vals.some((v) => v === null || v < 0);
      const total = bad ? 0 : sum(vals as number[]);
      return { vals, bad, remaining: (amountMinor ?? 0) - total, unit: 'money' as const };
    }
    if (form.method === 'percent') {
      const vals = ps.map((id) => (form.values[id]?.trim() ? parseAmount(form.values[id], 'EUR') : 0));
      const bad = vals.some((v) => v === null || v < 0 || v > 10000);
      const total = bad ? 0 : sum(vals as number[]);
      return { vals, bad, remaining: 10000 - total, unit: 'percent' as const };
    }
    return { vals: [], bad: false, remaining: 0, unit: 'none' as const };
  }, [form.participants, form.method, form.values, form.currency, amountMinor]);

  // Several payers: each enters what they paid; must add up to the total.
  const multiPay = form.payers.length > 1;
  const pay = useMemo(() => {
    const vals = form.payers.map((id) => (form.payerValues[id]?.trim() ? parseAmount(form.payerValues[id], form.currency) : 0));
    const bad = vals.some((v) => v === null || v < 0);
    return { vals: vals as number[], bad, remaining: (amountMinor ?? 0) - (bad ? 0 : sum(vals as number[])) };
  }, [form.payers, form.payerValues, form.currency, amountMinor]);

  function togglePayer(id: string) {
    if (form.payers.includes(id)) {
      if (form.payers.length > 1) set('payers', form.payers.filter((x) => x !== id));
    } else {
      set('payers', travelers.filter((x) => x.id === id || form.payers.includes(x.id)).map((x) => x.id));
    }
  }

  function fillPayersEvenly() {
    if (!amountMinor) return;
    const n = form.payers.length;
    const each = Math.floor(amountMinor / n);
    set('payerValues', Object.fromEntries(form.payers.map((id, i) => [id, minorToInput(each + (i < amountMinor - each * n ? 1 : 0), form.currency)])));
  }

  function toggleParticipant(id: string) {
    set('participants', form.participants.includes(id) ? form.participants.filter((x) => x !== id) : travelers.filter((x) => x.id === id || form.participants.includes(x.id)).map((x) => x.id));
  }

  function fillEvenly() {
    if (!amountMinor || !form.participants.length) return;
    if (form.method === 'percent') {
      const n = form.participants.length;
      const each = Math.floor(10000 / n);
      const vals = form.participants.map((_, i) => each + (i < 10000 - each * n ? 1 : 0));
      set('values', Object.fromEntries(form.participants.map((id, i) => [id, minorToInput(vals[i], 'EUR')])));
    } else {
      const n = form.participants.length;
      const each = Math.floor(amountMinor / n);
      const vals = form.participants.map((_, i) => each + (i < amountMinor - each * n ? 1 : 0));
      set('values', Object.fromEntries(form.participants.map((id, i) => [id, minorToInput(vals[i], form.currency)])));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const title = form.title.trim() || (quick ? t.expenseCategories[form.category] : '');
    if (!title) return setError(`${t.wallet.titleField}: ${t.errors.required}`);
    if (!amountMinor || amountMinor <= 0) return setError(t.errors.invalidAmount);
    if (!form.participants.length) return setError(t.wallet.participants + ': ' + t.errors.required);
    if (needsRate && !rateNorm) return setError(t.wallet.rate + ': ' + t.errors.validation);
    if (split.bad || (form.method !== 'equal' && split.remaining !== 0)) return setError(t.errors.validation + ' – ' + t.wallet.splitMethod);
    if (multiPay && (pay.bad || pay.remaining !== 0 || pay.vals.some((v) => v <= 0))) return setError(t.wallet.payersMismatch);
    const payload = {
      title,
      amountMinor,
      currency: form.currency,
      date: form.date,
      category: form.category,
      paidByTravelerId: form.payers[0],
      ...(multiPay ? { payers: form.payers.map((travelerId, i) => ({ travelerId, amountMinor: pay.vals[i] })) } : {}),
      splitMethod: form.method,
      splits: form.participants.map((travelerId, i) => ({ travelerId, ...(form.method === 'equal' ? {} : { value: split.vals[i] as number }) })),
      ...(needsRate ? { fxRate: rateNorm!, fxSource: form.rateSource === 'cached' ? 'cached' : 'manual', fxDate: form.rateSource === 'cached' ? form.rateDate : form.date } : {}),
      notes: form.notes.trim() || null,
      paidCash: form.paidCash,
    };
    if (!expense && !isOnline()) {
      // Offline: queue the new expense – it shows up in the wallet right away
      // and is sent (with this rate, unchanged) as soon as there is a connection.
      try {
        tripStore.expenses.create(payload as ExpenseCreateInput);
        toast(t.wallet.savedOffline);
        onClose();
      } catch {
        setError(t.errors.validation);
      }
      return;
    }
    setBusy(true);
    try {
      const saved = await tripStore.mutate(async () => {
        // Remember a manually entered rate so it is prefilled next time.
        if (offerSave && saveRate) {
          await http.post(`/trips/${trip.id}/exchange-rates`, { currency: form.currency, rate: rateNorm, effectiveDate: form.date });
        }
        const res = await (expense
          ? http.put<{ expense: ExpenseDto }>(`/trips/${trip.id}/expenses/${expense.id}`, { ...payload, version: expense.version })
          : http.post<{ expense: ExpenseDto }>(`/trips/${trip.id}/expenses`, payload));
        if (linkTo && bookingMatch?.item.id === linkTo) {
          await http.post(`/trips/${trip.id}/expenses/${res.expense.id}/link-booking`, { bookingId: linkTo });
        }
        return res;
      });
      if (expense && saved?.expense) changedExpense(trip.id, expense, saved.expense.version);
      else toast(linkTo ? 'Gespeichert und mit der Buchung verknüpft – zählt nur einmal' : t.success.saved);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!travelers.length) {
    return (
      <Sheet open={open} onClose={onClose} title={t.wallet.addExpense}>
        <p className="text-text-2">{t.wallet.needsTravelers}</p>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        size="lg"
        title={expense ? t.wallet.editExpense : t.wallet.addExpense}
        footer={
          <>
            <Button variant="secondary" block onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button block type="submit" form="expense-form" loading={busy} disabled={(!online && !!expense) || expense?.version === 0}>
              {t.common.save}
            </Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={submit} className="space-y-4" noValidate>
          {!online && <p className="rounded-2xl bg-warn-soft px-4 py-3 text-[14px] text-warn">{expense ? t.errors.offlineAction : t.wallet.offlineNew}</p>}
          {expense?.bookingId && <Badge tone="info">{t.wallet.fromBooking}</Badge>}
          {bookingMatch && (
            <div className={cx('rounded-[1.25rem] border p-4', linkTo ? 'border-accent/40 bg-accent-soft' : 'border-warn/35 bg-warn-soft')}>
              <p className="flex items-start gap-2 text-[14px] font-semibold leading-snug">
                <Link2 size={17} className={cx('mt-0.5 shrink-0', linkTo ? 'text-accent' : 'text-warn')} />
                Gehört das zur Buchung „{bookingMatch.item.title}“?
              </p>
              <p className="mt-1 pl-[25px] text-[13px] text-text-2">
                {[
                  bookingMatch.item.startDate ? formatDate(bookingMatch.item.startDate) : null,
                  bookingMatch.item.priceMinor != null && bookingMatch.item.currency
                    ? `${bookingMatch.item.costKind === 'actual' ? '' : 'geschätzt '}${money(bookingMatch.item.priceMinor, bookingMatch.item.currency)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {linkTo ? ' – wird verknüpft: Der Betrag zählt nur einmal, die Buchung gilt als bezahlt.' : ' – sonst zählt der Betrag doppelt.'}
              </p>
              <div className="mt-3 flex gap-2 pl-[25px]">
                <Button size="sm" variant={linkTo ? 'primary' : 'secondary'} onClick={() => setLinkTo(linkTo ? null : bookingMatch.item.id)}>
                  {linkTo ? 'Wird verknüpft ✓' : 'Ja, verknüpfen'}
                </Button>
                {!linkTo && (
                  <Button size="sm" variant="ghost" onClick={() => setNoLink((l) => [...l, bookingMatch.item.id])}>
                    Nein, eigene Ausgabe
                  </Button>
                )}
              </div>
            </div>
          )}
          {!quick && <TextField label={t.wallet.titleField} required autoFocus={!expense} value={form.title} onChange={(e) => setTitle(e.target.value)} />}
          <MoneyField
            label={t.wallet.amount}
            amount={form.amount}
            currency={form.currency}
            onAmount={(v) => set('amount', v)}
            onCurrency={(c) => {
              const r = c !== base ? suggestedRate(exchangeRates, expenses, c, form.date) : null;
              setForm((f) => ({ ...f, currency: c, rate: r ? r.rate.replace('.', ',') : '', rateSource: r ? 'cached' : 'manual', rateDate: r?.effectiveDate ?? null }));
            }}
            error={form.amount && amountMinor === null ? t.errors.invalidAmount : null}
          />
          {quick && needsRate && rateNorm && converted != null && (
            <p className="-mt-2 text-[13px] text-text-2">
              {t.wallet.convertedTo(money(converted, base))} · {t.wallet.rate} {formatRate(rateNorm)}
            </p>
          )}
          {quick && (
            <TextField
              label={t.wallet.titleField}
              optional
              placeholder={t.wallet.quickTitlePlaceholder(t.expenseCategories[form.category])}
              value={form.title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
          {needsRate && (!quick || !rateNorm) && (
            <div className="rounded-[1.25rem] border border-line bg-surface p-4">
              <Field label={`${t.wallet.rate} · ${t.wallet.rateHelp(form.currency, base)}`}>
                <Input
                  inputMode="decimal"
                  value={form.rate}
                  placeholder="0,0262"
                  onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value, rateSource: 'manual', rateDate: null }))}
                />
              </Field>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                <Badge tone={form.rateSource === 'cached' ? 'info' : 'neutral'}>{t.wallet.rateSource[form.rateSource]}</Badge>
                {form.rateSource === 'cached' && form.rateDate && (
                  <span className="text-text-3">
                    {stored?.from === 'lastUsed' && stored.rate === normalizeRate(form.rate) ? t.wallet.rateLastUsed(formatDate(form.rateDate)) : t.wallet.rateFrom(formatDate(form.rateDate))}
                  </span>
                )}
                {converted != null && <span className="ml-auto font-semibold tabular">{t.wallet.convertedTo(money(converted, base))}</span>}
              </div>
              {stored && form.rateSource !== 'cached' && (
                <Button
                  size="sm"
                  variant="soft"
                  className="mt-3"
                  onClick={() => setForm((f) => ({ ...f, rate: stored.rate.replace('.', ','), rateSource: 'cached', rateDate: stored.effectiveDate }))}
                >
                  {t.wallet.useStoredRate} ({formatRate(stored.rate)}, {formatDate(stored.effectiveDate)})
                </Button>
              )}
              {!stored && <p className="mt-2 text-[12px] text-text-3">{t.wallet.noStoredRate}</p>}
              {offerSave && (
                <label className="mt-3 flex items-center gap-2.5 text-[14px]">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={saveRate} onChange={(e) => setSaveRate(e.target.checked)} />
                  {t.wallet.saveRateForLater(form.currency)}
                </label>
              )}
              <p className="mt-2 text-[12px] text-text-3">{t.wallet.historicNote}</p>
            </div>
          )}
          {quick && (
            <Field label={t.wallet.category}>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {EXPENSE_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={form.category === c}
                    onClick={() => pickCategory(c)}
                    className={cx('inline-flex h-10 shrink-0 items-center rounded-full border px-3.5 text-[14px] font-semibold', form.category === c ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
                  >
                    {t.expenseCategories[c]}
                  </button>
                ))}
              </div>
            </Field>
          )}
          <div className={cx('grid gap-3 [&>*]:min-w-0', quick ? 'grid-cols-1' : 'grid-cols-2')}>
            <TextField label={t.wallet.date} type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
            {!quick && (
              <SelectField label={t.wallet.category} value={form.category} onChange={(e) => pickCategory(e.target.value as ExpenseCategory)}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t.expenseCategories[c]}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
          <Field label={t.wallet.paidBy} hint={!multiPay ? t.wallet.payersHint : undefined}>
            <div className="flex flex-wrap gap-2">
              {travelers.map((x) => {
                const on = form.payers.includes(x.id);
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePayer(x.id)}
                    className={cx('inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                    {x.name}
                  </button>
                );
              })}
            </div>
          </Field>
          {multiPay && (
            <div className="space-y-2 rounded-[1.25rem] border border-line bg-surface p-4">
              <p className="text-[13px] font-semibold text-text-2">{t.wallet.payersAmounts}</p>
              {form.payers.map((id) => {
                const x = travelers.find((tr) => tr.id === id)!;
                return (
                  <label key={id} className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.color }} />
                    <span className="min-w-0 flex-1 truncate text-[15px]">{x.name}</span>
                    <Input
                      inputMode="decimal"
                      className="h-11 w-32 text-right tabular"
                      placeholder="0,00"
                      value={form.payerValues[id] ?? ''}
                      onChange={(e) => set('payerValues', { ...form.payerValues, [id]: e.target.value })}
                      aria-label={`${x.name} ${t.wallet.paid} ${form.currency}`}
                    />
                    <span className="w-9 shrink-0 text-[13px] text-text-3">{form.currency}</span>
                  </label>
                );
              })}
              <div className="flex items-center justify-between gap-2 pt-2 text-[13px]">
                {pay.remaining === 0 && !pay.bad ? (
                  <span className="font-semibold text-success">{t.wallet.payersOk}</span>
                ) : (
                  <span className="font-semibold text-warn">{t.wallet.splitRemaining(money(pay.remaining, form.currency))}</span>
                )}
                <Button size="sm" variant="ghost" onClick={fillPayersEvenly}>
                  {t.wallet.split.equal}
                </Button>
              </div>
            </div>
          )}

          <div className="rounded-[1.25rem] border border-line bg-surface px-4 py-1">
            <Toggle label={t.cash.paidCash} description={holders.length ? t.cash.holders(holders.map((h) => `${travelers.find((x) => x.id === h.travelerId)?.name ?? '?'} ${money(h.balanceMinor, form.currency)}`).join(' · ')) : undefined} checked={form.paidCash} onChange={(v) => set('paidCash', v)} />
          </div>

          <Field label={quick ? t.wallet.forWhom : t.wallet.participants}>
            {presets.length > 1 && (
              <div className="no-scrollbar -mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
                {presets.map((p) => {
                  const on = sameSet(p.ids, form.participants);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setForm((f) => ({ ...f, participants: p.ids, method: 'equal', values: {} }))}
                      className={cx('inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-[13px] font-semibold', on ? 'border-transparent bg-accent text-accent-ink' : 'border-line bg-surface-2 text-text-2')}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {travelers.map((x) => {
                const on = form.participants.includes(x.id);
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleParticipant(x.id)}
                    className={cx('inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                    {x.name}
                  </button>
                );
              })}
            </div>
          </Field>

          {quick ? (
            <>
              {amountMinor && form.participants.length > 0 && (
                <p className="text-[14px] text-text-2">
                  {t.wallet.perPerson}: ≈ <span className="font-semibold text-text">{money(Math.floor(amountMinor / form.participants.length), form.currency)}</span>
                  {needsRate && rateNorm && <> ({money(Math.floor(convertMinor(amountMinor, form.currency, base, rateNorm) / form.participants.length), base)})</>}
                </p>
              )}
              <Button variant="ghost" size="sm" icon={<SlidersHorizontal size={16} />} onClick={() => setQuick(false)}>
                {t.wallet.moreOptions}
              </Button>
            </>
          ) : (
          <>
          <Field label={t.wallet.splitMethod}>
            <Segmented
              value={form.method}
              onChange={(m) => setForm((f) => ({ ...f, method: m, values: {} }))}
              options={[
                { value: 'equal', label: t.wallet.split.equal },
                { value: 'exact', label: t.wallet.split.exact },
                { value: 'percent', label: t.wallet.split.percent },
              ]}
            />
          </Field>
          {form.method === 'equal' && amountMinor && form.participants.length > 0 && (
            <p className="text-[13px] text-text-2">
              {t.wallet.perPerson}: ≈ {money(Math.floor(amountMinor / form.participants.length), form.currency)}
            </p>
          )}
          {form.method !== 'equal' && (
            <div className="space-y-2 rounded-[1.25rem] border border-line bg-surface p-4">
              {form.participants.map((id) => {
                const x = travelers.find((tr) => tr.id === id)!;
                return (
                  <label key={id} className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                    <span className="min-w-0 flex-1 truncate text-[15px]">{x.name}</span>
                    <Input
                      inputMode="decimal"
                      className="h-11 w-32 text-right tabular"
                      placeholder={form.method === 'percent' ? '0 %' : '0,00'}
                      value={form.values[id] ?? ''}
                      onChange={(e) => set('values', { ...form.values, [id]: e.target.value })}
                      aria-label={`${x.name} ${form.method === 'percent' ? '%' : form.currency}`}
                    />
                    <span className="w-9 text-[13px] text-text-3">{form.method === 'percent' ? '%' : form.currency}</span>
                  </label>
                );
              })}
              <div className="flex items-center justify-between gap-2 pt-2 text-[13px]">
                {split.remaining === 0 && !split.bad ? (
                  <span className="font-semibold text-success">{t.wallet.splitOk}</span>
                ) : (
                  <span className="font-semibold text-warn">
                    {t.wallet.splitRemaining(split.unit === 'percent' ? `${minorToInput(split.remaining, 'EUR')} %` : money(split.remaining, form.currency))}
                  </span>
                )}
                <Button size="sm" variant="ghost" onClick={fillEvenly}>
                  {t.wallet.split.equal}
                </Button>
              </div>
            </div>
          )}
          <TextAreaField label={t.common.notes} optional value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </>
          )}
          {expense && <LegacyDocuments snap={snap!} expenseId={expense.id} bookingId={expense.bookingId ?? undefined} canEdit />}
          {expense && snap && <Comments snap={snap} type="expense" id={expense.id} />}
          {error && (
            <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] text-danger">
              {error}
            </p>
          )}
          {expense && (
            <div className="border-t border-line pt-4">
              <Button variant="danger" size="sm" icon={<Trash2 size={16} />} disabled={!online} onClick={() => setConfirm(true)}>
                {t.common.delete}
              </Button>
            </div>
          )}
        </form>
      </Sheet>
      {expense && (
        <ConfirmDialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title={t.common.delete}
          message={t.wallet.deleteConfirm(expense.title)}
          onConfirm={async () => {
            await tripStore.mutate(() => http.del(`/trips/${trip.id}/expenses/${expense.id}?version=${expense.version}`));
            deletedExpense(trip.id, expense);
            onClose();
          }}
        />
      )}
    </>
  );
}
