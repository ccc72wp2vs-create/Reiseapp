import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const EMAIL = 'e2e@example.com';
const PASSWORD = 'e2e-sehr-sicheres-passwort';
const SETUP_TOKEN = /SETUP_TOKEN=(.+)/.exec(readFileSync('.dev.vars', 'utf8'))![1].trim();

/** "Today" = 12.11.2026, 10:00 in Thailand (day 7, in Phuket). */
async function freezeClock(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-12T03:00:00Z'));
}

/**
 * The session cookie is reused across tests: the server allows only 30
 * logins per IP and 15 minutes (brute-force protection), the suite has more tests.
 */
let session: Awaited<ReturnType<BrowserContext['cookies']>> | null = null;

async function login(page: Page) {
  if (session) await page.context().addCookies(session);
  await page.goto('/');
  // Wait until the app decided where to go (setup, login or the dashboard).
  await page.locator('h1').first().waitFor();
  if (page.url().includes('einrichtung')) {
    await page.getByLabel('Einrichtungs-Code').fill(SETUP_TOKEN);
    await page.getByLabel('Anzeigename').fill('E2E');
    await page.getByLabel('E-Mail').fill(EMAIL);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
  } else if (page.url().includes('anmelden')) {
    await page.getByLabel('E-Mail').fill(EMAIL);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await page.waitForURL((u) => u.pathname === '/');
  session = await page.context().cookies();
}

async function ensureThailand(page: Page) {
  const importBtn = page.getByRole('button', { name: /Thailand 2026.*importieren/ });
  await expect(importBtn.or(page.getByRole('link', { name: /Thailand 2026/ }))).toBeVisible();
  if (await importBtn.isVisible()) await importBtn.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Phuket' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // The "Neu in TRAVIO" sheet would cover the screens – only its own test shows it.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-whatsnew')) localStorage.setItem('travio.seenVersion', '999.0.0');
  });
  await freezeClock(page);
  await login(page);
  await ensureThailand(page);
});

test('dashboard shows the current trip state and transfer reminder', async ({ page }) => {
  await expect(page.getByText('Tag 7 von 21')).toBeVisible();
  // Tomorrow is a travel day: the travel-day card replaces the reminder for that leg.
  const td = page.getByRole('region', { name: 'Morgen ist Reisetag' });
  await expect(td).toBeVisible();
  await expect(td.getByText('Transport noch nicht bestätigt')).toBeVisible();
  // One tap on a step opens exactly that booking.
  await td.getByRole('link', { name: /^Abfahrt\s/ }).click();
  await expect(page).toHaveURL(/\/buchungen/);
  await expect(page.getByRole('dialog')).toBeVisible();
  // "Uhrzeit offen" jumps straight into the time field.
  await expect(page.locator('[data-field="startTime"]')).toBeFocused();
  await page.goto('/');
  await expect(page.getByText('Transfer Koh Lanta → Krabi noch nicht bestätigt.')).toBeVisible();
  // Booked costs are not shown as spent money (costs section starts collapsed: one line)
  const costs = page.getByRole('button', { name: /Reisekosten/ });
  await expect(costs).toContainText(/€ ausgegeben/);
  await costs.click();
  await expect(page.getByText('3.831,00 €').first()).toBeVisible();
  await expect(page.getByText('0,00 €').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  for (const label of ['Start', 'Plan', 'Kasse', 'Mehr']) await expect(nav.getByRole('link', { name: label })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Hinzufügen' })).toBeVisible();
});

test('bookings keep booked, paid, planned and unclear amounts apart', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Mehr' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mehr' })).toBeVisible();
  await page.getByRole('link', { name: /^Buchungen/ }).click();
  await expect(page.getByRole('heading', { name: 'Buchungen' })).toBeVisible();
  await page.getByRole('radio', { name: 'Ganze Reise' }).click();
  await expect(page.getByText('Fähre oder Speedboat – Transportmittel und Buchung noch offen.')).toBeVisible();
  await expect(page.getByText('≈ 80,00 €')).toBeVisible();
  await expect(page.getByText('≤ 60,00 €').first()).toBeVisible();
  await expect(page.getByText('Ursprüngliche Einzelpreisangabe: 180,00 €')).toBeVisible();
  await expect(page.getByText('37,50 € pro Person')).toBeVisible();
  await expect(page.getByText('Personenbezug unklar – keine automatische Aufteilung.').first()).toBeVisible();
});

test('itinerary: add, complete and reorder activities on a phone', async ({ page }, info) => {
  const tag = info.project.name;
  await page.goto('/plan?tag=2026-11-15');
  for (const title of [`A-${tag}`, `B-${tag}`]) {
    await page.getByRole('button', { name: 'Aktivität hinzufügen' }).first().click();
    await page.getByLabel('Titel').fill(title);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText(title)).toBeVisible();
  }
  const items = page.locator('main li').filter({ hasText: new RegExp(`(A|B)-${tag}`) });
  await expect(items).toHaveCount(2);
  // Move B up via the accessible fallback button
  await items.filter({ hasText: `B-${tag}` }).getByRole('button', { name: 'Nach oben' }).click();
  await expect(items.first()).toContainText(`B-${tag}`);
  await items.filter({ hasText: `A-${tag}` }).getByRole('button', { name: 'Als erledigt markieren' }).click();
  await expect(items.filter({ hasText: `A-${tag}` }).getByRole('button', { name: 'Als offen markieren' })).toBeVisible();
  // Persisted on the server
  await page.reload();
  await expect(page.getByText(`B-${tag}`)).toBeVisible();
});

test('offline editing is queued and synchronised', async ({ page, context }, info) => {
  const title = `Offline-${info.project.name}`;
  await page.goto('/plan?tag=2026-11-16');
  await expect(page.getByRole('heading', { name: /16. November/ })).toBeVisible();
  // The app shell must be cached by the service worker before going offline.
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('button', { name: 'Aktivität hinzufügen' }).first().click();
  await page.getByLabel('Titel').fill(title);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText(/Offline – 1 Änderung wartet/)).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/Änderung(en)? wart/)).toHaveCount(0, { timeout: 15_000 });
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('wallet: equal split expense updates balances', async ({ page }, info) => {
  await page.goto('/kasse');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByRole('button', { name: /^Ausgabe erfassen/ }).click();
  await page.getByLabel('Wofür?').fill(`Abendessen ${info.project.name}`);
  await page.getByLabel('Betrag').fill('40');
  await page.getByLabel('Währung').selectOption('EUR');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText(`Abendessen ${info.project.name}`)).toBeVisible();
  await page.getByRole('radio', { name: 'Salden' }).click();
  await expect(page.getByText('So wird ausgeglichen', { exact: false })).toBeVisible();
  await expect(page.getByText(/Reisende:r 2/).first()).toBeVisible();
});

test('route view and no horizontal overflow on key screens', async ({ page }) => {
  for (const path of ['/', '/plan', '/entdecken', '/kasse', '/buchungen', '/route', '/mehr', '/reise', '/packliste']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto('/route');
  for (const stop of ['Düsseldorf', 'Bangkok', 'Phuket', 'Koh Lanta', 'Krabi', 'Chiang Mai', 'Bangkok (Don Mueang)']) {
    await expect(page.getByText(stop, { exact: true }).first()).toBeVisible();
  }
});

test('PWA assets are served', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const p of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/sw.js']) {
    expect((await request.get(p)).status(), p).toBe(200);
  }
});

test('check-in reminder: ask for departure time, open the airline link, mark as done', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'changes shared data – run once');
  // 20.11.2026, 17:00 in Thailand – the flight Krabi → Chiang Mai is tomorrow.
  await page.clock.setFixedTime(new Date('2026-11-20T10:00:00Z'));
  await page.goto('/');
  await page.getByRole('link', { name: /Flug Krabi → Chiang Mai morgen: Abflugzeit fehlt/ }).click();
  await page.getByLabel('Uhrzeit').first().fill('12:00');
  await page.getByLabel('Flugnummer').fill('pg271');
  await expect(page.getByText('Bangkok Airways · Online-Check-in ab 24 Std. vor Abflug.')).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.goto('/');
  await expect(page.getByText('Online-Check-in geöffnet: Flug Krabi → Chiang Mai (PG 271)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Zum Check-in' })).toHaveAttribute('href', 'https://www.bangkokair.com/flight/check-in');
  await page.getByRole('button', { name: 'Erledigt' }).click();
  await expect(page.getByText('Check-in als erledigt markiert')).toBeVisible();
  await expect(page.getByText(/Online-Check-in geöffnet/)).toHaveCount(0);
});

test('Frag TRAVIO: answers from trip data and adds a confirmed day plan via the existing plan', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'changes shared data – run once');
  await page.goto('/');
  await page.getByRole('button', { name: 'Frag TRAVIO' }).click();
  await expect(page.getByText('Wie kann ich dir bei deiner Reise helfen?')).toBeVisible();

  // Without Workers AI (local e2e) the answer comes straight from the app data.
  await page.getByRole('button', { name: 'Reisekasse prüfen' }).click();
  await expect(page.getByText(/ausgegeben/).first()).toBeVisible();
  await expect(page.getByText('Direkt aus euren Reisedaten (ohne KI).')).toBeVisible();
  await expect(page.getByRole('link', { name: /Zur Reisekasse/ })).toBeVisible();

  // Simulate a model day plan; adding it must use the normal itinerary.
  await page.route('**/api/v1/trips/*/assistant', (route) =>
    route.fulfill({
      json: {
        answer: 'Hier ist ein Vorschlag für morgen.',
        ai: true,
        remaining: 40,
        cards: [],
        proposal: {
          kind: 'add_activities',
          date: '2026-11-13',
          alternatives: [{ title: 'Bei Regen: Kochkurs', description: 'Drinnen.' }],
          items: [
            { title: 'Frühstück am Meer', startTime: '09:00', endTime: '10:00', category: 'restaurant', locationName: null, description: 'Ruhiger Start.', placeId: null, source: 'idea', conflict: null, duplicate: false },
            { title: 'Sonnenuntergang', startTime: '18:00', endTime: null, category: 'nature', locationName: 'Promthep Cape', description: null, placeId: null, source: 'idea', conflict: 'Überschneidet sich mit „Abendessen“', duplicate: false },
            { title: 'Doppelt', startTime: '12:00', endTime: null, category: 'other', locationName: null, description: null, placeId: null, source: 'idea', conflict: null, duplicate: true },
          ],
        },
      },
    }),
  );
  await page.getByLabel('Frage an TRAVIO').fill('Plane uns morgen einen schönen Tag');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.getByText('Freitag, 13. November')).toBeVisible();
  await expect(page.getByText('Überschneidet sich mit „Abendessen“')).toBeVisible();
  await page.getByRole('button', { name: '2 zum Reiseplan hinzufügen' }).click();
  await expect(page.getByText('2 Programmpunkte hinzugefügt')).toBeVisible();
  await page.getByRole('link', { name: /Im Reiseplan ansehen/ }).click();
  await expect(page).toHaveURL(/\/plan\?tag=2026-11-13/);
  await expect(page.getByText('Frühstück am Meer')).toBeVisible();
  await expect(page.getByText('Sonnenuntergang')).toBeVisible();
  await expect(page.getByText('Doppelt')).toHaveCount(0);
});

test('Entdecken: Google nearby search with real travel times; saving keeps only the place ID', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'changes shared data – run once');
  const placeId = 'ChIJtestPlace0001';
  await page.route('**/api/v1/trips/*/maps/config', (r) => r.fulfill({ json: { enabled: true, provider: 'google', browserKey: 'browser-test', routing: true } }));
  await page.route('**/api/v1/trips/*/google/ui-loads', (r) => r.fulfill({ json: { ok: true } }));
  await page.route('https://maps.googleapis.com/**', (r) => r.abort());
  let nearbyBody: Record<string, unknown> | null = null;
  await page.route('**/api/v1/trips/*/maps/nearby', (r) => {
    nearbyBody = r.request().postDataJSON();
    return r.fulfill({
      json: {
        provider: 'google',
        origin: { label: 'Ortsmitte Phuket', lat: 7.88, lng: 98.39 },
        mode: 'DRIVE',
        routing: 'ok',
        filteredOut: 3,
        results: [{ placeId, durationSec: 840, distanceMeters: 6100, noRoute: false }],
      },
    });
  });
  await page.goto('/entdecken');
  await page.getByRole('radio', { name: 'In der Nähe' }).click();
  await page.getByRole('button', { name: 'Restaurants' }).click();
  await page.getByRole('button', { name: '≤ 20 Min.' }).click();
  await expect(page.getByText('14 Min. · 6,1 km')).toBeVisible();
  await expect(page.getByText('3 weitere Orte liegen über 20 Min. entfernt.')).toBeVisible();
  await expect(page.getByText('Routendaten: Google Maps', { exact: false })).toBeVisible();
  expect(nearbyBody).toMatchObject({ category: 'restaurant', maxMinutes: 20, mode: 'DRIVE' });
  await expect(page.getByRole('link', { name: 'Route' })).toHaveAttribute('href', /destination_place_id=ChIJtestPlace0001/);
  // Google script blocked here → honest message instead of invented content.
  await expect(page.getByText('Google-Ortsinfos konnten nicht geladen werden. Bitte später erneut versuchen.')).toBeVisible();

  await page.getByRole('button', { name: 'Merken' }).click();
  await page.getByLabel('Name').fill('Unser Thai-Lokal');
  await page.getByRole('button', { name: 'Merken' }).last().click();
  await expect(page.getByText('Gemerkt – unter „Eure Orte“')).toBeVisible();
  await page.getByRole('radio', { name: 'Eure Orte' }).click();
  await page.getByRole('button', { name: /Ganze Route/ }).click();
  await expect(page.getByRole('heading', { name: 'Unser Thai-Lokal' })).toBeVisible();
});

test('Entdecken: OpenStreetMap places via Geoapify – one tap to save, reviews via Google Maps link', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'changes shared data – run once');
  await page.route('**/api/v1/trips/*/maps/config', (r) => r.fulfill({ json: { enabled: true, provider: 'geoapify', browserKey: null, routing: true } }));
  await page.route('**/api/v1/trips/*/maps/nearby', (r) =>
    r.fulfill({
      json: {
        provider: 'geoapify',
        origin: { label: 'Ortsmitte Phuket', lat: 7.88, lng: 98.39 },
        mode: 'DRIVE',
        routing: 'ok',
        filteredOut: 0,
        results: [
          {
            placeId: 'osm:abc',
            durationSec: 600,
            distanceMeters: 4200,
            noRoute: false,
            place: { id: 'abc', name: 'Krua Phuket', address: 'Rawai, Phuket', lat: 7.78, lng: 98.32, categoryLabel: 'Restaurant', openingHours: 'Mo-Su 11:00-22:00', website: 'https://example.com', cuisine: 'thai' },
          },
        ],
      },
    }),
  );
  await page.goto('/entdecken');
  await page.getByRole('radio', { name: 'In der Nähe' }).click();
  await page.getByRole('button', { name: 'Restaurants' }).click();
  await expect(page.getByRole('heading', { name: 'Krua Phuket' })).toBeVisible();
  await expect(page.getByText('10 Min. · 4,2 km')).toBeVisible();
  await expect(page.getByText('Mo-Su 11:00-22:00')).toBeVisible();
  await expect(page.getByRole('link', { name: 'OpenStreetMap-Mitwirkende' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Bewertungen bei Google/ })).toHaveAttribute('href', /query=Krua%20Phuket%2C%20Rawai%2C%20Phuket/);
  await page.getByRole('button', { name: 'Merken' }).click();
  await expect(page.getByText('Gemerkt – unter „Eure Orte“')).toBeVisible();
  await page.getByRole('radio', { name: 'Eure Orte' }).click();
  await expect(page.getByRole('heading', { name: 'Krua Phuket' })).toBeVisible();
});

test('Entdecken without a search provider offers Google Maps links (no key, no cost)', async ({ page }) => {
  await page.goto('/entdecken');
  await expect(page.getByText(/In Google Maps entdecken · /)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restaurants' })).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=Restaurants/);
});

test('bookings: filter by time, kind and open items; grouped by day', async ({ page }) => {
  await page.goto('/buchungen');
  await expect(page.getByRole('radio', { name: /Bevorstehend/ })).toBeChecked();
  await page.getByRole('button', { name: /^Unterkünfte/ }).click();
  await expect(page.getByText('Unterkunft Krabi', { exact: true })).toBeVisible();
  await expect(page.getByText('Flug Krabi → Chiang Mai', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Läuft gerade')).toBeVisible();
  await page.getByRole('radio', { name: /Vergangen/ }).click();
  await page.getByRole('button', { name: /^Alle \(/ }).click();
  await expect(page.getByText('Hinflug Düsseldorf → Bangkok', { exact: true })).toBeVisible();
  await expect(page.getByText('Unterkunft Krabi', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Offen/ }).click();
  await expect(page.getByRole('button', { name: /^Offen/ })).toHaveAttribute('aria-pressed', 'true');
});

test('booking import from pasted e-mail text (analysed, not stored)', async ({ page }) => {
  await page.goto('/buchungen');
  await page.getByRole('button', { name: 'Dokument importieren' }).click();
  await expect(page.getByText('Dokumente und E-Mail-Texte werden nur zur Analyse verwendet')).toBeVisible();
  await page.getByRole('button', { name: 'E-Mail-Text einfügen' }).click();
  await page.getByLabel('Text der Bestätigung').fill('Buchungsnummer: R8E7NL\nFlug FD3073 Krabi - Chiang Mai\nAbflug: 21.11.2026 15:00\nGesamtbetrag: 154,74 EUR bezahlt');
  await page.getByRole('button', { name: 'Angaben erkennen' }).click();
  await expect(page.getByText('Nr. R8E7NL')).toBeVisible();
  await expect(page.getByText('154,74 €')).toBeVisible();
});

test('paid booking goes straight into the wallet; price change updates the expense', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'changes shared data – run once');
  await page.goto('/buchungen');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByRole('button', { name: /^Buchung hinzufügen/ }).click();
  await page.getByLabel('Titel').fill('Kochkurs Krabi');
  await page.getByLabel('Art', { exact: true }).selectOption('activity');
  await page.getByLabel('Gesamtbetrag').fill('100');
  await page.getByLabel('Buchungsstatus').selectOption('booked');
  await page.getByLabel('Zahlungsstatus').selectOption('paid');
  await expect(page.getByText('In die Reisekasse übernehmen')).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Gespeichert und in die Reisekasse übernommen')).toBeVisible();

  await page.getByRole('radio', { name: 'Ganze Reise' }).click();
  await page.getByText('Kochkurs Krabi', { exact: true }).click();
  await page.getByLabel('Gesamtbetrag').fill('120');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Reisekasse anpassen?')).toBeVisible();
  await page.getByRole('button', { name: 'Ausgabe anpassen' }).click();
  await expect(page.getByText('Ausgabe in der Reisekasse angepasst')).toBeVisible();
});

test('home hero: tap through the stops and back to today', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Phuket' })).toBeVisible();
  await page.getByRole('button', { name: 'Krabi anzeigen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Krabi' })).toBeVisible();
  await expect(page.getByText(/Station 4 von \d+ · in 6 Tagen/)).toBeVisible();
  await expect(page.getByText('18.11. – 21.11.', { exact: true })).toBeVisible();
  await expect(page.getByText('3 Nächte', { exact: true })).toBeVisible();
  // The whole home screen follows the stop: plan, stay, arrival, onward travel, costs – no currency converter.
  await expect(page.getByText('In Krabi geplant')).toBeVisible();
  await expect(page.getByText('Anreise', { exact: true })).toBeVisible();
  await expect(page.getByText('Weiterreise', { exact: true })).toBeVisible();
  await expect(page.getByText('Kosten in Krabi')).toBeVisible();
  await expect(page.getByText('Währungsrechner')).toHaveCount(0);
  // Back from a page opened while browsing returns to the same stop
  await expect(page).toHaveURL(/station=/);
  await page.goto('/notfall');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Krabi' })).toBeVisible();
  await page.getByRole('button', { name: 'Heute' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Phuket' })).toBeVisible();
  await expect(page.getByText('In Krabi geplant')).toHaveCount(0);
  await expect(page).not.toHaveURL(/station=/);
});

test('receipt split: assign lines to people, tip on everyone, saved as one expense', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone-se', 'changes shared data');
  await page.goto('/kasse');
  await page.getByRole('button', { name: 'Beleg aufteilen' }).click();
  await page.getByRole('button', { name: /Ohne Foto/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Lokal / Laden').fill('E2E Strandbar');
  await sheet.getByLabel('Position').first().fill('Bier');
  await sheet.getByLabel('Betrag').first().fill('100');
  await sheet.getByRole('button', { name: 'E2E', exact: true }).first().click();
  await sheet.getByRole('button', { name: 'Position hinzufügen' }).click();
  await sheet.getByLabel('Position').nth(1).fill('Pommes');
  await sheet.getByLabel('Betrag').nth(1).fill('200');
  await sheet.getByLabel(/Trinkgeld/).fill('40');
  await sheet.getByLabel(/^Kurs/).fill('0,026');
  await expect(sheet.getByText('Summe')).toBeVisible();
  await expect(sheet.getByText('340,00 ฿').first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Als Ausgabe speichern' }).click();
  await page.getByRole('radio', { name: 'Verlauf' }).click();
  await expect(page.getByText('E2E Strandbar')).toBeVisible();
});

test('plus: expense typed as a sentence opens the prefilled form', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone-se', 'changes shared data');
  await page.goto('/kasse');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByLabel('Ausgabe als Satz').fill('Satztaxi 45 Euro, Reisende:r 2 hat bezahlt, für alle');
  await page.getByRole('button', { name: 'Ausgabe vorbereiten' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Betrag')).toHaveValue(/45/);
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('radio', { name: 'Verlauf' }).click();
  await expect(page.getByText('Satztaxi')).toBeVisible();
});

test('after an update "Neu in TRAVIO" appears once', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('e2e-whatsnew', '1');
    localStorage.setItem('travio.seenVersion', '2.11.0');
  });
  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Neu in TRAVIO' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Erst gemeinsam planen')).toBeVisible();
  await sheet.getByRole('button', { name: 'Alles klar' }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await page.waitForTimeout(1200);
  await expect(page.getByRole('dialog', { name: 'Neu in TRAVIO' })).toHaveCount(0);
});

test('Lage vor Ort: hint, list and festival idea from the news', async ({ page }) => {
  const now = new Date('2026-11-12T08:00:00+07:00').toISOString();
  await page.route('**/api/v1/trips/*/news', async (route) => {
    const snap = await (await page.request.get(route.request().url().replace('/news', '/snapshot'))).json();
    const phuket = snap.destinations.find((d: { name: string }) => d.name === 'Phuket');
    const lanta = snap.destinations.find((d: { name: string }) => d.name === 'Koh Lanta');
    await route.fulfill({
      json: {
        items: [
          { id: 'n1', destinationId: phuket.id, source: 'Bangkok Post', kind: 'weather', severity: 'urgent', title: 'Ferries from Rassada pier suspended', summary: 'Fähren ab dem Rassada-Pier wegen Sturm eingestellt.', url: 'https://news.example/1', publishedAt: now },
          { id: 'n2', destinationId: lanta.id, source: 'The Thaiger', kind: 'festival', severity: 'info', title: 'Lanta Lanta festival', summary: 'Laternenfest auf Koh Lanta am Wochenende.', url: 'https://news.example/2', publishedAt: now },
        ],
      },
    });
  });
  await page.goto('/');
  await page.getByText('Fähren ab dem Rassada-Pier wegen Sturm eingestellt.').first().click();
  const sheet = page.getByRole('dialog', { name: 'Lage vor Ort' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Dringend · Phuket')).toBeVisible();
  await sheet.getByRole('button', { name: 'Alle Stationen zeigen' }).click();
  await expect(sheet.getByText('Laternenfest auf Koh Lanta am Wochenende.')).toBeVisible();
});

test('to-do, comment on a booking and search finds both', async ({ page }) => {
  await page.goto('/todos');
  await page.getByLabel('Neues To-do').fill('SIM-Karte verlängern');
  await page.getByRole('button', { name: 'To-do hinzufügen' }).click();
  await expect(page.getByText('SIM-Karte verlängern')).toBeVisible();
  await page.getByRole('button', { name: 'Erledigt' }).first().click();
  await expect(page.getByText(/^Erledigt \(\d+\)$/)).toBeVisible();

  await page.goto('/buchungen');
  await page.getByRole('button', { name: /^Unterkünfte/ }).click();
  await page.getByText('Unterkunft Krabi', { exact: true }).click();
  const sheet = page.getByRole('dialog').first();
  await sheet.getByLabel('Neuer Kommentar').fill('Gepäck vorher abgeben möglich');
  await sheet.getByRole('button', { name: 'Kommentar senden' }).click();
  await expect(sheet.getByText('Gepäck vorher abgeben möglich')).toBeVisible();

  await page.goto('/suche');
  await page.getByLabel('Suche', { exact: true }).fill('gepack');
  await expect(page.getByText('Kommentar', { exact: false }).first()).toBeVisible();
  await page.getByLabel('Suche', { exact: true }).fill('sim karte');
  await expect(page.getByRole('button', { name: /SIM-Karte verlängern/ }).first()).toBeVisible();
});

test('wallet: expense entered offline shows up at once and syncs later', async ({ page, context }, info) => {
  const title = `Nachtmarkt offline ${info.project.name}`;
  await page.goto('/kasse');
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByRole('button', { name: /^Ausgabe erfassen/ }).click();
  await expect(page.getByText('Du bist offline. Die Ausgabe wird mit diesem Kurs gespeichert')).toBeVisible();
  await page.getByLabel('Wofür?').fill(title);
  await page.getByLabel('Betrag').fill('12');
  await page.getByLabel('Währung').selectOption('EUR');
  await page.getByRole('button', { name: 'Speichern' }).click();
  const row = page.getByRole('button', { name: new RegExp(title) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Wartet auf Sync')).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(row.getByText('Wartet auf Sync')).toHaveCount(0, { timeout: 15_000 });
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('Reise abschließen: rate trip, stop, award, app question – shows up in the recap', async ({ page }) => {
  await page.goto('/abschluss');
  await page.getByRole('radiogroup', { name: 'Gesamtbewertung' }).getByRole('radio', { name: '5 Sterne' }).click();
  await page.getByLabel('Ein Satz zur Reise').fill('Traumreise mit den Besten');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('radiogroup', { name: 'Krabi', exact: true }).getByRole('radio', { name: '4 Sterne' }).click();
  await page.getByRole('radio', { name: 'Länger' }).first().click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Bestes Essen').fill('Khao Soi');
  await page.getByLabel('Hat am besten gehandelt').selectOption({ label: 'E2E' });
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText(/alle Antworten auf diese Fragen findest du unter Mehr/)).toBeVisible();
  await page.getByRole('button', { name: 'Reisekasse' }).click();
  await page.getByRole('radio', { name: 'Ja' }).click();
  await page.getByRole('button', { name: 'Abschließen' }).click();
  await expect(page).toHaveURL(/rueckblick/);
  await expect(page.getByText('„Traumreise mit den Besten“').first()).toBeVisible();
  await expect(page.getByText('Khao Soi').first()).toBeVisible();
  await expect(page.getByText('Hat am besten gehandelt')).toBeVisible();
  await page.goto('/app-feedback');
  await expect(page.getByText(/Reisekasse/).first()).toBeVisible();
});

test('Bargeld: count, cash expense lowers it, history shows both', async ({ page }, info) => {
  await page.goto('/kasse');
  const card = page.getByRole('region', { name: 'Bargeld' });
  await card.getByRole('button', { name: /Zählen|Abgehoben/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Bargeld-Eintrag' });
  await sheet.getByRole('radio', { name: 'Zählen' }).click();
  await sheet.getByLabel('Gezählter Betrag').fill('100');
  await sheet.getByLabel('Währung', { exact: true }).selectOption('EUR');
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await expect(card.getByText('100,00 €').first()).toBeVisible();

  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByRole('button', { name: /^Ausgabe erfassen/ }).click();
  await page.getByLabel('Wofür?').fill(`Bar-Snack ${info.project.name}`);
  await page.getByLabel('Betrag').fill('12');
  await page.getByLabel('Währung').selectOption('EUR');
  const cashToggle = page.getByRole('switch', { name: /Bar bezahlt/ }).or(page.getByRole('checkbox', { name: /Bar bezahlt/ }));
  if (!(await cashToggle.isChecked())) await cashToggle.click({ force: true });
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(card.getByText('88,00 €').first()).toBeVisible();
  await card.getByRole('button', { name: /^E2E 88,00 €/ }).click();
  const hist = page.getByRole('dialog', { name: /Bargeld · / });
  await expect(hist.getByText(`Bar-Snack ${info.project.name}`)).toBeVisible();
  await expect(hist.getByText('Gezählt', { exact: true }).first()).toBeVisible();
});

test('Bargeld knapp: hint on home can be dismissed and stays hidden', async ({ page }) => {
  await page.goto('/kasse');
  const card = page.getByRole('region', { name: 'Bargeld' });
  await card.getByRole('button', { name: /Zählen|Abgehoben/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Bargeld-Eintrag' });
  await sheet.getByRole('radio', { name: 'Zählen' }).click();
  await sheet.getByLabel('Währung', { exact: true }).selectOption('THB');
  // 0 ฿ was the real-world case where dismissing did not stick
  await sheet.getByLabel('Gezählter Betrag').fill('0');
  await sheet.getByLabel(/Hinweis, wenn weniger als/).fill('1000');
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet).toBeHidden();
  await page.goto('/');
  const hint = page.getByText(/Dein Bargeld wird knapp/);
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Hinweis ausblenden' }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await page.locator('h1').first().waitFor();
  await expect(page.getByText(/Dein Bargeld wird knapp/)).toHaveCount(0);
});

test('Tagesplan: participants, "Ich" filter hides others, parallel badge, expense prefilled', async ({ page }, info) => {
  const p = info.project.name;
  // own day per project – both runs share one database
  await page.goto(`/plan?tag=${p === 'iphone' ? '2026-11-14' : '2026-11-15'}`);
  // activity only for "Reisende:r 2"
  await page.getByRole('button', { name: 'Aktivität hinzufügen' }).first().click();
  await page.getByLabel('Titel').fill(`Tauchen ${p}`);
  await page.getByRole('textbox', { name: /^Beginn/ }).fill('09:00');
  await page.getByRole('textbox', { name: /^Ende/ }).fill('12:00');
  await page.getByRole('dialog').getByRole('button', { name: 'Reisende:r 2', exact: true }).click();
  await page.getByRole('button', { name: 'Speichern' }).click();
  // parallel activity only for me
  await page.getByRole('button', { name: 'Aktivität hinzufügen' }).first().click();
  await page.getByLabel('Titel').fill(`Markt ${p}`);
  await page.getByRole('textbox', { name: /^Beginn/ }).fill('10:00');
  await page.getByRole('textbox', { name: /^Ende/ }).fill('11:00');
  await page.getByRole('dialog').getByRole('button', { name: 'Nur ich' }).click();
  await page.getByRole('textbox', { name: /^Geschätzte Kosten/ }).fill('20');
  await page.getByRole('button', { name: 'Speichern' }).click();

  const dive = page.getByRole('button', { name: new RegExp(`Tauchen ${p}`) });
  await expect(dive).toBeVisible();
  await expect(dive.getByText('Parallel')).toBeVisible();
  await expect(dive.getByText('Reisende:r 2')).toBeVisible();

  await page.getByRole('radiogroup', { name: 'Wessen Plan?' }).getByRole('radio', { name: 'Ich' }).click();
  await expect(page.getByText(`Tauchen ${p}`)).toHaveCount(0);
  await expect(page.getByText(`Markt ${p}`)).toBeVisible();

  await page.getByRole('button', { name: new RegExp(`Markt ${p}`) }).click();
  await page.getByRole('button', { name: 'Als Ausgabe erfassen' }).click();
  await expect(page.getByLabel('Betrag')).toHaveValue(/20/);
  await page.getByRole('radiogroup', { name: 'Wessen Plan?' }).getByRole('radio', { name: 'Alle' }).evaluate(() => localStorage.setItem('travio.planWho', 'all'));
});

test('Endabrechnung: PDF button creates a real PDF file', async ({ page }) => {
  await page.goto('/abrechnung');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF' }).click()]);
  expect(download.suggestedFilename()).toMatch(/Endabrechnung\.pdf$/);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(path!);
  expect(bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
  expect(bytes.toString('latin1')).toContain('(Endabrechnung)');
  if (process.env.PDF_OUT) (await import('node:fs')).writeFileSync(process.env.PDF_OUT, bytes);
});

test('after the trip: home shows what is open, recap preview and "Nächste Reise planen"', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00Z'));
  await page.reload();
  // A later trip (from the other project run) opens first – that is intended; pick Thailand.
  await page.goto('/reisen');
  await page.getByRole('button', { name: /Thailand 2026/ }).first().click();
  await expect(page.getByText('Vor 2 Tagen zurück')).toBeVisible();
  await expect(page.getByText(/21 Tage · \d+ Stationen/)).toBeVisible();
  await expect(page.getByText('Eure Reise', { exact: true })).toBeVisible();
  await expect(page.getByText('Währungsrechner', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Die Reise endet bald', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: /Nächste Reise planen/ }).click();
  await page.getByRole('button', { name: /Ich weiß schon wohin und wann/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Nächste Reise planen' });
  // Wohin? – search, pick → Wann? – two taps in the calendar → Wer?
  await sheet.getByLabel('Land suchen').fill('japan');
  await sheet.getByRole('button', { name: /Japan/ }).first().click();
  await expect(sheet.getByRole('heading', { name: 'Wann?' })).toBeVisible();
  for (let i = 0; i < 5; i++) await sheet.getByRole('button', { name: 'Nächster Monat' }).click();
  await sheet.getByRole('button', { name: /^1\. / }).first().click();
  await sheet.getByRole('button', { name: /^14\. / }).first().click();
  await expect(sheet.getByText(/14 Tage/).first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Weiter' }).click();
  await expect(sheet.getByText(/Abgerechnet wird in Euro · vor Ort zahlt ihr in Japanische/)).toBeVisible();
  await sheet.getByLabel('Name der Reise').fill(`Japan ${info.project.name}`);
  await sheet.getByRole('button', { name: 'Reise anlegen' }).click();
  await expect(page).toHaveURL(/\/reise/);
  await expect(page.getByText(`Japan ${info.project.name}`).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Erste Station hinzufügen' })).toBeVisible();
});

test('plan together: chooser, plan with ideas and dates, then turn it into a trip', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00Z'));
  await page.reload();
  await page.goto('/reisen');
  await page.getByRole('button', { name: /Thailand 2026/ }).first().click();
  await page.getByRole('button', { name: /Nächste Reise planen/ }).click();
  await page.getByRole('button', { name: /Erst gemeinsam planen/ }).click();
  const create = page.getByRole('dialog', { name: 'Gemeinsam planen' });
  const planName = `Sommer ${info.project.name}`;
  await create.getByLabel('Wie nennt ihr den Plan?').fill(planName);
  await create.getByRole('button', { name: 'Plan anlegen' }).click();
  await expect(page).toHaveURL(/naechste-reise/);
  await expect(page.getByRole('heading', { name: planName })).toBeVisible();
  await expect(page.getByText('Mit dabei')).toBeVisible();

  const idea = `Lissabon ${info.project.name}`;
  await page.getByLabel('Idee hinzufügen').first().fill(idea);
  await page.getByRole('button', { name: 'Idee hinzufügen' }).click();
  const row = page.locator('div.flex.items-center.gap-3.p-4', { hasText: idea });
  await expect(row.getByText(/1 Stimme/)).toBeVisible();
  await row.getByRole('button', { name: 'Stimme zurücknehmen' }).click();
  await expect(row.getByText(/0 Stimmen/)).toBeVisible();
  await row.getByRole('button', { name: 'Dafür stimmen' }).click();
  await page.getByRole('button', { name: 'Zeitraum hinzufügen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Wann hast du Zeit?' });
  await sheet.getByRole('button', { name: 'Nächster Monat' }).click();
  await sheet.getByRole('button', { name: /^3\. / }).first().click();
  await sheet.getByRole('button', { name: /^12\. / }).first().click();
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/1 von 1 haben eingetragen/)).toBeVisible();

  // the plan shows under Reisen, not as a trip
  await page.goto('/reisen');
  await expect(page.getByRole('link', { name: new RegExp(planName) })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(planName) }).click();

  // one person with a period: the preview names that period instead of "no common period"
  const preview = page.getByText(/\(dein freier Zeitraum\)/);
  await expect(preview).toBeVisible();
  const [from, to] = ((await preview.innerText()).match(/\d{2}\.\d{2}\.\d{4}/g) ?? []) as string[];
  await page.getByRole('button', { name: 'Als Reise anlegen' }).last().click();
  const wiz = page.getByRole('dialog', { name: 'Als Reise anlegen' });
  // the wizard takes over exactly the previewed period and starts at "Wer kommt mit?"
  await expect(wiz.getByText(`${from} – ${to} · 10 Tage`)).toBeVisible();
  await expect(wiz.getByRole('heading', { name: 'Wer kommt mit?' })).toBeVisible();
  await wiz.getByLabel('Name der Reise').fill(`Lissabon-Reise ${info.project.name}`);
  await wiz.getByRole('button', { name: 'Reise anlegen' }).click();
  await expect(page).toHaveURL(/\/reise/);
  await page.goto('/reisen');
  await expect(page.getByRole('link', { name: new RegExp(planName) })).toHaveCount(0);
  await expect(page.getByRole('button', { name: new RegExp(`Lissabon-Reise ${info.project.name}`) })).toBeVisible();
});

test('no current trip: header with stats, plan/vote, inspiration, travel world, past trips; nav Start · Reisen · + · Kasse · Mehr', async ({ page }) => {
  const h = { 'x-travio-csrf': '1' };
  const trips = (await (await page.request.get('/api/v1/trips')).json()).trips as { id: string; name: string }[];
  for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: true }, headers: h });
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toBeVisible();
    await expect(page.getByText(/^Guten (Morgen|Tag|Abend)/)).toBeVisible();
    for (const label of ['Reisetage', 'Stationen', 'Kilometer']) await expect(page.getByRole('term').filter({ hasText: label })).toHaveCount(1);
    // the old memory quote and the old ideas card are gone
    await expect(page.getByText('Ideen für die nächste Reise')).toHaveCount(0);
    // inspiration: Thailand was visited → marked and at the end; tap Spanien → wizard with Spanien
    await expect(page.getByRole('button', { name: /^Spanien – / })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Thailand – / }).getByText('Schon bereist')).toHaveCount(1);
    await page.getByRole('button', { name: /^Spanien – / }).click();
    await expect(page.getByRole('heading', { name: 'Wann?' })).toBeVisible();
    await page.getByRole('button', { name: 'Zurück' }).click();
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    // travel world: Thailand highlighted, tap opens its trips
    await expect(page.getByRole('img', { name: 'Deine Reisewelt' })).toBeVisible();
    await page.getByRole('button', { name: /Entdecke deine bisherigen Reiseziele/ }).click();
    await expect(page.getByRole('dialog', { name: 'Deine Reisewelt' }).getByRole('button', { name: /Thailand 2026/ })).toBeVisible();
    await page.getByRole('dialog', { name: 'Deine Reisewelt' }).getByRole('button', { name: 'Schließen' }).click();
    // primary + secondary action
    await page.getByRole('button', { name: /^Neue Reise planen/ }).click();
    await expect(page.getByRole('heading', { name: 'Wohin geht die Reise?' })).toBeVisible();
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    await page.getByRole('button', { name: /^Gemeinsam eine Reise abstimmen/ }).click();
    await expect(page.getByRole('dialog', { name: 'Gemeinsam planen' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Gemeinsam planen' }).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.getByRole('heading', { name: 'Vergangene Reisen' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
    await expect(nav.getByRole('link', { name: 'Reisen' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Plan' })).toHaveCount(0);
    await nav.getByRole('button', { name: 'Neue Reise' }).click();
    await page.getByRole('button', { name: /Ich weiß schon wohin und wann/ }).click();
    await expect(page.getByRole('heading', { name: 'Wohin geht die Reise?' })).toBeVisible();
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    // personal wallet across all trips
    await nav.getByRole('link', { name: 'Kasse' }).click();
    await expect(page.getByRole('heading', { name: 'Meine Kasse' })).toBeVisible();
    await expect(page.getByText('Deine Reisekosten gesamt')).toBeVisible();
    await expect(page.getByRole('button', { name: /Thailand 2026/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Meine Ausgaben als PDF' })).toBeVisible();
    await nav.getByRole('link', { name: 'Start' }).click();
    await page.getByRole('button', { name: 'Thailand 2026 öffnen' }).click();
    await expect(page).toHaveURL(/rueckblick/);
  } finally {
    for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: false }, headers: h });
  }
});

test('Mehr without an open trip: no trip rows, no duplicates; trip pages show a clear hint', async ({ page }) => {
  const h = { 'x-travio-csrf': '1' };
  const trips = (await (await page.request.get('/api/v1/trips')).json()).trips as { id: string }[];
  for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: true }, headers: h });
  try {
    await page.reload();
    await page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' }).waitFor();
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Mehr' }).click();
    await expect(page.getByRole('link', { name: /Einstellungen/ })).toBeVisible();
    for (const n of ['Meine Reisen', 'Buchungen', 'Packliste', 'Reiseroute', 'To-dos']) await expect(page.getByRole('link', { name: new RegExp(`^${n}`) })).toHaveCount(0);
    await page.goto('/buchungen');
    await expect(page.getByText('Keine Reise geöffnet')).toBeVisible();
    await page.getByRole('link', { name: 'Zur Startseite' }).click();
    await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toBeVisible();
  } finally {
    for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: false }, headers: h });
  }
});

test('archived trip opened from the archive: a bar leads back out', async ({ page }) => {
  const h = { 'x-travio-csrf': '1' };
  const trips = (await (await page.request.get('/api/v1/trips')).json()).trips as { id: string }[];
  for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: true }, headers: h });
  try {
    await page.reload();
    await page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' }).waitFor();
    await page.getByRole('button', { name: 'Thailand 2026 öffnen' }).click();
    const bar = page.getByText('Archivierte Reise', { exact: true });
    await expect(bar).toBeVisible();
    await page.getByRole('button', { name: 'Schließen' }).click();
    await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toBeVisible();
    await expect(bar).toHaveCount(0);
  } finally {
    for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: false }, headers: h });
  }
});

test('Meine Reisen: "Übersicht" closes the trip and stays after a restart', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T10:00:00Z'));
  await page.reload();
  await page.goto('/reisen');
  await page.getByRole('button', { name: /Thailand 2026/ }).first().click();
  await page.goto('/reisen');
  await page.getByRole('button', { name: /^Übersicht/ }).click();
  await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await nav.getByRole('link', { name: 'Reisen' }).click();
  await expect(page.getByRole('button', { name: /^Übersicht/ }).getByText('Aktuell')).toBeVisible();
  // picking a trip ends the overview
  await page.getByRole('button', { name: /Thailand 2026/ }).first().click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' })).toHaveCount(0);
});

test('Freunde einladen: personal link, friend creates an account, status and revoke', async ({ page, browser }, info) => {
  await page.goto('/mehr');
  await page.getByRole('link', { name: /^Freunde einladen/ }).click();
  await expect(page.getByRole('heading', { name: 'Freunde einladen' })).toBeVisible();
  const name = `Max ${info.project.name}`;
  await page.getByLabel('Für wen?').fill(name);
  await page.evaluate(() => {
    // headless: no share sheet – remember the text instead
    (navigator as unknown as { share: (d: { url: string }) => Promise<void> }).share = async (d) => void ((window as unknown as { __shared: string }).__shared = d.url);
  });
  await page.getByRole('button', { name: 'Link erstellen & teilen' }).click();
  await expect(page.getByText(/^Offen bis/).first()).toBeVisible();
  const url = await page.evaluate(() => (window as unknown as { __shared: string }).__shared);
  expect(url).toMatch(/\/einladung\/[A-Za-z0-9_-]+$/);

  // the friend, in a fresh browser without a session
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(url);
  await expect(friend.getByText(/lädt dich zu TRAVIO ein/)).toBeVisible();
  await friend.getByLabel('Anzeigename').fill(name);
  await friend.getByLabel('E-Mail').fill(`max-${info.project.name}-${Date.now()}@example.com`);
  await friend.getByLabel('Passwort').fill('sehr-geheim-123');
  await friend.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(friend).toHaveURL(/\/$/);
  await ctx.close();

  await page.reload();
  await expect(page.getByText(`Angenommen von ${name}`)).toBeVisible();
  // a second open link can be revoked
  await page.getByRole('button', { name: 'Link erstellen & teilen' }).click();
  await page.getByRole('button', { name: 'Zurückziehen' }).first().click();
  await expect(page.getByText('Zurückgezogen').first()).toBeVisible();
});

test('header: Frag TRAVIO floats above the tab bar and hides while scrolling down; back arrow on sub pages', async ({ page }) => {
  await page.goto('/notfall');
  await expect(page.getByRole('heading', { name: 'Notfall', exact: true, level: 1 })).toBeVisible();
  // one floating assistant button, bottom right above the tab bar
  const ask = page.getByRole('button', { name: 'Frag TRAVIO' });
  await expect(ask).toHaveCount(1);
  const askBox = (await ask.boundingBox())!;
  const navBox = (await page.getByRole('navigation', { name: 'Hauptnavigation' }).boundingBox())!;
  expect(askBox.y + askBox.height).toBeLessThanOrEqual(navBox.y);
  expect(askBox.x).toBeGreaterThan(navBox.width / 2);
  // scrolling down hides it, scrolling up brings it back
  await page.mouse.wheel(0, 300);
  await expect(page.getByRole('button', { name: 'Frag TRAVIO' })).toHaveCount(0);
  await page.mouse.wheel(0, -200);
  await expect(ask).toBeVisible();
  // call buttons: number and icon measured against the button's own fill (≥ 4.5:1)
  const lum = (c: string) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  for (const theme of ['light', 'dark']) {
    await page.evaluate((th) => document.documentElement.setAttribute('data-theme', th), theme);
    const colors = await page.locator('a[href^="tel:"] [data-call-button]').evaluateAll((els) =>
      els.map((el) => ({ fg: getComputedStyle(el).color, icon: getComputedStyle(el.querySelector('svg')!).color, bg: getComputedStyle(el).backgroundColor })),
    );
    expect(colors.length).toBeGreaterThan(3);
    for (const c of colors) {
      expect(ratio(c.fg, c.bg), `${theme} text`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.icon, c.bg), `${theme} icon`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.getByRole('button', { name: 'Zurück' }).first().click();
  await expect(page).toHaveURL(/\/mehr$/);
  // tab roots have no back arrow
  await expect(page.getByRole('main').getByRole('button', { name: 'Zurück' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Frag TRAVIO' }).click();
  await expect(page.getByRole('dialog', { name: /Frag TRAVIO/ })).toBeVisible();
});

test('Mehr with a trip: three groups, no duplicates; "Reiseende" only in the last days', async ({ page }) => {
  const openThailand = async () => {
    await page.goto('/reisen');
    await page.getByRole('button', { name: /Thailand 2026/ }).first().click();
    await page.goto('/mehr');
  };
  await openThailand();
  await expect(page.getByRole('link', { name: /^Meine Reisen/ })).toHaveCount(0);
  for (const g of ['Planen', 'Unterwegs', 'Pflege']) await expect(page.getByRole('heading', { name: g })).toBeVisible();
  // already on the home screen / in the plan – not again here
  for (const n of ['Suche', 'Ideen']) await expect(page.getByRole('link', { name: new RegExp(`^${n}`) })).toHaveCount(0);
  await expect(page.getByText('In Vorbereitung')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Reiseende/ })).toHaveCount(0); // 12.11.: two weeks to go
  await page.clock.setFixedTime(new Date('2026-11-24T10:00:00+07:00'));
  await openThailand();
  await page.getByRole('button', { name: /^Reiseende/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Reiseende' });
  await expect(sheet.getByRole('link', { name: /^Rückblick/ })).toBeVisible();
  await sheet.getByRole('link', { name: /^Endabrechnung/ }).click();
  await expect(page).toHaveURL(/abrechnung/);
});

test('Reisen without a current trip: one "+", honest text, date status, bring back from archive', async ({ page }) => {
  const h = { 'x-travio-csrf': '1' };
  const trips = (await (await page.request.get('/api/v1/trips')).json()).trips as { id: string }[];
  for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: true }, headers: h });
  try {
    await page.reload();
    await page.getByRole('heading', { name: 'Bereit für dein nächstes Abenteuer?' }).waitFor();
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Reisen' }).click();
    await expect(page.getByText(/Gerade keine aktuelle Reise/)).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Neue Reise' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Thailand 2026 aus dem Archiv zurückholen' }).click();
    await expect(page.getByText('Reise ist wieder aktiv')).toBeVisible();
    await expect(page.getByText(/Gerade keine aktuelle Reise/)).toHaveCount(0);
  } finally {
    for (const x of trips) await page.request.post(`/api/v1/trips/${x.id}/archive`, { data: { archived: false }, headers: h });
  }
});

test('map without base map: stops stay visible and a notice explains it; report labels open transfers as a suggestion', async ({ page }) => {
  await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
  await page.goto('/route');
  await expect(page.getByRole('status').filter({ hasText: 'Kartenhintergrund nicht geladen' })).toBeVisible({ timeout: 12_000 });
  expect(await page.locator('.travio-pin').count()).toBeGreaterThan(3);
  await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
  // the notice sits below the map: it covers no stop
  const covered = await page.evaluate(() => {
    const n = document.querySelector('[role=status]')!.getBoundingClientRect();
    return [...document.querySelectorAll('.travio-pin')].filter((p) => {
      const b = p.getBoundingClientRect();
      return !(b.right <= n.left || b.left >= n.right || b.bottom <= n.top || b.top >= n.bottom);
    }).length;
  });
  expect(covered).toBe(0);
  await page.goto('/abrechnung');
  await expect(page.getByRole('heading', { level: 1, name: 'Endabrechnung' })).toBeVisible();
  await expect(page.getByText('Letzte Überweisungen')).toHaveCount(0);
});
