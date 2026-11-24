import { describe, expect, it } from 'vitest';
import { activityIncludes, activityVisibleFor, overlappingActivities, parallelActivities } from '../../shared/trip';
import type { ActivityDto } from '../../shared/types';

const a = (id: string, start: string, end: string, travelerIds: string[] | null) =>
  ({ id, date: '2026-11-24', startTime: start, endTime: end, bookingStatus: 'planned', travelerIds }) as unknown as ActivityDto;

describe('activity participants', () => {
  it('same time, different people = parallel, not a conflict', () => {
    const list = [a('dive', '09:00', '12:00', ['tim']), a('market', '10:00', '11:00', ['john', 'lilli']), a('all', '11:30', '13:00', null)];
    expect([...overlappingActivities(list)].sort()).toEqual(['all', 'dive']);
    expect([...parallelActivities(list)].sort()).toEqual(['dive', 'market']);
    expect(overlappingActivities([list[0], list[1]]).size).toBe(0);
    expect(overlappingActivities([list[0], a('massage', '10:00', '11:00', ['tim', 'annika'])]).size).toBe(2);
  });
  it('visibility for me / us', () => {
    expect(activityIncludes(a('x', '', '', null), 'john')).toBe(true);
    expect(activityIncludes(a('x', '', '', ['tim']), 'john')).toBe(false);
    expect(activityVisibleFor(a('x', '', '', ['lilli']), ['john', 'lilli'])).toBe(true);
    expect(activityVisibleFor(a('x', '', '', ['tim']), ['john', 'lilli'])).toBe(false);
    expect(activityVisibleFor(a('x', '', '', ['tim']), null)).toBe(true);
  });
});
