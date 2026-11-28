/**
 * Home after the trip: memories instead of a dashboard. What is still open
 * (transfers, deposits, cash, rating), a recap preview, and what comes next
 * (plan the next trip, archive this one). Plus the anniversary banner.
 */
import { Archive, ArrowRight, CalendarPlus, Check, Heart, PartyPopper, Receipt, Sparkles, Star, Trophy, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { cashBalances } from '../../../shared/cash';
import { hasCouples } from '../../../shared/couples';
import { summarizeFeedback } from '../../../shared/feedbackSummary';
import { buildRecap } from '../../../shared/recap';
import { buildReport } from '../../../shared/report';
import { diffDays } from '../../../shared/trip';
import type { TripSnapshot } from '../../../shared/types';
import { pickDefaultTrip, useTrip } from '../../components/AppShell';
import { toast } from '../../components/toast';
import { Button, Card, Sheet, TextField, Toggle, cx } from '../../components/ui';
import { t } from '../../i18n';
import { errorMessage, http } from '../../lib/api';
import { money } from '../../lib/format';
import { tripsList, tripStore, useOnline, useTrips } from '../../lib/store';

const ARCHIVE_DISMISS = 'travio.archiveAskDismissed';

export function AfterTripHeader({ snap, today }: { snap: TripSnapshot; today: string }) {
  const r = buildRecap(snap, today);
  return (
    <Link to="/rueckblick" className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-white/90">
      {t.after.stats(r.totalDays, r.stops, new Intl.NumberFormat('de-DE').format(r.distanceKm))}
      <ArrowRight size={15} />
    </Link>
  );
}

export const afterEyebrow = (endDate: string, today: string) => {
  const d = diffDays(endDate, today);
  return d <= 1 ? t.after.backToday : t.after.backSince(d);
};

export default function AfterTrip({ snap, today, viewerTravelerId }: { snap: TripSnapshot; today: string; viewerTravelerId: string | null }) {
  const { user, isOwner } = useTrip();
  const navigate = useNavigate();
  const online = useOnline();
  const [planning, setPlanning] = useState(false);
  const [archiveDismissed, setArchiveDismissed] = useState(() => {
    try {
      return localStorage.getItem(ARCHIVE_DISMISS) === snap.trip.id;
    } catch {
      return false;
    }
  });
  const base = snap.trip.baseCurrency;
  const name = (id: string) => snap.travelers.find((x) => x.id === id)?.name ?? '?';
  const report = buildReport(snap, hasCouples(snap.travelers) ? 'couples' : 'persons');
  const groupLabel = (key: string) => (report.groups.find((g) => g.key === key)?.memberIds ?? [key]).map(name).join(' & ');
  const deposits = (snap.deposits ?? []).filter((d) => d.status === 'open');
  const cashLeft = new Map<string, number>();
  for (const b of cashBalances(snap.cashEvents ?? [], snap.expenses)) if (b.currency !== base && b.balanceMinor > 0) cashLeft.set(b.currency, (cashLeft.get(b.currency) ?? 0) + b.balanceMinor);
  const feedback = snap.feedback ?? [];
  const rated = feedback.some((f) => f.userId === user?.id);
  const notRated = snap.members.filter((m) => !feedback.some((f) => f.userId === m.userId));
  const allDone = report.transfers.length === 0 && deposits.length === 0 && rated;
  const daysSince = diffDays(snap.trip.endDate, today);
  const askArchive = isOwner && !snap.trip.archivedAt && !archiveDismissed && (daysSince >= 7 || allDone);

  const recap = buildRecap(snap, today);
  const fs = summarizeFeedback(snap, feedback);

  async function archive() {
    try {
      await tripStore.mutate(() => http.post(`/trips/${snap.trip.id}/archive`, { archived: true }));
      const list = await tripsList.load();
      const next = pickDefaultTrip(list);
      toast(t.after.archived);
      if (next && next !== snap.trip.id) await tripStore.select(next);
      navigate('/');
    } catch (e) {
      toast.error(e);
    }
  }
  function dismissArchive() {
    setArchiveDismissed(true);
    try {
      localStorage.setItem(ARCHIVE_DISMISS, snap.trip.id);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="mt-3 space-y-3">
      {/* ---------------------------------------------------------- still open */}
      {!allDone ? (
        <Card className="p-4">
          <p className="mb-2 font-semibold">{t.after.openTitle}</p>
          <ul className="space-y-1.5">
            {report.transfers.map((x) => {
              const mine = viewerTravelerId && (x.fromTravelerId === viewerTravelerId || x.toTravelerId === viewerTravelerId);
              return (
                <li key={`${x.fromKey}>${x.toKey}`}>
                  <Link to="/abrechnung" className="flex items-center gap-3 rounded-xl py-1.5">
                    <Receipt size={18} className={cx('shrink-0', mine ? 'text-warn' : 'text-text-3')} />
                    <span className="flex-1 text-[14px]">
                      {groupLabel(x.fromKey)} → {groupLabel(x.toKey)}
                      <span className="block text-[12px] text-text-3">{t.wallet.coupleTransfer(name(x.fromTravelerId), name(x.toTravelerId))}</span>
                    </span>
                    <span className="font-semibold tabular">{money(x.amountMinor, base)}</span>
                  </Link>
                </li>
              );
            })}
            {deposits.map((d) => (
              <li key={d.id}>
                <Link to="/kasse" className="flex items-center gap-3 py-1.5">
                  <Receipt size={18} className="shrink-0 text-text-3" />
                  <span className="flex-1 text-[14px]">{t.after.deposit(d.title)}</span>
                  <span className="font-semibold tabular">{money(d.amountMinor, d.currency)}</span>
                </Link>
              </li>
            ))}
            {cashLeft.size > 0 && (
              <li>
                <Link to="/kasse" className="flex items-center gap-3 py-1.5">
                  <Receipt size={18} className="shrink-0 text-text-3" />
                  <span className="flex-1 text-[14px]">{t.cash.leftover([...cashLeft].map(([c, m]) => money(m, c)).join(' + '))}</span>
                  <ArrowRight size={16} className="text-text-3" />
                </Link>
              </li>
            )}
            {!rated && (
              <li>
                <Link to="/abschluss" className="flex items-center gap-3 py-1.5">
                  <Star size={18} className="shrink-0 text-accent" />
                  <span className="flex-1 text-[14px] font-semibold">{t.feedback.homeTitle}</span>
                  <ArrowRight size={16} className="text-accent" />
                </Link>
              </li>
            )}
            {isOwner && notRated.length > 0 && rated && (
              <li className="py-1.5 text-[13px] text-text-3">{t.after.notRated(notRated.map((m) => m.displayName.split(' ')[0]).join(', '))}</li>
            )}
          </ul>
          {report.transfers.length > 0 && (
            <Link to="/abrechnung" className="mt-2 inline-block text-[14px] font-semibold text-accent">
              {t.after.toReport} →
            </Link>
          )}
        </Card>
      ) : (
        <Card className="p-5 text-center">
          <PartyPopper size={28} className="mx-auto text-accent" />
          <p className="mt-2 font-display text-[22px] font-semibold">{t.after.allDone}</p>
          {isOwner && notRated.length > 0 && <p className="mt-1 text-[13px] text-text-3">{t.after.notRated(notRated.map((m) => m.displayName.split(' ')[0]).join(', '))}</p>}
          <div className="mt-4 flex justify-center gap-2">
            <Button size="sm" icon={<Sparkles size={15} />} onClick={() => navigate('/rueckblick')}>
              {t.after.viewRecap}
            </Button>
            <Button size="sm" variant="secondary" icon={<Receipt size={15} />} onClick={() => navigate('/abrechnung')}>
              {t.after.reportPdf}
            </Button>
          </div>
        </Card>
      )}

      {/* ---------------------------------------------------------- recap preview */}
      <Link to="/rueckblick" className="block">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold">{t.after.recapTitle}</p>
            <ArrowRight size={16} className="text-text-3" />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat value={String(recap.totalDays)} label={t.recap.days} />
            <Stat value={String(recap.stops)} label={t.recap.stops} />
            <Stat value={new Intl.NumberFormat('de-DE').format(recap.distanceKm)} label={t.after.km} />
          </div>
          {(fs.avgRating != null || fs.stops[0] || fs.awards[0]) && (
            <ul className="mt-3 space-y-1 border-t border-line pt-3 text-[14px]">
              {fs.avgRating != null && (
                <li className="flex items-center gap-2.5">
                  <Star size={16} className="shrink-0 text-accent" /> {t.after.avg(fs.avgRating.toLocaleString('de-DE'), fs.count)}
                </li>
              )}
              {fs.stops[0] && (
                <li className="flex items-center gap-2.5">
                  <Heart size={16} className="shrink-0 text-accent" /> {t.after.favStop(fs.stops[0].name)}
                </li>
              )}
              {fs.awards.slice(0, 2).map((a) => (
                <li key={a.key} className="flex items-center gap-2.5">
                  <Trophy size={16} className="shrink-0 text-accent" />
                  <span>
                    {t.feedback.awards[a.key]}: <span className="font-semibold">{a.winners.map(name).join(' & ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Link>

      {/* ---------------------------------------------------------- what's next */}
      {isOwner && (
        <button type="button" onClick={() => setPlanning(true)} className="flex w-full items-center gap-3 rounded-[1.25rem] border border-accent/30 bg-accent-soft p-4 text-left">
          <CalendarPlus size={20} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{t.after.nextTrip}</span>
            <span className="block text-[13px] text-text-2">{t.after.nextTripHint}</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-accent" />
        </button>
      )}
      {askArchive && (
        <div className="flex items-center gap-2 rounded-[1.25rem] border border-line bg-surface p-4">
          <Archive size={20} className="shrink-0 text-text-3" />
          <span className="min-w-0 flex-1 text-[14px]">{t.after.archiveAsk(snap.trip.name)}</span>
          <Button size="sm" variant="secondary" disabled={!online} onClick={archive}>
            {t.after.archiveYes}
          </Button>
          <button type="button" aria-label={t.after.archiveLater} onClick={dismissArchive} className="grid h-9 w-9 place-items-center text-text-3">
            <X size={17} />
          </button>
        </div>
      )}
      {planning && <NextTripSheet snap={snap} onClose={() => setPlanning(false)} />}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-2 py-2.5">
      <p className="font-display text-[20px] font-semibold leading-none tabular">{value}</p>
      <p className="mt-1 text-[11px] text-text-3">{label}</p>
    </div>
  );
}

function NextTripSheet({ snap, onClose }: { snap: TripSnapshot; onClose: () => void }) {
  const navigate = useNavigate();
  const online = useOnline();
  const year = Number(snap.trip.endDate.slice(0, 4)) + 1;
  const [name, setName] = useState('');
  const [start, setStart] = useState(`${year}-06-01`);
  const [end, setEnd] = useState(`${year}-06-14`);
  const [packing, setPacking] = useState(true);
  const { me } = useTrip();
  const others = snap.travelers.filter((x) => x.id !== me?.id);
  const [coming, setComing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create() {
    setError(null);
    if (!name.trim()) return setError(`${t.trips.name}: ${t.errors.required}`);
    if (end < start) return setError(t.errors.validation);
    setBusy(true);
    try {
      const { trip } = await http.post<{ trip: { id: string } }>(`/trips/${snap.trip.id}/copy`, {
        name: name.trim(),
        startDate: start,
        endDate: end,
        baseCurrency: snap.trip.baseCurrency,
        homeTimezone: snap.trip.homeTimezone,
        originName: snap.trip.originName ?? undefined,
        originLat: snap.trip.originLat ?? undefined,
        originLng: snap.trip.originLng ?? undefined,
        packing,
        travelerIds: coming,
      });
      await tripsList.load();
      await tripStore.select(trip.id);
      toast(t.after.created);
      onClose();
      navigate('/reise');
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
      title={t.after.nextTrip}
      footer={
        <>
          <Button variant="secondary" block onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button block icon={<Check size={17} />} loading={busy} disabled={!online} onClick={create}>
            {t.after.create}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <TextField label={t.trips.name} autoFocus placeholder={t.after.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label={t.trips.startDate} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          <TextField label={t.trips.endDate} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </div>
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
            <p className="mt-1.5 text-[12px] leading-snug text-text-3">{t.after.whoComesHint}</p>
          </div>
        )}
        <Toggle label={t.after.packing} checked={packing} onChange={setPacking} />
        {error && (
          <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] text-danger">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** "Heute vor einem Jahr ging's nach Thailand" – on the trip's start day in later years. */
export function AnniversaryBanner({ today }: { today: string }) {
  const { trips } = useTrips();
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(false);
  const hit = (trips ?? []).find((x) => !x.isDemo && x.startDate.slice(5) === today.slice(5) && x.startDate.slice(0, 4) < today.slice(0, 4));
  if (!hit || hidden) return null;
  const years = Number(today.slice(0, 4)) - Number(hit.startDate.slice(0, 4));
  return (
    <div className="mt-3 flex items-center gap-2 rounded-[1.25rem] border border-accent/30 bg-accent-soft p-4">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        onClick={async () => {
          await tripStore.select(hit.id);
          navigate('/rueckblick');
        }}
      >
        <Sparkles size={20} className="shrink-0 text-accent" />
        <span className="text-[14px] font-semibold">{t.after.anniversary(years, hit.name)}</span>
      </button>
      <button type="button" aria-label={t.common.close} onClick={() => setHidden(true)} className="grid h-9 w-9 place-items-center text-text-3">
        <X size={17} />
      </button>
    </div>
  );
}

