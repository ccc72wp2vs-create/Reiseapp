/**
 * "Neue Reise" in three short steps: Wohin? → Wann? → Wer?
 * Everything technical is derived: name and local currency from the country,
 * the start place from the last trip, the status from the dates.
 * With `source` it plans the next trip from a finished one (people can be
 * taken over; packing lists optionally).
 */
import { ArrowLeft, ArrowRight, Check, MapPin, Plus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { COUNTRY_LIST, POPULAR_ISO, countryByIso, flag, searchCountries, type CountryEntry } from '../../../shared/countryList';
import { avgPerPersonDay } from '../../../shared/budget';
import { departureChecklist } from '../../../shared/checklist';
import { minorToInput, parseAmount } from '../../../shared/money';
import { diffDays, todayIn } from '../../../shared/trip';
import type { TripDto, TripSnapshot } from '../../../shared/types';
import { useTrip } from '../../components/AppShell';
import { CoverArt } from '../../components/CoverArt';
import { CurrencySelect } from '../../components/inputs';
import RangeCalendar from '../../components/RangeCalendar';
import { toast } from '../../components/toast';
import { Button, Input, Sheet, TextField, Toggle, cx } from '../../components/ui';
import { t } from '../../i18n';
import { errorMessage, http } from '../../lib/api';
import { formatDate, money } from '../../lib/format';
import { tripsList, tripStore, useOnline, useTrips } from '../../lib/store';

const currencyName = (code: string) => {
  try {
    return new Intl.DisplayNames('de', { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
};

export default function NewTripWizard({
  onClose,
  source,
  plan,
  initialIso,
  initialName,
  initialStart,
  initialEnd,
}: {
  onClose: () => void;
  source?: TripSnapshot;
  /** Turn this plan ("Erst gemeinsam planen") into the trip – its people stay. */
  plan?: TripSnapshot;
  /** Preselected country (from an idea on the home screen). */
  initialIso?: string;
  /** Free-text destination (idea without a country match). */
  initialName?: string;
  /** Dates from the date poll. */
  initialStart?: string;
  initialEnd?: string;
}) {
  const navigate = useNavigate();
  const online = useOnline();
  const { trips } = useTrips();
  const { me } = useTrip();
  const past = useMemo(() => [...(trips ?? [])].filter((x) => !x.isDemo).sort((a, b) => b.endDate.localeCompare(a.endDate)), [trips]);
  const lastWithOrigin = past.find((x) => x.originName);
  const baseDefault = plan?.trip.baseCurrency ?? source?.trip.baseCurrency ?? past[0]?.baseCurrency ?? 'EUR';

  const preset = initialIso ? countryByIso(initialIso) : initialName ? { iso: null, name: initialName, currency: null } : null;
  const [step, setStep] = useState(preset ? (initialStart && initialEnd ? 2 : 1) : 0);
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<CountryEntry | { iso: null; name: string; currency: null } | null>(preset as CountryEntry | { iso: null; name: string; currency: null } | null);
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [start, setStart] = useState<string | null>(initialStart ?? null);
  const [end, setEnd] = useState<string | null>(initialEnd ?? null);
  const [base, setBase] = useState(baseDefault);
  const [local, setLocal] = useState(preset?.currency && preset.currency !== baseDefault ? preset.currency : '');
  const [editMoney, setEditMoney] = useState(false);
  const [origin, setOrigin] = useState(lastWithOrigin ? { name: lastWithOrigin.originName!, lat: lastWithOrigin.originLat, lng: lastWithOrigin.originLng } : { name: '', lat: null as number | null, lng: null as number | null });
  const [editOrigin, setEditOrigin] = useState(!lastWithOrigin);
  const others = source ? source.travelers.filter((x) => x.id !== me?.id) : [];
  const [coming, setComing] = useState<string[]>([]);
  const [newNames, setNewNames] = useState<string[]>([]);
  const [nameInput, setNameInput] = useState('');
  const [packing, setPacking] = useState(true);
  const suggestion = source && source.trip.baseCurrency === baseDefault ? avgPerPersonDay(source) : null;
  const [budget, setBudget] = useState(suggestion ? minorToInput(Math.round(suggestion / 100) * 100, baseDefault).replace(/,00$/, '') : '');
  const [checklist, setChecklist] = useState(true);
  const today = todayIn('Europe/Berlin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const year = start ? start.slice(0, 4) : String(new Date().getFullYear() + (new Date().getMonth() > 8 ? 1 : 0));
  const autoName = country ? `${country.name} ${year}` : '';
  const tripName = nameTouched ? name : autoName;
  const days = start && end ? diffDays(start, end) + 1 : null;
  const results = query.trim() ? searchCountries(query) : [];
  const againIso = [...new Set(past.map((x) => countryByIso(x.destinationCountry)?.iso ?? COUNTRY_LIST.find((c) => c.name === x.destinationCountry)?.iso).filter(Boolean) as string[])].slice(0, 3);
  const popular = POPULAR_ISO.filter((i) => !againIso.includes(i)).map((i) => countryByIso(i)!);

  function pick(c: CountryEntry | { iso: null; name: string; currency: null }) {
    setCountry(c);
    setLocal(c.currency && c.currency !== base ? c.currency : '');
    setQuery('');
    setStep(1);
  }
  function addName() {
    const n = nameInput.trim();
    if (n && !newNames.includes(n)) setNewNames([...newNames, n]);
    setNameInput('');
  }

  async function create() {
    setError(null);
    if (!country || !start || !end || !tripName.trim()) return setError(t.errors.validation);
    setBusy(true);
    try {
      const body = {
        name: tripName.trim(),
        destinationCountry: country.name,
        startDate: start,
        endDate: end,
        baseCurrency: base,
        localCurrency: local || null,
        homeTimezone: source?.trip.homeTimezone ?? 'Europe/Berlin',
        originName: origin.name.trim() || null,
        originLat: origin.name.trim() ? origin.lat : null,
        originLng: origin.name.trim() ? origin.lng : null,
        dailyBudgetMinor: budget.trim() ? parseAmount(budget, base) : null,
      };
      const { trip } = plan
        ? await http.post<{ trip: TripDto }>(`/trips/${plan.trip.id}/convert`, { ...body, status: 'planning' })
        : source
          ? await http.post<{ trip: TripDto }>(`/trips/${source.trip.id}/copy`, { ...body, packing, travelerIds: coming })
          : await http.post<{ trip: TripDto }>('/trips', body);
      for (const n of newNames) await http.post(`/trips/${trip.id}/travelers`, { name: n });
      if (checklist) for (const item of departureChecklist(country.iso, start, today)) await http.post(`/trips/${trip.id}/todos`, item);
      await tripsList.load();
      await tripStore.select(trip.id);
      toast(t.newTrip.created(trip.name));
      onClose();
      navigate('/reise?neu=1');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const canNext = step === 0 ? !!country : step === 1 ? !!start && !!end : true;

  return (
    <Sheet
      open
      onClose={onClose}
      size="lg"
      title={plan ? t.plans.toTrip : source ? t.after.nextTrip : t.trips.new}
      footer={
        <>
          {step > 0 ? (
            <Button variant="secondary" icon={<ArrowLeft size={17} />} onClick={() => setStep(step - 1)}>
              {t.feedback.back}
            </Button>
          ) : (
            <Button variant="secondary" block onClick={onClose}>
              {t.common.cancel}
            </Button>
          )}
          {step < 2 ? (
            <Button block icon={<ArrowRight size={17} />} disabled={!canNext} onClick={() => setStep(step + 1)}>
              {t.feedback.next}
            </Button>
          ) : (
            <Button block icon={<Check size={17} />} loading={busy} disabled={!online || !tripName.trim()} onClick={create}>
              {t.newTrip.create}
            </Button>
          )}
        </>
      }
    >
      {/* preview: how the trip will look on the home screen */}
      <div className="relative -mx-1 mb-4 h-24 overflow-hidden rounded-[1.25rem]">
        <CoverArt name={country?.name ?? 'Reise'} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101b33]/85 via-[#101b33]/35 to-transparent" aria-hidden />
        <div className="absolute inset-x-4 bottom-3 text-white [text-shadow:0_1px_8px_rgb(16_27_51/0.5)]">
          <p className={cx("font-display text-[22px] font-semibold leading-none", !tripName && "text-white/70")}>{tripName || t.newTrip.previewEmpty}</p>
          <p className="mt-1 text-[13px] text-white/85">
            {start && end ? `${formatDate(start)} – ${formatDate(end)} · ${t.newTrip.days(days!)}` : t.newTrip.step(step + 1)}
          </p>
        </div>
      </div>
      <div className="mb-4 flex gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-line')} />
        ))}
      </div>

      {step === 0 && (
        <section>
          <h2 className="mb-3 font-display text-[24px] font-semibold">{t.newTrip.where}</h2>
          <div className="relative mb-3">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-3" />
            <Input autoFocus aria-label={t.newTrip.searchLabel} placeholder={t.newTrip.searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} className="h-12 w-full pl-11" />
          </div>
          {query.trim() ? (
            <ul className="divide-y divide-line rounded-[1.25rem] border border-line bg-surface">
              {results.map((c) => (
                <li key={c.iso}>
                  <CountryRow c={c} onPick={pick} active={country?.iso === c.iso} />
                </li>
              ))}
              <li>
                <button type="button" onClick={() => pick({ iso: null, name: query.trim(), currency: null })} className="flex w-full items-center gap-3 px-4 py-3 text-left text-[14px] text-text-2">
                  <MapPin size={18} className="shrink-0" /> {t.newTrip.other(query.trim())}
                </button>
              </li>
            </ul>
          ) : (
            <>
              {againIso.length > 0 && (
                <>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.newTrip.again}</p>
                  <div className="mb-4 flex flex-wrap gap-2">
                    {againIso.map((i) => (
                      <Pill key={i} c={countryByIso(i)!} onPick={pick} active={country?.iso === i} />
                    ))}
                  </div>
                </>
              )}
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{t.newTrip.popular}</p>
              <div className="flex flex-wrap gap-2">
                {popular.map((c) => (
                  <Pill key={c.iso} c={c} onPick={pick} active={country?.iso === c.iso} />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {step === 1 && (
        <section>
          <h2 className="mb-3 font-display text-[24px] font-semibold">{t.newTrip.when}</h2>
          <RangeCalendar
            start={start}
            end={end}
            onChange={(s, e) => {
              setStart(s);
              setEnd(e);
            }}
          />
          <p className="mt-3 text-center text-[14px] text-text-2">
            {!start ? t.newTrip.tapStart : !end ? t.newTrip.tapEnd : `${formatDate(start)} – ${formatDate(end)} · ${t.newTrip.days(days!)}`}
          </p>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5">
          <h2 className="font-display text-[24px] font-semibold">{t.newTrip.who}</h2>
          {plan && (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-text-2">{t.plans.members}</p>
              <div className="flex flex-wrap gap-2">
                {plan.travelers.map((x) => (
                  <span key={x.id} className="inline-flex h-10 items-center gap-2 rounded-full bg-text px-3.5 text-[14px] font-semibold text-bg">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                    {x.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          {others.length > 0 && (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-text-2">{t.after.whoComes}</p>
              <div className="flex flex-wrap gap-2">
                {others.map((x) => {
                  const on = coming.includes(x.id);
                  return (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setComing((c) => (on ? c.filter((id) => id !== x.id) : [...c, x.id]))}
                      className={cx('inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold', on ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                      {x.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            <p className="mb-2 text-[13px] font-semibold text-text-2">{others.length || plan ? t.newTrip.morePeople : t.newTrip.people}</p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addName();
              }}
            >
              <Input aria-label={t.newTrip.personName} placeholder={t.newTrip.personPlaceholder} value={nameInput} onChange={(e) => setNameInput(e.target.value)} className="h-11 min-w-0 flex-1" />
              <Button type="submit" variant="secondary" icon={<Plus size={16} />} disabled={!nameInput.trim()}>
                {t.newTrip.add}
              </Button>
            </form>
            {newNames.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {newNames.map((n) => (
                  <span key={n} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 pl-3.5 pr-1.5 text-[14px] font-semibold">
                    {n}
                    <button type="button" aria-label={`${n} ${t.common.delete}`} onClick={() => setNewNames(newNames.filter((x) => x !== n))} className="grid h-7 w-7 place-items-center rounded-full text-text-3">
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="mt-1.5 text-[12px] text-text-3">{t.newTrip.peopleHint}</p>
          </div>
          {source && <Toggle label={t.after.packing} checked={packing} onChange={setPacking} />}
          {start && <Toggle label={t.newTrip.checklist} description={t.newTrip.checklistHint(departureChecklist(country?.iso ?? null, start, today).length)} checked={checklist} onChange={setChecklist} />}
          <div>
            <TextField label={t.newTrip.budgetLabel} optional inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} />
            <p className="mt-1.5 text-[12px] text-text-3">{suggestion ? t.newTrip.budgetHint(money(suggestion, baseDefault)) : t.newTrip.budgetHintNone}</p>
          </div>

          {/* everything technical in plain words, changeable */}
          <div className="space-y-2 rounded-[1.25rem] bg-surface-2 p-4 text-[14px]">
            <TextField label={t.newTrip.nameField} value={tripName} onChange={(e) => {
              setNameTouched(true);
              setName(e.target.value);
            }} />
            <p className="pt-1 text-text-2">
              {local ? t.newTrip.money(currencyName(base), currencyName(local)) : t.newTrip.moneyOne(currencyName(base))}{' '}
              <button type="button" className="font-semibold text-accent" onClick={() => setEditMoney(!editMoney)}>
                {t.newTrip.change}
              </button>
            </p>
            {editMoney && (
              <div className="grid grid-cols-2 gap-3">
                <CurrencySelect label={t.newTrip.baseLabel} value={base} onChange={setBase} />
                <CurrencySelect label={t.newTrip.localLabel} value={local} onChange={setLocal} allowEmpty />
              </div>
            )}
            {editOrigin ? (
              <TextField label={t.newTrip.originLabel} optional placeholder={t.newTrip.originPlaceholder} value={origin.name} onChange={(e) => setOrigin({ name: e.target.value, lat: null, lng: null })} />
            ) : (
              <p className="text-text-2">
                {t.newTrip.origin(origin.name)}{' '}
                <button type="button" className="font-semibold text-accent" onClick={() => setEditOrigin(true)}>
                  {t.newTrip.change}
                </button>
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] text-danger">
              {error}
            </p>
          )}
        </section>
      )}
    </Sheet>
  );
}

function CountryRow({ c, onPick, active }: { c: CountryEntry; onPick: (c: CountryEntry) => void; active: boolean }) {
  return (
    <button type="button" onClick={() => onPick(c)} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left', active && 'bg-accent-soft')}>
      <span className="text-[22px] leading-none">{flag(c.iso)}</span>
      <span className="flex-1 font-semibold">{c.name}</span>
      <span className="text-[13px] text-text-3">{c.currency}</span>
    </button>
  );
}

function Pill({ c, onPick, active }: { c: CountryEntry; onPick: (c: CountryEntry) => void; active: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onPick(c)}
      aria-pressed={active}
      className={cx('inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold', active ? 'border-transparent bg-text text-bg' : 'border-line bg-surface text-text-2')}
    >
      <span className="text-[17px] leading-none">{flag(c.iso)}</span>
      {c.name}
    </button>
  );
}
