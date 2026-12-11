// Port of the web app's src/lib/library.ts (storage: AsyncStorage).
// Your music library, like Spotify's: liked songs, your own playlists and
// what you played recently. Saved on this device.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from './music';

const store = {
  async get<T>(key: string, fallback: T): Promise<T> {
    try {
      const raw = await AsyncStorage.getItem(`convoy:${key}`);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set: (key: string, v: unknown) => AsyncStorage.setItem(`convoy:${key}`, JSON.stringify(v)),
};

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
}

export interface LibraryState {
  liked: Track[];
  playlists: Playlist[];
  recent: Track[];
}

const RECENT_MAX = 40;
let state: LibraryState = { liked: [], playlists: [], recent: [] };
const listeners = new Set<() => void>();

/** Local files are blob URLs that die with the page: never keep them. */
const keepable = (t: Track) => t.kind !== 'file';
const slim = (t: Track): Track => ({ id: t.id, title: t.title, artist: t.artist, src: t.src, kind: t.kind, art: t.art, meta: t.meta });

function set(p: Partial<LibraryState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
  void store.set('musicLibrary', state);
}

export const library = {
  get state() {
    return state;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  async load() {
    const saved = await store.get<Partial<LibraryState>>('musicLibrary', {});
    state = {
      liked: Array.isArray(saved.liked) ? saved.liked : [],
      playlists: Array.isArray(saved.playlists) ? saved.playlists.filter((p) => p && Array.isArray(p.tracks)) : [],
      recent: Array.isArray(saved.recent) ? saved.recent : [],
    };
    listeners.forEach((l) => l());
  },
  isLiked: (id: string) => state.liked.some((t) => t.id === id),
  toggleLike(t: Track) {
    if (!keepable(t)) return false;
    const has = state.liked.some((x) => x.id === t.id);
    set({ liked: has ? state.liked.filter((x) => x.id !== t.id) : [slim(t), ...state.liked] });
    return !has;
  },
  played(t: Track) {
    if (!keepable(t) || t.kind === 'radio') return;
    set({ recent: [slim(t), ...state.recent.filter((x) => x.id !== t.id)].slice(0, RECENT_MAX) });
  },
  createPlaylist(name: string, first?: Track): Playlist {
    const p: Playlist = { id: `pl:${Date.now().toString(36)}`, name: name.trim() || 'My playlist', tracks: first && keepable(first) ? [slim(first)] : [], createdAt: Date.now() };
    set({ playlists: [p, ...state.playlists] });
    return p;
  },
  /** Returns false if the song was already in the playlist. */
  addTo(id: string, t: Track) {
    if (!keepable(t)) return false;
    const p = state.playlists.find((x) => x.id === id);
    if (!p || p.tracks.some((x) => x.id === t.id)) return false;
    set({ playlists: state.playlists.map((x) => (x.id === id ? { ...x, tracks: [...x.tracks, slim(t)] } : x)) });
    return true;
  },
  removeFrom(id: string, trackId: string) {
    set({ playlists: state.playlists.map((x) => (x.id === id ? { ...x, tracks: x.tracks.filter((t) => t.id !== trackId) } : x)) });
  },
  rename(id: string, name: string) {
    if (!name.trim()) return;
    set({ playlists: state.playlists.map((x) => (x.id === id ? { ...x, name: name.trim() } : x)) });
  },
  deletePlaylist(id: string) {
    set({ playlists: state.playlists.filter((x) => x.id !== id) });
  },
  clearRecent() {
    set({ recent: [] });
  },
  canSave: keepable,
};

export function useLibrary(): LibraryState {
  return useSyncExternalStore(library.subscribe, () => state);
}
