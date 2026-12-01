/** "Freunde einladen": create, list and revoke personal app invitations. */
import { Hono } from 'hono';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { addDays, nowIso, randomToken, sha256Hex, uuid } from '../lib/util';
import { currentUser, parseJson } from '../middleware/core';
import { listAppInvites } from '../services/friends';
import type { AppEnv } from '../types';

const MAX_OPEN = 10;
const VALID_DAYS = 7;

const friends = new Hono<AppEnv>();

friends.get('/', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({ invites: await listAppInvites(c.env.DB, currentUser(c).id) });
});

friends.post('/', async (c) => {
  const me = currentUser(c).id;
  const { note } = await parseJson(c, z.object({ note: z.string().trim().max(60).optional().nullable() }));
  const now = nowIso();
  const open = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM app_invitations WHERE created_by = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?')
    .bind(me, now)
    .first<{ n: number }>();
  if ((open?.n ?? 0) >= MAX_OPEN) throw new ApiError('validation_failed', `Du hast schon ${MAX_OPEN} offene Einladungen – ziehe eine zurück oder warte, bis sie genutzt werden.`);
  const token = randomToken(32);
  const id = uuid();
  await c.env.DB.prepare('INSERT INTO app_invitations (id, token_hash, created_by, note, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, await sha256Hex(token), me, note || null, now, addDays(now, VALID_DAYS))
    .run();
  c.header('Cache-Control', 'no-store');
  return c.json({ path: `/einladung/${token}`, invites: await listAppInvites(c.env.DB, me) }, 201);
});

friends.delete('/:id', async (c) => {
  const me = currentUser(c).id;
  const res = await c.env.DB.prepare('UPDATE app_invitations SET revoked_at = ? WHERE id = ? AND created_by = ? AND used_at IS NULL AND revoked_at IS NULL')
    .bind(nowIso(), c.req.param('id'), me)
    .run();
  if (!res.meta.changes) throw new ApiError('not_found', 'Einladung nicht gefunden oder schon genutzt');
  return c.json({ invites: await listAppInvites(c.env.DB, me) });
});

export default friends;
