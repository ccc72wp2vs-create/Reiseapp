import { beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, inviteUser, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('personal archive', () => {
  it('archiving hides the trip only for the member who archived it (any role)', async () => {
    const owner = await setupOwner(t);
    const tripId = (await owner.post('/trips', { name: 'Thailand', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' })).body.trip.id;
    const viewer = await inviteUser(t, owner, tripId, 'viewer', 'lilli@example.com', 'Lilli');

    const r = await owner.post(`/trips/${tripId}/archive`, { archived: true });
    expect(r.body.trip.archivedAt).toEqual(expect.any(String));
    expect((await owner.get('/trips')).body.trips[0].archivedAt).toEqual(expect.any(String));
    expect((await viewer.get('/trips')).body.trips[0].archivedAt).toBeNull();
    expect((await viewer.get(`/trips/${tripId}/snapshot`)).body.trip.archivedAt).toBeNull();

    // a viewer may archive for themselves, too
    expect((await viewer.post(`/trips/${tripId}/archive`, { archived: true })).status).toBe(200);
    expect((await viewer.get('/trips')).body.trips[0].archivedAt).toEqual(expect.any(String));
    await owner.post(`/trips/${tripId}/archive`, { archived: false });
    expect((await owner.get(`/trips/${tripId}/snapshot`)).body.trip.archivedAt).toBeNull();
    expect((await viewer.get('/trips')).body.trips[0].archivedAt).toEqual(expect.any(String));
  });
});
