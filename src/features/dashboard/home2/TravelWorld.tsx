/**
 * "Deine Reisewelt": minimal world map (Natural Earth 1:110m, bundled) with
 * the countries of your trips in TRAVIO blue, your stops as small dots and
 * the order of stops as thin lines (as the crow flies). Tap a country or dot
 * → its trips; "Entdecke …" → larger view, zoomed to your trips.
 */
import { ChevronRight, Maximize2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { focusBox, toMap, type WorldCountry, type WorldMeta } from '../../../../shared/worldmap';
import { sortDestinations } from '../../../../shared/trip';
import type { TripSnapshot, TripSummaryDto } from '../../../../shared/types';
import { Sheet } from '../../../components/ui';
import { t } from '../../../i18n';
import { formatDate } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';

interface World {
  meta: WorldMeta;
  countries: WorldCountry[];
}
let worldPromise: Promise<World> | null = null;
const loadWorld = () => (worldPromise ??= fetch('/world-110m.json').then((r) => (r.ok ? (r.json() as Promise<World>) : Promise.reject(new Error(String(r.status))))));

/** Compact view without the polar regions (≈ 72° N to 50° S). */
const compactBox = (meta: WorldMeta): [number, number, number, number] => {
  const top = toMap(meta, 0, 72)[1];
  const bottom = toMap(meta, 0, -50)[1];
  return [0, top, meta.width, bottom - top];
};

export interface WorldTrip {
  trip: TripSummaryDto;
  snap: TripSnapshot | null;
  iso: string | null;
}

function MapSvg({
  world,
  trips,
  visited,
  viewBox,
  onCountry,
  large,
}: {
  world: World;
  trips: WorldTrip[];
  visited: Set<string>;
  viewBox: [number, number, number, number];
  onCountry: (iso: string) => void;
  large?: boolean;
}) {
  const k = viewBox[2] / world.meta.width; // marker size follows the zoom
  return (
    <svg viewBox={viewBox.join(' ')} className="block h-auto w-full" role="img" aria-label={t.home2.world}>
      {world.countries.map((c, i) => {
        const on = !!c.iso && visited.has(c.iso);
        return (
          <path
            key={`${c.iso ?? c.name}-${i}`}
            d={c.d}
            fill={on ? 'var(--h-visited)' : 'var(--h-land)'}
            stroke="var(--h-land-line)"
            strokeWidth={0.6 * k}
            className={on ? 'cursor-pointer' : undefined}
            onClick={on ? () => onCountry(c.iso!) : undefined}
          >
            {on && <title>{c.name}</title>}
          </path>
        );
      })}
      {trips.map(({ trip, snap, iso }) => {
        const pts = sortDestinations(snap?.destinations ?? [])
          .filter((d) => d.lat != null && d.lng != null)
          .map((d) => toMap(world.meta, d.lng!, d.lat!));
        if (!pts.length) return null;
        return (
          <g key={trip.id} onClick={iso ? () => onCountry(iso) : undefined} className={iso ? 'cursor-pointer' : undefined}>
            {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--h-ink)" strokeOpacity={0.55} strokeWidth={(large ? 1.1 : 1.4) * k} strokeLinejoin="round" strokeLinecap="round" />}
            {pts.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={(large ? 2.6 : 3.4) * k} fill="var(--h-ink)" stroke="var(--h-card)" strokeWidth={1.1 * k} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export default function TravelWorld({ trips, onOpenTrip }: { trips: WorldTrip[]; onOpenTrip: (id: string) => void }) {
  const [world, setWorld] = useState<World | null>(null);
  const [error, setError] = useState(false);
  const [country, setCountry] = useState<string | null>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    let alive = true;
    loadWorld()
      .then((w) => alive && setWorld(w))
      .catch(() => {
        worldPromise = null;
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const visited = useMemo(() => new Set(trips.map((x) => x.iso).filter(Boolean) as string[]), [trips]);
  const places = useMemo(() => trips.reduce((a, x) => a + (x.snap?.destinations.length ?? x.trip.destinationCount), 0), [trips]);
  const nameOf = (iso: string) => world?.countries.find((c) => c.iso === iso)?.name ?? iso;
  const countryName = (iso: string) => trips.find((x) => x.iso === iso)?.trip.destinationCountry ?? nameOf(iso);
  const pick = (iso: string) => {
    haptic();
    setCountry(iso);
  };
  const zoom = useMemo<[number, number, number, number] | null>(() => {
    if (!world) return null;
    const pts = trips.flatMap((x) => (x.snap?.destinations ?? []).filter((d) => d.lat != null && d.lng != null).map((d) => toMap(world.meta, d.lng!, d.lat!)));
    return focusBox(world.meta, pts, 340);
  }, [world, trips]);

  const tripList = (list: WorldTrip[]) => (
    <ul className="divide-y divide-line">
      {list.map(({ trip }) => (
        <li key={trip.id}>
          <button
            type="button"
            onClick={() => {
              setCountry(null);
              setLarge(false);
              onOpenTrip(trip.id);
            }}
            className="flex w-full items-center gap-3 py-3 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{trip.name}</span>
              <span className="block text-[13px] text-text-3">
                {formatDate(trip.startDate)} – {formatDate(trip.endDate)}
              </span>
            </span>
            <ChevronRight size={17} className="text-text-3" />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label={t.home2.world} className="px-safe">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{t.home2.world}</h2>
        <span className="text-[13px]" style={{ color: 'var(--h-ink-2)' }}>
          {t.home2.worldCounts(visited.size, places)}
        </span>
      </div>
      <div className="home2-card overflow-hidden">
        <div className="relative px-3 pt-4" style={{ minHeight: 120 }}>
          {world ? (
            <MapSvg world={world} trips={trips} visited={visited} viewBox={compactBox(world.meta)} onCountry={pick} />
          ) : (
            <p className="grid h-[140px] place-items-center text-[13px]" style={{ color: 'var(--h-ink-2)' }}>
              {error ? t.home2.worldError : t.home2.worldLoading}
            </p>
          )}
          {world && (
            <button
              type="button"
              aria-label={t.home2.worldOpen}
              onClick={() => setLarge(true)}
              className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full"
              style={{ background: 'var(--h-soft)', color: 'var(--h-accent-ink)' }}
            >
              <Maximize2 size={15} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setLarge(true)}
          disabled={!world}
          className="home2-press flex w-full items-center justify-between gap-3 border-t px-4 py-3.5 text-left text-[14px] font-semibold"
          style={{ borderColor: 'var(--h-line)' }}
        >
          {t.home2.worldFooter}
          <ChevronRight size={17} style={{ color: 'var(--h-ink-2)' }} />
        </button>
      </div>

      <Sheet open={!!country} onClose={() => setCountry(null)} title={country ? t.home2.countryTrips(countryName(country)) : ''}>
        {country && tripList(trips.filter((x) => x.iso === country))}
      </Sheet>
      <Sheet open={large} onClose={() => setLarge(false)} title={t.home2.world} size="lg">
        {world && zoom && (
          <div className="home2 -mx-1 rounded-[18px] p-2" style={{ minHeight: 0 }}>
            <MapSvg world={world} trips={trips} visited={visited} viewBox={zoom} onCountry={pick} large />
          </div>
        )}
        <p className="mt-2 text-[12px] text-text-3">{places ? t.home2.worldRoute : t.home2.worldEmpty}</p>
        {[...visited].map((iso) => (
          <div key={iso} className="mt-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{countryName(iso)}</p>
            {tripList(trips.filter((x) => x.iso === iso))}
          </div>
        ))}
      </Sheet>
    </section>
  );
}
