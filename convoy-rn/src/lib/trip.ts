// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Multi-day trip planner: schedules rest breaks, fuel stops, lunch and
// overnight stops along a route from a departure time, then finds real places
// (petrol pumps, restaurants/dhabas/cafés, hotels) for each stop from
// OpenStreetMap via the Overpass API.
import { type LatLng, cumulative, pointAlong, haversine, projectOnPolyline } from './geo';
import type { Route } from './routing';
import { sunTimes } from './sun';
import type { Weather } from './weather';
import { sortByBudget, type HotelBudget } from './hotels';

export type StopKind = 'start' | 'break' | 'fuel' | 'lunch' | 'overnight' | 'end';

export interface TripSettings {
  /** Departure, epoch ms. */
  departAt: number;
  /** Take a rest break after this many minutes of riding. */
  breakEveryMin: number;
  breakMin: number;
  /** Usable range on a full tank (km). We refuel at ~85% of it. */
  tankRangeKm: number;
  fuelMin: number;
  lunch: boolean;
  /** Lunch window start, minutes after midnight (e.g. 12:30 → 750). */
  lunchAtMin: number;
  lunchMin: number;
  /** Max riding hours per day before an overnight stop. */
  maxRideHoursPerDay: number;
  /** Don't ride after this time of day (minutes after midnight). */
  rideUntilMin: number;
  /** Next-day departure (minutes after midnight). */
  dayStartMin: number;
  /** Multiplies routing-engine durations (bikes in traffic, photo stops…). */
  pace: number;
  /** End each day ~20 min before local sunset (computed along the route). */
  daylight?: boolean;
  /** Places the rider wants to sleep at (e.g. "Hyderabad"), with optional rest days. */
  overnights?: FixedOvernight[];
}

export interface FixedOvernight {
  /** Position along the route (m). */
  alongM: number;
  label: string;
  /** Extra full days off before riding on. */
  restDays: number;
}

export type Vehicle = 'motorcycle' | 'car';

/**
 * Presets from road-safety guidance: most authorities advise a 15–20 min stop
 * about every 2 hours (NZTA: every 2 h or 100 km; UK councils: 20 min every
 * 2 h; South Australia for riders: every 1.5 h or 150 km). Riders tire faster
 * (wind, noise, vibration, heat in gear), so the bike preset stops sooner,
 * plans shorter days and avoids riding after dark.
 */
export const VEHICLE_PRESETS: Record<Vehicle, { breakEveryMin: number; breakMin: number; tankRangeKm: number; maxRideHoursPerDay: number; pace: number; daylight: boolean }> = {
  motorcycle: { breakEveryMin: 105, breakMin: 20, tankRangeKm: 250, maxRideHoursPerDay: 8, pace: 1.1, daylight: true },
  car: { breakEveryMin: 120, breakMin: 15, tankRangeKm: 600, maxRideHoursPerDay: 9, pace: 1.0, daylight: false },
};

export const DEFAULT_TRIP: Omit<TripSettings, 'departAt'> = {
  breakEveryMin: 120,
  breakMin: 20,
  tankRangeKm: 250,
  fuelMin: 10,
  lunch: true,
  lunchAtMin: 12 * 60 + 30,
  lunchMin: 45,
  maxRideHoursPerDay: 8,
  rideUntilMin: 18 * 60 + 30,
  dayStartMin: 7 * 60,
  pace: 1.1,
};

export interface Poi {
  id: string;
  name: string;
  type: string;
  point: LatLng;
  /** Distance from the planned stop point on the route (m). */
  offRouteM: number;
  tags: Record<string, string>;
}

export interface TripStop {
  id: string;
  kind: StopKind;
  /** Extra things done at this stop (e.g. a break that also refuels). */
  also: StopKind[];
  alongM: number;
  point: LatLng;
  arriveAt: number;
  departAt: number;
  day: number;
  poi?: Poi | null;
  /** Alternative places near the stop. */
  options?: Poi[];
  /** Forecast at this place and time (Open-Meteo). */
  weather?: Weather | null;
  advice?: string | null;
  /** Local sunset that day at this stop (epoch ms). */
  sunsetAt?: number;
  /** Town the rider chose to stay in. */
  label?: string;
  /** Days off at this overnight stop. */
  restDays?: number;
}

export interface TripPlan {
  id: string;
  stops: TripStop[];
  days: number;
  arriveAt: number;
  ridingS: number;
  stoppedS: number;
  overnightS: number;
}

const MIN = 60;
const DAY_MS = 86_400_000;

/** Minutes after local midnight for an epoch ms. */
const clockMin = (t: number) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
};
/** Epoch ms for a given clock time on the same local day as t (or the next day). */
const atClock = (t: number, min: number, nextDay = false) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + (nextDay ? DAY_MS : 0) + min * 60_000;
};

/**
 * Riding-time model built from the route's steps: each step has a distance
 * and duration, so time along the route is piecewise linear in distance.
 */
export class TimeModel {
  private d: number[] = [0];
  private s: number[] = [0];
  constructor(route: Route, pace: number) {
    let dist = 0;
    let time = 0;
    for (const st of route.steps) {
      if (st.distanceM <= 0) continue;
      dist += st.distanceM;
      time += st.durationS * pace;
      this.d.push(dist);
      this.s.push(time);
    }
    // Scale to the geometry length so stop positions match the drawn line.
    const geomLen = cumulative(route.geometry).at(-1) ?? dist;
    if (dist > 0 && geomLen > 0) {
      const k = geomLen / dist;
      this.d = this.d.map((x) => x * k);
    }
    if (this.d.length === 1) {
      this.d.push(geomLen || route.distanceM);
      this.s.push(route.durationS * pace);
    }
  }
  get totalM() {
    return this.d[this.d.length - 1];
  }
  get totalS() {
    return this.s[this.s.length - 1];
  }
  timeAt(m: number) {
    return this.interp(this.d, this.s, m);
  }
  distAt(sec: number) {
    return this.interp(this.s, this.d, sec);
  }
  private interp(xs: number[], ys: number[], x: number) {
    if (x <= 0) return 0;
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    let lo = 0;
    let hi = xs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const f = xs[hi] === xs[lo] ? 0 : (x - xs[lo]) / (xs[hi] - xs[lo]);
    return ys[lo] + f * (ys[hi] - ys[lo]);
  }
}

let seq = 0;
const sid = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Build the stop schedule. Pure function — no network. */
export function scheduleTrip(route: Route, cfg: TripSettings): TripPlan {
  const tm = new TimeModel(route, cfg.pace);
  const cum = cumulative(route.geometry);
  const total = tm.totalM;
  const ptAt = (m: number) => pointAlong(route.geometry, cum, Math.min(m, cum[cum.length - 1])).point;

  const stops: TripStop[] = [];
  let t = cfg.departAt;
  // If we'd depart after the riding cut-off (or after dark), start next morning.
  const sun0 = cfg.daylight ? sunTimes(route.geometry[0], t) : null;
  const cut0 = sun0 ? Math.min(cfg.rideUntilMin, clockMin(sun0.sunset) - 20) : cfg.rideUntilMin;
  if (clockMin(t) >= cut0 - 30) t = atClock(t, cfg.dayStartMin, true);
  stops.push({ id: sid(), kind: 'start', also: [], alongM: 0, point: route.geometry[0], arriveAt: t, departAt: t, day: 1 });

  let along = 0;
  let sinceBreakS = 0;
  let sinceFuelM = 0;
  let dayRideS = 0;
  let day = 1;
  let lunchDay = 0;
  let ridingS = 0;
  let stoppedS = 0;
  let overnightS = 0;
  const fuelAt = cfg.tankRangeKm * 1000 * 0.85;
  const finishSlackS = 45 * MIN; // ride a bit longer rather than stop 30 min from the goal
  // Spread riding evenly over the days (allowing a 10% stretch) instead of
  // riding a full day and leaving a 1-hour stub for the last morning.
  const maxDayS = cfg.maxRideHoursPerDay * 3600;
  const fixed = [...(cfg.overnights ?? [])].filter((f) => f.alongM > 1000 && f.alongM < total - 1000).sort((a, b) => a.alongM - b.alongM);
  // Spread each leg (start → chosen town → … → end) evenly over its days.
  const legTarget = (fromM: number) => {
    const end = fixed.find((f) => f.alongM > fromM + 500)?.alongM ?? total;
    const legS = tm.timeAt(end) - tm.timeAt(fromM);
    const n = Math.max(1, Math.ceil(legS / (maxDayS * 1.1)));
    // Two days: ride a full day and leave ~4 h for the last morning, rather than
    // stopping for the night at lunchtime. Longer legs are split evenly.
    if (n === 2) return Math.min(maxDayS, Math.max(legS / 2 + 10 * MIN, legS - 4 * 3600));
    return Math.min(maxDayS * 1.1, legS / n + 10 * MIN);
  };
  let dayTargetS = legTarget(0);

  for (let guard = 0; guard < 500 && along < total - 1; guard++) {
    const nowRide = tm.timeAt(along);
    const remainingS = tm.totalS - nowRide;
    const clock = clockMin(t);

    // Seconds of riding until each kind of stop becomes due.
    const untilBreak = cfg.breakEveryMin * MIN - sinceBreakS;
    const untilFuelS = tm.timeAt(Math.min(total, along + (fuelAt - sinceFuelM))) - nowRide;
    let rideUntil = cfg.rideUntilMin;
    if (cfg.daylight) {
      const sun = sunTimes(ptAt(along), t);
      if (sun) rideUntil = Math.min(rideUntil, clockMin(sun.sunset) - 20);
    }
    const nextFixed = fixed.find((f) => f.alongM > along + 500) ?? null;
    const untilFixed = nextFixed ? tm.timeAt(nextFixed.alongM) - nowRide : Infinity;
    let untilDayEnd = Math.min(dayTargetS - dayRideS, (rideUntil - clock) * MIN);
    // Reach the chosen town today if it's only a little past the usual day.
    const fixedToday = nextFixed !== null && untilFixed <= Math.max(untilDayEnd, 0) + 75 * MIN && untilFixed <= maxDayS * 1.25 - dayRideS;
    if (fixedToday) untilDayEnd = untilFixed;
    const untilLunch = cfg.lunch && lunchDay !== day && clock < cfg.lunchAtMin + 90 ? Math.max(0, (cfg.lunchAtMin - clock) * MIN) : Infinity;

    // If the destination is within a short stretch past today's limit, finish today.
    const finishToday = !nextFixed && remainingS <= untilDayEnd + finishSlackS && clock + remainingS / MIN <= rideUntil + 45;
    const due: [StopKind, number][] = [
      ['break', untilBreak],
      ['fuel', untilFuelS],
      ['lunch', untilLunch],
      ['overnight', finishToday ? Infinity : untilDayEnd],
    ];
    due.sort((a, b) => a[1] - b[1]);
    let [kind, dt] = due[0];
    dt = Math.max(0, dt);

    // Finish if the destination comes first, or a break would fall in the last 20 minutes.
    if (remainingS <= dt || (kind !== 'fuel' && kind !== 'overnight' && remainingS <= dt + 20 * MIN)) {
      ridingS += remainingS;
      t += remainingS * 1000;
      along = total;
      break;
    }

    // Combine stops that fall within 25 minutes of each other.
    const also: StopKind[] = [];
    for (const [k, d] of due.slice(1)) if (d !== Infinity && d - dt < (k === 'overnight' ? 45 : 25) * MIN) also.push(k);
    if (kind === 'break' && also.includes('lunch')) {
      kind = 'lunch';
      also.splice(also.indexOf('lunch'), 1, 'break');
    }
    if (also.includes('overnight')) {
      also.splice(also.indexOf('overnight'), 1);
      if (kind !== 'overnight') {
        also.push(kind);
        kind = 'overnight';
      }
    }

    const nextAlong = tm.distAt(nowRide + dt);
    // Top up at any stop once half the tank is used — saves a separate fuel stop later.
    if (kind !== 'fuel' && kind !== 'overnight' && !also.includes('fuel') && sinceFuelM + (nextAlong - along) >= fuelAt * 0.5) also.push('fuel');
    ridingS += dt;
    t += dt * 1000;
    sinceFuelM += nextAlong - along;
    along = nextAlong;
    dayRideS += dt;

    const all = [kind, ...also];
    let stopS = 0;
    if (all.includes('break')) stopS = Math.max(stopS, cfg.breakMin * MIN);
    if (all.includes('fuel')) stopS = Math.max(stopS, cfg.fuelMin * MIN, all.length > 1 ? cfg.breakMin * MIN : 0);
    if (all.includes('lunch')) stopS = Math.max(stopS, cfg.lunchMin * MIN);

    const stop: TripStop = { id: sid(), kind, also, alongM: along, point: ptAt(along), arriveAt: t, departAt: t, day };
    if (kind === 'overnight') stop.sunsetAt = sunTimes(stop.point, t)?.sunset;

    if (kind === 'overnight') {
      const atFixed = fixedToday && nextFixed && Math.abs(nextAlong - nextFixed.alongM) < 3000 ? nextFixed : null;
      if (atFixed) {
        stop.label = atFixed.label;
        stop.restDays = atFixed.restDays;
      }
      const rest = atFixed?.restDays ?? 0;
      const next = atClock(t, cfg.dayStartMin, clockMin(t) >= cfg.dayStartMin) + rest * DAY_MS;
      overnightS += (next - t) / 1000;
      t = next;
      day++;
      if (atFixed) dayTargetS = legTarget(along);
      dayRideS = 0;
      // Refuel in town before setting off.
      sinceFuelM = 0;
    } else {
      stoppedS += stopS;
      t += stopS * 1000;
      if (all.includes('lunch')) lunchDay = day;
      if (all.includes('fuel')) sinceFuelM = 0;
    }
    sinceBreakS = 0;
    stop.departAt = t;
    stops.push(stop);
  }

  stops.push({ id: sid(), kind: 'end', also: [], alongM: total, point: route.geometry[route.geometry.length - 1], arriveAt: t, departAt: t, day });
  return { id: sid(), stops, days: day, arriveAt: t, ridingS, stoppedS, overnightS };
}

// ------------------------------------------------------------------ places
// Primary source: Photon (komoot) reverse lookup filtered by OSM tag — fast and
// reliable. Fallback: Overpass mirrors.
export const PHOTON_URL = 'https://photon.komoot.io';
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export type PlaceKind = 'fuel' | 'break' | 'lunch' | 'overnight';

/** OSM sometimes tags student housing / PGs as hotels — never send riders there for the night. */
const hotelish = (p: Poi) => (/\b(hotel|lodge|resort|inn|residency|regency|motel|guest ?house|homestay|stay)\b/i.test(p.name) ? 1 : 0) - (p.offRouteM > 8000 ? 1 : 0);
const NOT_A_HOTEL = /\b(pg|paying guest|girls|boys|ladies|students?|college|school|hostel|ashram|dharamshala|govt\.?|government|governament)\b/i;
/** In India "hotel" often means an eatery: tiffin centres, udupi/veg hotels, messes, dhabas. */
const EATERY = /\b(tiffins?|snacks?|udupi|udipi|veg|non[- ]?veg|meals|mess|dhaba|biryani|bhavan|bhojanalaya|sweets?|bakery|canteen|caf[eé]|restaurant|fast ?food|juice|tea|chai|military hotel|family restaurant)\b/i;

const TAGS: Record<PlaceKind, { radiusKm: number; tags: string[] }> = {
  fuel: { radiusKm: 5, tags: ['amenity:fuel'] },
  break: { radiusKm: 5, tags: ['amenity:cafe', 'amenity:restaurant', 'amenity:fast_food', 'highway:rest_area', 'highway:services', 'amenity:fuel'] },
  lunch: { radiusKm: 8, tags: ['amenity:restaurant', 'amenity:food_court', 'amenity:fast_food'] },
  overnight: { radiusKm: 25, tags: ['tourism:hotel', 'tourism:motel', 'tourism:guest_house', 'tourism:hostel'] },
};

export function photonUrl(kind: PlaceKind, p: LatLng, base = PHOTON_URL, radiusScale = 1): string {
  const q = TAGS[kind];
  const qs = new URLSearchParams({ lat: p[0].toFixed(5), lon: p[1].toFixed(5), radius: String(q.radiusKm * radiusScale), limit: '15' });
  for (const t of q.tags) qs.append('osm_tag', t);
  return `${base}/reverse?${qs}`;
}

export function overpassQuery(kind: PlaceKind, p: LatLng): string {
  const q = TAGS[kind];
  const at = `(around:${q.radiusKm * 1000},${p[0].toFixed(5)},${p[1].toFixed(5)})`;
  const parts = q.tags.flatMap((t) => {
    const [k, v] = t.split(':');
    return [`node["${k}"="${v}"]${at};`, `way["${k}"="${v}"]${at};`];
  });
  return `[out:json][timeout:20];(${parts.join('')});out center tags 40;`;
}

interface RawPlace { id: string; lat: number; lon: number; tags: Record<string, string>; type: string }

function rank(raw: RawPlace[], from: LatLng, routeGeom?: LatLng[], cum?: number[]): Poi[] {
  const seen = new Set<string>();
  const out: Poi[] = [];
  for (const r of raw) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const point: LatLng = [r.lat, r.lon];
    const name = r.tags.name ?? r.tags['name:en'] ?? r.tags.brand ?? r.tags.operator ?? '';
    // Distance from the route matters more than distance from the ideal stop point.
    const offRoute = routeGeom ? projectOnPolyline(point, routeGeom, cum).distance : haversine(point, from);
    out.push({ id: r.id, name: name || prettyType(r.type), type: r.type, point, offRouteM: offRoute, tags: r.tags });
  }
  const typePenalty: Record<string, number> = { hostel: 6000, guest_house: 1500, motel: 500, rest_area: 800, food_court: 300 };
  const score = (p: Poi) => p.offRouteM * 2 + haversine(p.point, from) * 0.5 + (p.tags.name ? 0 : 3000) + (p.tags.opening_hours === '24/7' ? -500 : 0) + (typePenalty[p.type] ?? 0);
  return out.sort((a, b) => score(a) - score(b));
}

export function parsePhoton(json: any, from: LatLng, routeGeom?: LatLng[], cum?: number[]): Poi[] {
  const raw: RawPlace[] = [];
  for (const f of json?.features ?? []) {
    const c = f?.geometry?.coordinates;
    const pr = f?.properties ?? {};
    if (!Array.isArray(c)) continue;
    const tags: Record<string, string> = { [pr.osm_key]: pr.osm_value };
    if (pr.name) tags.name = pr.name;
    const addr = [pr.street, pr.city ?? pr.town ?? pr.village ?? pr.county].filter(Boolean).join(', ');
    if (addr) tags['addr:full'] = addr;
    raw.push({ id: `${pr.osm_type}/${pr.osm_id}`, lat: c[1], lon: c[0], tags, type: pr.osm_value ?? 'place' });
  }
  return rank(raw, from, routeGeom, cum);
}

export function parseOverpass(json: any, from: LatLng, routeGeom?: LatLng[], cum?: number[]): Poi[] {
  const raw: RawPlace[] = [];
  for (const el of json?.elements ?? []) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    const tags: Record<string, string> = el.tags ?? {};
    raw.push({ id: `${el.type}/${el.id}`, lat, lon, tags, type: tags.amenity ?? tags.tourism ?? tags.highway ?? 'place' });
  }
  return rank(raw, from, routeGeom, cum);
}

export const prettyType = (t: string) =>
  ({ fuel: 'Fuel station', cafe: 'Café', restaurant: 'Restaurant', fast_food: 'Fast food', food_court: 'Food court', rest_area: 'Rest area', services: 'Highway services', hotel: 'Hotel', motel: 'Motel', guest_house: 'Guest house', hostel: 'Hostel' })[t] ?? t;

async function fetchJson(url: string, init: RequestInit, signal?: AbortSignal, ms = 15_000): Promise<any> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  const onAbort = () => ac.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    let res = await fetch(url, { ...init, signal: ac.signal });
    if (res.status === 429 || res.status === 503) {
      await new Promise((r) => setTimeout(r, 2000)); // rate limited: back off once
      res = await fetch(url, { ...init, signal: ac.signal });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return JSON.parse(text); // Overpass returns an HTML page on server errors
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Find real places of a kind near a point. Tries Photon, then each Overpass mirror. */
export async function findPlaces(kind: PlaceKind, p: LatLng, opts: { signal?: AbortSignal; routeGeom?: LatLng[]; cum?: number[]; photonUrl?: string } = {}): Promise<Poi[]> {
  // Widen the search on empty rural stretches. Only fall back to Overpass if Photon is unreachable.
  let photonOk = false;
  for (const scale of [1, 3]) {
    try {
      const pois = parsePhoton(await fetchJson(photonUrl(kind, p, opts.photonUrl, scale), {}, opts.signal), p, opts.routeGeom, opts.cum);
      photonOk = true;
      const good = kind === 'overnight' ? pois.filter((x) => !NOT_A_HOTEL.test(x.name) && !(EATERY.test(x.name) && !/\b(lodge|lodging|rooms|residency|inn|resort|stay)\b/i.test(x.name))).sort((a, b) => hotelish(b) - hotelish(a)) : pois;
      if (good.length) return good;
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      break;
    }
  }
  if (photonOk) return [];
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      return parseOverpass(await fetchJson(ep, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: overpassQuery(kind, p) }).toString() }, opts.signal, 12_000), p, opts.routeGeom, opts.cum);
    } catch (e) {
      if (opts.signal?.aborted) throw e;
    }
  }
  return [];
}

export const placeKindFor = (s: TripStop): PlaceKind =>
  s.kind === 'overnight' ? 'overnight' : s.kind === 'lunch' ? 'lunch' : s.kind === 'fuel' || s.also.includes('fuel') ? 'fuel' : 'break';

/** Look up real places for every stop. Stops keep their route point if nothing is found. */
export async function findPlacesForStops(
  plan: TripPlan,
  route: Route,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void; onStop?: (s: TripStop) => void; photonUrl?: string; hotelBudget?: HotelBudget } = {},
): Promise<TripPlan> {
  const cum = cumulative(route.geometry);
  const targets = plan.stops.filter((s) => s.kind !== 'start' && s.kind !== 'end');
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < targets.length && !opts.signal?.aborted) {
      const s = targets[next++];
      let pois = await findPlaces(placeKindFor(s), s.point, { signal: opts.signal, routeGeom: route.geometry, cum, photonUrl: opts.photonUrl });
      if (s.kind === 'overnight') pois = sortByBudget(pois.slice(0, 12), opts.hotelBudget ?? 'any');
      s.options = pois.slice(0, 6);
      s.poi = pois[0] ?? null;
      opts.onStop?.(s);
      opts.onProgress?.(++done, targets.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return plan;
}

export const STOP_META: Record<StopKind, { icon: string; label: string }> = {
  start: { icon: '🏁', label: 'Depart' },
  break: { icon: '☕', label: 'Rest break' },
  fuel: { icon: '⛽', label: 'Fuel stop' },
  lunch: { icon: '🍛', label: 'Lunch' },
  overnight: { icon: '🛏', label: 'Overnight' },
  end: { icon: '⚑', label: 'Arrive' },
};
