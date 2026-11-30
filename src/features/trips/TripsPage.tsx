import { ArchiveRestore, Check, ChevronRight, Download, Home, Plus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router';
import type { TripSummaryDto } from '../../../shared/types';
import { PageHeader } from '../../components/AppShell';
import { CoverArt } from '../../components/CoverArt';
import { toast } from '../../components/toast';
import { Badge, Button, IconButton, SectionTitle, Skeleton, cx } from '../../components/ui';
import { t } from '../../i18n';
import { http } from '../../lib/api';
import { formatRange } from '../../lib/format';
import { tripsList, tripStore, useOnline, useTrips, useTripState } from '../../lib/store';
import { todayIn, tripPhase } from '../../../shared/trip';
import { PlanCards } from '../nextplan/PlanCards';
import { tripImage } from '../../lib/tripImage';

const NewTripChooser = lazy(() => import('../nextplan/NewTripChooser'));

/** Status from the dates (the old manual status is not shown any more). */
export function phaseLabel(trip: Pick<TripSummaryDto, 'startDate' | 'endDate'>, today: string): string {
  const p = tripPhase(trip, today);
  if (p.phase === 'after') return t.trips.phaseAfter;
  if (p.phase === 'during') return t.trips.phaseDuring;
  return p.daysUntilStart <= 1 ? t.trips.phaseTomorrow : t.trips.phaseIn(p.daysUntilStart);
}

export default function TripsPage() {
  const { trips } = useTrips();
  const { tripId } = useTripState();
  const online = useOnline();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = (trips ?? []).filter((x) => !x.archivedAt);
  const archived = (trips ?? []).filter((x) => x.archivedAt);
  const hasThailand = (trips ?? []).some((x) => x.importKey === 'thailand-2026');
  const today = todayIn('Europe/Berlin');

  async function select(id: string) {
    await tripStore.select(id);
    navigate('/');
  }

  async function unarchive(id: string) {
    try {
      await http.post(`/trips/${id}/archive`, { archived: false });
      await tripsList.load();
      toast(t.trips.unarchived);
    } catch (e) {
      toast.error(e);
    }
  }

  async function importThailand() {
    setBusy(true);
    try {
      const r = await http.post<{ tripId: string; created: boolean }>('/imports/thailand-2026');
      toast(r.created ? t.success.imported : t.success.alreadyImported, r.created ? 'success' : 'info');
      await tripsList.load();
      await select(r.tripId);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  const card = (trip: TripSummaryDto) => (
    <li key={trip.id} className="relative">
      <button type="button" onClick={() => void select(trip.id)} className="group relative block w-full overflow-hidden rounded-[1.75rem] text-left shadow-card">
        <CoverArt name={trip.destinationCountry ?? trip.name} imageUrl={tripImage(trip)} className="h-44 w-full transition duration-500 group-active:scale-[1.02]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101b33] via-[#101b33]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5 text-[#f5f9fc]">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {trip.isDemo && <Badge tone="warn">{t.trips.demoBadge}</Badge>}
            <Badge className="border-white/20 bg-white/15 text-white">{phaseLabel(trip, today)}</Badge>
            {trip.role !== 'owner' && <Badge className="border-white/20 bg-white/10 text-white">{t.roles[trip.role]}</Badge>}
          </div>
          <h2 className="font-display text-[28px] font-semibold leading-tight">{trip.name}</h2>
          <p className="mt-1 text-[13px] text-white/75">
            {formatRange(trip.startDate, trip.endDate)} · {t.trips.destinations(trip.destinationCount)} · {t.trips.travelers(trip.travelerCount)}
          </p>
        </div>
        {trip.id === tripId && !trip.archivedAt && (
          <span className="absolute right-4 top-4 inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[12px] font-bold text-accent-ink">
            <Check size={14} /> {t.trips.current}
          </span>
        )}
      </button>
      {trip.archivedAt && (
        <button
          type="button"
          aria-label={t.trips.unarchiveNamed(trip.name)}
          onClick={() => void unarchive(trip.id)}
          className="absolute right-4 top-4 inline-flex h-8 items-center gap-1 rounded-full bg-white/20 px-3 text-[12px] font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur"
        >
          <ArchiveRestore size={14} /> {t.trips.unarchive}
        </button>
      )}
    </li>
  );

  return (
    <div>
      <PageHeader
        title={t.trips.title}
        action={
          // Without an open trip the "+" in the tab bar already means "Neue Reise".
          tripId ? (
            <IconButton label={t.trips.new} variant="primary" disabled={!online} onClick={() => setCreating(true)}>
              <Plus size={22} />
            </IconButton>
          ) : undefined
        }
      />
      <div className="px-safe pt-6">
        {!trips ? (
          <div className="space-y-3">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : (
          <>
            {/* The home without a trip as its own choice – like picking a trip. */}
            <button
              type="button"
              onClick={() => {
                navigate('/');
                if (tripId) void tripStore.showOverview();
              }}
              className="mb-5 flex w-full items-center gap-3.5 rounded-[1.25rem] p-4 text-left text-white shadow-card transition active:scale-[0.99]"
              style={{ background: 'linear-gradient(165deg, #1d4060 0%, #142d43 60%, #0f2335 100%)' }}
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white/12">
                <Home size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold">{t.trips.overviewCard}</span>
                <span className="block truncate text-[13px] text-white/70">{t.trips.overviewHint}</span>
              </span>
              {tripId ? (
                <ChevronRight size={18} className="shrink-0 text-white/60" />
              ) : (
                <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-accent px-3 text-[12px] font-bold text-accent-ink">
                  <Check size={14} /> {t.trips.overviewCurrent}
                </span>
              )}
            </button>
            <PlanCards className="mb-6" />
            {active.length === 0 && <p className="text-text-2">{archived.length ? t.trips.noCurrent : t.trips.empty}</p>}
            <ul className={cx('grid gap-4 sm:grid-cols-2')}>{active.map(card)}</ul>
            {!hasThailand && (
              <Button variant="secondary" block className="mt-5" icon={<Download size={18} />} loading={busy} disabled={!online} onClick={() => void importThailand()}>
                {t.home.importThailand}
              </Button>
            )}
            {archived.length > 0 && (
              <>
                <SectionTitle>{t.trips.archivedTrips}</SectionTitle>
                <ul className="grid gap-4 sm:grid-cols-2">{archived.map(card)}</ul>
              </>
            )}
          </>
        )}
      </div>
      <Suspense fallback={null}>{creating && <NewTripChooser onClose={() => setCreating(false)} />}</Suspense>
    </div>
  );
}
