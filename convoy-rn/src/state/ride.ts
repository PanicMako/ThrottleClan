// Location, route planning and turn-by-turn: expo-location feeds fixes
// (foreground watch, plus a background task while navigating), the web app's
// Navigator decides what to say, expo-speech says it.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Speech from 'expo-speech';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Platform } from 'react-native';
import { Navigator } from '../lib/navigation';
import { planRoute, planRoundTrips, reroute, remainingVias, type Route, type RouteStyle } from '../lib/routing';
import { placeName, type PlaceHit } from '../lib/geocode';
import { DEFAULT_TRIP, VEHICLE_PRESETS, findPlacesForStops, scheduleTrip, type TripPlan } from '../lib/trip';
import { bearing, cumulative, haversine, type LatLng } from '../lib/geo';
import { activeMachine, getState, setPlan, setState, toast, type Fix } from './store';
import { group } from './crew';

const BG_TASK = 'convoy-background-location';

// ------------------------------------------------------------------ location
function toFix(l: Location.LocationObject): Fix {
  const sp = l.coords.speed;
  const hd = l.coords.heading;
  return {
    lat: l.coords.latitude,
    lng: l.coords.longitude,
    speedKmh: sp !== null && sp >= 0 ? sp * 3.6 : null,
    heading: hd !== null && hd >= 0 ? hd : null,
    accuracy: l.coords.accuracy ?? null,
    ts: l.timestamp,
  };
}

let lastTs = 0;
function onFix(f: Fix) {
  if (f.ts <= lastTs) return; // the foreground watch and background task can both deliver the same fix
  lastTs = f.ts;
  setState({ fix: f });
  if (getState().settings.shareLocation) group.publishPosition({ lat: f.lat, lng: f.lng, speedKmh: f.speedKmh, heading: f.heading, accuracy: f.accuracy, ts: f.ts });
  if (navigator) stepNavigation(f);
}

// Background fixes while navigating with the screen off. Must be defined at module scope.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(BG_TASK, async ({ data, error }) => {
  if (error || !data) return;
  for (const l of data.locations ?? []) onFix(toFix(l));
});

let watch: Location.LocationSubscription | null = null;
export async function startLocation() {
  if (watch) return true;
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    setState({ locationDenied: true });
    return false;
  }
  setState({ locationDenied: false });
  const last = await Location.getLastKnownPositionAsync().catch(() => null);
  if (last) onFix(toFix(last));
  watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3, timeInterval: 1000 }, (l) => onFix(toFix(l)));
  return true;
}

async function startBackground() {
  try {
    // iOS needs "Always" for updates with the screen off. Android doesn't: a location foreground
    // service started while the app is open keeps access with only the foreground permission, and
    // asking for "Allow all the time" there sends the rider to Settings mid-slide.
    if (Platform.OS === 'ios') {
      const bg = await Location.requestBackgroundPermissionsAsync();
      if (bg.status !== 'granted') return;
    }
    if (await Location.hasStartedLocationUpdatesAsync(BG_TASK)) return;
    await Location.startLocationUpdatesAsync(BG_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      distanceInterval: 5,
      timeInterval: 1000,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: { notificationTitle: 'Convoy is guiding you', notificationBody: 'Turn-by-turn and crew sharing stay on while you ride.', notificationColor: '#ff3d7f' },
    });
  } catch (e) {
    // Background updates need a dev/production build with the location background mode.
    console.warn('Background location unavailable', e);
  }
}

async function stopBackground() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(BG_TASK)) await Location.stopLocationUpdatesAsync(BG_TASK);
  } catch {
    /* not running */
  }
}

export const here = (): LatLng | null => {
  const f = getState().fix;
  return f ? [f.lat, f.lng] : null;
};

// ------------------------------------------------------------------ planning
let planAbort: AbortController | null = null;
export async function plan(style?: RouteStyle) {
  const s = getState();
  const p = s.plan;
  const st = style ?? p.style;
  const from = p.from?.point ?? here();
  if (!p.to && !p.loopKm) return;
  if (!from) {
    setPlan({ error: 'Waiting for your location. Allow location access, or pick a start point.', style: st });
    return;
  }
  planAbort?.abort();
  const ac = (planAbort = new AbortController());
  setPlan({ busy: true, error: null, style: st, progress: 'Finding roads…', trip: null, tripBusy: false });
  try {
    const opts = {
      style: st,
      avoidHighways: false,
      avoidTolls: false,
      avoidFerries: false,
      endpoint: s.settings.routingUrl,
      signal: ac.signal,
      onProgress: (done: number, total: number, label: string) => setPlan({ progress: total > 1 ? `${label} (${done}/${total})` : label }),
    };
    const route = p.loopKm
      ? (await planRoundTrips(from, { ...opts, targetKm: p.loopKm, heading: null }, 1))[0]
      : await planRoute([from, ...p.stops.map((x) => x.point), p.to!.point], {
      style: st,
      avoidHighways: false,
      avoidTolls: false,
      avoidFerries: false,
      endpoint: s.settings.routingUrl,
      signal: ac.signal,
      onProgress: (done, total, label) => setPlan({ progress: total > 1 ? `${label} (${done}/${total})` : label }),
    });
    if (ac.signal.aborted) return;
    setPlan({ route, busy: false, progress: '' });
    void planTrip(route, ac.signal);
  } catch (e) {
    if (ac.signal.aborted) return;
    setPlan({ busy: false, progress: '', error: (e as Error).message || 'Routing failed' });
  }
}

/** Breaks, fuel, lunch and overnight stays along the route, then real places for each. */
export function tripSettings() {
  const s = getState();
  const st = s.settings;
  const v = VEHICLE_PRESETS[st.vehicle];
  const m = activeMachine(st);
  return {
    ...DEFAULT_TRIP,
    ...v,
    ...(m ? { tankRangeKm: m.tankRangeKm } : {}),
    ...(st.tripHoursPerDay ? { maxRideHoursPerDay: st.tripHoursPerDay } : {}),
    ...(st.tripBreakEvery ? { breakEveryMin: st.tripBreakEvery } : {}),
    lunch: st.tripLunch,
    departAt: s.plan.departAt ?? Date.now(),
    ...daysOverride(),
    overnights: s.plan.nights,
  };
}
async function planTrip(route: Route, signal: AbortSignal) {
  const trip = scheduleTrip(route, tripSettings());
  setPlan({ trip, tripBusy: trip.stops.length > 2 });
  if (trip.stops.length <= 2) return;
  try {
    await findPlacesForStops(trip, route, {
      signal,
      photonUrl: getState().settings.photonUrl,
      hotelBudget: getState().settings.hotelBudget,
      onStop: () => !signal.aborted && setPlan({ trip: { ...trip, stops: [...trip.stops] } }),
    });
  } catch {
    /* keep the stops at their route points */
  }
  if (!signal.aborted) setPlan({ trip: { ...trip, stops: [...trip.stops] }, tripBusy: false });
}

/** Pick another place for a stop (from its options). */
export function chooseStopPlace(stopId: string, poiId: string) {
  const trip = getState().plan.trip;
  if (!trip) return;
  setPlan({ trip: { ...trip, stops: trip.stops.map((s) => (s.id === stopId ? { ...s, poi: s.options?.find((o) => o.id === poiId) ?? s.poi } : s)) } as TripPlan });
}

export function clearPlan() {
  planAbort?.abort();
  setPlan({ to: null, from: null, stops: [], days: null, nights: [], loopKm: null, route: null, error: null, busy: false, trip: null, tripBusy: false });
}

export function swapEnds() {
  const p = getState().plan;
  const from = p.from ?? (here() ? { id: 'me', name: 'My location', detail: '', point: here()!, kind: 'me', category: 'me' } : null);
  if (!p.to || !from || p.loopKm) return;
  // Swapping "My location" makes it the destination (ride home from there).
  setPlan({ from: p.to, to: from, stops: [...p.stops].reverse(), route: null });
  void plan();
}

/** Where along the route a point sits (index of the nearest route point). */
function alongIndex(geom: LatLng[], pt: LatLng) {
  const step = geom.length > 4000 ? 4 : 1;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < geom.length; i += step) {
    const d = (geom[i][0] - pt[0]) ** 2 + (geom[i][1] - pt[1]) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Add a stop; with a route planned it slots in where you'd pass it. */
export function addStop(hit: import('../lib/geocode').PlaceHit) {
  const p = getState().plan;
  const g = p.route?.geometry;
  const stops = [...p.stops, hit];
  if (g?.length) stops.sort((a, b) => alongIndex(g, a.point) - alongIndex(g, b.point));
  setPlan({ stops, route: null });
  toast(`Added ${hit.name} to your route`);
  void plan();
}

/** Riding hours for the whole route at your pace. */
export function rideHours(route: Route | null = getState().plan.route) {
  if (!route) return 0;
  const pace = VEHICLE_PRESETS[getState().settings.vehicle].pace;
  return (route.durationS * pace) / 3600;
}

/**
 * "Finish in N days": share the riding evenly over the days and let each day
 * run late enough to fit it (no sunset cut-off when you ask for long days).
 */
function daysOverride() {
  const { days, route } = getState().plan;
  if (!days || !route) return {};
  const perDay = rideHours(route) / days;
  return {
    maxRideHoursPerDay: Math.max(2, perDay + 0.25),
    rideUntilMin: perDay > 9 ? 23 * 60 + 30 : 21 * 60,
    daylight: perDay <= 7,
    dayStartMin: perDay > 10 ? 5 * 60 : 6 * 60,
  };
}

export function setDays(days: number | null) {
  setPlan({ days });
  replanTrip();
}

/** Sleep in this town: it becomes a fixed overnight stop on the route. */
export function pinNight(hit: import('../lib/geocode').PlaceHit) {
  const p = getState().plan;
  const g = p.route?.geometry;
  if (!g?.length) return;
  const cum = cumulative(g);
  const alongM = cum[alongIndex(g, hit.point)];
  setPlan({ nights: [...p.nights.filter((n) => Math.abs(n.alongM - alongM) > 5000), { alongM, label: hit.name, restDays: 0 }].sort((a, b) => a.alongM - b.alongM) });
  toast(`You'll sleep in ${hit.name}`);
  replanTrip();
}

export function unpinNight(i: number) {
  setPlan({ nights: getState().plan.nights.filter((_, j) => j !== i) });
  replanTrip();
}

export function setRestDays(i: number, restDays: number) {
  setPlan({ nights: getState().plan.nights.map((n, j) => (j === i ? { ...n, restDays } : n)) });
  replanTrip();
}

/** Re-run the breaks/fuel/stays schedule after a preference changed. */
export function replanTrip() {
  setDeparture(getState().plan.departAt);
}
export function removeStop(i: number) {
  const p = getState().plan;
  setPlan({ stops: p.stops.filter((_, j) => j !== i), route: null });
  void plan();
}
export function setDeparture(at: number | null) {
  setPlan({ departAt: at });
  const r = getState().plan.route;
  if (r) {
    planAbort?.abort();
    const ac = (planAbort = new AbortController());
    void planTrip(r, ac.signal);
  }
}

// ------------------------------------------------------------------ navigation
let navigator: Navigator | null = null;
let lastReroute = 0;

export function speak(text: string, urgent = false) {
  if (!getState().settings.voiceGuidance) return;
  if (urgent) Speech.stop();
  Speech.speak(text, { rate: Platform.OS === 'ios' ? 0.52 : 1.0, language: 'en' });
}

export async function startNavigation(route: Route) {
  navigator = new Navigator(route);
  lastReroute = 0;
  setState({ nav: { route, state: null, rerouting: false } });
  const first = route.steps[0];
  speak(`Let's ride. ${first ? first.instruction : ''}`, true);
  void activateKeepAwakeAsync('convoy-nav');
  void startBackground();
  const f = getState().fix;
  if (f) stepNavigation(f);
}

export function stopNavigation() {
  navigator = null;
  Speech.stop();
  setState({ nav: null });
  deactivateKeepAwake('convoy-nav');
  void stopBackground();
}

function stepNavigation(f: Fix) {
  const nav = navigator;
  if (!nav) return;
  const { state, say } = nav.update([f.lat, f.lng], f.speedKmh, f.accuracy);
  setState((s) => (s.nav ? { nav: { ...s.nav, state } } : {}));
  for (const a of say) speak(a.text, a.key === 'arrive');
  if (state.arrived) {
    setTimeout(() => {
      if (navigator === nav) {
        stopNavigation();
        toast('You have arrived', 'ok');
      }
    }, 4000);
    return;
  }
  if (state.offRoute && !getState().nav?.rerouting && Date.now() - lastReroute > 15000) {
    lastReroute = Date.now();
    void doReroute(nav, [f.lat, f.lng], state.alongM);
  }
}

async function doReroute(nav: Navigator, from: LatLng, alongM: number) {
  setState((s) => (s.nav ? { nav: { ...s.nav, rerouting: true } } : {}));
  speak('Rerouting');
  try {
    const st = getState();
    const route = await reroute(from, remainingVias(nav.route, alongM), {
      style: nav.route.style === 'fastest' ? 'fastest' : nav.route.style,
      avoidHighways: false,
      avoidTolls: false,
      avoidFerries: false,
      endpoint: st.settings.routingUrl,
    });
    if (navigator !== nav) return;
    navigator = new Navigator(route);
    setState({ nav: { route, state: null, rerouting: false } });
    setPlan({ route });
  } catch {
    setState((s) => (s.nav ? { nav: { ...s.nav, rerouting: false } } : {}));
  }
}


// ------------------------------------------------------------------ ride ideas
/** A ready-made ride for Home: a loop or a there-and-back of about N km. */
export interface RideIdea {
  route: Route;
  start: LatLng;
  name: string;
  outBack: boolean;
}
const ideaCache = new Map<string, Promise<RideIdea[]>>();
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** A few different rides of about `km` from where you are (cached per place and distance). */
export function suggestRides(km: number): Promise<RideIdea[]> | null {
  const start = here();
  if (!start) return null;
  const key = `${start[0].toFixed(2)},${start[1].toFixed(2)}:${km}`;
  let p = ideaCache.get(key);
  if (!p) {
    const s = getState().settings;
    p = (async () => {
      const routes = await planRoundTrips(start, { style: 'curvy', avoidHighways: false, avoidTolls: false, avoidFerries: false, endpoint: s.routingUrl, targetKm: km, heading: null, seed: Math.round(start[0] * 1000 + km) }, 3);
      return Promise.all(
        routes.map(async (route) => {
          const outBack = route.routedVia.length === 3;
          const far = route.geometry.reduce((a, b) => (haversine(b, start) > haversine(a, start) ? b : a), start);
          const town = await placeName(s.photonUrl, far);
          const dir = COMPASS[Math.round((((bearing(start, far) % 360) + 360) % 360) / 45) % 8];
          return { route, start, outBack, name: town ? `${outBack ? 'To' : 'Via'} ${town.split(',')[0]}` : `${outBack ? 'Out' : 'Loop'} ${dir}` };
        }),
      );
    })();
    ideaCache.set(key, p);
    p.catch(() => ideaCache.delete(key));
  }
  return p;
}

/** Put a ride idea in the planner as a round trip. */
export function openRideIdea(idea: RideIdea, km: number) {
  planAbort?.abort();
  const to: PlaceHit = { id: `loop-${km}`, name: idea.name, detail: `Round trip · ${km} km`, point: idea.start, category: 'route:loop', kind: 'Round trip' };
  setPlan({ from: null, to, stops: [], loopKm: km, days: null, nights: [], route: idea.route, trip: null, busy: false, progress: '', error: null });
}
