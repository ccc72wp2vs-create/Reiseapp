import { beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, inviteUser, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('trip feedback', () => {
  it('upserts per person, shows trip part to all, app answers only to the owner', async () => {
    const owner = await setupOwner(t);
    const tripId = (await owner.post('/trips', { name: 'R', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' })).body.trip.id;
    const stop = (await owner.post(`/trips/${tripId}/destinations`, { name: 'Krabi', arrivalDate: '2026-11-18', departureDate: '2026-11-21', timezone: 'Asia/Bangkok' })).body.destination;
    const tim = (await owner.post(`/trips/${tripId}/travelers`, { name: 'Tim' })).body.traveler;
    const editor = await inviteUser(t, owner, tripId, 'editor', 'editor@example.com');

    const r = await editor.put(`/trips/${tripId}/feedback`, {
      rating: 5,
      comment: 'Traumhaft',
      stops: { [stop.id]: { stars: 4, stay: 'longer' } },
      highlights: { food: 'Khao Soi' },
      awards: { haggler: tim.id },
      app: { helpful: ['wallet', 'plan'], missing: 'Dunkles Theme', again: 'yes' },
    });
    expect(r.status).toBe(200);
    // second save only changes the rating, keeps the rest
    await editor.put(`/trips/${tripId}/feedback`, { rating: 4 });
    const snap = (await owner.get(`/trips/${tripId}/snapshot`)).body;
    expect(snap.feedback).toEqual([
      expect.objectContaining({ rating: 4, comment: 'Traumhaft', stops: { [stop.id]: { stars: 4, stay: 'longer' } }, highlights: { food: 'Khao Soi' }, awards: { haggler: tim.id }, answeredApp: true }),
    ]);
    expect(JSON.stringify(snap.feedback)).not.toContain('Dunkles Theme');

    expect((await editor.get(`/trips/${tripId}/feedback/app`)).status).toBe(403);
    const app = (await owner.get(`/trips/${tripId}/feedback/app`)).body.items;
    expect(app).toEqual([expect.objectContaining({ helpful: ['wallet', 'plan'], missing: 'Dunkles Theme', again: 'yes' })]);

    expect((await editor.put(`/trips/${tripId}/feedback`, { rating: 9 })).status).toBe(422);
  });
});
