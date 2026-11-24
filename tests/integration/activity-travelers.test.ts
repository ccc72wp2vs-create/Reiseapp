import { beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('activity participants', () => {
  it('stores travelerIds via REST and offline sync; default is everyone', async () => {
    const owner = await setupOwner(t);
    const tripId = (await owner.post('/trips', { name: 'R', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' })).body.trip.id;
    const tim = (await owner.post(`/trips/${tripId}/travelers`, { name: 'Tim' })).body.traveler;
    const a1 = (await owner.post(`/trips/${tripId}/activities`, { title: 'Tauchen', date: '2026-11-24', travelerIds: [tim.id] })).body.activity;
    expect(a1.travelerIds).toEqual([tim.id]);
    const a2 = (await owner.post(`/trips/${tripId}/activities`, { title: 'Markt', date: '2026-11-24' })).body.activity;
    expect(a2.travelerIds).toBeNull();
    const id = '3f1c7a10-0000-4000-8000-0000000000a1';
    const r = await owner.post(`/trips/${tripId}/sync`, { ops: [{ opId: '3f1c7a10-0000-4000-8000-0000000000a2', entity: 'activity', action: 'create', id, data: { title: 'Massage', date: '2026-11-24', travelerIds: [tim.id] } }] });
    expect(r.body.results[0].status).toBe('applied');
    const u = await owner.post(`/trips/${tripId}/sync`, { ops: [{ opId: '3f1c7a10-0000-4000-8000-0000000000a3', entity: 'activity', action: 'update', id, baseVersion: 1, data: { travelerIds: null } }] });
    expect(u.body.results[0].status).toBe('applied');
    const snap = (await owner.get(`/trips/${tripId}/snapshot`)).body;
    expect(Object.fromEntries(snap.activities.map((x: { title: string; travelerIds: unknown }) => [x.title, x.travelerIds]))).toEqual({ Tauchen: [tim.id], Markt: null, Massage: null });
  });
});
