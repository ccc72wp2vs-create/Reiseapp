import { describe, expect, it } from 'vitest';
import { commonRanges, normalize } from '../../shared/availability';

describe('availability', () => {
  it('merges adjacent ranges', () => {
    expect(normalize([{ from: '2027-03-05', to: '2027-03-10' }, { from: '2027-03-01', to: '2027-03-04' }])).toEqual([{ from: '2027-03-01', to: '2027-03-10' }]);
  });
  it('finds periods where everyone has time', () => {
    const res = commonRanges(
      [
        [{ from: '2027-03-01', to: '2027-03-20' }, { from: '2027-05-01', to: '2027-05-31' }],
        [{ from: '2027-03-10', to: '2027-04-10' }, { from: '2027-05-10', to: '2027-05-12' }],
        [{ from: '2027-01-01', to: '2027-12-31' }],
      ],
      3,
    );
    expect(res).toEqual([
      { from: '2027-03-10', to: '2027-03-20', days: 11 },
      { from: '2027-05-10', to: '2027-05-12', days: 3 },
    ]);
  });
  it('two people: overlapping periods give the shared part, separate periods give nothing', () => {
    const a = [{ from: '2027-07-01', to: '2027-07-21' }];
    expect(commonRanges([a, [{ from: '2027-07-10', to: '2027-07-31' }]], 5, '2027-01-01')).toEqual([{ from: '2027-07-10', to: '2027-07-21', days: 12 }]);
    expect(commonRanges([a, [{ from: '2027-08-01', to: '2027-08-20' }]], 5, '2027-01-01')).toEqual([]);
  });
  it('one person: their own free period (used for plans nobody else is in)', () => {
    expect(commonRanges([[{ from: '2027-07-01', to: '2027-07-21' }]], 5, '2026-12-02')).toEqual([{ from: '2027-07-01', to: '2027-07-21', days: 21 }]);
  });
  it('ignores the past and short overlaps', () => {
    expect(commonRanges([[{ from: '2027-01-01', to: '2027-01-10' }]], 5, '2027-01-08')).toEqual([]);
    expect(commonRanges([], 1)).toEqual([]);
  });
});

import { departureChecklist } from '../../shared/checklist';
describe('departure checklist', () => {
  it('depends on the country and never lies in the past', () => {
    const th = departureChecklist('TH', '2027-03-01', '2027-02-10');
    expect(th.map((x) => x.title)).toContain('Impfungen klären');
    expect(th.map((x) => x.title)).toContain('Einreise & Visum prüfen');
    expect(th.every((x) => x.dueDate >= '2027-02-10')).toBe(true);
    expect(th[0].dueDate <= th[th.length - 1].dueDate).toBe(true);
    const it_ = departureChecklist('IT', '2027-03-01', '2026-12-01').map((x) => x.title);
    expect(it_).not.toContain('Einreise & Visum prüfen');
    expect(it_).not.toContain('Impfungen klären');
  });
});
