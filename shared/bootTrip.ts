/** Which trip the app opens on start. Pure, unit-tested. */
import { todayIn } from './trip';
import type { TripSummaryDto } from './types';

/** Default trip among the non-archived ones (null when all are archived – the home then shows "Keine aktuelle Reise"). */
export function pickDefaultTrip(trips: TripSummaryDto[]): string | null {
  const list = trips.filter((x) => !x.archivedAt);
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
 * Trip to open on start: the last selected one – unless it is archived
 * (then the default among the others, or none), or it is over and another
 * trip is running or coming up (then that one).
 */
export function bootTrip(trips: TripSummaryDto[], selected: string | null, overview = false): string | null {
  // "Übersicht" chosen on purpose: stay there – unless a trip is running today.
  if (overview) {
    const today = todayIn('Europe/Berlin');
    return trips.find((x) => !x.archivedAt && !x.isDemo && x.startDate <= today && today <= x.endDate)?.id ?? null;
  }
  const sel = selected ? trips.find((x) => x.id === selected) : undefined;
  if (!sel || sel.archivedAt) return pickDefaultTrip(trips);
  const today = todayIn('Europe/Berlin');
  if (sel.endDate >= today && !sel.archivedAt) return sel.id;
  const next = trips.filter((x) => !x.archivedAt && !x.isDemo && x.id !== sel.id && x.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return next ? next.id : sel.id;
}
