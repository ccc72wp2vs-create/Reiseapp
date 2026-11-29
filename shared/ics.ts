/**
 * Calendar feed (iCalendar, RFC 5545) for Apple Kalender & co.: the trip,
 * bookings and activities of one person. Pure – no prices, no booking codes.
 */
import { TRANSPORT_BOOKING_TYPES } from './constants';
import { activityIncludes, addDaysToDate, destinationOn } from './trip';
import type { BookingDto, TripSnapshot } from './types';

export interface IcsEvent {
  uid: string;
  summary: string;
  /** All-day: start/end dates (end exclusive). Timed: UTC instants. */
  allDay?: { start: string; end: string };
  timed?: { start: Date; end: Date };
  location?: string | null;
  description?: string | null;
  url?: string | null;
}

/** Local wall time in a time zone → UTC instant (handles DST). */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = (at: number) => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(at))
      .reduce<Record<string, number>>((a, p) => (p.type === 'literal' ? a : { ...a, [p.type]: Number(p.value) }), {});
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - at;
  };
  let ts = guess - offset(guess);
  ts = guess - offset(ts);
  return new Date(ts);
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const ymd = (s: string) => s.replace(/-/g, '');

/** Fold lines at 75 octets (UTF-8 safe by code points). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function renderIcs(name: string, events: IcsEvent[], now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TRAVIO//Reisekalender//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${utc(now)}`, `SUMMARY:${esc(e.summary)}`);
    if (e.allDay) lines.push(`DTSTART;VALUE=DATE:${ymd(e.allDay.start)}`, `DTEND;VALUE=DATE:${ymd(e.allDay.end)}`, 'TRANSP:TRANSPARENT');
    else if (e.timed) lines.push(`DTSTART:${utc(e.timed.start)}`, `DTEND:${utc(e.timed.end)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

const HOUR = 3_600_000;

/** Events of one trip for one person (their bookings and activities). */
export function tripEvents(snap: TripSnapshot, userId: string, appUrl: string): IcsEvent[] {
  const me = snap.travelers.find((x) => x.userId === userId)?.id ?? null;
  const tzOn = (date: string, destId?: string | null) =>
    snap.destinations.find((d) => d.id === destId)?.timezone ?? destinationOn(snap.destinations, date).current?.timezone ?? snap.destinations[0]?.timezone ?? snap.trip.homeTimezone;
  const mine = (b: Pick<BookingDto, 'travelerIds'>) => !me || !b.travelerIds.length || b.travelerIds.includes(me);
  const out: IcsEvent[] = [
    { uid: `trip-${snap.trip.id}@travio`, summary: snap.trip.name, allDay: { start: snap.trip.startDate, end: addDaysToDate(snap.trip.endDate, 1) }, url: appUrl },
  ];
  for (const b of snap.bookings) {
    if (b.bookingStatus === 'cancelled' || !b.startDate || !mine(b)) continue;
    const transport = TRANSPORT_BOOKING_TYPES.includes(b.type);
    const where = transport ? [b.fromLocation, b.toLocation].filter(Boolean).join(' → ') : b.location;
    const description = [b.flightNumber ? `Flug ${b.flightNumber}` : null, b.provider, b.bookingStatus === 'booked' ? null : 'Noch nicht bestätigt'].filter(Boolean).join('\n') || null;
    const base = { uid: `booking-${b.id}@travio`, summary: b.title, location: where || null, description, url: `${appUrl}/buchungen?id=${b.id}` };
    if (b.startTime) {
      const start = zonedToUtc(b.startDate, b.startTime, b.startTimezone ?? tzOn(b.startDate, b.fromDestinationId ?? b.destinationId));
      let end = b.endTime ? zonedToUtc(b.endDate ?? b.startDate, b.endTime, b.endTimezone ?? tzOn(b.endDate ?? b.startDate, b.toDestinationId ?? b.destinationId)) : null;
      if (!end || end <= start) end = new Date(start.getTime() + (transport ? 2 : 1) * HOUR);
      // Stays with a check-in time: one event at check-in, not a 10-day block.
      if (!transport && b.endDate && b.endDate > b.startDate) end = new Date(start.getTime() + HOUR);
      out.push({ ...base, summary: !transport && b.endDate && b.endDate > b.startDate ? `Check-in: ${b.title}` : b.title, timed: { start, end } });
    } else {
      out.push({ ...base, allDay: { start: b.startDate, end: addDaysToDate(b.endDate && b.endDate > b.startDate && transport ? b.endDate : b.startDate, 1) } });
    }
  }
  for (const a of snap.activities) {
    if (!activityIncludes(a, me)) continue;
    const base = { uid: `activity-${a.id}@travio`, summary: a.title, location: a.locationName, description: a.description, url: `${appUrl}/plan?tag=${a.date}` };
    if (a.startTime) {
      const tz = tzOn(a.date);
      const start = zonedToUtc(a.date, a.startTime, tz);
      let end = a.endTime ? zonedToUtc(a.date, a.endTime, tz) : new Date(start.getTime() + HOUR);
      if (end <= start) end = new Date(start.getTime() + HOUR);
      out.push({ ...base, timed: { start, end } });
    } else out.push({ ...base, allDay: { start: a.date, end: addDaysToDate(a.date, 1) } });
  }
  return out;
}
