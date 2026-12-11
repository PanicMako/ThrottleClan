// App state: one small store with selector hooks (same shape of idea as the
// web app's src/state/app.ts, trimmed to what the phone app uses).
import { useSyncExternalStore, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Route, RouteStyle } from '../lib/routing';
import type { PlaceHit } from '../lib/geocode';
import type { NavState } from '../lib/navigation';
import type { TripPlan } from '../lib/trip';
import type { HotelBudget } from '../lib/hotels';
import { DEFAULT_SERVER_PORT } from '../lib/protocol';

export interface Settings {
  riderName: string;
  vehicle: 'motorcycle' | 'car';
  bike: string;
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
}

export const DEFAULT_SETTINGS: Settings = {
  riderName: '',
  vehicle: 'motorcycle',
  bike: '',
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
  plan: { from: null, to: null, stops: [], departAt: null, style: 'curvy', route: null, busy: false, progress: '', error: null, trip: null, tripBusy: false },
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
    if (raw) setState({ settings: { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } });
  } catch {
    /* first run */
  }
}

export async function resetAll() {
  await AsyncStorage.clear();
  setState({ settings: DEFAULT_SETTINGS, plan: { ...state.plan, from: null, to: null, stops: [], route: null, error: null, trip: null } });
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(text: string, kind: 'info' | 'ok' | 'bad' = 'info') {
  if (toastTimer) clearTimeout(toastTimer);
  setState({ toast: { id: Date.now(), text, kind } });
  toastTimer = setTimeout(() => setState({ toast: null }), 3200);
}
