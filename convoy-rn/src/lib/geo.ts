// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Geometry helpers: distances, bearings, polyline projection and the
// curvature metric that powers "curvy route" ranking.
export type LatLng = [number, number];

const R = 6371008.8; // mean Earth radius (m)
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a: LatLng, b: LatLng): number {
  const φ1 = toRad(a[0]);
  const φ2 = toRad(b[0]);
  const Δλ = toRad(b[1] - a[1]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Point at `distance` metres from `from` along `bearingDeg`. */
export function destination(from: LatLng, bearingDeg: number, distance: number): LatLng {
  const δ = distance / R;
  const θ = toRad(bearingDeg);
  const φ1 = toRad(from[0]);
  const λ1 = toRad(from[1]);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [toDeg(φ2), ((toDeg(λ2) + 540) % 360) - 180];
}

/** Signed smallest angle from heading a to heading b, in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function polylineLength(pts: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
  return d;
}

/** Cumulative distance at each vertex. */
export function cumulative(pts: LatLng[]): number[] {
  const out = new Array<number>(pts.length);
  out[0] = 0;
  for (let i = 1; i < pts.length; i++) out[i] = out[i - 1] + haversine(pts[i - 1], pts[i]);
  return out;
}

/** Resample a polyline at a fixed spacing — makes curvature independent of vertex density. */
export function resample(pts: LatLng[], spacing: number): LatLng[] {
  if (pts.length < 2) return pts.slice();
  const out: LatLng[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = haversine(a, b);
    if (seg === 0) continue;
    let pos = spacing - carry;
    while (pos <= seg) {
      const f = pos / seg;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      pos += spacing;
    }
    carry = seg - (pos - spacing);
  }
  const last = pts[pts.length - 1];
  if (haversine(out[out.length - 1], last) > spacing * 0.25) out.push(last);
  return out;
}

export interface CurvatureStats {
  /** Total "twistiness": degrees of heading change per km, counting only real bends. */
  degPerKm: number;
  /** Number of distinct bends (heading change > 15° within ~100 m). */
  bends: number;
  /** 0–100 score used in the UI. */
  score: number;
  /** Fraction of route distance spent in bends. */
  curvyShare: number;
}

/**
 * Curvature metric. We resample every 25 m and sum heading changes between
 * consecutive samples, but:
 *  - ignore changes > 100° per step (junction turns, U-turns aren't "twisties");
 *  - ignore changes < 2° (GPS/geometry noise on straights).
 * Result is normalised per km so long and short routes are comparable.
 */
export function curvature(pts: LatLng[]): CurvatureStats {
  const spacing = 25;
  const s = resample(pts, spacing);
  if (s.length < 3) return { degPerKm: 0, bends: 0, score: 0, curvyShare: 0 };
  let total = 0;
  let curvySteps = 0;
  let bends = 0;
  // A "bend" is a run of consecutive steps turning the same way totalling > 15°.
  let run = 0;
  let runSign = 0;
  const endRun = () => {
    if (run > 15) bends++;
    run = 0;
    runSign = 0;
  };
  let prev = bearing(s[0], s[1]);
  for (let i = 1; i < s.length - 1; i++) {
    const h = bearing(s[i], s[i + 1]);
    const signed = angleDiff(prev, h);
    const d = Math.abs(signed);
    prev = h;
    if (d > 100 || d < 2) {
      endRun();
      continue;
    }
    total += d;
    curvySteps++;
    const sign = Math.sign(signed);
    if (runSign !== 0 && sign !== runSign) endRun();
    runSign = sign;
    run += d;
  }
  endRun();
  const km = Math.max(0.001, ((s.length - 1) * spacing) / 1000);
  const degPerKm = total / km;
  // ~40°/km is a motorway, ~150 is a decent B-road, 400+ is an alpine pass.
  const score = Math.round(100 * (1 - Math.exp(-degPerKm / 220)));
  return { degPerKm, bends, score, curvyShare: curvySteps / (s.length - 2) };
}

export interface Projection {
  /** Index of segment start vertex. */
  index: number;
  point: LatLng;
  /** Distance from query point to the polyline (m). */
  distance: number;
  /** Distance along the polyline from its start (m). */
  along: number;
}

/**
 * Project a point onto a polyline. Uses a local equirectangular approximation
 * per segment, accurate to well under a metre at road scales.
 * `hint` limits the search window around a previous index for speed.
 */
export function projectOnPolyline(p: LatLng, pts: LatLng[], cum?: number[], hint?: number, window = 400): Projection {
  const c = cum ?? cumulative(pts);
  let best: Projection = { index: 0, point: pts[0], distance: Infinity, along: 0 };
  const lo = hint === undefined ? 0 : Math.max(0, hint - 20);
  const hi = hint === undefined ? pts.length - 1 : Math.min(pts.length - 1, hint + window);
  const kx = Math.cos(toRad(p[0])) * 111320;
  const ky = 110540;
  for (let i = lo; i < hi; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const ax = (a[1] - p[1]) * kx;
    const ay = (a[0] - p[0]) * ky;
    const bx = (b[1] - p[1]) * kx;
    const by = (b[0] - p[0]) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : -(ax * dx + ay * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dist = Math.hypot(px, py);
    if (dist < best.distance) {
      best = {
        index: i,
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        distance: dist,
        along: c[i] + (c[i + 1] - c[i]) * t,
      };
    }
  }
  // If a windowed search failed badly, fall back to a full scan.
  if (hint !== undefined && best.distance > 200 && (lo > 0 || hi < pts.length - 1)) return projectOnPolyline(p, pts, c);
  return best;
}

/** Point at a given distance along a polyline (for simulation). */
export function pointAlong(pts: LatLng[], cum: number[], along: number): { point: LatLng; heading: number; index: number } {
  if (along <= 0) return { point: pts[0], heading: bearing(pts[0], pts[1] ?? pts[0]), index: 0 };
  const total = cum[cum.length - 1];
  if (along >= total) {
    const n = pts.length;
    return { point: pts[n - 1], heading: bearing(pts[n - 2] ?? pts[n - 1], pts[n - 1]), index: n - 2 };
  }
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= along) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo];
  const f = seg === 0 ? 0 : (along - cum[lo]) / seg;
  const a = pts[lo];
  const b = pts[hi];
  return { point: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], heading: bearing(a, b), index: lo };
}

/** Douglas–Peucker simplification (tolerance in metres) – used for sharing routes. */
export function simplify(pts: LatLng[], tolerance: number): LatLng[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = projectOnPolyline(pts[i], [pts[s], pts[e]], [0, haversine(pts[s], pts[e])]).distance;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tolerance && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

export function boundsOf(pts: LatLng[]): [LatLng, LatLng] {
  let s = 90, w = 180, n = -90, e = -180;
  for (const [la, ln] of pts) {
    if (la < s) s = la;
    if (la > n) n = la;
    if (ln < w) w = ln;
    if (ln > e) e = ln;
  }
  return [[s, w], [n, e]];
}

export const fmtDist = (m: number, units: 'metric' | 'imperial' = 'metric'): string => {
  if (units === 'imperial') {
    const mi = m / 1609.344;
    if (mi < 0.1) return `${Math.round(m * 3.28084 / 10) * 10} ft`;
    return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
  }
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${m < 10000 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`;
};

export const fmtDuration = (s: number): string => {
  // Round the total first, so 59.6 min reads "1 h 00 min", never "0 h 60 min" / "1 h 60 min".
  const total = Math.round(s / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h ${m.toString().padStart(2, '0')} min` : `${m} min`;
};

/** Compact form for tight spots (stat tiles, five-across summaries): "6h 50m", "45m". */
export const fmtDurationShort = (s: number): string => {
  const total = Math.round(s / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
};

export const fmtSpeed = (kmh: number, units: 'metric' | 'imperial' = 'metric') =>
  units === 'imperial' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`;
