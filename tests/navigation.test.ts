import { describe, it, expect } from 'vitest';
import { Navigator, speakDistance } from '../src/lib/navigation';
import { instructionFor, overlapRatio, loopWaypoints, scoreCandidate, remainingVias, type Route } from '../src/lib/routing';
import { curvature, cumulative, pointAlong, haversine, type LatLng } from '../src/lib/geo';
import { RideRecorder } from '../src/lib/recorder';

// L-shaped route: 3 km east, then 2 km north.
const east: LatLng[] = Array.from({ length: 31 }, (_, i): LatLng => [47, 8 + (i * 0.04) / 30]);
const north: LatLng[] = Array.from({ length: 21 }, (_, i): LatLng => [47 + (i * 0.018) / 20, 8.04]).slice(1);
const geometry = [...east, ...north];
const cum = cumulative(geometry);
const route: Route = {
  id: 't',
  geometry,
  distanceM: cum[cum.length - 1],
  durationS: 400,
  steps: [
    { location: east[0], maneuver: { type: 'depart' }, name: 'Main St', distanceM: cum[30], durationS: 200, alongM: 0, instruction: 'Head out on Main St' },
    { location: east[30], maneuver: { type: 'turn', modifier: 'left' }, name: 'Pass Rd', distanceM: cum[cum.length - 1] - cum[30], durationS: 200, alongM: cum[30], instruction: 'Turn left onto Pass Rd' },
    { location: north[north.length - 1], maneuver: { type: 'arrive' }, name: '', distanceM: 0, durationS: 0, alongM: cum[cum.length - 1], instruction: 'You have arrived' },
  ],
  waypoints: [east[0], north[north.length - 1]],
  routedVia: [east[0], north[north.length - 1]],
  curvature: curvature(geometry),
  style: 'fastest',
  warnings: [],
};

describe('navigation', () => {
  it('announces upcoming turn once per threshold, then arrival', () => {
    const nav = new Navigator(route);
    const said: string[] = [];
    for (let d = 0; d <= route.distanceM; d += 50) {
      const p = pointAlong(geometry, cum, d).point;
      const { state, say } = nav.update(p, 60, 5);
      said.push(...say.map((s) => s.text));
      if (d < cum[30] - 10) expect(state.next?.maneuver.modifier).toBe('left');
    }
    expect(said.filter((s) => /turn left/i.test(s)).length).toBe(3);
    expect(said[0]).toBe('In 1 kilometre, turn left onto Pass Rd');
    expect(said.filter((s) => s.startsWith('You have arrived')).length).toBe(1);
  });
  it('flags off-route after consecutive far fixes', () => {
    const nav = new Navigator(route);
    const far: LatLng = [46.99, 8.01];
    expect(nav.update(far, 50, 5).state.offRoute).toBe(false);
    nav.update(far, 50, 5);
    expect(nav.update(far, 50, 5).state.offRoute).toBe(true);
    expect(nav.update(east[5], 50, 5).state.offRoute).toBe(false);
  });
  it('speaks distances naturally', () => {
    expect(speakDistance(1500)).toBe('1.5 kilometres');
    expect(speakDistance(380)).toBe('400 metres');
  });
});

describe('routing helpers', () => {
  it('builds readable instructions', () => {
    expect(instructionFor({ type: 'roundabout', exit: 2 }, 'B4', undefined)).toBe('At the roundabout take the 2nd exit onto B4');
    expect(instructionFor({ type: 'turn', modifier: 'sharp right' }, '', 'SS38')).toBe('Turn sharp right onto SS38');
    expect(instructionFor({ type: 'end of road', modifier: 'left' }, 'Furkastrasse')).toBe('At the end of the road turn left onto Furkastrasse');
  });
  it('detects out-and-back spurs', () => {
    expect(overlapRatio(geometry)).toBeLessThan(0.02);
    const spur = [...east, ...east.slice().reverse()];
    expect(overlapRatio(spur)).toBeGreaterThan(0.5);
  });
  it('loop waypoints sit near the requested radius', () => {
    let s = 1;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pts = loopWaypoints([47, 8], 10000, 90, rand, 3);
    expect(pts.length).toBe(3);
    for (const p of pts) expect(haversine(p, [47, 8])).toBeLessThan(25000);
  });
  it('rejects candidates that are too long for the style', () => {
    expect(scoreCandidate({ distanceM: 3000, durationS: 1, geometry }, 1000, 'curvy')).toBe(-Infinity);
    expect(scoreCandidate({ distanceM: 1100, durationS: 1, geometry }, 1000, 'curvy')).toBeGreaterThan(-Infinity);
  });
  it('computes remaining vias for rerouting', () => {
    const r = { ...route, routedVia: [east[0], east[20], north[10], north[north.length - 1]] };
    expect(remainingVias(r, cum[25]).length).toBe(2);
    expect(remainingVias(r, 0).length).toBe(3);
  });
});

describe('recorder', () => {
  it('accumulates distance and drops jitter/teleports', () => {
    const rec = new RideRecorder();
    rec.start();
    let t = Date.now();
    for (let i = 0; i <= 30; i++) {
      rec.add({ lat: east[i][0], lng: east[i][1], speedKmh: 60, heading: 90, accuracy: 5, altitude: null, ts: (t += 5000), source: 'simulate' });
      rec.add({ lat: east[i][0] + 0.00001, lng: east[i][1], speedKmh: 60, heading: 90, accuracy: 5, altitude: null, ts: (t += 100), source: 'simulate' });
    }
    rec.add({ lat: 50, lng: 10, speedKmh: 0, heading: 0, accuracy: 5, altitude: null, ts: (t += 1000), source: 'simulate' });
    const s = rec.stats();
    expect(s.distanceM).toBeCloseTo(cum[30], -1);
    expect(s.maxSpeedKmh).toBe(60);
    const ride = rec.stop('Test');
    expect(ride?.points.length).toBe(31);
  });
});
