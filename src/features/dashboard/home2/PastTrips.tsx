/**
 * "Vergangene Reisen": photo cards (own cover → first trip photo → country
 * photo → calm navy surface). Tap → the trip's recap.
 */
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { TripSummaryDto } from '../../../../shared/types';
import { t } from '../../../i18n';
import { haptic } from '../../../lib/haptics';

/** "06.–26. November 2026", "28. Okt. – 3. Nov. 2026", across years with both. */
export function formatRangeLong(start: string, end: string): string {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const a = d(start);
  const b = d(end);
  const f = (o: Intl.DateTimeFormatOptions, x: Date) => new Intl.DateTimeFormat('de-DE', { ...o, timeZone: 'UTC' }).format(x);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${f({ day: '2-digit' }, a)}.–${f({ day: '2-digit', month: 'long', year: 'numeric' }, b)}`;
  if (start.slice(0, 4) === end.slice(0, 4)) return `${f({ day: 'numeric', month: 'short' }, a)} – ${f({ day: 'numeric', month: 'short', year: 'numeric' }, b)}`;
  return `${f({ day: 'numeric', month: 'short', year: 'numeric' }, a)} – ${f({ day: 'numeric', month: 'short', year: 'numeric' }, b)}`;
}

export interface PastTrip {
  trip: TripSummaryDto;
  image: string | null;
  days: number;
  stops: number;
}

function Card({ p, onOpen }: { p: PastTrip; onOpen: (id: string) => void }) {
  const [failed, setFailed] = useState(false);
  const img = !failed ? p.image : null;
  return (
    <button
      type="button"
      aria-label={t.home2.openTrip(p.trip.name)}
      onClick={() => {
        haptic();
        onOpen(p.trip.id);
      }}
      className="home2-press relative block h-[188px] w-full overflow-hidden rounded-[20px] text-left"
      style={{ background: 'linear-gradient(150deg, #24496a 0%, #142d43 60%, #0f2335 100%)' }}
    >
      {img && <img src={img} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-[#0f2335]/85 via-[#0f2335]/25 to-transparent" aria-hidden />
      <span className="absolute inset-x-4 bottom-4 flex items-end gap-3 text-white">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[24px] font-semibold leading-tight">{p.trip.name}</span>
          <span className="mt-0.5 block text-[13px] text-white/85">{formatRangeLong(p.trip.startDate, p.trip.endDate)}</span>
          <span className="block text-[13px] text-white/70">{t.home2.pastMeta(p.days, p.stops)}</span>
        </span>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur-sm">
          <ChevronRight size={18} />
        </span>
      </span>
    </button>
  );
}

export default function PastTrips({ trips, onOpen }: { trips: PastTrip[]; onOpen: (id: string) => void }) {
  if (!trips.length) return null;
  return (
    <section aria-label={t.home2.past} className="px-safe">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{t.home2.past}</h2>
        <Link to="/reisen" className="text-[14px] font-semibold" style={{ color: 'var(--h-accent-ink)' }}>
          {t.home2.allTrips}
        </Link>
      </div>
      <div className="space-y-3">
        {trips.map((p) => (
          <Card key={p.trip.id} p={p} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
