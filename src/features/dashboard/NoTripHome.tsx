/**
 * Home without a current trip (everything archived): a personal header with
 * the travel balance, ideas for the next trip, a memory from past trips and
 * the archive as cards. Calm and compact – most of it visible without scrolling.
 */
import { ArrowRight, CalendarPlus, Heart, Lightbulb, Quote, Receipt, Star } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { COUNTRY_LIST, POPULAR_ISO, countryByIso, flag } from '../../../shared/countryList';
import { summarizeFeedback } from '../../../shared/feedbackSummary';
import { buildRecap } from '../../../shared/recap';
import { buildReport } from '../../../shared/report';
import { todayIn } from '../../../shared/trip';
import type { TripSnapshot, TripSummaryDto } from '../../../shared/types';
import { CoverArt, Logo } from '../../components/CoverArt';
import { Card, Skeleton } from '../../components/ui';
import { t } from '../../i18n';
import { PlanCards } from '../nextplan/PlanCards';
import { firstPhotoUrl } from '../photos/PhotoAlbum';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, money } from '../../lib/format';
import { tripStore, useOnline } from '../../lib/store';

const NewTripWizard = lazy(() => import('../trips/NewTripWizard'));
const NewTripChooser = lazy(() => import('../nextplan/NewTripChooser'));

interface Past {
  trip: TripSummaryDto;
  snap: TripSnapshot | null;
}

const isoOf = (country: string | null) => countryByIso(country)?.iso ?? COUNTRY_LIST.find((c) => c.name === country)?.iso ?? null;

export default function NoTripHome({ archived }: { archived: TripSummaryDto[] }) {
  const navigate = useNavigate();
  const online = useOnline();
  const { user } = useAuth();
  const [wizard, setWizard] = useState<{ iso?: string } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [past, setPast] = useState<Past[]>(() => archived.map((trip) => ({ trip, snap: null })));
  const today = todayIn('Europe/Berlin');

  // Snapshots of the (few) archived trips for ratings, highlights and numbers.
  useEffect(() => {
    let alive = true;
    void Promise.all(
      archived.slice(0, 6).map(async (trip) => ({ trip, snap: await http.get<TripSnapshot>(`/trips/${trip.id}/snapshot`).catch(() => null) })),
    ).then((list) => alive && setPast([...list, ...archived.slice(6).map((trip) => ({ trip, snap: null }))]));
    return () => {
      alive = false;
    };
  }, [archived]);

  const data = useMemo(
    () =>
      past.map(({ trip, snap }) => {
        if (!snap) return { trip, snap, recap: null, fs: null, report: null };
        return { trip, snap, recap: buildRecap(snap, today), fs: summarizeFeedback(snap, snap.feedback ?? []), report: buildReport(snap, 'persons') };
      }),
    [past, today],
  );
  const loaded = data.filter((d) => d.recap);
  const totals = {
    trips: archived.length,
    days: data.reduce((a, d) => a + (d.recap?.totalDays ?? 0), 0),
    stops: data.reduce((a, d) => a + (d.recap?.stops ?? d.trip.destinationCount), 0),
    km: loaded.reduce((a, d) => a + (d.recap?.distanceKm ?? 0), 0),
  };

  // Ideas: "länger bleiben" votes, "nochmal nach …", popular countries not visited yet.
  const ideas = useMemo(() => {
    const out: { key: string; text: string; iso?: string }[] = [];
    for (const d of loaded) {
      const iso = isoOf(d.trip.destinationCountry);
      const longer = d.fs!.stops.filter((s) => s.stay.longer > 0).sort((a, b) => b.stay.longer - a.stay.longer)[0];
      if (longer) out.push({ key: `l-${d.trip.id}`, text: t.noTripHome.ideaLonger(longer.name), iso: iso ?? undefined });
    }
    const visited = [...new Set(archived.map((x) => isoOf(x.destinationCountry)).filter(Boolean) as string[])];
    for (const iso of visited.slice(0, 2)) out.push({ key: `a-${iso}`, text: t.noTripHome.ideaAgain(countryByIso(iso)!.name), iso });
    return out.slice(0, 3);
  }, [loaded, archived]);
  const visitedIso = new Set(archived.map((x) => isoOf(x.destinationCountry)));
  const popular = POPULAR_ISO.filter((i) => !visitedIso.has(i)).slice(0, 5).map((i) => countryByIso(i)!);

  // A memory from the closing feedback – changes with every visit.
  const memory = useMemo(() => {
    const pool = loaded.flatMap((d) => [
      ...d.fs!.highlights.moment.map((h) => ({ label: t.feedback.highlights.moment, text: h, trip: d.trip.name })),
      ...d.fs!.highlights.food.map((h) => ({ label: t.feedback.highlights.food, text: h, trip: d.trip.name })),
    ]);
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }, [loaded]);

  const openTrip = async (id: string, to: string) => {
    await tripStore.select(id);
    navigate(to);
  };
  const first = (user?.displayName ?? '').split(' ')[0];
  const nf = new Intl.NumberFormat('de-DE');

  return (
    <div>
      {/* ------------------------------------------------------------ header */}
      <section className="relative">
        <CoverArt name={archived[0]?.name ?? 'Reise'} className="h-[30dvh] min-h-[230px] w-full rounded-b-[2.25rem]" />
        <div className="absolute inset-0 rounded-b-[2.25rem] bg-gradient-to-t from-[#101b33] via-[#101b33]/60 to-[#101b33]/20" aria-hidden />
        <div className="absolute inset-x-0 top-0 px-safe pt-[calc(max(env(safe-area-inset-top),0.75rem)+0.5rem)]">
          <Logo size={28} className="text-sand" />
        </div>
        <div className="absolute inset-x-0 bottom-0 px-safe pb-5 text-[#f5f9fc] [text-shadow:0_1px_10px_rgb(16_27_51/0.45)]">
          <p className="text-[14px] font-medium text-white/85">{first ? t.noTripHome.hello(first) : t.noTripHome.helloAnon}</p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-[1.05]">{t.noTripHome.title}</h1>
          <p className="mt-2 text-[14px] text-white/85">
            {t.noTripHome.stats(totals.trips, totals.days, totals.stops)}
            {totals.km > 0 && ` · ${nf.format(totals.km)} km`}
          </p>
        </div>
      </section>

      <div className="space-y-3 px-safe pt-4">
        {/* ------------------------------------------------------------ next trip */}
        <button type="button" disabled={!online} onClick={() => setChoosing(true)} className="flex w-full items-center gap-3 rounded-[1.25rem] border border-accent/30 bg-accent-soft p-4 text-left disabled:opacity-50">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-ink">
            <CalendarPlus size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold">{t.after.nextTrip}</span>
            <span className="block text-[13px] text-text-2">{t.noTripHome.nextHint}</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-accent" />
        </button>

        <PlanCards />

        {/* ------------------------------------------------------------ ideas */}
        {(ideas.length > 0 || popular.length > 0) && (
          <Card className="p-4">
            <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-text-2">
              <Lightbulb size={15} className="text-accent" /> {t.noTripHome.ideas}
            </p>
            {ideas.map((i) => (
              <button key={i.key} type="button" disabled={!online} onClick={() => setWizard({ iso: i.iso })} className="flex w-full items-center gap-3 py-2 text-left text-[15px]">
                <span className="flex-1">{i.text}</span>
                <ArrowRight size={16} className="text-text-3" />
              </button>
            ))}
            {popular.length > 0 && (
              <div className="no-scrollbar -mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {popular.map((c) => (
                  <button
                    key={c.iso}
                    type="button"
                    disabled={!online}
                    onClick={() => setWizard({ iso: c.iso })}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-text-2"
                  >
                    <span className="text-[15px] leading-none">{flag(c.iso)}</span> {c.name}
                  </button>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* ------------------------------------------------------------ memory */}
        {memory && (
          <Card className="flex gap-3 p-4">
            <Quote size={18} className="mt-0.5 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">
                {memory.label} · {memory.trip}
              </p>
              <p className="mt-1 text-[15px] leading-snug">{memory.text}</p>
            </div>
          </Card>
        )}

        {/* ------------------------------------------------------------ archive */}
        <p className="pt-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-text-3">{t.home.archiveTitle}</p>
        {data.map(({ trip, snap, recap, fs, report }) => (
          <div key={trip.id} className="overflow-hidden rounded-[1.5rem] border border-line bg-surface shadow-card">
            <button type="button" onClick={() => void openTrip(trip.id, '/rueckblick')} className="block w-full text-left">
              <div className="relative h-28">
                <CoverArt name={trip.name} imageUrl={trip.coverImageUrl ?? firstPhotoUrl(snap)} className="absolute inset-0 h-full w-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#101b33]/85 to-transparent" aria-hidden />
                <div className="absolute inset-x-4 bottom-3 text-white [text-shadow:0_1px_8px_rgb(16_27_51/0.5)]">
                  <p className="font-display text-[22px] font-semibold leading-none">{trip.name}</p>
                  <p className="mt-1 text-[12px] text-white/85">
                    {formatDate(trip.startDate)} – {formatDate(trip.endDate)}
                    {recap ? ` · ${t.noTripHome.days(recap.totalDays)}` : ''}
                  </p>
                </div>
              </div>
              <div className="space-y-1 px-4 py-3 text-[14px]">
                {!recap ? (
                  <Skeleton className="h-10" />
                ) : (
                  <>
                    {fs?.avgRating != null && (
                      <p className="flex items-center gap-2">
                        <Star size={15} className="text-accent" /> {t.after.avg(fs.avgRating.toLocaleString('de-DE'), fs.count)}
                      </p>
                    )}
                    {fs?.stops[0] && (
                      <p className="flex items-center gap-2">
                        <Heart size={15} className="text-accent" /> {t.after.favStop(fs.stops[0].name)}
                      </p>
                    )}
                    {report && (
                      <p className="flex items-center gap-2 text-text-2">
                        <Receipt size={15} className="text-accent" />
                        {report.transfers.length ? t.noTripHome.open(report.transfers.length) : t.noTripHome.settled} · {money(report.totalMinor, report.baseCurrency)}
                      </p>
                    )}
                  </>
                )}
              </div>
            </button>
            <div className="flex gap-2 border-t border-line px-4 py-2.5">
              <button type="button" onClick={() => void openTrip(trip.id, '/rueckblick')} className="text-[13px] font-semibold text-accent">
                {t.home.viewRecap}
              </button>
              <span className="text-text-3">·</span>
              <button type="button" onClick={() => void openTrip(trip.id, '/abrechnung')} className="text-[13px] font-semibold text-accent">
                {t.after.reportPdf}
              </button>
            </div>
          </div>
        ))}
      </div>
      <Suspense fallback={null}>
        {wizard && <NewTripWizard initialIso={wizard.iso} onClose={() => setWizard(null)} />}
        {choosing && <NewTripChooser onClose={() => setChoosing(false)} />}
      </Suspense>
    </div>
  );
}
