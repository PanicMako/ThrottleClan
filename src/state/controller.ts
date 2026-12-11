// Glue between services (location, routing, navigation, group, voice,
// music) and the app state. UI components call these functions.
import { currentPosition } from '../lib/native';
import { library } from '../lib/library';
import { getState, setState, updatePlan, toast, uid, type SavedRoute, type Waypoint } from './app';
import { planRoute, planRoundTrip, planRoundTrips, reroute, remainingVias, type Route, type RouteOptions } from '../lib/routing';
import { Navigator } from '../lib/navigation';
import { location, type Fix } from '../lib/location';
import { RideRecorder, type Ride } from '../lib/recorder';
import { deletePhotos } from '../lib/photos';
import { group } from '../lib/groupClient';
import { VoiceMesh } from '../lib/voice';
import { say, configureSpeech, speechEvents } from '../lib/speech';
import { photonReverse, placeName, type PlaceHit } from '../lib/geocode';
import { scheduleTrip, findPlacesForStops, STOP_META, VEHICLE_PRESETS, type TripPlan, type TripSettings, type TripStop, type Vehicle } from '../lib/trip';
import { forecastAt, weatherAdvice } from '../lib/weather';
import { trafficForRoute } from '../lib/traffic';
import { sunTimes } from '../lib/sun';
import { bearing, haversine, simplify, type LatLng, fmtDist, projectOnPolyline } from '../lib/geo';
import { desktop, saveTextFile, openFile, store } from '../lib/platform';
import { music, type Track } from '../lib/music';
import { keepAwake } from '../lib/native';
import { toGpx, parseGpx, thinToWaypoints } from '../lib/gpx';
import type { HazardKind } from '../../shared/protocol';
import { spotify } from '../lib/spotify';

export const voice = new VoiceMesh(group);
export const recorder = new RideRecorder();
let navigator_: Navigator | null = null;
let planAbort: AbortController | null = null;
let lastReroute = 0;
let simCtl: { setMultiplier: (m: number) => void } | undefined;

const routeOpts = (signal?: AbortSignal): RouteOptions => {
  const { plan, settings } = getState();
  return {
    style: plan.style,
    avoidHighways: plan.avoidHighways,
    avoidTolls: plan.avoidTolls,
    avoidFerries: plan.avoidFerries,
    endpoint: settings.routingUrl,
    signal,
    onProgress: (done, total, label) => updatePlan({ planning: { done, total, label } }),
  };
};

// ------------------------------------------------------------------ planning
export async function planCurrent() {
  const { plan, fix } = getState();
  planAbort?.abort();
  const ac = new AbortController();
  planAbort = ac;
  updatePlan({ planning: { done: 0, total: 1, label: 'Routing…' }, error: null });
  try {
    let route: Route;
    if (plan.mode === 'loop') {
      const start = plan.waypoints[0]?.point ?? (fix ? ([fix.lat, fix.lng] as LatLng) : null);
      if (!start) throw new Error('Set a start point (click the map or search) for the round trip.');
      route = await planRoundTrip(start, { ...routeOpts(ac.signal), targetKm: plan.loopKm, heading: plan.loopHeading });
    } else {
      if (plan.waypoints.length < 2) {
        updatePlan({ planning: null, route: null });
        return;
      }
      route = await planRoute(plan.waypoints.map((w) => w.point), routeOpts(ac.signal));
    }
    if (ac.signal.aborted) return;
    updatePlan({ route, planning: null, trip: null, traffic: null });
    void checkTraffic();
    route.warnings.forEach((w) => toast(w, 'info'));
    // Anything longer than a day ride gets an itinerary straight away.
    if (route.durationS * getState().settings.tripPace > 5 * 3600) planTrip();
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    updatePlan({ planning: null, error: (e as Error).message });
  }
}

/** A ready-made ride idea for Home. */
export interface RideIdea {
  route: Route;
  start: LatLng;
  name: string;
  outBack: boolean;
}
const ideaCache = new Map<string, Promise<RideIdea[]>>();

/** A few different rides of about `km` from where you are, fast (cached per place and distance). */
export function suggestRides(km: number): Promise<RideIdea[]> | null {
  const { fix, plan, settings } = getState();
  const start = fix ? ([fix.lat, fix.lng] as LatLng) : (plan.waypoints[0]?.point ?? null);
  if (!start) return null;
  const key = `${start[0].toFixed(2)},${start[1].toFixed(2)}:${km}`;
  let p = ideaCache.get(key);
  if (!p) {
    p = (async () => {
      const routes = await planRoundTrips(start, { ...routeOpts(), onProgress: undefined, style: 'curvy', targetKm: km, heading: null, seed: Math.round(start[0] * 1000 + km) }, 3);
      return Promise.all(
        routes.map(async (route) => {
          const vias = route.routedVia.slice(1, -1);
          const outBack = vias.length === 1;
          // Name it after the farthest place it reaches.
          const far = route.geometry.reduce((a, b) => (haversine(b, start) > haversine(a, start) ? b : a), start);
          const town = await placeName(settings.photonUrl, far);
          const dir = compass(bearing(start, far));
          return { route, start, outBack, name: town ? `${outBack ? 'To' : 'Via'} ${town.split(',')[0]}` : `${outBack ? 'Out' : 'Loop'} ${dir}` };
        }),
      );
    })();
    ideaCache.set(key, p);
    p.catch(() => ideaCache.delete(key));
  }
  return p;
}

const compass = (deg: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((deg % 360) + 360) % 360 / 45) % 8];

/** Load a ride idea into the planner and show it on the map. */
export function openRideIdea(idea: RideIdea, km: number) {
  planAbort?.abort();
  updatePlan({
    mode: 'loop',
    style: 'curvy',
    loopKm: km,
    waypoints: [{ id: `w${Date.now()}`, point: idea.start, label: 'Start' }],
    route: idea.route,
    name: idea.name,
    trip: null,
    tripPlaces: null,
    traffic: null,
    planning: null,
    error: null,
  });
  setState({ tab: 'plan' });
}

export function cancelPlanning() {
  planAbort?.abort();
  updatePlan({ planning: null });
}

export async function addWaypoint(point: LatLng, as: 'start' | 'via' | 'end' = 'end', label?: string) {
  const { plan, settings } = getState();
  const wp: Waypoint = { id: uid(), point, label: label ?? `${point[0].toFixed(4)}, ${point[1].toFixed(4)}` };
  let wps = [...plan.waypoints];
  if (plan.mode === 'loop') wps = [wp];
  else if (as === 'start') wps = wps.length ? [wp, ...wps.slice(1)] : [wp];
  else if (as === 'via' && wps.length >= 2) wps.splice(wps.length - 1, 0, wp);
  else wps.push(wp);
  updatePlan({ waypoints: wps });
  if (!label) {
    photonReverse(settings.photonUrl, point).then((name) =>
      updatePlan({ waypoints: getState().plan.waypoints.map((w) => (w.id === wp.id ? { ...w, label: name } : w)) }),
    );
  }
  if (plan.mode === 'ab' && wps.length >= 2) await planCurrent();
}

/** Google-Maps-style slots: 0 = From, last = To, between = stops.
 *  Setting "To" with no "From" starts from the rider's position. */
export async function setSlot(slot: 'from' | 'to' | number, point: LatLng, label: string) {
  const { plan, fix } = getState();
  let wps = [...plan.waypoints];
  const wp: Waypoint = { id: uid(), point, label };
  if (plan.mode === 'loop') wps = [wp];
  else if (slot === 'from') wps = wps.length ? [wp, ...wps.slice(1)] : [wp];
  else if (slot === 'to') {
    if (wps.length === 0) wps = fix ? [{ id: uid(), point: [fix.lat, fix.lng], label: 'Your location' }, wp] : [wp];
    else if (wps.length === 1) wps = [...wps, wp];
    else wps[wps.length - 1] = wp;
  } else wps[slot] = wp;
  updatePlan({ waypoints: wps, route: null });
  if (plan.mode === 'loop' || wps.length >= 2) await planCurrent();
}

/** Reverse the trip: To becomes From. */
export function swapEnds() {
  const wps = [...getState().plan.waypoints];
  if (wps.length < 2) return;
  wps.reverse();
  updatePlan({ waypoints: wps });
  void planCurrent();
}

/** "Your location" as the From slot. */
export function fromMyLocation() {
  const { fix } = getState();
  if (!fix) return false;
  void setSlot('from', [fix.lat, fix.lng], 'Your location');
  return true;
}

export function moveWaypoint(id: string, point: LatLng) {
  const { plan, settings } = getState();
  updatePlan({ waypoints: plan.waypoints.map((w) => (w.id === id ? { ...w, point } : w)) });
  photonReverse(settings.photonUrl, point).then((name) =>
    updatePlan({ waypoints: getState().plan.waypoints.map((w) => (w.id === id ? { ...w, label: name } : w)) }),
  );
  if (plan.mode === 'ab') void planCurrent();
}

export function removeWaypoint(id: string) {
  updatePlan({ waypoints: getState().plan.waypoints.filter((w) => w.id !== id) });
  if (getState().plan.waypoints.length >= 2) void planCurrent();
  else updatePlan({ route: null });
}

export function reorderWaypoint(id: string, dir: -1 | 1) {
  const wps = [...getState().plan.waypoints];
  const i = wps.findIndex((w) => w.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= wps.length) return;
  [wps[i], wps[j]] = [wps[j], wps[i]];
  updatePlan({ waypoints: wps });
  void planCurrent();
}

export function clearPlan() {
  cancelPlanning();
  tripAbort?.abort();
  updatePlan({ waypoints: [], route: null, error: null, name: '', trip: null, tripPlaces: null, tripDays: null });
  setState({ pins: [], place: null });
}

// ------------------------------------------------------------------ trip itinerary
let tripAbort: AbortController | null = null;
const hhmm = (s: string, fallback: number) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

/** Next sensible departure: today at the day-start time if still ahead, else tomorrow. */
export function defaultDeparture(): number {
  const { settings } = getState();
  const d = new Date();
  const start = hhmm(settings.tripDayStart, 420);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  if (nowMin > start - 30) d.setDate(d.getDate() + 1);
  d.setHours(Math.floor(start / 60), start % 60, 0, 0);
  return d.getTime();
}

/** Build the break / fuel / lunch / overnight schedule for the current route, then find real places. */
/** The scheduler settings for this route and your answers; `daysOverride` previews another day count. */
export function tripConfig(departAt?: number, daysOverride?: number | null): TripSettings | null {
  const { plan, settings } = getState();
  const route = plan.route;
  if (!route) return null;
  const dep = departAt ?? plan.tripDepartAt ?? defaultDeparture();
  const style = settings.tripStyle ?? 'comfy';
  const tripDays = daysOverride === undefined ? plan.tripDays : daysOverride;
  // "Finish in N days": share the riding evenly and let each day run late
  // enough to fit it (no sunset cut-off when you ask for long days).
  const perDay = tripDays ? (route.durationS * settings.tripPace) / 3600 / tripDays : 0;
  const days = perDay
    ? tripDays === 1
      ? { maxRideHoursPerDay: 24, rideUntilMin: 48 * 60, daylight: false }
      : { maxRideHoursPerDay: Math.max(2, perDay + 0.25), rideUntilMin: perDay > 9 ? 23 * 60 + 30 : 21 * 60, daylight: perDay <= 7 && settings.tripDaylight, ...(perDay > 10 ? { dayStartMin: 5 * 60 } : {}) }
    : {};
  const loose = !tripDays && style !== 'comfy';
  return {
    departAt: dep,
    breakEveryMin: settings.tripBreakEveryMin,
    breakMin: settings.tripBreakMin,
    tankRangeKm: settings.tripTankKm,
    fuelMin: 10,
    lunch: settings.tripLunch,
    lunchAtMin: hhmm(settings.tripLunchAt, 750),
    lunchMin: 45,
    // "In one go": only breaks, fuel and food, no night stop. "Easy": short days.
    maxRideHoursPerDay: loose && style === 'onego' ? 24 : loose && style === 'easy' ? Math.min(5, settings.tripMaxHours) : settings.tripMaxHours,
    rideUntilMin: loose && style === 'onego' ? 48 * 60 : hhmm(settings.tripRideUntil, 1110),
    dayStartMin: hhmm(settings.tripDayStart, 420),
    pace: settings.tripPace,
    daylight: loose && style === 'onego' ? false : settings.tripDaylight,
    ...days,
    overnights: tripDays === 1 ? [] : (plan.tripOvernights ?? []).flatMap((o) => {
      const pr = projectOnPolyline(o.point, route.geometry);
      // Towns well off this route are ignored (the route changed since).
      return pr.distance < 40_000 ? [{ alongM: pr.along, label: o.label, restDays: o.restDays }] : [];
    }),
  };
}

/** What a trip would look like with N days (or your pace), without changing the plan. */
export function previewTrip(days: number | null): TripPlan | null {
  const route = getState().plan.route;
  const cfg = tripConfig(undefined, days);
  return route && cfg ? scheduleTrip(route, cfg) : null;
}

export function planTrip(departAt?: number) {
  const route = getState().plan.route;
  const cfg = tripConfig(departAt);
  if (!route || !cfg) return;
  const dep = cfg.departAt;
  const trip = scheduleTrip(route, cfg);
  updatePlan({ trip, tripDepartAt: dep });
  void lookupTripPlaces(trip);
}

async function lookupTripPlaces(trip: TripPlan) {
  tripAbort?.abort();
  const ac = new AbortController();
  tripAbort = ac;
  const route = getState().plan.route;
  if (!route) return;
  const n = trip.stops.length - 2;
  if (n <= 0) return;
  updatePlan({ tripPlaces: { done: 0, total: n } });
  try {
    await findPlacesForStops(trip, route, {
      signal: ac.signal,
      photonUrl: getState().settings.photonUrl,
      hotelBudget: getState().settings.tripHotelBudget ?? 'any',
      onProgress: (done, total) => {
        if (ac.signal.aborted || getState().plan.trip?.id !== trip.id) return;
        // New object so the itinerary re-renders with the place found.
        updatePlan({ trip: { ...trip, stops: [...trip.stops] }, tripPlaces: done >= total ? null : { done, total } });
      },
    });
  } catch {
    /* aborted */
  }
  // Forecast at every stop's arrival time (one request for all points).
  try {
    if (!ac.signal.aborted && getState().plan.trip?.id === trip.id) {
      const cur = getState().plan.trip!;
      const ws = await forecastAt(cur.stops.map((s) => ({ p: s.poi?.point ?? s.point, at: s.arriveAt })), ac.signal);
      const vehicle = getState().settings.tripVehicle;
      const stops = cur.stops.map((s, i) => ({ ...s, weather: ws[i], advice: ws[i] ? weatherAdvice(ws[i]!, vehicle) : null }));
      // Arriving after dark is worth a heads-up on a bike.
      const end = stops[stops.length - 1];
      const sun = sunTimes(end.point, end.arriveAt);
      if (sun && end.arriveAt > sun.sunset && vehicle === 'motorcycle') end.advice = `Arrives ${Math.round((end.arriveAt - sun.sunset) / 60000)} min after sunset — leave a little earlier if you can`;
      if (!ac.signal.aborted && getState().plan.trip?.id === trip.id) updatePlan({ trip: { ...cur, stops } });
    }
  } catch {
    /* forecast is a nice-to-have */
  } finally {
    if (tripAbort === ac) {
      tripAbort = null;
      updatePlan({ tripPlaces: null });
    }
  }
}

/** Live traffic for the planned route (needs a TomTom key). */
export async function checkTraffic() {
  const { plan, settings } = getState();
  const route = plan.route;
  if (!route || !settings.tomtomKey) return;
  try {
    const info = await trafficForRoute(route.routedVia.length >= 2 ? route.routedVia : route.waypoints, settings.tomtomKey, { vehicle: settings.tripVehicle, departAt: plan.tripDepartAt ?? undefined });
    if (getState().plan.route === route) updatePlan({ traffic: info });
  } catch (e) {
    if (getState().plan.route === route) updatePlan({ traffic: { travelTimeS: 0, noTrafficTimeS: 0, delayS: 0, jams: [], checkedAt: Date.now(), error: (e as Error).message } });
  }
}

/** Switch car / motorcycle: applies research-based break, tank and day presets, then re-plans. */
export function setTripVehicle(v: Vehicle) {
  const p = VEHICLE_PRESETS[v];
  setState((s) => ({
    settings: { ...s.settings, tripVehicle: v, tripBreakEveryMin: p.breakEveryMin, tripBreakMin: p.breakMin, tripTankKm: p.tankRangeKm, tripMaxHours: p.maxRideHoursPerDay, tripPace: p.pace, tripDaylight: p.daylight },
  }));
  if (getState().plan.trip) planTrip();
}

/** Swap a stop's chosen place for one of its alternatives. */
export function chooseStopPlace(stopId: string, poiId: string) {
  const trip = getState().plan.trip;
  if (!trip) return;
  const stops = trip.stops.map((s) => (s.id === stopId ? { ...s, poi: s.options?.find((o) => o.id === poiId) ?? s.poi } : s));
  updatePlan({ trip: { ...trip, stops } });
}

/** Make the chosen trip stops real via points, so navigation takes you to the pump / hotel. */
export async function routeViaTripStops() {
  const { plan } = getState();
  if (!plan.trip || plan.mode !== 'ab') return;
  const pts = plan.waypoints.map((w) => ({ ...w }));
  const user = plan.waypoints.map((w) => w.point);
  const route = plan.route!;
  // Insert each stop between the user waypoints it falls between (by distance along the route).
  const stops = plan.trip.stops.filter((s) => s.kind !== 'start' && s.kind !== 'end');
  const legEnds = user.slice(1).map((p) => projectAlong(route.geometry, p));
  const out: Waypoint[] = [pts[0]];
  let si = 0;
  for (let li = 0; li < legEnds.length; li++) {
    while (si < stops.length && stops[si].alongM <= legEnds[li]) {
      const s = stops[si++];
      const p = s.poi?.point ?? s.point;
      out.push({ id: uid(), point: p, label: `${STOP_META[s.kind].icon} ${s.poi?.name ?? STOP_META[s.kind].label}` });
    }
    out.push(pts[li + 1]);
  }
  const dep = plan.tripDepartAt;
  updatePlan({ waypoints: out, style: plan.style === 'fastest' ? 'fastest' : plan.style });
  await planCurrent();
  if (dep) planTrip(dep);
}

function projectAlong(geom: LatLng[], p: LatLng): number {
  let best = Infinity;
  let along = 0;
  let acc = 0;
  for (let i = 0; i < geom.length; i++) {
    if (i > 0) acc += haversine(geom[i - 1], geom[i]);
    const d = haversine(geom[i], p);
    if (d < best) {
      best = d;
      along = acc;
    }
  }
  return along;
}

export async function exportTripGpx(route: Route, trip: TripPlan | null, name: string) {
  const pois = (trip?.stops ?? [])
    .filter((s) => s.kind !== 'start' && s.kind !== 'end')
    .map((s) => {
      const p = s.poi?.point ?? s.point;
      const what = [s.kind, ...s.also].map((k) => STOP_META[k].label).join(' + ');
      return { lat: p[0], lng: p[1], name: `Day ${s.day} ${what}${s.poi ? ` – ${s.poi.name}` : ''}`, desc: `Arrive ${new Date(s.arriveAt).toLocaleString()}`, sym: s.kind === 'fuel' || s.also.includes('fuel') ? 'Gas Station' : s.kind === 'overnight' ? 'Lodging' : 'Restaurant', time: s.arriveAt };
    });
  const path = await saveTextFile(`${name || 'route'}.gpx`.replace(/[^\w.\- ]+/g, '_'), toGpx({ name, waypoints: route.waypoints, geometry: route.geometry, pois }), 'gpx', 'GPX');
  if (path) toast('GPX exported', 'success');
}

/** Show a place card for a search hit / dropped pin. */
export function showPlace(p: PlaceHit | null, dropped = false) {
  setState({ place: p ? { ...p, dropped } : null });
}

export function focusStop(s: TripStop) {
  const p = s.poi?.point ?? s.point;
  setState({ place: { id: s.id, name: s.poi?.name ?? STOP_META[s.kind].label, detail: s.poi?.tags['addr:full'] ?? '', point: p, category: 'trip', kind: s.kind }, follow: false });
}

export function saveCurrentRoute(name: string) {
  const r = getState().plan.route;
  if (!r) return;
  const saved: SavedRoute = { id: uid(), name: name || 'Untitled route', createdAt: Date.now(), route: r };
  setState((s) => ({ savedRoutes: [saved, ...s.savedRoutes] }));
  toast(`Saved "${saved.name}"`, 'success');
}

export function loadSavedRoute(saved: SavedRoute) {
  updatePlan({
    route: saved.route,
    name: saved.name,
    mode: saved.route.roundTrip ? 'loop' : 'ab',
    waypoints: saved.route.waypoints.slice(0, saved.route.roundTrip ? 1 : undefined).map((p, i, a) => ({
      id: uid(),
      point: p,
      label: i === 0 ? 'Start' : i === a.length - 1 ? 'Destination' : `Stop ${i}`,
    })),
  });
  setState({ tab: 'plan' });
}

export async function exportRouteGpx(route: Route, name: string) {
  return exportTripGpx(route, getState().plan.route === route ? getState().plan.trip : null, name);
}

export async function importGpx() {
  const f = await openFile(['gpx'], 'GPX files');
  if (!f?.text) return;
  try {
    const g = parseGpx(f.text);
    const pts = g.waypoints.length >= 2 ? g.waypoints : thinToWaypoints(g.track.map((p) => [p.lat, p.lng] as LatLng), 24);
    if (pts.length < 2) throw new Error('No route or track points found');
    updatePlan({
      mode: 'ab',
      name: g.name,
      waypoints: pts.map((p, i) => ({ id: uid(), point: p, label: i === 0 ? 'Start' : i === pts.length - 1 ? 'Destination' : `Point ${i}` })),
      style: 'fastest',
    });
    toast(`Imported "${g.name}" (${pts.length} points)`, 'success');
    await planCurrent();
  } catch (e) {
    toast(`Import failed: ${(e as Error).message}`, 'error');
  }
}

// ------------------------------------------------------------------ navigation
/** True while a recording was started by navigation, so ending navigation also saves the ride. */
let navRecording = false;

export function startNavigation(route: Route) {
  navigator_ = new Navigator(route);
  setState({ nav: { route, state: null, rerouting: false }, tab: 'ride', follow: true });
  void keepAwake(true);
  if (!getState().locStatus.source) location.startSystem();
  say(route.roundTrip ? `Starting round trip of ${fmtDist(route.distanceM)}` : `Route to destination, ${fmtDist(route.distanceM)}`);
  if (getState().settings.autoRecord && !recorder.recording) {
    startRecording();
    navRecording = true;
  }
  if (!getState().fix || getState().locStatus.state === 'idle') location.startSystem();
}

export function stopNavigation() {
  navigator_ = null;
  setState({ nav: null });
  void keepAwake(false);
  if (navRecording && recorder.recording) stopRecording(getState().plan.name || undefined);
  navRecording = false;
}

export function simulateRoute(route: Route) {
  const s = getState().settings;
  simCtl = location.simulate(route.geometry, { speedKmh: s.simSpeedKmh, multiplier: s.simMultiplier });
}
export const setSimMultiplier = (m: number) => simCtl?.setMultiplier(m);

async function maybeReroute(fix: Fix) {
  const nav = getState().nav;
  if (!nav || nav.rerouting || Date.now() - lastReroute < 15000) return;
  lastReroute = Date.now();
  setState({ nav: { ...nav, rerouting: true } });
  say('Recalculating', 'urgent');
  try {
    const along = nav.state?.alongM ?? 0;
    const r = await reroute([fix.lat, fix.lng], remainingVias(nav.route, along), routeOpts());
    r.roundTrip = nav.route.roundTrip;
    navigator_ = new Navigator(r);
    setState({ nav: { route: r, state: null, rerouting: false } });
  } catch (e) {
    setState({ nav: { ...nav, rerouting: false } });
    toast(`Reroute failed: ${(e as Error).message}`, 'error');
  }
}

// ------------------------------------------------------------------ recording
export function startRecording() {
  recorder.start();
  setState({ recording: { active: true, paused: false } });
}
export function pauseRecording(p: boolean) {
  if (p) recorder.pause();
  else recorder.resume();
  setState({ recording: { active: true, paused: p } });
}
export function stopRecording(name?: string) {
  const code = group.state.room?.code;
  const ride = recorder.stop(name || `Ride ${new Date().toLocaleString()}`, code);
  setState({ recording: { active: false, paused: false } });
  navRecording = false;
  if (ride) {
    ride.visibility = getState().settings.rideVisibility;
    setState((s) => ({ rides: [ride, ...s.rides], rideDone: ride.id }));
  } else toast('Ride too short to save', 'info');
}
export const deleteRide = (id: string) => {
  void deletePhotos(getState().rides.find((r) => r.id === id)?.photos);
  setState((s) => ({ rides: s.rides.filter((r) => r.id !== id) }));
};
export const updateRide = (id: string, p: Partial<Ride>) => setState((s) => ({ rides: s.rides.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

/** A past trip with no GPS track: name, dates, distance, photos. */
export function logTrip(t: { name: string; from?: string; to?: string; startedAt: number; days: number; km: number }): Ride {
  const durationS = Math.round((t.km / 45) * 3600);
  const ride: Ride = {
    id: `trip_${Date.now().toString(36)}`,
    name: t.name || [t.from, t.to].filter(Boolean).join(' → ') || 'My trip',
    startedAt: t.startedAt,
    endedAt: t.startedAt + Math.max(1, t.days) * 86400000,
    points: [],
    stats: { distanceM: t.km * 1000, durationS, movingS: durationS, maxSpeedKmh: 0, avgMovingKmh: t.km ? 45 : 0, curvatureScore: 0 },
    manual: true,
    from: t.from,
    to: t.to,
    photos: [],
    visibility: getState().settings.rideVisibility,
  };
  setState((s) => ({ rides: [ride, ...s.rides].sort((a, b) => b.startedAt - a.startedAt) }));
  return ride;
}
export async function exportRideGpx(ride: Ride) {
  await saveTextFile(
    `${ride.name}.gpx`.replace(/[^\w.\- ]+/g, '_'),
    toGpx({ name: ride.name, track: ride.points.map(([lat, lng, time]) => ({ lat, lng, time })) }),
    'gpx',
    'GPX',
  );
}

// ------------------------------------------------------------------ group
export function groupProfile() {
  const s = getState().settings;
  return { name: s.riderName || 'Rider', bike: s.bike, color: s.color, };
}

export function shareRouteWithGroup(route: Route, name: string) {
  group.shareRoute({
    name: name || 'Group route',
    geometry: simplify(route.geometry, 4),
    waypoints: route.routedVia,
    distanceM: route.distanceM,
    durationS: route.durationS,
  });
}

export function reportHazard(kind: HazardKind, at?: LatLng, note?: string) {
  const fix = getState().fix;
  const p = at ?? (fix ? ([fix.lat, fix.lng] as LatLng) : null);
  if (!p) return toast('No position for the hazard yet', 'error');
  group.hazard(kind, p[0], p[1], note);
  setState({ pickHazardAt: null });
  toast('Hazard shared with the group', 'success');
}

// ------------------------------------------------------------------ wiring
const announcedStops = new Set<string>();
function onFix(fix: Fix) {
  setState({ fix });
  const s = getState();
  if (s.settings.shareLocation) group.publishPosition({ lat: fix.lat, lng: fix.lng, speedKmh: fix.speedKmh, heading: fix.heading, accuracy: fix.accuracy, ts: fix.ts });
  recorder.add(fix);
  if (navigator_ && s.nav) {
    const { state: ns, say: lines } = navigator_.update([fix.lat, fix.lng], fix.speedKmh, fix.accuracy);
    setState({ nav: { ...s.nav, state: ns } });
    lines.forEach((l) => say(l.text));
    if (ns.offRoute && fix.source !== 'manual') void maybeReroute(fix);
    if (ns.arrived && s.nav.state && !s.nav.state.arrived) toast('You have arrived 🏁', 'success');
  }
  // Announce planned trip stops when ~5 km away, and again on arrival (once each).
  const trip = s.plan.trip;
  if (s.nav && trip && s.nav.route === s.plan.route) {
    for (const st of trip.stops) {
      if (st.kind === 'start' || st.kind === 'end') continue;
      const p = st.poi?.point ?? st.point;
      const d = haversine([fix.lat, fix.lng], p);
      const what = [st.kind, ...st.also].map((k) => STOP_META[k].label.toLowerCase()).join(' and ');
      if (d < 5000 && !announcedStops.has(st.id)) {
        announcedStops.add(st.id);
        say(`In ${fmtDist(d)}, ${what}${st.poi ? ' at ' + st.poi.name : ''}`);
      } else if (d < 300 && !announcedStops.has(st.id + ':here')) {
        announcedStops.add(st.id + ':here');
        say(st.kind === 'overnight' ? `You've reached tonight's stop${st.poi ? ', ' + st.poi.name : ''}. Great riding today.` : `Time for a ${what}.`);
      }
    }
  }
  // Warn about hazards ahead within 1.5 km (once each).
  const room = group.state.room;
  if (room) {
    for (const h of room.hazards) {
      if (warnedHazards.has(h.id)) continue;
      if (haversine([fix.lat, fix.lng], [h.lat, h.lng]) < 1500) {
        warnedHazards.add(h.id);
        say(`Caution, ${h.kind === 'other' ? 'hazard' : h.kind} reported ahead${h.note ? ': ' + h.note : ''}`);
      }
    }
  }
}
const warnedHazards = new Set<string>();

let wired = false;
export function wireServices() {
  if (wired) return;
  wired = true;
  location.onFix(onFix);
  location.onStatus((locStatus) => setState({ locStatus }));

  let lastMembers = '';
  group.subscribe(() => {
    const room = group.state.room;
    const sig = room ? room.members.map((m) => `${m.id}:${m.online}:${m.voice}`).join('|') : '';
    if (sig !== lastMembers) {
      lastMembers = sig;
      voice.sync();
    }
  });
  group.onEvent((m) => {
    const you = group.state.you;
    const nameOf = (id: string) => group.state.room?.members.find((x) => x.id === id)?.name ?? 'A rider';
    if (m.t === 'chat' && m.msg.from !== you) {
      if (m.msg.kind === 'sos') {
        say(`Emergency from ${nameOf(m.msg.from)}. ${m.msg.text}`, 'urgent');
        toast(`🚨 SOS from ${nameOf(m.msg.from)}: ${m.msg.text}`, 'error');
      } else if (m.msg.kind === 'regroup') {
        say(`${nameOf(m.msg.from)} asks to regroup. ${m.msg.text}`);
        toast(`⟲ Regroup: ${m.msg.text}`, 'info');
      }
    }
    if (m.t === 'hazard' && m.hazard.by !== you) toast(`⚠ ${nameOf(m.hazard.by)} reported ${m.hazard.kind}`, 'info');
    if (m.t === 'route' && m.route.sharedBy !== you) {
      toast(`🗺 ${nameOf(m.route.sharedBy)} shared "${m.route.name}" — open the Group tab to ride it`, 'info');
      say(`New group route: ${m.route.name}`);
    }
    if (m.t === 'member-join' && m.member.id !== you) say(`${m.member.name} joined the ride`);
  });

  speechEvents.onStart = () => (voice.setDuck(true), music.setDuck(true));
  speechEvents.onEnd = () => (voice.setDuck(false), music.setDuck(otherRiderTalking()));
  // Music dips while another rider is talking on group voice.
  const otherRiderTalking = () => !!group.state.room?.members.some((m) => m.id !== group.state.you && m.talking);
  group.subscribe(() => music.setDuck(otherRiderTalking()));
  void store.get<Track[]>('radioFavorites', []).then((f) => music.setFavorites(f));
  void library.load();
  // Spotify: restore the sign-in, and finish one that just came back from Spotify.
  void spotify.init(getState().settings.spotifyClientId);
  // "Recently played": a song counts once it actually starts playing.
  let lastPlayed: string | null = null;
  music.subscribe(() => {
    const t = music.current;
    if (t && music.state.playing && t.id !== lastPlayed) {
      lastPlayed = t.id;
      library.played(t);
    }
  });
  let favs = music.state.favorites;
  music.subscribe(() => {
    if (music.state.favorites !== favs) void store.set('radioFavorites', (favs = music.state.favorites));
  });

  // Keyboard push-to-talk (ignored while typing).
  const isTyping = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === getState().settings.pttKey && !e.repeat && !isTyping(e) && voice.state.active) {
      e.preventDefault();
      voice.ptt(true);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === getState().settings.pttKey && !isTyping(e) && voice.state.active) voice.ptt(false);
  });

  // Headset buttons arrive as media keys (AVRCP). In the renderer we also get
  // them via the Media Session API when audio is playing.
  try {
    navigator.mediaSession?.setActionHandler('play', () => getState().settings.mediaButtonPtt && voice.togglePtt());
    navigator.mediaSession?.setActionHandler('pause', () => getState().settings.mediaButtonPtt && voice.togglePtt());
  } catch {
    /* unsupported */
  }
  desktop?.shortcuts.onTrigger((acc) => {
    const s = getState().settings;
    if (acc === s.pttGlobalShortcut || (s.mediaButtonPtt && acc === 'MediaPlayPause')) voice.togglePtt();
    else if (acc === 'MediaPlayPause') music.toggle();
    else if (acc === 'MediaNextTrack') music.next();
    else if (acc === 'MediaPreviousTrack') music.prev();
  });
  applySettings();
}

/** Push settings into services. Call after any settings change. */
export function applySettings() {
  const s = getState().settings;
  configureSpeech({ enabled: s.voiceGuidance, voice: s.guidanceVoice });
  group.setProfile(groupProfile());
  const ice: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (s.turnUrl) ice.push({ urls: s.turnUrl, username: s.turnUser, credential: s.turnPass });
  const patch: Partial<typeof voice.settings> = { mode: s.talkMode, voxThresholdDb: s.voxThresholdDb, iceServers: ice };
  // Only include fields that require a mic restart when they actually changed.
  if (voice.settings.inputDeviceId !== s.inputDeviceId) patch.inputDeviceId = s.inputDeviceId;
  if (voice.settings.noiseSuppression !== s.noiseSuppression) patch.noiseSuppression = s.noiseSuppression;
  if (voice.settings.outputDeviceId !== s.outputDeviceId) patch.outputDeviceId = s.outputDeviceId;
  void voice.restartWithSettings(patch);
  void music.setOutput(s.outputDeviceId);
  const accs = [s.pttGlobalShortcut, 'MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack'].filter(Boolean);
  desktop?.shortcuts.set(accs);
}

/** SOS always tries to carry a position: the live fix, else a one-shot reading. */
export const sendSos = async () => {
  const fix = getState().fix;
  const p = fix ? ([fix.lat, fix.lng] as const) : await currentPosition();
  if (p) {
    group.chat(`Needs help at ${p[0].toFixed(5)}, ${p[1].toFixed(5)}`, 'sos');
    toast('SOS sent with your location', 'success');
  } else {
    group.chat('Needs help (location is off)', 'sos');
    toast('SOS sent, but without your location. Turn on location so your crew can find you.', 'error');
  }
};

/** Where an SOS came from: the coordinates in it, else the rider's last shared position. */
export function sosPoint(text: string, from: string): LatLng | null {
  const m = /(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(text);
  if (m) return [Number(m[1]), Number(m[2])];
  const pos = group.state.room?.members.find((x) => x.id === from)?.position;
  return pos ? [pos.lat, pos.lng] : null;
}
