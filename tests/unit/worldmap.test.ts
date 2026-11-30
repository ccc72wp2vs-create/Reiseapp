import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { focusBox, toMap, type WorldCountry, type WorldMeta } from '../../shared/worldmap';

const world = JSON.parse(readFileSync('public/world-110m.json', 'utf8')) as { meta: WorldMeta; countries: WorldCountry[] };

describe('world map', () => {
  it('projects like the generator (Bangkok inside Thailand’s box, map edges)', () => {
    const [x, y] = toMap(world.meta, 100.5, 13.75);
    const th = world.countries.find((c) => c.iso === 'TH')!;
    const nums = th.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(x).toBeGreaterThan(Math.min(...xs));
    expect(x).toBeLessThan(Math.max(...xs));
    expect(y).toBeGreaterThan(Math.min(...ys));
    expect(y).toBeLessThan(Math.max(...ys));
    expect(toMap(world.meta, -180, 0)[0]).toBeCloseTo(0, 1);
    expect(toMap(world.meta, 180, 0)[0]).toBeCloseTo(world.meta.width, 1);
  });
  it('has ISO codes for the common destinations', () => {
    for (const iso of ['DE', 'TH', 'ES', 'IT', 'GR', 'PT', 'JP', 'US', 'AU']) expect(world.countries.some((c) => c.iso === iso)).toBe(true);
  });
  it('focus box stays inside the map', () => {
    const b = focusBox(world.meta, [toMap(world.meta, 100, 13), toMap(world.meta, 8, 50)]);
    expect(b[0]).toBeGreaterThanOrEqual(0);
    expect(b[0] + b[2]).toBeLessThanOrEqual(world.meta.width + 0.001);
  });
});
