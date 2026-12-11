// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Routing: OSRM client + motorcycle-oriented route optimisation.
//
// OSRM gives us fastest routes (and a couple of alternatives). To find the fun
// roads we generate detour candidates through synthetic via-points, score each
// candidate on curvature vs. extra distance, reject out-and-back spurs, and
// keep the best. Round trips are built the same way from points on a circle.
import {
  type LatLng,
  curvature,
  destination,
  haversine,
  bearing,
  resample,
  type CurvatureStats,
  cumulative,
  projectOnPolyline,
  pointAlong,
} from './geo';

export type RouteStyle = 'fastest' | 'curvy' | 'extra-curvy';

export interface RouteOptions {
  style: RouteStyle;
  avoidHighways: boolean;
  avoidTolls: boolean;
  avoidFerries: boolean;
  /** Base URL of an OSRM-compatible server. */
  endpoint: string;
  /** OSRM profile (the public demo only has `driving`). */
  profile?: string;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, label: string) => void;
}

export interface Maneuver {
  type: string;
  modifier?: string;
  exit?: number;
}

export interface RouteStep {
  location: LatLng;
  maneuver: Maneuver;
  name: string;
  ref?: string;
  /** Distance travelled after this maneuver until the next one. */
  distanceM: number;
  durationS: number;
  /** Distance from route start to this maneuver. */
  alongM: number;
  instruction: string;
}

export interface Route {
  id: string;
  geometry: LatLng[];
  distanceM: number;
  durationS: number;
  steps: RouteStep[];
  /** Waypoints the user set (start, vias, end). */
  waypoints: LatLng[];
  /** All points actually routed through, including generated detour vias. */
  routedVia: LatLng[];
  curvature: CurvatureStats;
  style: RouteStyle;
  roundTrip?: boolean;
  /** Set when the server refused the avoid options and we fell back. */
  warnings: string[];
}

interface OsrmStep {
  distance: number;
  duration: number;
  name: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; location: [number, number]; exit?: number };
}
interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: { coordinates: [number, number][] };
  legs: { steps: OsrmStep[] }[];
}

export class RoutingError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

// ------------------------------------------------------------------ OSRM
const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export function instructionFor(m: Maneuver, name: string, ref?: string): string {
  const road = name || ref ? ` onto ${name || ref}` : '';
  const dir = (m.modifier ?? '').replace('sharp ', 'sharp ').replace('slight ', 'slight ');
  switch (m.type) {
    case 'depart':
      return `Head ${name ? 'out on ' + name : 'off'}`;
    case 'arrive':
      return 'You have arrived';
    case 'turn':
      return dir === 'uturn' ? `Make a U-turn${road}` : dir === 'straight' ? `Go straight${road}` : `Turn ${dir}${road}`;
    case 'new name':
      return `Continue${road}`;
    case 'continue':
      return dir && dir !== 'straight' ? `Keep ${dir}${road}` : `Continue${road}`;
    case 'merge':
      return `Merge ${dir}${road}`.replace('  ', ' ');
    case 'on ramp':
      return `Take the ramp${dir ? ' on the ' + dir : ''}${road}`;
    case 'off ramp':
      return `Take the exit${dir ? ' on the ' + dir : ''}${road}`;
    case 'fork':
      return `Keep ${dir || 'ahead'} at the fork${road}`;
    case 'end of road':
      return `At the end of the road turn ${dir}${road}`;
    case 'roundabout':
    case 'rotary':
    case 'exit roundabout':
    case 'exit rotary':
      return m.exit ? `At the roundabout take the ${ordinal(m.exit)} exit${road}` : `Enter the roundabout${road}`;
    case 'roundabout turn':
      return `At the roundabout turn ${dir}${road}`;
    case 'notification':
      return `Continue${road}`;
    default:
      return dir ? `Go ${dir}${road}` : `Continue${road}`;
  }
}

let routeSeq = 0;

export async function osrmRoute(
  points: LatLng[],
  opts: Pick<RouteOptions, 'endpoint' | 'profile' | 'avoidHighways' | 'avoidTolls' | 'avoidFerries' | 'signal'>,
  alternatives = 0,
): Promise<{ routes: OsrmRoute[]; warnings: string[]; snapM: number[] }> {
  if (points.length < 2) throw new RoutingError('Need at least a start and a destination');
  const coords = points.map(([la, ln]) => `${ln.toFixed(6)},${la.toFixed(6)}`).join(';');
  const exclude = /router\.project-osrm\.org/.test(opts.endpoint) ? '' : [opts.avoidHighways && 'motorway', opts.avoidTolls && 'toll', opts.avoidFerries && 'ferry'].filter(Boolean).join(',');
  const base = `${opts.endpoint.replace(/\/$/, '')}/route/v1/${opts.profile ?? 'driving'}/${coords}`;
  const params = new URLSearchParams({ overview: 'full', geometries: 'geojson', steps: 'true', continue_straight: 'false' });
  if (alternatives > 0 && points.length === 2) params.set('alternatives', String(alternatives));
  const warnings: string[] = [];

  const run = async (withExclude: boolean) => {
    const p = new URLSearchParams(params.toString()); // RN: copying a URLSearchParams by instance is not supported
    if (withExclude && exclude) p.set('exclude', exclude);
    const res = await fetchWithRetry(`${base}?${p}`, opts.signal);
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok && json.code === 'Ok', json };
  };

  let { ok, json } = await run(true);
  if (!ok && exclude && (json.code === 'InvalidValue' || json.code === 'InvalidQuery')) {
    warnings.push('The routing server does not support avoiding ' + exclude.replace(/,/g, ', ') + '; route may include them.');
    ({ ok, json } = await run(false));
  }
  if (!ok) {
    const msg =
      json.code === 'NoRoute'
        ? 'No road route found between these points.'
        : json.code === 'NoSegment'
          ? 'One of the points is too far from any road.'
          : json.message || 'Routing server error';
    throw new RoutingError(msg, json.code);
  }
  // How far each point had to move to reach a road (big = in the sea or roadless).
  const snapM = ((json.waypoints ?? []) as { distance?: number }[]).map((w) => w.distance ?? 0);
  return { routes: json.routes as OsrmRoute[], warnings, snapM };
}

async function fetchWithRetry(url: string, signal?: AbortSignal, tries = 3): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new RoutingError(`Routing server busy (${res.status})`);
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        continue;
      }
      return res;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      lastErr = e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr instanceof Error ? new RoutingError(`Could not reach the routing server: ${lastErr.message}`) : new RoutingError('Routing failed');
}

export function toRoute(r: OsrmRoute, waypoints: LatLng[], routedVia: LatLng[], style: RouteStyle, warnings: string[]): Route {
  const geometry = r.geometry.coordinates.map(([ln, la]) => [la, ln] as LatLng);
  const steps: RouteStep[] = [];
  let along = 0;
  const lastLeg = r.legs.length - 1;
  r.legs.forEach((leg, li) => {
    leg.steps.forEach((s) => {
      // Generated detour vias produce intermediate depart/arrive pairs; hide them.
      // Roundabout exits are already covered by the "take the Nth exit" instruction.
      const isInternal =
        (s.maneuver.type === 'arrive' && li !== lastLeg) ||
        (s.maneuver.type === 'depart' && li !== 0) ||
        s.maneuver.type === 'exit roundabout' ||
        s.maneuver.type === 'exit rotary';
      if (!isInternal) {
        steps.push({
          location: [s.maneuver.location[1], s.maneuver.location[0]],
          maneuver: { type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit },
          name: s.name,
          ref: s.ref,
          distanceM: s.distance,
          durationS: s.duration,
          alongM: along,
          instruction: instructionFor(s.maneuver, s.name, s.ref),
        });
      } else if (steps.length) {
        steps[steps.length - 1].distanceM += s.distance;
      }
      along += s.distance;
    });
  });
  return {
    id: `r${Date.now().toString(36)}${(routeSeq++).toString(36)}`,
    geometry,
    distanceM: r.distance,
    durationS: r.duration,
    steps,
    waypoints,
    routedVia,
    curvature: curvature(geometry),
    style,
    warnings,
  };
}

// ------------------------------------------------------------------ scoring
/**
 * Share of the route that retraces itself (out-and-back spurs created when a
 * synthetic via point lands on a dead-end). 0 = clean, 1 = entirely doubled.
 */
export function overlapRatio(geometry: LatLng[]): number {
  const s = resample(geometry, 80);
  if (s.length < 10) return 0;
  const cell = 0.0008; // ~80 m grid buckets
  const grid = new Map<string, number[]>();
  const key = (p: LatLng) => `${Math.round(p[0] / cell)}:${Math.round(p[1] / cell)}`;
  s.forEach((p, i) => {
    const k = key(p);
    const arr = grid.get(k);
    if (arr) arr.push(i);
    else grid.set(k, [i]);
  });
  let dup = 0;
  s.forEach((p, i) => {
    const [ky, kx] = key(p).split(':').map(Number);
    outer: for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        for (const j of grid.get(`${ky + dy}:${kx + dx}`) ?? []) {
          if (Math.abs(i - j) > 6 && haversine(p, s[j]) < 30) {
            dup++;
            break outer;
          }
        }
      }
  });
  return dup / s.length;
}

const STYLE_PARAMS: Record<RouteStyle, { maxRatio: number; lengthPenalty: number; offsets: number[]; maxOffsetM: number }> = {
  fastest: { maxRatio: 1, lengthPenalty: 0, offsets: [], maxOffsetM: 0 },
  curvy: { maxRatio: 1.45, lengthPenalty: 1.6, offsets: [0.12, 0.22], maxOffsetM: 25_000 },
  'extra-curvy': { maxRatio: 2.0, lengthPenalty: 0.7, offsets: [0.2, 0.35, 0.5], maxOffsetM: 45_000 },
};

export function scoreCandidate(r: { distanceM: number; durationS: number; geometry: LatLng[] }, baseDistance: number, style: RouteStyle): number {
  if (style === 'fastest') return -r.durationS;
  const p = STYLE_PARAMS[style];
  const ratio = r.distanceM / Math.max(1, baseDistance);
  if (ratio > p.maxRatio) return -Infinity;
  const c = curvature(r.geometry);
  const overlap = overlapRatio(r.geometry);
  if (overlap > 0.12) return -Infinity;
  return c.degPerKm * (1 - p.lengthPenalty * Math.max(0, ratio - 1)) * (1 - 2 * overlap);
}

// ------------------------------------------------------------------ concurrency
async function pool<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<(R | Error)[]> {
  const out: (R | Error)[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        out[i] = e as Error;
      }
    }
  });
  await Promise.all(workers);
  return out;
}

/** Split legs longer than `maxLegM` by inserting anchor points that lie on the fastest route. */
export function anchorLongLegs(waypoints: LatLng[], fastGeom: LatLng[], maxLegM = 200_000, maxSections = 10): LatLng[] {
  const cum = cumulative(fastGeom);
  const total = cum[cum.length - 1] ?? 0;
  const out: LatLng[] = [waypoints[0]];
  let prevAlong = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const along = i === waypoints.length - 1 ? total : projectOnPolyline(waypoints[i], fastGeom, cum).along;
    const legM = Math.max(0, along - prevAlong);
    if (legM > maxLegM) {
      const n = Math.min(maxSections, Math.ceil(legM / 150_000));
      for (let k = 1; k < n; k++) out.push(pointAlong(fastGeom, cum, prevAlong + (legM * k) / n).point);
    }
    out.push(waypoints[i]);
    prevAlong = along;
  }
  return out;
}

// ------------------------------------------------------------------ public API
/** Plan a route through the user's waypoints in the requested style. */
export async function planRoute(waypoints: LatLng[], opts: RouteOptions): Promise<Route> {
  if (waypoints.length < 2) throw new RoutingError('Add a start and a destination');
  const base = await osrmRoute(waypoints, opts, waypoints.length === 2 ? 2 : 0);
  const warnings = [...base.warnings];
  const fastest = base.routes[0];
  if (opts.style === 'fastest') return toRoute(fastest, waypoints, waypoints, 'fastest', warnings);

  // Long legs (e.g. a 1,300 km trip) are split into ~150 km sections along the
  // fastest route so each section gets its own twisty detours of sensible size.
  const fastGeom = fastest.geometry.coordinates.map(([ln, la]) => [la, ln] as LatLng);
  const anchored = anchorLongLegs(waypoints, fastGeom);
  if (anchored.length > waypoints.length) warnings.push(`Long trip: curves optimised in ${anchored.length - 1} sections`);
  const userWps = waypoints;
  waypoints = anchored;

  // Optimise each leg independently, then route the full chain once.
  const chosenVias: LatLng[][] = [];
  const legCount = waypoints.length - 1;
  const params = STYLE_PARAMS[opts.style];
  let done = 0;
  const totalWork = legCount * (params.offsets.length * 2 * 2 + 1);

  for (let li = 0; li < legCount; li++) {
    const a = waypoints[li];
    const b = waypoints[li + 1];
    const legDist = haversine(a, b);
    if (legDist < 3000) {
      chosenVias.push([]);
      continue; // too short to bother detouring
    }
    const legBase = legCount === 1 ? base : await osrmRoute([a, b], opts, 2);
    opts.onProgress?.(++done, totalWork, legCount > 1 ? `Finding curvy roads · section ${li + 1} of ${legCount}` : 'Finding curvy roads');
    const baseDist = legBase.routes[0].distance;
    const brg = bearing(a, b);

    type Cand = { vias: LatLng[]; route: OsrmRoute };
    const cands: Cand[] = legBase.routes.map((route) => ({ vias: [], route }));

    // Synthetic via points: offset left/right of the straight line at 1/3 and 2/3.
    const viaSets: LatLng[][] = [];
    for (const off of params.offsets) {
      for (const side of [-1, 1]) {
        const o = Math.min(legDist * off, params.maxOffsetM);
        const p1 = destination(destination(a, brg, legDist * 0.5), brg + 90 * side, o);
        viaSets.push([p1]);
        const q1 = destination(destination(a, brg, legDist * 0.33), brg + 90 * side, o * 0.8);
        const q2 = destination(destination(a, brg, legDist * 0.66), brg - 90 * side, o * 0.5);
        viaSets.push([q1, q2]);
      }
    }
    const results = await pool(viaSets, 3, async (vias) => {
      const r = await osrmRoute([a, ...vias, b], opts);
      opts.onProgress?.(++done, totalWork, legCount > 1 ? `Finding curvy roads · section ${li + 1} of ${legCount}` : 'Finding curvy roads');
      return { vias, route: r.routes[0] };
    });
    for (const r of results) if (!(r instanceof Error)) cands.push(r);

    let best = cands[0];
    let bestScore = -Infinity;
    for (const c of cands) {
      const geom = c.route.geometry.coordinates.map(([ln, la]) => [la, ln] as LatLng);
      const s = scoreCandidate({ distanceM: c.route.distance, durationS: c.route.duration, geometry: geom }, baseDist, opts.style);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    chosenVias.push(best.vias);
  }

  const chain: LatLng[] = [waypoints[0]];
  waypoints.slice(1).forEach((w, i) => chain.push(...chosenVias[i], w));
  const final = chain.length === userWps.length ? base : await osrmRoute(chain, opts);
  warnings.push(...final.warnings.filter((w) => !warnings.includes(w)));
  return toRoute(final.routes[0], userWps, chain, opts.style, warnings);
}

export interface RoundTripOptions extends RouteOptions {
  targetKm: number;
  /** Preferred heading for the loop (degrees), or null for "surprise me". */
  heading: number | null;
  seed?: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points on a loop that starts and ends at `start`. */
export function loopWaypoints(start: LatLng, radiusM: number, headingDeg: number, rand: () => number, n = 3): LatLng[] {
  const center = destination(start, headingDeg, radiusM);
  const startAngle = (headingDeg + 180) % 360; // start lies on the circle, opposite the heading
  const pts: LatLng[] = [];
  const dirSign = rand() < 0.5 ? 1 : -1;
  for (let j = 1; j <= n; j++) {
    const ang = startAngle + dirSign * (j * 360) / (n + 1) + (rand() - 0.5) * 30;
    pts.push(destination(center, ang, radiusM * (0.8 + rand() * 0.35)));
  }
  return pts;
}

/**
 * Vias the route only reaches by riding out and straight back the same way: a
 * synthetic point that landed in the hills or at a dead end. Returns their indexes.
 */
export function spurVias(geometry: LatLng[], vias: LatLng[], minSpurM = 350): number[] {
  const step = 50;
  const s = resample(geometry, step);
  if (s.length < 8) return [];
  const out: number[] = [];
  vias.forEach((v, vi) => {
    let m = 0;
    let best = Infinity;
    s.forEach((p, i) => {
      const d = haversine(p, v);
      if (d < best) [best, m] = [d, i];
    });
    // The turnaround is near the via: find the longest stretch that is the same
    // road on the way in and on the way out.
    let longest = 0;
    for (let t = Math.max(1, m - 5); t <= Math.min(s.length - 2, m + 5); t++)
      for (const off of [0, 1]) {
        let k = 1;
        while (t - k >= 0 && t + k + off < s.length && haversine(s[t - k], s[t + k + off]) < 45) k++;
        longest = Math.max(longest, k - 1);
      }
    if (longest * step >= minSpurM) out.push(vi);
  });
  return out;
}

/** Turns at junctions per km: high in towns and traffic, low on open, flowing roads. */
export function junctionTurnsPerKm(r: { distance: number; legs: { steps: { maneuver: { type: string; modifier?: string } }[] }[] }): number {
  let n = 0;
  for (const leg of r.legs)
    for (const st of leg.steps) {
      const { type, modifier } = st.maneuver;
      if ((type === 'turn' || type === 'end of road' || type === 'fork' || type === 'roundabout' || type === 'rotary') && modifier !== 'straight') n++;
    }
  return n / Math.max(1, r.distance / 1000);
}

/** Metres from a point to the nearest road (Infinity if none / error). */
async function roadDistance(p: LatLng, opts: Pick<RouteOptions, 'endpoint' | 'profile' | 'signal'>): Promise<number> {
  try {
    const res = await fetchWithRetry(`${opts.endpoint.replace(/\/$/, '')}/nearest/v1/${opts.profile ?? 'driving'}/${p[1].toFixed(6)},${p[0].toFixed(6)}?number=1`, opts.signal, 2);
    const j = await res.json();
    return j.code === 'Ok' ? (j.waypoints?.[0]?.distance ?? Infinity) : Infinity;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return Infinity;
  }
}

/**
 * Generate a ride of roughly `targetKm` that starts and ends at `start` and
 * prefers flowing, twisty, quiet roads. Close enough is fine (±8 km or 15%):
 * a better road beats hitting the number exactly.
 */
export async function planRoundTrip(start: LatLng, opts: RoundTripOptions): Promise<Route> {
  return (await planRoundTrips(start, opts, 1))[0];
}

/** The best `count` different rides of about `targetKm` from `start`, best first. */
export async function planRoundTrips(start: LatLng, opts: RoundTripOptions, count = 3): Promise<Route[]> {
  const target = opts.targetKm * 1000;
  const rand = mulberry32(opts.seed ?? Date.now());
  const candidates = opts.style === 'fastest' ? 3 : 6;
  // Road distance ≈ 1.3× the circumference of the circle through the vias.
  let radius = target / (2 * Math.PI) / 1.3;
  const style = opts.style === 'fastest' ? 'curvy' : opts.style;
  const total = candidates + 6;
  let done = 0;

  // Calibrate radius with one probe so the rest of the candidates land near the target length.
  const probeHeading = opts.heading ?? rand() * 360;
  const probeVias = loopWaypoints(start, radius, probeHeading, rand);
  const probe = await osrmRoute([start, ...probeVias, start], opts);
  opts.onProgress?.(++done, total, 'Calibrating loop size');
  const ratio = target / Math.max(1000, probe.routes[0].distance);
  radius *= Math.max(0.4, Math.min(2.5, ratio));

  // Which directions have roads at all (not sea, not empty hills)? Aim the
  // loops and the there-and-back rides only that way.
  const reach = (target / 2 / 1.3) * Math.max(0.6, Math.min(1.6, ratio));
  const DIRS = 12;
  const landAt = await pool(Array.from({ length: DIRS }, (_, i) => i), 4, async (i) => {
    const [near, far] = await Promise.all([roadDistance(destination(start, i * 30, radius * 1.2), opts), roadDistance(destination(start, i * 30, reach), opts)]);
    return { h: i * 30, near: near < 1200, far: far < 1200 };
  });
  opts.onProgress?.(++done, total, 'Finding roads around you');
  const dirs = landAt.filter((x): x is { h: number; near: boolean; far: boolean } => !(x instanceof Error));
  const landNear = dirs.filter((d) => d.near).map((d) => d.h);
  const landFar = dirs.filter((d) => d.far).map((d) => d.h);
  // A loop centred on heading h passes ±90° around it: all of that should be land.
  const isLand = (h: number) => landNear.some((x) => Math.abs(((h - x + 540) % 360) - 180) <= 15);
  const loopHeads = Array.from({ length: DIRS }, (_, i) => i * 30).filter((h) => isLand(h) && isLand(h - 60) && isLand(h + 60));
  const pickHead = (list: number[], i: number) => (list.length ? list[(i * 7 + Math.floor(rand() * list.length)) % list.length] : (probeHeading + i * 60) % 360);

  type Spec = { vias: LatLng[]; outBack?: boolean };
  const specs: Spec[] = Array.from({ length: candidates }, (_, i) => {
    const h = opts.heading !== null ? opts.heading + (rand() - 0.5) * 50 : (pickHead(loopHeads, i) + (rand() - 0.5) * 30 + 360) % 360;
    return { vias: loopWaypoints(start, radius * (0.9 + rand() * 0.2), h, rand, rand() < 0.5 ? 3 : 4) };
  });
  // "There and back" along one good road (out to a town, turn round, ride home).
  const outHeads = opts.heading !== null ? [opts.heading - 30, opts.heading + 30] : landFar.length ? landFar : [probeHeading, probeHeading + 180];
  for (const h of opts.heading !== null ? outHeads : outHeads.filter((_, i) => i % Math.max(1, Math.floor(outHeads.length / 3)) === 0).slice(0, 3))
    specs.push({ vias: [destination(start, h, reach)], outBack: true });

  type Cand = { vias: LatLng[]; outBack?: boolean; route: OsrmRoute; warnings: string[] };
  const routeSpec = async (sp: Spec, pre?: Awaited<ReturnType<typeof osrmRoute>>): Promise<Cand> => {
    let r = pre ?? (await osrmRoute([start, ...sp.vias, start], opts));
    let vias = sp.vias;
    // Loop points that landed in the sea or roadless hills, or that the road
    // only reaches as a dead-end spur: ride on without them (twice at most).
    if (!sp.outBack)
      for (let pass = 0; pass < 2; pass++) {
        const geom = r.routes[0].geometry.coordinates.map(([ln, la]) => [la, ln] as LatLng);
        const bad = new Set(spurVias(geom, vias));
        r.snapM.slice(1, -1).forEach((d, i) => d > 1200 && bad.add(i));
        if (!bad.size || bad.size >= vias.length) break;
        vias = vias.filter((_, i) => !bad.has(i));
        r = await osrmRoute([start, ...vias, start], opts);
      }
    opts.onProgress?.(++done, total, 'Exploring roads');
    return { vias, outBack: sp.outBack, route: r.routes[0], warnings: r.warnings };
  };
  const results = await pool(specs, 3, (sp) => routeSpec(sp));
  const probeCand = await routeSpec({ vias: probeVias }, probe).catch(() => ({ vias: probeVias, route: probe.routes[0], warnings: probe.warnings }));
  const all: Cand[] = [probeCand, ...results.filter((r): r is Cand => !(r instanceof Error))];

  const slack = Math.max(0.15, 8000 / target);
  const scored = all.map((c) => {
    const geom = c.route.geometry.coordinates.map(([ln, la]) => [la, ln] as LatLng);
    const lenErr = Math.abs(c.route.distance - target) / target;
    const lenOff = Math.max(0, lenErr - slack);
    // Leaving and coming home on the same main road is normal; only count
    // doubling back away from home.
    const away = geom.filter((p) => haversine(p, start) > 3000);
    const overlap = c.outBack || away.length < 10 ? 0 : overlapRatio(away);
    const spurs = c.outBack ? 0 : spurVias(geom, c.vias).length;
    const curv = curvature(geom).degPerKm;
    const junctions = junctionTurnsPerKm(c.route);
    // Flowing bends score; junction turns (towns, traffic) and doubling back cost.
    const score =
      curv * (style === 'extra-curvy' ? 1.4 : 1) * Math.max(0.2, 1 - 1.8 * overlap) * (c.outBack ? 0.85 : 1) -
      junctions * 30 -
      spurs * 80 -
      lenOff * 400;
    return { c, geom, score };
  });
  scored.sort((a, b) => b.score - a.score);
  // Different rides, not the same road twice: skip one that mostly overlaps a pick.
  const picks: typeof scored = [];
  for (const x of scored) {
    if (picks.length >= count) break;
    const pts = resample(x.geom, 400);
    const same = picks.some((p) => {
      const q = resample(p.geom, 400);
      return pts.filter((a) => q.some((b) => haversine(a, b) < 250)).length / pts.length > 0.6;
    });
    if (!same) picks.push(x);
  }
  return picks.map(({ c }) => {
    const route = toRoute(c.route, [start, start], [start, ...c.vias, start], opts.style, c.warnings);
    route.roundTrip = true;
    return route;
  });
}

/** Remaining route from the current position, used for rerouting during navigation. */
export async function reroute(from: LatLng, remainingVia: LatLng[], opts: RouteOptions): Promise<Route> {
  const r = await osrmRoute([from, ...remainingVia], opts);
  return toRoute(r.routes[0], [from, remainingVia[remainingVia.length - 1]], [from, ...remainingVia], opts.style, r.warnings);
}

/** Which routed-via points are still ahead given distance travelled along the route. */
export function remainingVias(route: Route, alongM: number): LatLng[] {
  const cum = cumulative(route.geometry);
  const ahead: LatLng[] = [];
  const pts = route.routedVia.slice(1);
  // Find each via's position along the geometry (monotonic search).
  let from = 0;
  for (const v of pts) {
    let bestI = from;
    let bestD = Infinity;
    for (let i = from; i < route.geometry.length; i++) {
      const d = haversine(v, route.geometry[i]);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    from = bestI;
    if (cum[bestI] > alongM + 50) ahead.push(v);
  }
  if (!ahead.length) ahead.push(route.routedVia[route.routedVia.length - 1]);
  return ahead;
}
