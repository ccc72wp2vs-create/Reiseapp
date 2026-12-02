import { describe, expect, it } from 'vitest';
import { findDuplicateSettlement, findReverseSettlement } from '../../shared/settlementGuard';

const s = (from: string, to: string, amountMinor: number, date: string, depositId: string | null = null) => ({ fromTravelerId: from, toTravelerId: to, amountMinor, currency: 'EUR', date, depositId });

describe('settlement guard', () => {
  const john = 'john';
  const lilli = 'lilli';
  const recorded = [s(john, lilli, 85097, '2026-11-28')];

  it('catches the same transfer recorded a second time', () => {
    expect(findDuplicateSettlement(recorded, s(john, lilli, 85097, '2026-11-28'))).toBe(recorded[0]);
    expect(findDuplicateSettlement(recorded, s(john, lilli, 85097, '2026-11-30'))).toBe(recorded[0]);
  });

  it('catches the reverse transfer that would "repair" a double entry', () => {
    expect(findReverseSettlement(recorded, s(lilli, john, 85097, '2026-11-28'))).toBe(recorded[0]);
    expect(findDuplicateSettlement(recorded, s(lilli, john, 85097, '2026-11-28'))).toBeUndefined();
  });

  it('leaves real, different transfers alone', () => {
    expect(findDuplicateSettlement(recorded, s(john, lilli, 85098, '2026-11-28'))).toBeUndefined();
    expect(findDuplicateSettlement(recorded, s(john, lilli, 85097, '2026-12-05'))).toBeUndefined();
    expect(findDuplicateSettlement(recorded, s('annika', lilli, 85097, '2026-11-28'))).toBeUndefined();
    expect(findDuplicateSettlement(recorded, { ...s(john, lilli, 85097, '2026-11-28'), currency: 'THB' })).toBeUndefined();
  });

  it('ignores automatic deposit returns', () => {
    expect(findDuplicateSettlement([s(john, lilli, 85097, '2026-11-28', 'dep1')], s(john, lilli, 85097, '2026-11-28'))).toBeUndefined();
  });
});
