import { describe, expect, it } from 'vitest';
import { renderIcs, zonedToUtc } from '../../shared/ics';

describe('ics', () => {
  it('converts local times with DST', () => {
    expect(zonedToUtc('2026-11-12', '10:40', 'Asia/Bangkok').toISOString()).toBe('2026-11-12T03:40:00.000Z');
    expect(zonedToUtc('2026-07-01', '08:00', 'Europe/Berlin').toISOString()).toBe('2026-07-01T06:00:00.000Z');
    expect(zonedToUtc('2026-12-01', '08:00', 'Europe/Berlin').toISOString()).toBe('2026-12-01T07:00:00.000Z');
  });
  it('renders escaped, folded events', () => {
    const ics = renderIcs(
      'TRAVIO',
      [
        { uid: 'a@travio', summary: 'Flug Bangkok, Phuket; ok', timed: { start: new Date('2026-11-12T03:40:00Z'), end: new Date('2026-11-12T05:00:00Z') }, description: 'x'.repeat(100) },
        { uid: 'b@travio', summary: 'Reise', allDay: { start: '2026-11-06', end: '2026-11-27' } },
      ],
      new Date('2026-11-01T00:00:00Z'),
    );
    expect(ics).toContain('SUMMARY:Flug Bangkok\\, Phuket\\; ok');
    expect(ics).toContain('DTSTART:20261112T034000Z');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261106');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
});
