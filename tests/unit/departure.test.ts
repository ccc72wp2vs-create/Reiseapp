import { describe, expect, it } from 'vitest';
import { departurePlan } from '../../shared/travelday';

describe('departurePlan', () => {
  it('flight: 2 h before, leave with travel time and reserve', () => {
    expect(departurePlan({ type: 'flight', startTime: '10:40' }, false, 50 * 60)).toEqual({ bufferMin: 120, beThereBy: '08:40', leaveBy: '07:35', travelMin: 50 });
    expect(departurePlan({ type: 'flight', startTime: '01:30' }, true, null)).toEqual({ bufferMin: 180, beThereBy: '22:30', leaveBy: null, travelMin: null });
  });
  it('ferry 30 min, none without time or for car', () => {
    expect(departurePlan({ type: 'ferry', startTime: '09:00' }, false, 600)?.beThereBy).toBe('08:30');
    expect(departurePlan({ type: 'flight', startTime: null }, false, 600)).toBeNull();
    expect(departurePlan({ type: 'car', startTime: '09:00' }, false, 600)).toBeNull();
  });
});
