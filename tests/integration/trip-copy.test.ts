import { beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, inviteUser, setupOwner, type TestEnv } from '../helpers/app';

let t: TestEnv;
beforeEach(() => {
  t = createTestEnv();
});

describe('next trip from this one', () => {
  it('copies members, travelers with partners and packing lists (unpacked) – nothing else', async () => {
    const owner = await setupOwner(t);
    const src = (await owner.post('/trips', { name: 'Thailand', startDate: '2026-11-06', endDate: '2026-11-26', baseCurrency: 'EUR' })).body.trip.id;
    const editor = await inviteUser(t, owner, src, 'editor', 'lilli@example.com', 'Lilli');
    void editor;
    const snap0 = (await owner.get(`/trips/${src}/snapshot`)).body;
    const me = snap0.travelers[0];
    const tim = (await owner.post(`/trips/${src}/travelers`, { name: 'Tim' })).body.traveler;
    const annika = (await owner.post(`/trips/${src}/travelers`, { name: 'Annika' })).body.traveler;
    await owner.put(`/trips/${src}/travelers/${tim.id}/partner`, { partnerId: annika.id });
    const list = (await owner.post(`/trips/${src}/packing/lists`, { name: 'Gemeinsam', visibility: 'shared' })).body.list;
    const item = (await owner.post(`/trips/${src}/packing/items`, { listId: list.id, name: 'Sonnencreme' })).body.item;
    await owner.patch(`/trips/${src}/packing/items/${item.id}`, { packed: true, version: item.version });
    await owner.post(`/trips/${src}/expenses`, { title: 'x', amountMinor: 100, currency: 'EUR', date: '2026-11-07', category: 'food', paidByTravelerId: me.id, splitMethod: 'equal', splits: [{ travelerId: me.id }] });

    // default: only me
    const solo = await owner.post(`/trips/${src}/copy`, { name: 'Solo', startDate: '2027-02-01', endDate: '2027-02-05', baseCurrency: 'EUR', packing: false });
    const soloSnap = (await owner.get(`/trips/${solo.body.trip.id}/snapshot`)).body;
    expect(soloSnap.members).toHaveLength(1);
    expect(soloSnap.travelers.map((x: { name: string }) => x.name)).toEqual([me.name]);
    expect(soloSnap.packingLists).toHaveLength(0);

    const lilliT = (await owner.get(`/trips/${src}/snapshot`)).body.travelers.find((x: { name: string }) => x.name === 'Lilli');
    const r = await owner.post(`/trips/${src}/copy`, { name: 'Japan 2027', startDate: '2027-04-01', endDate: '2027-04-15', baseCurrency: 'EUR', travelerIds: [tim.id, annika.id, lilliT.id] });
    expect(r.status).toBe(201);
    const snap = (await owner.get(`/trips/${r.body.trip.id}/snapshot`)).body;
    expect(snap.trip.name).toBe('Japan 2027');
    expect(snap.members).toHaveLength(2);
    expect(snap.travelers.map((x: { name: string }) => x.name).sort()).toEqual([me.name, 'Annika', 'Lilli', 'Tim'].sort());
    const nt = snap.travelers.find((x: { name: string }) => x.name === 'Tim');
    const na = snap.travelers.find((x: { name: string }) => x.name === 'Annika');
    expect(nt.partnerId).toBe(na.id);
    expect(snap.expenses).toHaveLength(0);
    expect(snap.packingLists.map((l: { name: string }) => l.name)).toContain('Gemeinsam');
    expect(snap.packingItems).toEqual([expect.objectContaining({ name: 'Sonnencreme', packed: false })]);
    expect((await editor.post(`/trips/${src}/copy`, { name: 'x', startDate: '2027-01-01', endDate: '2027-01-02', baseCurrency: 'EUR' })).status).toBe(403);
  });
});
