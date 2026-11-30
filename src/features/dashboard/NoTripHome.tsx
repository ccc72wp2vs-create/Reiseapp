/**
 * Home without a current or upcoming trip: calm navy header with greeting and
 * travel stats, plan / vote together, inspiration, the travel world map and
 * past trips. (Trip phases are decided in HomePage – unchanged.)
 */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { COUNTRY_LIST, countryByIso } from '../../../shared/countryList';
import { INSPIRATIONS, inspirationImage, orderInspirations } from '../../../shared/inspiration';
import { buildRecap } from '../../../shared/recap';
import { diffDays, todayIn } from '../../../shared/trip';
import type { TripSnapshot, TripSummaryDto } from '../../../shared/types';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { setHomeNavy } from '../../lib/theme';
import { tripStore, useOnline, useTrips } from '../../lib/store';
import { firstPhotoUrl } from '../photos/PhotoAlbum';
import ActionCard from './home2/ActionCard';
import Header, { type HomeStats } from './home2/Header';
import Inspiration from './home2/Inspiration';
import PastTrips, { type PastTrip } from './home2/PastTrips';
import TravelWorld from './home2/TravelWorld';

const NewTripWizard = lazy(() => import('../trips/NewTripWizard'));
const PlanCreateSheet = lazy(() => import('../nextplan/PlanCreateSheet'));

/** Snapshots are only needed for kilometres, map dots and trip photos. */
const SNAPSHOT_LIMIT = 12;

export const isoOf = (country: string | null) => countryByIso(country)?.iso ?? COUNTRY_LIST.find((c) => c.name === country)?.iso ?? null;

export default function NoTripHome({ archived }: { archived: TripSummaryDto[] }) {
  const navigate = useNavigate();
  const online = useOnline();
  const { user } = useAuth();
  const { plans } = useTrips();
  const [wizard, setWizard] = useState<{ iso?: string } | null>(null);
  const [voting, setVoting] = useState(false);
  const [snaps, setSnaps] = useState<Record<string, TripSnapshot | null>>({});
  const [loaded, setLoaded] = useState(false);
  const today = todayIn('Europe/Berlin');

  // Newest first.
  const trips = useMemo(() => [...archived].sort((a, b) => b.endDate.localeCompare(a.endDate)), [archived]);

  useEffect(() => {
    let alive = true;
    void Promise.all(trips.slice(0, SNAPSHOT_LIMIT).map(async (x) => [x.id, await http.get<TripSnapshot>(`/trips/${x.id}/snapshot`).catch(() => null)] as const)).then((list) => {
      if (!alive) return;
      setSnaps(Object.fromEntries(list));
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [trips]);

  // No permanent scrollbar on this screen (scrolling itself stays); the iOS
  // status bar area is solid navy (no grey system blur over the header).
  useEffect(() => {
    document.documentElement.classList.add('no-scrollbar');
    setHomeNavy(true);
    return () => {
      document.documentElement.classList.remove('no-scrollbar');
      setHomeNavy(false);
    };
  }, []);

  const stats: HomeStats = useMemo(() => {
    const km = trips.reduce((a, x) => (snaps[x.id] ? a + buildRecap(snaps[x.id]!, today).distanceKm : a), 0);
    const allLoaded = loaded && trips.every((x) => snaps[x.id] || trips.indexOf(x) >= SNAPSHOT_LIMIT);
    return {
      trips: trips.length,
      days: trips.reduce((a, x) => a + diffDays(x.startDate, x.endDate) + 1, 0),
      stops: trips.reduce((a, x) => a + x.destinationCount, 0),
      km: allLoaded ? km : null,
    };
  }, [trips, snaps, loaded, today]);

  const visitedIso = useMemo(() => [...new Set(trips.map((x) => isoOf(x.destinationCountry)).filter(Boolean) as string[])], [trips]);
  const inspirations = useMemo(() => orderInspirations(INSPIRATIONS, visitedIso), [visitedIso]);
  const world = useMemo(() => trips.map((trip) => ({ trip, snap: snaps[trip.id] ?? null, iso: isoOf(trip.destinationCountry) })), [trips, snaps]);
  const past: PastTrip[] = useMemo(
    () =>
      trips.map((trip) => ({
        trip,
        image: trip.coverImageUrl ?? firstPhotoUrl(snaps[trip.id]) ?? inspirationImage(isoOf(trip.destinationCountry)),
        days: diffDays(trip.startDate, trip.endDate) + 1,
        stops: trip.destinationCount,
      })),
    [trips, snaps],
  );

  const openTrip = async (id: string) => {
    await tripStore.select(id);
    // Closed again meanwhile (e.g. via "Archivierte Reise · Schließen")? Then stay.
    if (tripStore.get().tripId === id) navigate('/rueckblick');
  };
  const first = (user?.displayName ?? '').split(' ')[0];

  return (
    <div className="home2 pb-nav">
      <Header first={first} stats={stats} />
      <div className="space-y-8 pt-5">
        <div className="px-safe">
          <ActionCard onNew={() => setWizard({})} onVote={() => setVoting(true)} plans={plans} disabled={!online} />
        </div>
        <Inspiration items={inspirations} onPick={(iso) => online && setWizard({ iso })} />
        <TravelWorld trips={world} onOpenTrip={(id) => void openTrip(id)} />
        <PastTrips trips={past} onOpen={(id) => void openTrip(id)} />
      </div>
      <Suspense fallback={null}>
        {wizard && <NewTripWizard initialIso={wizard.iso} onClose={() => setWizard(null)} />}
        {voting && <PlanCreateSheet onClose={() => setVoting(false)} />}
      </Suspense>
    </div>
  );
}
