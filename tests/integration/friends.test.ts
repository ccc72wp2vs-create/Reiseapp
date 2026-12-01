import { beforeEach, describe, expect, it } from 'vitest';
import { Client, createTestEnv, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('Freunde einladen (app invitations)', () => {
  it('creates a single-use link, the friend gets an account and joins the circle', async () => {
    const owner = await setupOwner(t);
    const r = await owner.post('/app-invites', { note: 'Max' });
    expect(r.status).toBe(201);
    const token = r.body.path.split('/').pop();
    expect(r.body.invites[0]).toMatchObject({ note: 'Max', status: 'open' });

    const friend = new Client(t);
    const preview = await friend.get(`/invitations/${token}`);
    expect(preview.body).toMatchObject({ kind: 'app', inviterName: 'Owner', valid: true });
    const acc = await friend.post(`/invitations/${token}/accept`, { account: { email: 'max@example.com', displayName: 'Max', password: 'sehr-geheim-123' } });
    expect(acc.status).toBe(200);
    expect(acc.body.trip).toBeNull();
    expect((await friend.get('/trips')).body.trips).toHaveLength(0); // sees nothing of the inviter

    // single use
    const other = new Client(t);
    expect((await other.post(`/invitations/${token}/accept`, { account: { email: 'x@example.com', displayName: 'X', password: 'sehr-geheim-123' } })).status).toBe(409);

    // both know each other now: people list + adding to a plan
    expect((await owner.get('/trips/people')).body.people.map((p: { displayName: string }) => p.displayName)).toContain('Max');
    const maxId = (await friend.get('/auth/me')).body.user.id;
    const plan = await owner.post('/trips/plans', { name: 'Sommer', userIds: [maxId] });
    expect((await friend.get(`/trips/${plan.body.trip.id}/snapshot`)).status).toBe(200);
    expect((await owner.get('/app-invites')).body.invites[0]).toMatchObject({ status: 'used', usedByName: 'Max' });
  });

  it('revokes open links; limits open links; own link cannot be used', async () => {
    const owner = await setupOwner(t);
    const r = await owner.post('/app-invites', {});
    const token = r.body.path.split('/').pop();
    expect((await owner.post(`/invitations/${token}/accept`, {})).status).toBe(422);
    const id = r.body.invites[0].id;
    expect((await owner.del(`/app-invites/${id}`)).body.invites[0].status).toBe('revoked');
    expect((await new Client(t).get(`/invitations/${token}`)).body.valid).toBe(false);
    for (let i = 0; i < 10; i++) await owner.post('/app-invites', {});
    expect((await owner.post('/app-invites', {})).status).toBe(422);
    expect((await new Client(t).get('/app-invites')).status).toBe(401);
  });
});
