import { beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, inviteUser, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

async function trip() {
  const owner = await setupOwner(t);
  const tripId = (await owner.post('/trips', { name: 'Thailand', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' })).body.trip.id as string;
  const viewer = await inviteUser(t, owner, tripId, 'viewer', 'lilli@example.com', 'Lilli');
  return { owner, viewer, tripId };
}

describe('next trip planning', () => {
  it('ideas with votes: everyone may add and vote, own ideas deletable', async () => {
    const { owner, viewer, tripId } = await trip();
    const a = await viewer.post(`/trips/${tripId}/plan-ideas`, { title: 'Vietnam', countryIso: 'VN' });
    expect(a.status).toBe(201);
    const idea = a.body.ideas[0];
    expect(idea.votes).toHaveLength(1); // author votes automatically
    const v = await owner.put(`/trips/${tripId}/plan-ideas/${idea.id}/vote`, { on: true });
    expect(v.body.ideas[0].votes).toHaveLength(2);
    await owner.put(`/trips/${tripId}/plan-ideas/${idea.id}/vote`, { on: true }); // idempotent
    expect((await owner.get(`/trips/${tripId}/snapshot`)).body.planIdeas[0].votes).toHaveLength(2);

    const b = await owner.post(`/trips/${tripId}/plan-ideas`, { title: 'Bali' });
    const bali = b.body.ideas.find((x: { title: string }) => x.title === 'Bali');
    expect((await viewer.del(`/trips/${tripId}/plan-ideas/${bali.id}`)).status).toBe(404);
    expect((await owner.del(`/trips/${tripId}/plan-ideas/${idea.id}`)).status).toBe(200);
  });

  it('availability per member', async () => {
    const { owner, viewer, tripId } = await trip();
    await owner.put(`/trips/${tripId}/availability`, { ranges: [{ from: '2027-03-01', to: '2027-03-20' }] });
    const r = await viewer.put(`/trips/${tripId}/availability`, { ranges: [{ from: '2027-03-10', to: '2027-04-01' }] });
    expect(r.body.availability).toHaveLength(2);
    expect((await viewer.put(`/trips/${tripId}/availability`, { ranges: [{ from: '2027-04-01', to: '2027-03-01' }] })).status).toBe(422);
    expect((await viewer.put(`/trips/${tripId}/availability`, { ranges: [] })).body.availability).toHaveLength(1);
  });
});

describe('photos and diary', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

  it('uploads, lists, serves and deletes photos (editors only)', async () => {
    const { owner, viewer, tripId } = await trip();
    const up = await owner.upload(`/trips/${tripId}/photos?date=2026-11-10&caption=Strand`, jpeg, 'image/jpeg', 'a.jpg');
    expect(up.status).toBe(201);
    expect(up.body.photo).toMatchObject({ caption: 'Strand', date: '2026-11-10', size: jpeg.byteLength });
    expect((await viewer.upload(`/trips/${tripId}/photos`, jpeg, 'image/jpeg', 'b.jpg')).status).toBe(403);
    expect((await owner.upload(`/trips/${tripId}/photos`, jpeg, 'application/pdf', 'b.pdf')).status).toBe(422);
    const snap = (await viewer.get(`/trips/${tripId}/snapshot`)).body;
    expect(snap.photos).toHaveLength(1);
    // the trip list knows the first photo (cover for cards)
    expect((await viewer.get('/trips')).body.trips.find((x: { id: string }) => x.id === tripId).coverPhotoId).toBe(up.body.photo.id);
    const file = await viewer.req('GET', `/trips/${tripId}/photos/${up.body.photo.id}/file`);
    expect(file.headers.get('content-type')).toBe('image/jpeg');
    expect((await owner.patch(`/trips/${tripId}/photos/${up.body.photo.id}`, { caption: 'Sonnenuntergang' })).status).toBe(200);
    expect((await owner.del(`/trips/${tripId}/photos/${up.body.photo.id}`)).status).toBe(200);
    expect((await owner.get(`/trips/${tripId}/snapshot`)).body.photos).toHaveLength(0);
  });

  it('one diary note per person and day; empty text removes it', async () => {
    const { owner, viewer, tripId } = await trip();
    await owner.put(`/trips/${tripId}/diary`, { date: '2026-11-10', text: 'Erster Tag am Meer' });
    await owner.put(`/trips/${tripId}/diary`, { date: '2026-11-10', text: 'Erster Tag am Meer – herrlich' });
    const r = await viewer.put(`/trips/${tripId}/diary`, { date: '2026-11-10', text: 'Viel zu heiß' });
    expect(r.body.diary).toHaveLength(2);
    expect(r.body.diary.find((d: { authorName: string }) => d.authorName === 'Owner').text).toContain('herrlich');
    expect((await owner.put(`/trips/${tripId}/diary`, { date: '2026-11-10', text: '' })).body.diary).toHaveLength(1);
  });
});

describe('new trip budget', () => {
  it('stores the daily budget given at creation', async () => {
    const owner = await setupOwner(t);
    const r = await owner.post('/trips', { name: 'Vietnam', startDate: '2027-03-01', endDate: '2027-03-20', baseCurrency: 'EUR', dailyBudgetMinor: 5000 });
    expect(r.body.trip.dailyBudgetMinor).toBe(5000);
  });
});

import { runBackup } from '../../worker/services/backup';
describe('weekly backup', () => {
  it('writes a gzip dump without sessions and photo bytes', async () => {
    const { owner, tripId } = await trip();
    await owner.upload(`/trips/${tripId}/photos`, new Uint8Array([0xff, 0xd8, 0xff, 1]), 'image/jpeg', 'a.jpg');
    const store = new Map<string, ArrayBuffer>();
    const kv = { put: async (k: string, v: ArrayBuffer) => void store.set(k, v) } as unknown as KVNamespace;
    const r = await runBackup({ ...t.env, BACKUPS: kv }, new Date('2026-11-29T03:40:00Z'));
    expect(r?.key).toBe('backup/2026-11-29.json.gz');
    const text = await new Response(new Blob([store.get(r!.key)!]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const dump = JSON.parse(text);
    expect(dump.tables.trips).toHaveLength(1);
    expect(dump.tables.sessions).toBeUndefined();
    expect(dump.tables.photos[0].data).toBeUndefined();
    expect(dump.tables.photos[0].mime).toBe('image/jpeg');
  });
});

describe('plans ("Erst gemeinsam planen")', () => {
  it('creates a plan with known co-travellers only, converts it into a trip and carries over unchosen ideas', async () => {
    const { owner, viewer, tripId } = await trip();
    const people = (await owner.get('/trips/people')).body.people;
    expect(people.map((p: { displayName: string }) => p.displayName)).toEqual(['Lilli']);
    const lilliId = people[0].userId;

    const r = await owner.post('/trips/plans', { name: 'Sommer 2027', userIds: [lilliId, '00000000-0000-4000-8000-000000000000'] });
    expect(r.status).toBe(201);
    const plan = r.body.trip;
    expect(plan.isPlan).toBe(true);
    const snap = (await viewer.get(`/trips/${plan.id}/snapshot`)).body;
    expect(snap.travelers.map((x: { name: string }) => x.name).sort()).toEqual(['Lilli', 'Owner']);
    expect((await viewer.get('/trips')).body.trips.find((x: { id: string }) => x.id === plan.id).isPlan).toBe(true);

    await viewer.post(`/trips/${plan.id}/plan-ideas`, { title: 'Japan', countryIso: 'JP' });
    await viewer.post(`/trips/${plan.id}/plan-ideas`, { title: 'Portugal', countryIso: 'PT' });
    expect((await viewer.post(`/trips/${plan.id}/convert`, { name: 'Japan 2027', startDate: '2027-07-01', endDate: '2027-07-14', baseCurrency: 'EUR', destinationCountry: 'Japan' })).status).toBe(403);
    const conv = await owner.post(`/trips/${plan.id}/convert`, { name: 'Japan 2027', startDate: '2027-07-01', endDate: '2027-07-14', baseCurrency: 'EUR', destinationCountry: 'Japan', localCurrency: 'JPY' });
    expect(conv.body.trip).toMatchObject({ isPlan: false, name: 'Japan 2027', startDate: '2027-07-01', localCurrency: 'JPY' });
    expect((await owner.post(`/trips/${plan.id}/convert`, { name: 'x', startDate: '2027-07-01', endDate: '2027-07-14', baseCurrency: 'EUR' })).status).toBe(422);

    const next = await owner.post('/trips/plans', { name: 'Danach', fromTripId: plan.id });
    const nsnap = (await owner.get(`/trips/${next.body.trip.id}/snapshot`)).body;
    expect(nsnap.planIdeas.map((i: { title: string }) => i.title)).toEqual(['Portugal']);
    expect(tripId).toBeTruthy();
  });
});

describe('calendar subscription', () => {
  it('serves a personal ics feed via a secret, revocable link', async () => {
    const { owner, tripId } = await trip();
    await owner.post(`/trips/${tripId}/bookings`, { title: 'Flug BKK → HKT', type: 'flight', startDate: '2026-11-12', startTime: '10:40', startTimezone: 'Asia/Bangkok', priceMinor: 9900, currency: 'EUR', reference: 'GEHEIM1' });
    expect((await owner.get('/calendar/feed')).body.active).toBe(false);
    const r = await owner.post('/calendar/feed', {});
    expect(r.status).toBe(201);
    expect(r.body.webcal).toMatch(/^webcal:\/\/.+\/api\/v1\/calendar\/[A-Za-z0-9_-]+\.ics$/);
    const path = new URL(r.body.url).pathname.replace('/api/v1', '');
    const anon = new (owner.constructor as new (t: TestEnv) => typeof owner)(t);
    const ics = await anon.req('GET', path);
    expect(ics.status).toBe(200);
    expect(ics.headers.get('content-type')).toContain('text/calendar');
    expect(ics.body).toContain('SUMMARY:Thailand');
    expect(ics.body).toContain('DTSTART:20261112T034000Z');
    expect(ics.body).not.toContain('GEHEIM1');
    expect(ics.body).not.toMatch(/EUR|99,00|€/);
    await owner.post('/calendar/feed', {}); // rotate: old link stops
    expect((await anon.req('GET', path)).status).toBe(404);
    await owner.del('/calendar/feed');
    expect((await owner.get('/calendar/feed')).body.active).toBe(false);
  });
});
