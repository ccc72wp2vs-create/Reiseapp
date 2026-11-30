import { describe, expect, it, vi } from 'vitest';
import type { TripSummaryDto } from '../../shared/types';

const trip = (id: string, startDate: string, endDate: string, extra: Partial<TripSummaryDto> = {}) => ({ id, startDate, endDate, archivedAt: null, isDemo: false, ...extra }) as TripSummaryDto;

describe('trip on app start', () => {
  it('keeps a finished trip unless a later one exists', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
    const { bootTrip } = await import('../../shared/bootTrip');
    const th = trip('th', '2026-11-06', '2026-11-26');
    expect(bootTrip([th], 'th')).toBe('th');
    expect(bootTrip([th, trip('jp', '2027-04-01', '2027-04-15')], 'th')).toBe('jp');
    expect(bootTrip([th, trip('demo', '2027-01-01', '2027-01-05', { isDemo: true })], 'th')).toBe('th');
    expect(bootTrip([trip('th', '2026-11-06', '2026-12-26'), trip('jp', '2027-04-01', '2027-04-15')], 'th')).toBe('th');
    // archived trips are not opened on start any more
    expect(bootTrip([trip('th', '2026-11-06', '2026-11-26', { archivedAt: '2026-11-28T15:00:00Z' })], 'th')).toBeNull();
    expect(bootTrip([trip('th', '2026-11-06', '2026-11-26', { archivedAt: '2026-11-28T15:00:00Z' }), trip('jp', '2027-04-01', '2027-04-15')], 'th')).toBe('jp');
    vi.useRealTimers();
  });
  it('respects a chosen overview unless a trip runs today', async () => {
    const { bootTrip } = await import('../../shared/bootTrip');
    const future = trip('jp', '2027-04-01', '2027-04-15');
    expect(bootTrip([future], 'jp', true)).toBeNull();
    const running = trip('now', '2000-01-01', '2999-12-31');
    expect(bootTrip([future, running], null, true)).toBe('now');
  });
});
