// Application state: a tiny observable store + React hook, with selected
// slices persisted through the platform store.
import { useSyncExternalStore } from 'react';
import type { Route, RouteStyle } from '../lib/routing';
import type { Ride } from '../lib/recorder';
import type { Fix, LocationStatus } from '../lib/location';
import type { NavState } from '../lib/navigation';
import type { TalkMode } from '../lib/voice';
import type { LatLng } from '../lib/geo';
import type { TripPlan } from '../lib/trip';
import type { TrafficInfo } from '../lib/traffic';
import type { PlaceHit } from '../lib/geocode';
import { migrateTiles } from '../lib/mapStyles';
import { store } from '../lib/platform';
import { DEFAULT_SERVER_PORT } from '../../shared/protocol';

export type Tab = 'home' | 'plan' | 'ride' | 'group' | 'music' | 'rides' | 'settings' | 'garage';

export interface Waypoint {
  id: string;
  point: LatLng;
  label: string;
}

export interface SavedRoute {
  id: string;
  name: string;
  createdAt: number;
  route: Route;
}

export interface Settings {
  riderName: string;
  bike: string;
  color: string;
  units: 'metric' | 'imperial';
  serverUrl: string;
  routingUrl: string;
  geocodeUrl: string;
  tiles: string;
  voiceGuidance: boolean;
  guidanceVoice: string | null;
  talkMode: TalkMode;
  voxThresholdDb: number;
  inputDeviceId: string;
  outputDeviceId: string;
  noiseSuppression: boolean;
  pttKey: string;
  pttGlobalShortcut: string;
  mediaButtonPtt: boolean;
  turnUrl: string;
  turnUser: string;
  turnPass: string;
  simSpeedKmh: number;
  simMultiplier: number;
  autoRecord: boolean;
  shareLocation: boolean;
  onboarded: boolean;
  /** Look: follow the phone, or force light/dark. */
  theme: 'auto' | 'light' | 'dark';
  photonUrl: string;
  hillshade: boolean;
  terrain3d: boolean;
  // Trip planner
  tripBreakEveryMin: number;
  tripBreakMin: number;
  tripTankKm: number;
  tripMaxHours: number;
  tripDayStart: string;
  tripRideUntil: string;
  tripLunch: boolean;
  tripLunchAt: string;
  tripPace: number;
  tripVehicle: 'motorcycle' | 'car';
  tripDaylight: boolean;
  /** How the rider likes long trips: all in one go, comfortable days, or short easy days. */
  tripStyle: 'onego' | 'comfy' | 'easy';
  tripHotelBudget: 'any' | 'budget' | 'mid' | 'premium';
  /** Adults, for hotel searches. */
  tripTravellers: number;
  /** Who sees newly saved rides. */
  rideVisibility: 'private' | 'public';
  /** Short line on the profile. */
  bio: string;
  /** Shows the route simulator (testing only). */
  devTools: boolean;
  // Live traffic (optional, TomTom free key)
  tomtomKey: string;
  /** Rider's own Google Maps Platform key (Map Tiles API), for the Google map option. */
  googleMapsKey: string;
  /** Client ID of the rider's own Spotify developer app (sign in with Spotify, PKCE). */
  spotifyClientId: string;
  trafficLayer: boolean;
  // Dash
  dashKeepAwake: boolean;
}

const LOCAL_SERVER = `ws://localhost:${DEFAULT_SERVER_PORT}`;
/** The website talks to the crew server it was served from; the phone apps and dev server use a local one. */
function defaultServerUrl(): string {
  if (typeof location === 'undefined' || import.meta.env?.DEV) return LOCAL_SERVER;
  if ((globalThis as any).Capacitor?.isNativePlatform?.()) return LOCAL_SERVER;
  if (!/^https?:$/.test(location.protocol)) return LOCAL_SERVER;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
}

export const DEFAULT_SETTINGS: Settings = {
  riderName: '',
  bike: '',
  color: '#ff6b2c',
  units: 'metric',
  serverUrl: defaultServerUrl(),
  routingUrl: 'https://router.project-osrm.org',
  geocodeUrl: 'https://nominatim.openstreetmap.org',
  tiles: 'night',
  voiceGuidance: true,
  guidanceVoice: null,
  talkMode: 'ptt',
  voxThresholdDb: -42,
  inputDeviceId: '',
  outputDeviceId: '',
  noiseSuppression: true,
  pttKey: 'Space',
  pttGlobalShortcut: 'CommandOrControl+Shift+T',
  mediaButtonPtt: true,
  turnUrl: '',
  turnUser: '',
  turnPass: '',
  simSpeedKmh: 80,
  simMultiplier: 4,
  autoRecord: true,
  shareLocation: true,
  onboarded: false,
  theme: 'auto',
  photonUrl: 'https://photon.komoot.io',
  hillshade: true,
  terrain3d: true,
  tripBreakEveryMin: 105,
  tripBreakMin: 20,
  tripTankKm: 250,
  tripMaxHours: 8,
  tripDayStart: '07:00',
  tripRideUntil: '18:30',
  tripLunch: true,
  tripLunchAt: '12:30',
  tripPace: 1.1,
  tripVehicle: 'motorcycle',
  tripDaylight: true,
  tomtomKey: '',
  tripStyle: 'comfy',
  tripHotelBudget: 'mid',
  tripTravellers: 2,
  rideVisibility: 'private',
  bio: '',
  devTools: false,
  googleMapsKey: '',
  spotifyClientId: '',
  trafficLayer: true,
  dashKeepAwake: true,
};

export interface PlanState {
  waypoints: Waypoint[];
  style: RouteStyle;
  avoidHighways: boolean;
  avoidTolls: boolean;
  avoidFerries: boolean;
  route: Route | null;
  planning: { done: number; total: number; label: string } | null;
  error: string | null;
  mode: 'ab' | 'loop';
  loopKm: number;
  loopHeading: number | null;
  name: string;
  /** Multi-day trip schedule (breaks, fuel, lunch, overnight). */
  trip: TripPlan | null;
  tripDepartAt: number | null;
  tripPlaces: { done: number; total: number } | null;
  /** Towns the rider chose to sleep in, with rest days. */
  tripOvernights: { point: LatLng; label: string; restDays: number }[];
  /** Finish in this many days (null = from your trip style and daily hours). */
  tripDays: number | null;
  traffic: (TrafficInfo & { error?: string }) | null;
}

export interface AppState {
  ready: boolean;
  tab: Tab;
  settings: Settings;
  plan: PlanState;
  savedRoutes: SavedRoute[];
  rides: Ride[];
  fix: Fix | null;
  locStatus: LocationStatus;
  nav: { route: Route; state: NavState | null; rerouting: boolean } | null;
  recording: { active: boolean; paused: boolean };
  follow: boolean;
  toast: { id: number; text: string; kind: 'info' | 'error' | 'success' } | null;
  viewRide: string | null;
  /** A ride that just finished: shows the "Ride done" screen. */
  rideDone: string | null;
  /** Ride the profile should open straight to (from the "Ride done" screen). */
  openRide: string | null;
  pickHazardAt: LatLng | null;
  /** Place card shown over the map (search pick, dropped pin, trip stop). */
  place: (PlaceHit & { dropped?: boolean }) | null;
  /** Search / nearby results pinned on the map. */
  pins: PlaceHit[];
  /** Full-screen dashboard (motorcycle display) mode. */
  dash: boolean;
}

let state: AppState = {
  ready: false,
  tab: 'home',
  settings: DEFAULT_SETTINGS,
  plan: {
    waypoints: [],
    style: 'curvy',
    avoidHighways: true,
    avoidTolls: false,
    avoidFerries: false,
    route: null,
    planning: null,
    error: null,
    mode: 'ab',
    loopKm: 120,
    loopHeading: null,
    name: '',
    trip: null,
    tripDepartAt: null,
    tripPlaces: null,
    tripOvernights: [],
    tripDays: null,
    traffic: null,
  },
  savedRoutes: [],
  rides: [],
  fix: null,
  locStatus: { source: null, state: 'idle' },
  nav: null,
  recording: { active: false, paused: false },
  follow: true,
  toast: null,
  viewRide: null,
  rideDone: null,
  openRide: null,
  pickHazardAt: null,
  place: null,
  pins: [],
  dash: typeof location !== 'undefined' && /[?&#]dash\b/.test(String(location.href)),
};

const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
  if ('settings' in p) void store.set('settings', state.settings);
  if ('savedRoutes' in p) void store.set('savedRoutes', state.savedRoutes);
  if ('rides' in p) void store.set('rides', state.rides);
  if ('plan' in p) schedulePlanSave();
}

// The plan in progress (waypoints, route, itinerary) survives restarts.
let planTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePlanSave() {
  clearTimeout(planTimer);
  planTimer = setTimeout(() => {
    const { waypoints, style, avoidHighways, avoidTolls, avoidFerries, route, mode, loopKm, loopHeading, name, trip, tripDepartAt } = state.plan;
    void store.set('plan', { waypoints, style, avoidHighways, avoidTolls, avoidFerries, route, mode, loopKm, loopHeading, name, trip, tripDepartAt });
  }, 1000);
}
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

export const updatePlan = (patch: Partial<PlanState>) => setState((s) => ({ plan: { ...s.plan, ...patch } }));
export const updateSettings = (patch: Partial<Settings>) => setState((s) => ({ settings: { ...s.settings, ...patch } }));

let toastSeq = 0;
export function toast(text: string, kind: 'info' | 'error' | 'success' = 'info') {
  const id = ++toastSeq;
  setState({ toast: { id, text, kind } });
  setTimeout(() => getState().toast?.id === id && setState({ toast: null }), kind === 'error' ? 6000 : 3500);
}

export async function loadPersisted() {
  const [settings, savedRoutes, rides, plan] = await Promise.all([
    store.get<Partial<Settings>>('settings', {}),
    store.get<SavedRoute[]>('savedRoutes', []),
    store.get<Ride[]>('rides', []),
    store.get<Partial<PlanState>>('plan', {}),
  ]);
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  merged.tiles = migrateTiles(merged.tiles); // Leaflet raster ids → MapLibre themes
  if (merged.serverUrl === LOCAL_SERVER) merged.serverUrl = DEFAULT_SETTINGS.serverUrl; // old default → this site's server
  // Drop any saved stop whose point isn't a real [lat, lng] pair, so one bad save can't break every launch.
  const okPoint = (p: unknown) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (Array.isArray(plan.waypoints)) plan.waypoints = plan.waypoints.filter((w) => w && okPoint(w.point));
  else delete plan.waypoints;
  state = { ...state, settings: merged, savedRoutes, rides, plan: { ...state.plan, ...plan, planning: null, error: null, tripPlaces: null, traffic: null }, ready: true };
  if (import.meta.env?.DEV) (globalThis as any).__tc = { getState, setState };
  listeners.forEach((l) => l());
}

export const uid = () => Math.random().toString(36).slice(2, 10);
