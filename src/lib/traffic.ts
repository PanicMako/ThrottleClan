// Live traffic via TomTom's free developer tier (user-supplied key):
//  - flow tiles: road colours by current speed vs free-flow speed
//  - traffic-aware travel time + jams along the planned route
import type { LatLng } from './geo';

export const trafficTileUrl = (key: string) =>
  `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}&tileSize=256&thickness=8`;

export interface TrafficInfo {
  travelTimeS: number;
  noTrafficTimeS: number;
  delayS: number;
  jams: { delayS: number; magnitude: number; label: string }[];
  checkedAt: number;
}

/** Ask TomTom for the current travel time through the same points we routed. */
export async function trafficForRoute(points: LatLng[], key: string, opts: { vehicle?: 'motorcycle' | 'car'; departAt?: number; signal?: AbortSignal } = {}): Promise<TrafficInfo> {
  // TomTom allows up to 150 locations; keep endpoints and spread the rest.
  const max = 120;
  const pts = points.length <= max ? points : points.filter((_, i) => i === 0 || i === points.length - 1 || i % Math.ceil(points.length / max) === 0);
  const locs = pts.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(':');
  const qs = new URLSearchParams({
    key,
    traffic: 'true',
    travelMode: opts.vehicle === 'car' ? 'car' : 'motorcycle',
    routeType: 'fastest',
    sectionType: 'traffic',
    computeTravelTimeFor: 'all',
    routeRepresentation: 'summaryOnly',
  });
  if (opts.departAt && opts.departAt > Date.now() + 60_000) qs.set('departAt', new Date(opts.departAt).toISOString().replace(/\.\d+Z$/, 'Z'));
  const res = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${locs}/json?${qs}`, { signal: opts.signal });
  if (res.status === 403 || res.status === 401) throw new Error('TomTom key rejected — check it in Settings → Live traffic');
  if (!res.ok) throw new Error(`Traffic lookup failed (${res.status})`);
  const json = await res.json();
  const r = json.routes?.[0];
  if (!r) throw new Error('No traffic data for this route');
  const sum = r.summary;
  const jams = (r.sections ?? [])
    .filter((s: any) => s.sectionType === 'TRAFFIC')
    .map((s: any) => ({
      delayS: s.delayInSeconds ?? 0,
      magnitude: s.magnitudeOfDelay ?? 0,
      label: s.tec?.causes?.map((c: any) => c.mainCauseCode).length ? trafficCause(s.tec.causes[0].mainCauseCode) : s.simpleCategory ?? 'Traffic',
    }));
  return {
    travelTimeS: sum.travelTimeInSeconds,
    noTrafficTimeS: sum.noTrafficTravelTimeInSeconds ?? sum.travelTimeInSeconds - (sum.trafficDelayInSeconds ?? 0),
    delayS: sum.trafficDelayInSeconds ?? 0,
    jams,
    checkedAt: Date.now(),
  };
}

const CAUSES: Record<number, string> = { 1: 'Congestion', 2: 'Accident', 3: 'Roadworks', 4: 'Narrow lanes', 5: 'Road closed', 8: 'Weather', 9: 'Flooding', 14: 'Broken-down vehicle', 19: 'Event' };
export const trafficCause = (code: number) => CAUSES[code] ?? 'Traffic';
