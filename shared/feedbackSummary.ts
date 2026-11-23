/** Aggregates the "Reise abschließen" answers for the recap. Pure, unit-tested. */
import { sortDestinations } from './trip';
import type { AwardKey, StayVerdict, TripFeedbackDto, TripSnapshot } from './types';

export interface FeedbackSummary {
  count: number;
  avgRating: number | null;
  comments: { author: string | null; text: string; rating: number | null }[];
  /** Stops ranked by average stars (only stops with at least one rating). */
  stops: { id: string; name: string; avg: number; votes: number; stay: Record<StayVerdict, number> }[];
  awards: { key: AwardKey; winners: string[]; votes: number }[];
  highlights: { food: string[]; moment: string[]; never: string[] };
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function summarizeFeedback(snap: Pick<TripSnapshot, 'destinations' | 'travelers'>, list: readonly TripFeedbackDto[]): FeedbackSummary {
  const ratings = list.map((f) => f.rating).filter((r): r is number => r != null);
  const stops = sortDestinations(snap.destinations)
    .map((d) => {
      const entries = list.map((f) => f.stops?.[d.id]).filter(Boolean) as { stars: number | null; stay: StayVerdict | null }[];
      const stars = entries.map((e) => e.stars).filter((s): s is number => s != null);
      const stay = { longer: 0, right: 0, shorter: 0 } as Record<StayVerdict, number>;
      for (const e of entries) if (e.stay) stay[e.stay]++;
      return { id: d.id, name: d.name, avg: avg(stars) ?? 0, votes: stars.length, stay };
    })
    .filter((s) => s.votes > 0)
    .sort((a, b) => b.avg - a.avg || b.votes - a.votes);
  const validTraveler = new Set(snap.travelers.map((x) => x.id));
  const awardKeys = [...new Set(list.flatMap((f) => Object.keys(f.awards ?? {}) as AwardKey[]))];
  const awards = awardKeys
    .map((key) => {
      const count = new Map<string, number>();
      for (const f of list) {
        const id = f.awards?.[key];
        if (id && validTraveler.has(id)) count.set(id, (count.get(id) ?? 0) + 1);
      }
      const max = Math.max(0, ...count.values());
      return { key, winners: [...count].filter(([, n]) => n === max).map(([id]) => id), votes: max };
    })
    .filter((a) => a.votes > 0);
  const pick = (k: 'food' | 'moment' | 'never') => list.map((f) => f.highlights?.[k]?.trim()).filter((s): s is string => !!s);
  return {
    count: list.length,
    avgRating: avg(ratings),
    comments: list.filter((f) => f.comment).map((f) => ({ author: f.authorName, text: f.comment!, rating: f.rating })),
    stops,
    awards,
    highlights: { food: pick('food'), moment: pick('moment'), never: pick('never') },
  };
}
