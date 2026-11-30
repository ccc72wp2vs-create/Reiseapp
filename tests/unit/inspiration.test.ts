import { describe, expect, it } from 'vitest';
import { orderInspirations, type Inspiration } from '../../shared/inspiration';

const mk = (iso: string): Inspiration => ({ iso, tagline: '', image: '', credit: { author: '', license: '', licenseUrl: null, source: '', title: '' } });

describe('inspiration order', () => {
  it('keeps the curated order without data', () => {
    expect(orderInspirations([mk('ES'), mk('IT'), mk('TH')], []).map((x) => x.iso)).toEqual(['ES', 'IT', 'TH']);
  });
  it('moves visited places to the end and marks them', () => {
    const r = orderInspirations([mk('TH'), mk('ES'), mk('IT')], ['TH']);
    expect(r.map((x) => x.iso)).toEqual(['ES', 'IT', 'TH']);
    expect(r[2].beenThere).toBe(true);
    expect(r[0].beenThere).toBe(false);
  });
});
