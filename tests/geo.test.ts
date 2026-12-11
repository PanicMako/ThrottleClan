import { describe, it, expect } from 'vitest';
import { haversine, bearing, destination, curvature, resample, projectOnPolyline, cumulative, pointAlong, simplify, type LatLng } from '../src/lib/geo';

const line = (n: number, step = 0.001): LatLng[] => Array.from({ length: n }, (_, i) => [47, 8 + i * step]);
const zigzag = (n: number): LatLng[] => {
  // A sinuous road: sine wave with ~200 m wavelength
  return Array.from({ length: n }, (_, i) => [47 + 0.0006 * Math.sin(i / 3), 8 + i * 0.0004]);
};

describe('geo', () => {
  it('haversine ~ known distance', () => {
    // Zürich HB → Bern station ≈ 95 km
    expect(haversine([47.3779, 8.5403], [46.949, 7.4391]) / 1000).toBeCloseTo(95.5, 0);
  });
  it('bearing/destination round-trip', () => {
    const a: LatLng = [47, 8];
    const b = destination(a, 73, 5000);
    expect(haversine(a, b)).toBeCloseTo(5000, 0);
    expect(bearing(a, b)).toBeCloseTo(73, 0);
  });
  it('resample spacing', () => {
    const r = resample(line(50), 25);
    for (let i = 1; i < r.length - 1; i++) expect(haversine(r[i - 1], r[i])).toBeCloseTo(25, 0);
  });
  it('straight road has ~zero curvature, twisty road scores high', () => {
    const s = curvature(line(100));
    const z = curvature(zigzag(300));
    expect(s.degPerKm).toBeLessThan(5);
    expect(s.score).toBeLessThan(5);
    expect(z.degPerKm).toBeGreaterThan(150);
    expect(z.bends).toBeGreaterThan(10);
    expect(z.score).toBeGreaterThan(s.score + 40);
  });
  it('a single junction turn is not counted as twisty', () => {
    const L: LatLng[] = [...line(30), ...Array.from({ length: 30 }, (_, i) => [47 + (i + 1) * 0.001, 8 + 29 * 0.001] as LatLng)];
    expect(curvature(L).degPerKm).toBeLessThan(20);
  });
  it('projection onto polyline', () => {
    const pts = line(10);
    const cum = cumulative(pts);
    const p = projectOnPolyline([47.0003, 8.0045], pts, cum);
    expect(p.distance).toBeCloseTo(33.4, 0);
    expect(p.along).toBeCloseTo(cum[4] + (cum[5] - cum[4]) * 0.5, 0);
  });
  it('pointAlong interpolates', () => {
    const pts = line(10);
    const cum = cumulative(pts);
    const r = pointAlong(pts, cum, cum[9] / 2);
    expect(r.point[1]).toBeCloseTo(8.0045, 4);
    expect(r.heading).toBeCloseTo(90, 0);
  });
  it('simplify keeps endpoints and drops collinear points', () => {
    const s = simplify(line(100), 5);
    expect(s.length).toBe(2);
    expect(simplify(zigzag(100), 5).length).toBeGreaterThan(10);
  });
});
