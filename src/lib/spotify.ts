// Spotify, the official way (as in Melo): sign in with Spotify (OAuth PKCE, no
// server secret), read your playlists and liked songs through the Web API, and
// play each song matched to YouTube Music.
//
// You register your own free Spotify developer app and paste its Client ID in
// Settings. Tokens stay on this device. In the phone apps, sign-in opens in the
// system browser and comes back through the convoy:// link.
import { useSyncExternalStore } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { store } from './platform';
import { updateSettings } from '../state/app';
import type { Track } from './music';

const native = Capacitor.isNativePlatform();
export const NATIVE_REDIRECT = 'convoy://spotify-callback';

const AUTH = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const SCOPES = ['user-read-private', 'user-library-read', 'playlist-read-private', 'playlist-read-collaborative'].join(' ');

interface Tokens {
  access: string;
  refresh: string;
  expiresAt: number;
}

export interface SpotifyUser {
  name: string;
  premium: boolean;
  image?: string;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  art?: string;
  count: number;
  owner?: string;
}

export interface SpotifyState {
  clientId: string;
  user: SpotifyUser | null;
  connecting: boolean;
  error: string | null;
}

let state: SpotifyState = { clientId: '', user: null, connecting: false, error: null };
let tokens: Tokens | null = null;
const listeners = new Set<() => void>();
const set = (p: Partial<SpotifyState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};

export const useSpotify = () => useSyncExternalStore(spotify.subscribe, () => state);

/** Where Spotify sends you back. It must be listed, exactly, in your Spotify app's Redirect URIs. */
export function redirectUri(): string {
  if (native) return NATIVE_REDIRECT;
  const path = location.pathname.replace(/[^/]*$/, '');
  // Spotify refuses "localhost"; the loopback address works for local testing.
  const origin = location.origin.replace('//localhost', '//127.0.0.1');
  return origin + path;
}

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

function randomString(len: number) {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return b64url(a).slice(0, len);
}

/** fetch in the browser; the native HTTP stack in the phone apps (no CORS surprises). */
async function http(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; data: any }> {
  if (native) {
    const r = await CapacitorHttp.request({ url, method: init.method ?? 'GET', headers: init.headers, data: init.body });
    return { status: r.status, data: typeof r.data === 'string' ? safeJson(r.data) : r.data };
  }
  const r = await fetch(url, init);
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const safeJson = (t: string) => {
  try {
    return JSON.parse(t);
  } catch {
    return {};
  }
};

async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const { status, data: d } = await http(`${AUTH}/api/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (status >= 400) throw new Error(d.error_description || d.error || `Spotify sign-in failed (${status})`);
  return { access: d.access_token, refresh: d.refresh_token || tokens?.refresh || '', expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000 };
}

async function saveTokens(t: Tokens | null) {
  tokens = t;
  await store.set('spotifyTokens', t);
}

/** A valid access token, refreshed if it's about to expire. */
export async function accessToken(): Promise<string> {
  if (!tokens) throw new Error('Spotify is not connected');
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.access;
  try {
    await saveTokens(await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: state.clientId }));
  } catch (e) {
    await spotify.disconnect();
    throw new Error('Spotify sign-in expired. Connect again in Settings.');
  }
  return tokens!.access;
}

async function api<T = any>(path: string): Promise<T> {
  const url = path.startsWith('http') ? path : `${API}${path}`;
  let r = await http(url, { headers: { authorization: `Bearer ${await accessToken()}` } });
  if (r.status === 401 && tokens) {
    tokens.expiresAt = 0;
    r = await http(url, { headers: { authorization: `Bearer ${await accessToken()}` } });
  }
  if (r.status === 429) throw new Error('Spotify says slow down. Try again in a minute.');
  if (r.status === 403) throw new Error('Spotify refused this. If your Spotify app is in development mode, add your Spotify account under its "Users" list.');
  if (r.status >= 400) throw new Error(`Spotify error ${r.status}`);
  return r.data as T;
}

/** Follow Spotify's "next" links until done (or the cap). */
async function pages<T>(first: string, cap: number): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = first;
  while (url && out.length < cap) {
    const d: { items?: T[]; next?: string | null } = await api(url);
    out.push(...(d.items ?? []));
    url = d.next ?? null;
  }
  return out.slice(0, cap);
}

const fmtMs = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** A Spotify track as a Convoy track. Plays via the SDK (Premium) or a YouTube Music match. */
export function toTrack(t: any): Track | null {
  if (!t || t.type !== 'track' || !t.id || t.is_local) return null;
  return {
    id: `sp:${t.id}`,
    title: t.name,
    artist: (t.artists ?? []).map((a: any) => a.name).join(', '),
    src: `spotify:track:${t.id}`,
    kind: 'spotify',
    art: t.album?.images?.[0]?.url,
    meta: [t.album?.name, t.duration_ms ? fmtMs(t.duration_ms) : ''].filter(Boolean).join(' · '),
  };
}

export const spotify = {
  get state() {
    return state;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },

  async init(clientId: string) {
    set({ clientId });
    tokens = await store.get<Tokens | null>('spotifyTokens', null);
    const user = await store.get<SpotifyUser | null>('spotifyUser', null);
    if (tokens && user) set({ user });
    if (native) {
      void App.addListener('appUrlOpen', ({ url }) => {
        if (!url.startsWith(NATIVE_REDIRECT)) return;
        void Browser.close().catch(() => {});
        void this.finishSignIn(new URL(url).searchParams);
      });
    } else {
      const params = new URLSearchParams(location.search);
      // Came over from localhost (see connect): carry on signing in here.
      const handoff = params.get('spotify_connect');
      if (handoff) {
        history.replaceState(null, '', location.pathname + location.hash);
        this.setClientId(handoff);
        updateSettings({ spotifyClientId: handoff });
        return this.connect();
      }
      await this.finishSignIn(params);
    }
  },

  setClientId(id: string) {
    set({ clientId: id.trim() });
  },

  /** Step 1: go to Spotify's sign-in page. */
  async connect() {
    if (!state.clientId) return set({ error: 'Paste your Spotify Client ID first.' });
    // Spotify won't send you back to "localhost", only to 127.0.0.1, which the browser treats as
    // a different site. Start from there so the sign-in lands where it began.
    if (!native && location.hostname === 'localhost') {
      return location.assign(`${redirectUri()}?spotify_connect=${encodeURIComponent(state.clientId)}${location.hash}`);
    }
    const verifier = randomString(64);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const st = randomString(16);
    localStorage.setItem('tc:spotifyPkce', JSON.stringify({ verifier, state: st, redirect: redirectUri() }));
    const q = new URLSearchParams({
      client_id: state.clientId,
      response_type: 'code',
      redirect_uri: redirectUri(),
      code_challenge_method: 'S256',
      code_challenge: challenge,
      scope: SCOPES,
      state: st,
    });
    if (native) await Browser.open({ url: `${AUTH}/authorize?${q}` });
    else location.assign(`${AUTH}/authorize?${q}`);
  },

  /** Step 2: Spotify sent us back with ?code=…; trade it for tokens. */
  async finishSignIn(params: URLSearchParams) {
    const code = params.get('code');
    const err = params.get('error');
    const saved = localStorage.getItem('tc:spotifyPkce');
    if ((!code && !err) || !saved) return;
    const pkce = JSON.parse(saved) as { verifier: string; state: string; redirect: string };
    localStorage.removeItem('tc:spotifyPkce');
    if (!native) history.replaceState(null, '', location.pathname + location.hash);
    if (err) return set({ error: err === 'access_denied' ? 'Spotify sign-in was cancelled.' : `Spotify: ${err}` });
    if (params.get('state') !== pkce.state) return set({ error: 'Spotify sign-in did not match. Try again.' });
    set({ connecting: true, error: null });
    try {
      await saveTokens(await tokenRequest({ grant_type: 'authorization_code', code: code!, redirect_uri: pkce.redirect, client_id: state.clientId, code_verifier: pkce.verifier }));
      await this.refreshUser();
    } catch (e) {
      set({ error: (e as Error).message });
    } finally {
      set({ connecting: false });
    }
  },

  async refreshUser() {
    const me = await api('/me');
    const user: SpotifyUser = { name: me.display_name || me.id, premium: me.product === 'premium', image: me.images?.[0]?.url };
    await store.set('spotifyUser', user);
    set({ user, error: null });
  },

  async disconnect() {
    await saveTokens(null);
    await store.set('spotifyUser', null);
    set({ user: null });
  },

  async playlists(): Promise<SpotifyPlaylist[]> {
    const items = await pages<any>('/me/playlists?limit=50', 200);
    return items
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, art: p.images?.[0]?.url, count: p.tracks?.total ?? p.items?.total ?? 0, owner: p.owner?.display_name }));
  },

  /** Spotify (Feb 2026) renamed /tracks to /items, and only returns the songs of playlists you own or collaborate on. */
  async playlistTracks(id: string): Promise<Track[]> {
    const pid = encodeURIComponent(id);
    let items: any[];
    try {
      items = await pages<any>(`/playlists/${pid}/items?limit=50`, 500);
    } catch {
      items = await pages<any>(`/playlists/${pid}/tracks?limit=50`, 500);
    }
    return items.map((i) => toTrack(i?.item ?? i?.track)).filter(Boolean) as Track[];
  },

  async likedTracks(): Promise<Track[]> {
    const items = await pages<any>('/me/tracks?limit=50', 500);
    return items.map((i) => toTrack(i.track)).filter(Boolean) as Track[];
  },

  async search(q: string): Promise<Track[]> {
    const d = await api(`/search?type=track&limit=20&q=${encodeURIComponent(q)}`);
    return (d.tracks?.items ?? []).map(toTrack).filter(Boolean) as Track[];
  },

  get connected() {
    return !!tokens && !!state.user;
  },
};
