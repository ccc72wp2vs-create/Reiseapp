/**
 * Small group features without versioning: destination ideas + votes,
 * availability (date poll), photos (D1 BLOB, resized on the client) and a
 * short diary note per person and day.
 */
import type { AvailabilityDto, DiaryDto, PhotoDto, PlanIdeaDto } from '../../shared/types';
import { ApiError } from '../lib/errors';
import { nowIso, uuid } from '../lib/util';

type Row = Record<string, string | number | null>;
const s = (v: unknown) => (v == null ? null : String(v));

/** Max. size of one stored photo (client resizes to ~1600 px JPEG). */
export const PHOTO_MAX_BYTES = 900_000;
/** Max. photos per trip – keeps the database small. */
export const PHOTO_MAX_PER_TRIP = 400;

// ---------------------------------------------------------------- ideas
export async function listIdeas(db: D1Database, tripId: string): Promise<PlanIdeaDto[]> {
  const [{ results: ideas }, { results: votes }] = await Promise.all([
    db.prepare(`SELECT i.*, u.display_name AS author FROM plan_ideas i LEFT JOIN users u ON u.id = i.created_by WHERE i.trip_id = ? ORDER BY i.created_at`).bind(tripId).all<Row>(),
    db.prepare(`SELECT v.idea_id, v.user_id FROM plan_idea_votes v JOIN plan_ideas i ON i.id = v.idea_id WHERE i.trip_id = ?`).bind(tripId).all<Row>(),
  ]);
  return ideas.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    countryIso: s(r.country_iso),
    note: s(r.note),
    createdBy: s(r.created_by),
    authorName: s(r.author),
    createdAt: String(r.created_at),
    votes: votes.filter((v) => v.idea_id === r.id).map((v) => String(v.user_id)),
  }));
}

export async function addIdea(db: D1Database, tripId: string, userId: string, input: { title: string; countryIso?: string | null; note?: string | null }): Promise<string> {
  const id = uuid();
  await db.batch([
    db.prepare(`INSERT INTO plan_ideas (id, trip_id, title, country_iso, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, tripId, input.title, input.countryIso ?? null, input.note ?? null, userId, nowIso()),
    db.prepare(`INSERT INTO plan_idea_votes (idea_id, user_id) VALUES (?, ?)`).bind(id, userId),
  ]);
  return id;
}

export async function voteIdea(db: D1Database, tripId: string, ideaId: string, userId: string, on: boolean): Promise<void> {
  const idea = await db.prepare(`SELECT id FROM plan_ideas WHERE id = ? AND trip_id = ?`).bind(ideaId, tripId).first();
  if (!idea) throw new ApiError('not_found', 'Idee nicht gefunden');
  await db
    .prepare(on ? `INSERT OR IGNORE INTO plan_idea_votes (idea_id, user_id) VALUES (?, ?)` : `DELETE FROM plan_idea_votes WHERE idea_id = ? AND user_id = ?`)
    .bind(ideaId, userId)
    .run();
}

/** Own ideas; owners may remove any. */
export async function deleteIdea(db: D1Database, tripId: string, ideaId: string, userId: string, isOwner: boolean): Promise<boolean> {
  const res = await db.prepare(`DELETE FROM plan_ideas WHERE id = ? AND trip_id = ? AND (created_by = ? OR ? = 1)`).bind(ideaId, tripId, userId, isOwner ? 1 : 0).run();
  return (res.meta.changes ?? 0) > 0;
}

// --------------------------------------------------------- availability
export async function listAvailability(db: D1Database, tripId: string): Promise<AvailabilityDto[]> {
  const { results } = await db.prepare(`SELECT a.*, u.display_name AS name FROM availability a LEFT JOIN users u ON u.id = a.user_id WHERE a.trip_id = ? ORDER BY a.updated_at`).bind(tripId).all<Row>();
  return results.map((r) => {
    let ranges: AvailabilityDto['ranges'] = [];
    try {
      ranges = JSON.parse(String(r.ranges));
    } catch {
      /* ignore */
    }
    return { userId: String(r.user_id), name: s(r.name), ranges, updatedAt: String(r.updated_at) };
  });
}

export async function saveAvailability(db: D1Database, tripId: string, userId: string, ranges: AvailabilityDto['ranges']): Promise<void> {
  if (ranges.length === 0) {
    await db.prepare(`DELETE FROM availability WHERE trip_id = ? AND user_id = ?`).bind(tripId, userId).run();
    return;
  }
  await db
    .prepare(`INSERT INTO availability (trip_id, user_id, ranges, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (trip_id, user_id) DO UPDATE SET ranges = excluded.ranges, updated_at = excluded.updated_at`)
    .bind(tripId, userId, JSON.stringify(ranges), nowIso())
    .run();
}

// ---------------------------------------------------------------- photos
const PHOTO_COLS = `p.id, p.destination_id, p.user_id, p.mime, p.size, p.caption, p.date, p.created_at, u.display_name AS author`;
const photoDto = (r: Row): PhotoDto => ({
  id: String(r.id),
  destinationId: s(r.destination_id),
  userId: s(r.user_id),
  authorName: s(r.author),
  mime: String(r.mime),
  size: Number(r.size),
  caption: s(r.caption),
  date: s(r.date),
  createdAt: String(r.created_at),
});

export async function listPhotos(db: D1Database, tripId: string): Promise<PhotoDto[]> {
  const { results } = await db.prepare(`SELECT ${PHOTO_COLS} FROM photos p LEFT JOIN users u ON u.id = p.user_id WHERE p.trip_id = ? ORDER BY COALESCE(p.date, substr(p.created_at, 1, 10)), p.created_at`).bind(tripId).all<Row>();
  return results.map(photoDto);
}

const IMAGE_MIMES = new Set(['image/jpeg', 'image/webp', 'image/png']);

export async function addPhoto(
  db: D1Database,
  tripId: string,
  userId: string,
  input: { mime: string; bytes: Uint8Array; destinationId: string | null; caption: string | null; date: string | null },
): Promise<PhotoDto> {
  if (!IMAGE_MIMES.has(input.mime)) throw new ApiError('validation_failed', 'Nur Fotos (JPEG, PNG, WebP) möglich.');
  if (input.bytes.byteLength === 0) throw new ApiError('validation_failed', 'Das Foto ist leer.');
  if (input.bytes.byteLength > PHOTO_MAX_BYTES) throw new ApiError('payload_too_large', 'Das Foto ist zu groß.');
  const count = await db.prepare(`SELECT COUNT(*) AS n FROM photos WHERE trip_id = ?`).bind(tripId).first<{ n: number }>();
  if ((count?.n ?? 0) >= PHOTO_MAX_PER_TRIP) throw new ApiError('validation_failed', `Maximal ${PHOTO_MAX_PER_TRIP} Fotos pro Reise.`);
  if (input.destinationId) {
    const d = await db.prepare(`SELECT id FROM destinations WHERE id = ? AND trip_id = ?`).bind(input.destinationId, tripId).first();
    if (!d) throw new ApiError('validation_failed', 'Station nicht gefunden');
  }
  const id = uuid();
  await db
    .prepare(`INSERT INTO photos (id, trip_id, destination_id, user_id, mime, size, data, caption, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, tripId, input.destinationId, userId, input.mime, input.bytes.byteLength, input.bytes, input.caption, input.date, nowIso())
    .run();
  const row = await db.prepare(`SELECT ${PHOTO_COLS} FROM photos p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = ?`).bind(id).first<Row>();
  return photoDto(row!);
}

export async function getPhotoFile(db: D1Database, tripId: string, id: string): Promise<{ mime: string; bytes: ArrayBuffer }> {
  const row = await db.prepare(`SELECT mime, data FROM photos WHERE id = ? AND trip_id = ?`).bind(id, tripId).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) throw new ApiError('not_found', 'Foto nicht gefunden');
  const data = row.data;
  return { mime: row.mime, bytes: data instanceof ArrayBuffer ? data : new Uint8Array(data).buffer };
}

export async function updatePhoto(db: D1Database, tripId: string, id: string, patch: { caption?: string | null; destinationId?: string | null }): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.caption !== undefined) {
    sets.push('caption = ?');
    vals.push(patch.caption);
  }
  if (patch.destinationId !== undefined) {
    sets.push('destination_id = ?');
    vals.push(patch.destinationId);
  }
  if (!sets.length) return;
  const res = await db.prepare(`UPDATE photos SET ${sets.join(', ')} WHERE id = ? AND trip_id = ?`).bind(...vals, id, tripId).run();
  if (!res.meta.changes) throw new ApiError('not_found', 'Foto nicht gefunden');
}

/** Own photos; owners may remove any. */
export async function deletePhoto(db: D1Database, tripId: string, id: string, userId: string, isOwner: boolean): Promise<boolean> {
  const res = await db.prepare(`DELETE FROM photos WHERE id = ? AND trip_id = ? AND (user_id = ? OR ? = 1)`).bind(id, tripId, userId, isOwner ? 1 : 0).run();
  return (res.meta.changes ?? 0) > 0;
}

// ----------------------------------------------------------------- diary
export async function listDiary(db: D1Database, tripId: string): Promise<DiaryDto[]> {
  const { results } = await db.prepare(`SELECT d.*, u.display_name AS author FROM diary d LEFT JOIN users u ON u.id = d.user_id WHERE d.trip_id = ? ORDER BY d.date, d.updated_at`).bind(tripId).all<Row>();
  return results.map((r) => ({ userId: String(r.user_id), authorName: s(r.author), date: String(r.date), text: String(r.text), updatedAt: String(r.updated_at) }));
}

export async function saveDiary(db: D1Database, tripId: string, userId: string, date: string, text: string): Promise<void> {
  if (!text.trim()) {
    await db.prepare(`DELETE FROM diary WHERE trip_id = ? AND user_id = ? AND date = ?`).bind(tripId, userId, date).run();
    return;
  }
  await db
    .prepare(`INSERT INTO diary (trip_id, user_id, date, text, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (trip_id, user_id, date) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`)
    .bind(tripId, userId, date, text.trim(), nowIso())
    .run();
}
