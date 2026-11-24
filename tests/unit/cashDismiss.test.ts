import { describe, expect, it } from 'vitest';
import { isDismissed } from '../../shared/cash';

describe('low cash hint dismissal', () => {
  it('stays hidden for the day, also at 0 ฿; returns when cash halves or next day', () => {
    expect(isDismissed({ date: '2026-11-24', balance: 0 }, 0, '2026-11-24')).toBe(true);
    expect(isDismissed({ date: '2026-11-24', balance: 0 }, -5000, '2026-11-24')).toBe(true);
    expect(isDismissed({ date: '2026-11-24', balance: 80000 }, 70000, '2026-11-24')).toBe(true);
    expect(isDismissed({ date: '2026-11-24', balance: 80000 }, 40000, '2026-11-24')).toBe(false);
    expect(isDismissed({ date: '2026-11-23', balance: 0 }, 0, '2026-11-24')).toBe(false);
    expect(isDismissed(undefined, 0, '2026-11-24')).toBe(false);
  });
});
