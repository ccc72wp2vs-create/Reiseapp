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
  it('a wider cluster (zoomed-out route) ends with no two pins on top of each other', () => {
    const pts = [{ x: 134, y: 123 }, { x: 122, y: 150 }, { x: 142, y: 170 }, { x: 115, y: 168 }, { x: 140, y: 110 }, { x: 128, y: 126 }];
    const o = spreadOffsets(pts);
    const p = pts.map((q, i) => [q.x + o[i][0], q.y + o[i][1]]);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) expect(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])).toBeGreaterThanOrEqual(33);
    expect(o.every(([dx, dy]) => Math.hypot(dx, dy) < 80)).toBe(true);
  });
});
