/**
 * Calendar subscription: a secret, revocable link per user that calendar apps
 * poll (no cookie). Only the hash of the token is stored.
 */
import { Hono } from 'hono';
import { renderIcs, tripEvents } from '../../shared/ics';
import { ApiError } from '../lib/errors';
import { nowIso, randomToken, sha256Hex } from '../lib/util';
import { currentUser, requireUser } from '../middleware/core';
import { buildSnapshot } from '../services/trips';
import type { Role } from '../../shared/constants';
import type { AppEnv } from '../types';

const calendar = new Hono<AppEnv>();

calendar.use('/feed', requireUser);

calendar.get('/feed', async (c) => {
  const row = await c.env.DB.prepare('SELECT created_at FROM calendar_feeds WHERE user_id = ?').bind(currentUser(c).id).first<{ created_at: string }>();
  c.header('Cache-Control', 'no-store');
  return c.json({ active: !!row, createdAt: row?.created_at ?? null });
});

/** Creates a new link (an older one stops working). The URL is shown once. */
calendar.post('/feed', async (c) => {
  const token = randomToken(24);
  await c.env.DB.prepare(
    'INSERT INTO calendar_feeds (user_id, token_hash, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = excluded.created_at',
  )
    .bind(currentUser(c).id, await sha256Hex(token), nowIso())
    .run();
  const origin = new URL(c.req.url).origin;
  const url = `${origin}/api/v1/calendar/${token}.ics`;
  c.header('Cache-Control', 'no-store');
  return c.json({ url, webcal: url.replace(/^https?:/, 'webcal:') }, 201);
});

calendar.delete('/feed', async (c) => {
  await c.env.DB.prepare('DELETE FROM calendar_feeds WHERE user_id = ?').bind(currentUser(c).id).run();
  return c.json({ ok: true });
});

calendar.get('/:file', async (c) => {
  const token = c.req.param('file').replace(/\.ics$/, '');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new ApiError('not_found', 'Kalender nicht gefunden');
  const db = c.env.DB;
  const feed = await db.prepare('SELECT user_id FROM calendar_feeds WHERE token_hash = ?').bind(await sha256Hex(token)).first<{ user_id: string }>();
  if (!feed) throw new ApiError('not_found', 'Kalender nicht gefunden');
  const { results } = await db
    .prepare(`SELECT t.id, m.role FROM trips t JOIN trip_members m ON m.trip_id = t.id WHERE m.user_id = ? AND t.is_plan = 0 AND t.is_demo = 0 ORDER BY t.start_date`)
    .bind(feed.user_id)
    .all<{ id: string; role: Role }>();
  const appUrl = new URL(c.req.url).origin;
  const events = [];
  for (const r of results) {
    const snap = await buildSnapshot(db, r.id, r.role, feed.user_id);
    if (snap) events.push(...tripEvents(snap, feed.user_id, appUrl));
  }
  return new Response(renderIcs('TRAVIO', events), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'X-Content-Type-Options': 'nosniff' },
  });
});

export default calendar;
