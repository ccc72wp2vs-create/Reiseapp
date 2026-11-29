/**
 * Date poll: from everyone's free ranges compute the periods in which all
 * of them have time (inclusive ISO dates).
 */
import { addDaysToDate as addDays, diffDays } from './trip';

export interface Range {
  from: string;
  to: string;
}

/** Merge overlapping/adjacent ranges of one person. */
export function normalize(ranges: Range[]): Range[] {
  const sorted = ranges.filter((r) => r.from <= r.to).sort((a, b) => a.from.localeCompare(b.from));
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.from <= addDays(last.to, 1)) {
      if (r.to > last.to) last.to = r.to;
    } else out.push({ ...r });
  }
  return out;
}

function intersect(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const from = a[i].from > b[j].from ? a[i].from : b[j].from;
    const to = a[i].to < b[j].to ? a[i].to : b[j].to;
    if (from <= to) out.push({ from, to });
    if (a[i].to < b[j].to) i++;
    else j++;
  }
  return out;
}

/** Periods in which every person has time, longest first; at least `minDays` long. */
export function commonRanges(people: Range[][], minDays = 1, today?: string): (Range & { days: number })[] {
  if (people.length === 0) return [];
  let acc = normalize(people[0]);
  for (const p of people.slice(1)) acc = intersect(acc, normalize(p));
  return acc
    .map((r) => (today && r.from < today ? { ...r, from: today } : r))
    .filter((r) => r.from <= r.to)
    .map((r) => ({ ...r, days: diffDays(r.from, r.to) + 1 }))
    .filter((r) => r.days >= minDays)
    .sort((a, b) => b.days - a.days || a.from.localeCompare(b.from));
}
