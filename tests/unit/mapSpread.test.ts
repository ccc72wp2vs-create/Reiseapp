import { describe, expect, it } from 'vitest';
import { spreadOffsets } from '../../src/components/MapView';

describe('map pins that would overlap', () => {
  it('leaves separate pins alone', () => {
    expect(spreadOffsets([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toEqual([[0, 0], [0, 0]]);
  });
  it('spreads two pins on the same spot (e.g. two Bangkok airports) apart', () => {
    const o = spreadOffsets([{ x: 50, y: 50 }, { x: 52, y: 51 }, { x: 300, y: 300 }]);
    const p = o.map(([dx, dy], i) => [[50, 52, 300][i] + dx, [50, 51, 300][i] + dy]);
    expect(Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])).toBeGreaterThanOrEqual(34);
    expect(o[2]).toEqual([0, 0]);
  });
});
