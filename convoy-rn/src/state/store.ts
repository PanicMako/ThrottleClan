// App state: one small store with selector hooks (same shape of idea as the
// web app's src/state/app.ts, trimmed to what the phone app uses).
import { useSyncExternalStore, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Route, RouteStyle } from '../lib/routing';
import type { PlaceHit } from '../lib/geocode';
import type { NavState } from '../lib/navigation';
import type { FixedOvernight, TripPlan } from '../lib/trip';
import type { HotelBudget } from '../lib/hotels';
import { DEFAULT_SERVER_PORT } from '../lib/protocol';

/** One machine in your garage. */
export interface Machine {
  id: string;
  name: string;
  type: 'motorcycle' | 'car';
  /** Usable range on a full tank, km: sets when fuel stops come up. */
  tankRangeKm: number;
}

export interface Settings {
  riderName: string;
  /** Everything in your garage; `activeVehicle` is the one you're riding. */
  vehicles: Machine[];
  activeVehicle: string;
  /** Trip planner: riding hours per day (null = what suits your vehicle). */
  tripHoursPerDay: number | null;
  /** Minutes of riding between rest breaks (null = what suits your vehicle). */
  tripBreakEvery: number | null;
  tripLunch: boolean;
  color: string;
  units: 'metric' | 'imperial';
  /** Look: follow the phone, or force light/dark. */
  theme: 'auto' | 'light' | 'dark';
  serverUrl: string;
  routingUrl: string;
  photonUrl: string;
  voiceGuidance: boolean;
  shareLocation: boolean;
  /** Which hotels to suggest for overnight stops. */
  hotelBudget: HotelBudget;
  /** Old single-vehicle fields, kept in step with the active machine. */
  vehicle: 'motorcycle' | 'car';
  bike: string;
}

export const DEFAULT_SETTINGS: Settings = {
  riderName: '',
  vehicle: 'motorcycle',
  bike: '',
  vehicles: [],
  activeVehicle: '',
  tripHoursPerDay: null,
  tripBreakEvery: null,
  tripLunch: true,
  color: '#ff6f61',
  units: 'metric',
  theme: 'auto',
  // The Android emulator reaches the computer at 10.0.2.2; the iOS Simulator shares its localhost.
  serverUrl: `ws://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:${DEFAULT_SERVER_PORT}`,
  routingUrl: 'https://router.project-osrm.org',
  photonUrl: 'https://photon.komoot.io',
  voiceGuidance: true,
  shareLocation: true,
  hotelBudget: 'mid',
};

export interface Fix {
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  accuracy: number | null;
  ts: number;
}

export interface Plan {
  /** null = start from my location. */
  from: PlaceHit | null;
  to: PlaceHit | null;
  /** Stops in between, in riding order. */
  stops: PlaceHit[];
  /** When you leave (epoch ms); null = now. */
  departAt: number | null;
  /** Finish in this many days (null = let the planner decide from your pace). */
  days: number | null;
  /** Towns you chose to sleep in, with rest days. */
  nights: FixedOvernight[];
  /** Round trip of about this many km from `from` (null = go to `to`). */
  loopKm: number | null;
  style: RouteStyle;
  route: Route | null;
  busy: boolean;
  progress: string;
  error: string | null;
  /** Breaks, fuel, lunch and overnight stays scheduled along the route. */
  trip: TripPlan | null;
  /** Looking up real places for the trip's stops. */
  tripBusy: boolean;
}

export interface Nav {
  route: Route;
  state: NavState | null;
  rerouting: boolean;
}

export interface AppState {
  ready: boolean;
  settings: Settings;
  fix: Fix | null;
  locationDenied: boolean;
  plan: Plan;
  nav: Nav | null;
  toast: { id: number; text: string; kind: 'info' | 'ok' | 'bad' } | null;
  /** Full-screen panels (place search) hide the Grip. */
  hideNav: boolean;
}

let state: AppState = {
  ready: false,
  settings: DEFAULT_SETTINGS,
  fix: null,
  locationDenied: false,
  plan: { from: null, to: null, stops: [], departAt: null, days: null, nights: [], loopKm: null, style: 'curvy', route: null, busy: false, progress: '', error: null, trip: null, tripBusy: false },
  nav: null,
  toast: null,
  hideNav: false,
};
const listeners = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Select a slice; re-renders only when the slice changes (Object.is). */
export function useApp<T>(sel: (s: AppState) => T): T {
  const selRef = useRef(sel);
  selRef.current = sel;
  return useSyncExternalStore(subscribe, () => selRef.current(state));
}

export function setPlan(p: Partial<Plan>) {
  setState((s) => ({ plan: { ...s.plan, ...p } }));
}

const SETTINGS_KEY = 'convoy:settings';
export function setSettings(p: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...p } }));
  void AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s: Settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      // Before the garage held several machines there was just `bike` + `vehicle`.
      if (!s.vehicles.length && s.bike) {
        const m: Machine = { id: 'v1', name: s.bike, type: s.vehicle, tankRangeKm: s.vehicle === 'car' ? 600 : 250 };
        s.vehicles = [m];
        s.activeVehicle = m.id;
      }
      setState({ settings: s });
    }
  } catch {
    /* first run */
  }
}

export function activeMachine(s: Settings = state.settings): Machine | undefined {
  return s.vehicles.find((v) => v.id === s.activeVehicle) ?? s.vehicles[0];
}

/** Add or change a machine; the one you save becomes the one you ride. */
export function saveMachine(m: Machine) {
  const list = state.settings.vehicles.some((v) => v.id === m.id) ? state.settings.vehicles.map((v) => (v.id === m.id ? m : v)) : [...state.settings.vehicles, m];
  setSettings({ vehicles: list });
  rideMachine(m.id);
}

export function rideMachine(id: string) {
  const m = state.settings.vehicles.find((v) => v.id === id);
  if (m) setSettings({ activeVehicle: m.id, vehicle: m.type, bike: m.name });
}

export function removeMachine(id: string) {
  const list = state.settings.vehicles.filter((v) => v.id !== id);
  setSettings({ vehicles: list });
  if (state.settings.activeVehicle === id) {
    if (list[0]) rideMachine(list[0].id);
    else setSettings({ activeVehicle: '', bike: '' });
  }
}

export async function resetAll() {
  await AsyncStorage.clear();
  setState({ settings: DEFAULT_SETTINGS, plan: { ...state.plan, from: null, to: null, stops: [], days: null, nights: [], loopKm: null, route: null, error: null, trip: null } });
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(text: string, kind: 'info' | 'ok' | 'bad' = 'info') {
  if (toastTimer) clearTimeout(toastTimer);
  setState({ toast: { id: Date.now(), text, kind } });
  toastTimer = setTimeout(() => setState({ toast: null }), 3200);
}
