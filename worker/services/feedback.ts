/**
 * "Reise abschließen": one feedback entry per member and trip. The trip part
 * is visible to all members (it feeds the recap); the app survey only to the
 * trip owner.
 */
import type { z } from 'zod';
import type { feedbackSchema } from '../../shared/schemas';
import type { AppFeedbackDto, TripFeedbackDto } from '../../shared/types';
import { nowIso } from '../lib/util';

type Row = Record<string, string | number | null>;
const json = <T>(s: unknown, fallback: T): T => {
  if (typeof s !== 'string' || !s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

const SELECT = `SELECT f.*, u.display_name AS author FROM trip_feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.trip_id = ?`;

export async function listFeedback(db: D1Database, tripId: string): Promise<TripFeedbackDto[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY f.created_at`).bind(tripId).all<Row>();
  return results.map((r) => ({
    userId: String(r.user_id),
    authorName: (r.author as string) ?? null,
    rating: (r.rating as number) ?? null,
    comment: (r.comment as string) ?? null,
    stops: json(r.stops_json, {}),
    highlights: json(r.highlights_json, {}),
    awards: json(r.awards_json, {}),
    answeredApp: !!r.app_json,
    updatedAt: String(r.updated_at),
  }));
}

export async function listAppFeedback(db: D1Database, tripId: string): Promise<AppFeedbackDto[]> {
  const { results } = await db.prepare(`${SELECT} AND f.app_json IS NOT NULL ORDER BY f.updated_at DESC`).bind(tripId).all<Row>();
  return results.map((r) => {
    const a = json<{ helpful?: AppFeedbackDto['helpful']; missing?: string | null; again?: AppFeedbackDto['again'] }>(r.app_json, {});
    return { userId: String(r.user_id), authorName: (r.author as string) ?? null, helpful: a.helpful ?? [], missing: a.missing ?? null, again: a.again ?? null, updatedAt: String(r.updated_at) };
  });
}

/** Upsert: fields that are not sent keep their stored value. */
export async function saveFeedback(db: D1Database, tripId: string, userId: string, input: z.infer<typeof feedbackSchema>): Promise<void> {
  const now = nowIso();
  const enc = (v: unknown) => (v === undefined ? undefined : JSON.stringify(v));
  const cols: [string, unknown][] = [
    ['rating', input.rating],
    ['comment', input.comment],
    ['stops_json', enc(input.stops)],
    ['highlights_json', enc(input.highlights)],
    ['awards_json', enc(input.awards)],
    ['app_json', enc(input.app)],
  ];
  const set = cols.filter(([, v]) => v !== undefined);
  await db
    .prepare(
      `INSERT INTO trip_feedback (trip_id, user_id, ${set.map(([k]) => k).join(', ')}${set.length ? ', ' : ''}created_at, updated_at)
       VALUES (?, ?, ${set.map(() => '?, ').join('')}?, ?)
       ON CONFLICT (trip_id, user_id) DO UPDATE SET ${[...set.map(([k]) => `${k} = excluded.${k}`), 'updated_at = excluded.updated_at'].join(', ')}`,
    )
    .bind(tripId, userId, ...set.map(([, v]) => v ?? null), now, now)
    .run();
}
