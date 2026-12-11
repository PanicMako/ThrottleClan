import { describe, expect, it } from 'vitest';
import { rankHits } from '../src/lib/geocode';
import type { PlaceHit } from '../src/lib/geocode';

const hit = (name: string, detail: string, point: [number, number], category: string): PlaceHit => ({ id: name + detail, name, detail, point, category, kind: category.split(':')[1] });
const VIZAG: [number, number] = [17.69, 83.22];

describe('rankHits', () => {
  it('picks the Goa near you, not the town abroad with the same name', () => {
    const hits = [
      hit('Goa', 'Philippines', [13.697, 123.489], 'place:town'),
      hit('Goa', 'India', [15.3, 74.086], 'place:state'),
      hit('Goa', 'Burkina Faso', [12.6, -2.9], 'place:village'),
    ];
    const ranked = rankHits(hits, 'Goa', VIZAG);
    expect(ranked[0].detail).toBe('India');
    expect(ranked.at(-1)?.detail).toBe('Burkina Faso');
  });
  it('still finds a big city far away by name', () => {
    const ranked = rankHits([hit('Mumbai Cafe', 'Visakhapatnam', [17.7, 83.3], 'amenity:cafe'), hit('Mumbai', 'Maharashtra, India', [19.07, 72.88], 'place:city')], 'Mumbai', VIZAG);
    expect(ranked[0].name).toBe('Mumbai');
  });
});
