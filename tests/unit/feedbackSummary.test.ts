import { describe, expect, it } from 'vitest';
import { summarizeFeedback } from '../../shared/feedbackSummary';
import type { TripFeedbackDto, TripSnapshot } from '../../shared/types';

const snap = {
  destinations: [
    { id: 'k', name: 'Krabi', arrivalDate: '2026-11-18', departureDate: '2026-11-21', sortOrder: 0 },
    { id: 'c', name: 'Chiang Mai', arrivalDate: '2026-11-21', departureDate: '2026-11-25', sortOrder: 1 },
  ],
  travelers: [{ id: 'john' }, { id: 'tim' }],
} as unknown as TripSnapshot;
const fb = (o: Partial<TripFeedbackDto>): TripFeedbackDto => ({ userId: 'u', authorName: 'X', rating: null, comment: null, stops: {}, highlights: {}, awards: {}, answeredApp: false, updatedAt: '', ...o });

describe('feedback summary', () => {
  it('averages, ranks stops, finds award winners', () => {
    const s = summarizeFeedback(snap, [
      fb({ rating: 5, comment: 'Top', stops: { k: { stars: 4, stay: 'longer' }, c: { stars: 5, stay: 'right' } }, awards: { haggler: 'john' }, highlights: { food: 'Khao Soi' } }),
      fb({ rating: 4, stops: { k: { stars: 3, stay: 'longer' } }, awards: { haggler: 'john', late: 'tim' } }),
      fb({ awards: { haggler: 'tim', planner: 'gone' } }),
    ]);
    expect(s.avgRating).toBe(4.5);
    expect(s.stops.map((x) => [x.name, x.avg])).toEqual([
      ['Chiang Mai', 5],
      ['Krabi', 3.5],
    ]);
    expect(s.stops[1].stay.longer).toBe(2);
    expect(s.awards).toEqual([
      { key: 'haggler', winners: ['john'], votes: 2 },
      { key: 'late', winners: ['tim'], votes: 1 },
    ]);
    expect(s.comments).toHaveLength(1);
    expect(s.highlights.food).toEqual(['Khao Soi']);
  });
});
