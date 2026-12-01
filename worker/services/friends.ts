/**
 * "Freunde einladen": app invitations (account only, no trip) and the circle
 * of people a user knows – members of shared trips/plans plus people
 * connected through an accepted app invitation.
 */
import type { AppInviteDto } from '../../shared/types';
import { nowIso } from '../lib/util';

/** User ids the given user may add to plans directly. */
export async function knownUserIds(db: D1Database, me: string): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `SELECT o.user_id AS id FROM trip_members m JOIN trip_members o ON o.trip_id = m.trip_id WHERE m.user_id = ?1 AND o.user_id != ?1
       UNION SELECT used_by FROM app_invitations WHERE created_by = ?1 AND used_by IS NOT NULL
       UNION SELECT created_by FROM app_invitations WHERE used_by = ?1`,
    )
    .bind(me)
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id).filter((id) => id && id !== me));
}

/** People connected only through an app invitation (no shared trip yet). */
export async function invitedFriends(db: D1Database, me: string): Promise<{ user_id: string; display_name: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT u.id AS user_id, u.display_name FROM users u WHERE u.id != ?1 AND u.id IN (
         SELECT used_by FROM app_invitations WHERE created_by = ?1 AND used_by IS NOT NULL
         UNION SELECT created_by FROM app_invitations WHERE used_by = ?1)`,
    )
    .bind(me)
    .all<{ user_id: string; display_name: string }>();
  return results;
}

export async function listAppInvites(db: D1Database, me: string): Promise<AppInviteDto[]> {
  const now = nowIso();
  const { results } = await db
    .prepare(
      `SELECT a.*, u.display_name AS used_by_name FROM app_invitations a LEFT JOIN users u ON u.id = a.used_by
       WHERE a.created_by = ? ORDER BY a.created_at DESC LIMIT 50`,
    )
    .bind(me)
    .all<Record<string, string | null>>();
  return results.map((r) => ({
    id: String(r.id),
    note: r.note ?? null,
    createdAt: String(r.created_at),
    expiresAt: String(r.expires_at),
    usedAt: r.used_at ?? null,
    usedByName: r.used_by_name ?? null,
    status: r.revoked_at ? 'revoked' : r.used_at ? 'used' : String(r.expires_at) <= now ? 'expired' : 'open',
  }));
}
