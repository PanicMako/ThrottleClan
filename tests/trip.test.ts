import { describe, it, expect } from 'vitest';
import { scheduleTrip, TimeModel, DEFAULT_TRIP, parseOverpass, overpassQuery, parsePhoton, photonUrl } from '../src/lib/trip';
import { curvature, type LatLng } from '../src/lib/geo';
import type { Route } from '../src/lib/routing';

// ~1300 km straight-ish route made of 130 x 10 km steps at 80 km/h.
const geometry: LatLng[] = Array.from({ length: 1301 }, (_, i) => [17.7 + i * 0.001, 83.2 - i * 0.0086]);
const km = 1300;
const steps = Array.from({ length: 130 }, (_, i) => ({
  location: geometry[i * 10],
  maneuver: { type: i === 0 ? 'depart' : 'continue' },
  name: '',
  distanceM: 10_000,
  durationS: 450,
  alongM: i * 10_000,
  instruction: '',
}));
const route: Route = {
  id: 't', geometry, distanceM: km * 1000, durationS: 130 * 450, steps, waypoints: [geometry[0], geometry[1300]], routedVia: [geometry[0], geometry[1300]],
  curvature: curvature(geometry.slice(0, 50)), style: 'fastest', warnings: [],
};
const depart = new Date(2026, 11, 20, 6, 0, 0).getTime();

describe('trip planner', () => {
  it('time model is linear for uniform steps', () => {
    const tm = new TimeModel(route, 1);
    expect(tm.totalS).toBe(130 * 450);
    expect(tm.distAt(tm.timeAt(tm.totalM / 2))).toBeCloseTo(tm.totalM / 2, -1);
  });

  it('plans a sane multi-day Vizag→Mumbai-length trip', () => {
    const plan = scheduleTrip(route, { ...DEFAULT_TRIP, departAt: depart, pace: 1 });
    const kinds = plan.stops.map((s) => [s.kind, ...s.also].join('+'));
    expect(plan.stops[0].kind).toBe('start');
    expect(plan.stops.at(-1)!.kind).toBe('end');
    // 16.25 h of riding with an 8 h/day cap (+10% stretch) → 2 balanced days.
    expect(plan.days).toBe(2);
    expect(plan.stops.filter((s) => s.kind === 'overnight').length).toBe(1);
    expect(plan.ridingS).toBeCloseTo(130 * 450, -1);
    // Fuel: never more than 85% of tank range between refuels.
    let last = 0;
    for (const s of plan.stops) {
      if (s.kind === 'fuel' || s.also.includes('fuel') || s.kind === 'overnight' || s.kind === 'end') {
        expect(s.alongM - last).toBeLessThanOrEqual(250_000 * 0.85 + 1);
        last = s.alongM;
      }
    }
    // Breaks: never more than 2 h of riding without stopping.
    for (let i = 1; i < plan.stops.length; i++) {
      const ride = (plan.stops[i].arriveAt - plan.stops[i - 1].departAt) / 1000;
      if (plan.stops[i - 1].kind !== 'overnight') expect(ride).toBeLessThanOrEqual(120 * 60 + 1);
    }
    // One lunch per riding day that spans midday.
    expect(kinds.filter((k) => k.includes('lunch')).length).toBeGreaterThanOrEqual(2);
    // No riding after 18:30 or before 07:00 on later days.
    for (const s of plan.stops) {
      const a = new Date(s.arriveAt);
      expect(a.getHours() * 60 + a.getMinutes()).toBeLessThanOrEqual(18 * 60 + 30 + 1);
    }
    const day2 = plan.stops.find((s) => s.day === 2 && s.kind !== 'overnight');
    expect(new Date(plan.stops.find((s) => s.kind === 'overnight')!.departAt).getHours()).toBe(7);
    expect(day2).toBeTruthy();
  });

  it('short ride needs no overnight', () => {
    const short = { ...route, steps: steps.slice(0, 20), distanceM: 200_000, durationS: 20 * 450, geometry: geometry.slice(0, 201) };
    const plan = scheduleTrip(short, { ...DEFAULT_TRIP, departAt: new Date(2026, 11, 20, 9, 0).getTime(), pace: 1 });
    expect(plan.days).toBe(1);
    expect(plan.stops.some((s) => s.kind === 'overnight')).toBe(false);
    expect(plan.stops.filter((s) => s.kind === 'break' || s.also.includes('break')).length).toBe(1);
  });

  it('departing at night starts next morning', () => {
    const plan = scheduleTrip(route, { ...DEFAULT_TRIP, departAt: new Date(2026, 11, 20, 21, 0).getTime() });
    expect(new Date(plan.stops[0].departAt).getHours()).toBe(7);
  });

  it('parses and ranks Overpass places', () => {
    const from: LatLng = [17.7, 83.2];
    const pois = parseOverpass(
      { elements: [
        { type: 'node', id: 1, lat: 17.75, lon: 83.25, tags: { amenity: 'fuel' } },
        { type: 'way', id: 2, center: { lat: 17.701, lon: 83.2 }, tags: { amenity: 'fuel', name: 'HP Petrol Pump' } },
      ] },
      from,
    );
    expect(pois[0].name).toBe('HP Petrol Pump');
    expect(pois[1].name).toBe('Fuel station');
    expect(overpassQuery('fuel', from)).toContain('around:5000,17.70000,83.20000');
    expect(photonUrl('overnight', from)).toContain('osm_tag=tourism%3Ahotel');
    const ph = parsePhoton({ features: [{ geometry: { coordinates: [83.2, 17.7005] }, properties: { osm_type: 'N', osm_id: 5, osm_key: 'amenity', osm_value: 'fuel', name: 'Indian Oil', city: 'Vizag' } }] }, from);
    expect(ph[0]).toMatchObject({ name: 'Indian Oil', type: 'fuel' });
    expect(ph[0].tags['addr:full']).toBe('Vizag');
  });
});

describe('trip planner: rider choices', () => {
  const geomLen = (() => {
    const tm = new TimeModel(route, 1);
    return tm.totalM;
  })();

  it('sleeps in the town the rider chose, even if it is early in the day', () => {
    const at = geomLen * 0.3; // ~4.9 h in
    const plan = scheduleTrip(route, { ...DEFAULT_TRIP, departAt: depart, pace: 1, overnights: [{ alongM: at, label: 'Hyderabad', restDays: 0 }] });
    const nights = plan.stops.filter((s) => s.kind === 'overnight');
    expect(nights[0].label).toBe('Hyderabad');
    expect(Math.abs(nights[0].alongM - at)).toBeLessThan(3000);
    // The rest (~11.4 h) is split into balanced days after Hyderabad.
    expect(nights.length).toBe(2);
  });

  it('adds rest days at the chosen town', () => {
    const at = geomLen * 0.5;
    const plan = scheduleTrip(route, { ...DEFAULT_TRIP, departAt: depart, pace: 1, overnights: [{ alongM: at, label: 'Hyderabad', restDays: 1 }] });
    const night = plan.stops.find((s) => s.label === 'Hyderabad')!;
    expect(night.restDays).toBe(1);
    // Leaves the morning after the rest day: more than 24 h after arriving.
    expect(night.departAt - night.arriveAt).toBeGreaterThan(24 * 3600_000);
  });

  it('rides it in one go when the day limit allows', () => {
    const plan = scheduleTrip(route, { ...DEFAULT_TRIP, departAt: depart, pace: 1, maxRideHoursPerDay: 24, rideUntilMin: 48 * 60, daylight: false });
    expect(plan.stops.filter((s) => s.kind === 'overnight').length).toBe(0);
    expect(plan.stops.some((s) => s.kind === 'break')).toBe(true);
  });
});

describe('hotels', () => {
  it('ranks by budget tier', async () => {
    const { hotelTier, sortByBudget, bookingLinks } = await import('../src/lib/hotels');
    const mk = (name: string, type = 'hotel') => ({ id: name, name, type, point: [0, 0] as [number, number], offRouteM: 0, tags: {} });
    expect(hotelTier(mk('Taj Krishna'))).toBe('premium');
    expect(hotelTier(mk('OYO 1234 Sai Residency'))).toBe('budget');
    expect(hotelTier(mk('Hotel Sitara Grand'))).toBe('mid');
    const sorted = sortByBudget([mk('Hotel Sitara Grand'), mk('Novotel Hyderabad'), mk('Sri Sai Lodge')], 'premium');
    expect(sorted[0].name).toBe('Novotel Hyderabad');
    const links = bookingLinks({ hotel: 'Novotel', town: 'Hyderabad', checkIn: new Date(2026, 11, 11, 16).getTime(), nights: 2, adults: 2 });
    expect(links.find((l) => l.id === 'booking')!.url).toContain('checkin=2026-12-11&checkout=2026-12-13');
    expect(links.find((l) => l.id === 'oyo')!.url).toBe('https://www.oyorooms.com/hotels-in-hyderabad/?checkin=11%2F12%2F2026&checkout=13%2F12%2F2026&roomConfig%5B%5D=2');
    expect(links.find((l) => l.id === 'agoda')!.url).toContain('/city/hyderabad-in.html?checkIn=2026-12-11&los=2&adults=2');
  });
});
