/** Which trip the app opens on start. Pure, unit-tested. */
import { todayIn } from './trip';
import type { TripSummaryDto } from './types';

export function pickDefaultTrip(trips: TripSummaryDto[]): string | null {
  const active = trips.filter((x) => !x.archivedAt);
  const list = active.length ? active : trips;
  if (!list.length) return null;
  const today = todayIn('Europe/Berlin');
  const ongoing = list.find((x) => x.startDate <= today && today <= x.endDate && !x.isDemo);
  if (ongoing) return ongoing.id;
  const upcoming = list.filter((x) => x.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const real = upcoming.find((x) => !x.isDemo) ?? upcoming[0];
  if (real) return real.id;
  return [...list].sort((a, b) => b.endDate.localeCompare(a.endDate))[0].id;
}

/**
 * Trip to open on start: the last selected one – unless it is over and
 * another (non-archived) trip is running or coming up; then that one.
 */
export function bootTrip(trips: TripSummaryDto[], selected: string | null): string | null {
  const sel = selected ? trips.find((x) => x.id === selected) : undefined;
  if (!sel) return pickDefaultTrip(trips);
  const today = todayIn('Europe/Berlin');
  if (sel.endDate >= today && !sel.archivedAt) return sel.id;
  const next = trips.filter((x) => !x.archivedAt && !x.isDemo && x.id !== sel.id && x.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return next ? next.id : sel.id;
}
