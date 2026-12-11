// Music queue and transport. Playback goes through YouTube's embedded player
// in a WebView (components/YouTubePlayer.tsx); this module holds the queue
// and sends commands to it. No ad-free or direct-stream playback.
import { useSyncExternalStore } from 'react';
import { library } from './library';

export interface Track {
  id: string;
  title: string;
  artist?: string;
  /** YouTube video id for kind 'youtube'. */
  src: string;
  kind: 'file' | 'radio' | 'stream' | 'youtube' | 'spotify';
  art?: string;
  meta?: string;
}

export interface MusicState {
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  pos: number;
  dur: number;
  error: string | null;
}

export interface PlayerBridge {
  load(videoId: string): void;
  play(): void;
  pause(): void;
  seek(s: number): void;
}

let state: MusicState = { queue: [], index: -1, playing: false, buffering: false, pos: 0, dur: 0, error: null };
const listeners = new Set<() => void>();
let bridge: PlayerBridge | null = null;
let pendingLoad: string | null = null;

function set(p: Partial<MusicState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export const current = () => state.queue[state.index] ?? null;

export const music = {
  get state() {
    return state;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  attach(b: PlayerBridge | null) {
    bridge = b;
    if (b && pendingLoad) {
      b.load(pendingLoad);
      pendingLoad = null;
    }
  },
  /** Play `tracks` starting at `i` (replaces the queue). */
  playList(tracks: Track[], i = 0) {
    set({ queue: tracks, index: i, error: null, pos: 0, dur: 0 });
    this.loadCurrent();
  },
  loadCurrent() {
    const t = current();
    if (!t) return;
    library.played(t);
    set({ buffering: true, playing: false, pos: 0, dur: 0, error: null });
    if (bridge) bridge.load(t.src);
    else pendingLoad = t.src;
  },
  toggle() {
    if (!current()) return;
    if (state.playing) bridge?.pause();
    else bridge?.play();
  },
  next() {
    if (state.index < state.queue.length - 1) {
      set({ index: state.index + 1 });
      this.loadCurrent();
    } else {
      bridge?.pause();
    }
  },
  prev() {
    if (state.pos > 4) return bridge?.seek(0);
    if (state.index > 0) {
      set({ index: state.index - 1 });
      this.loadCurrent();
    }
  },
  seek(s: number) {
    bridge?.seek(s);
  },
  stop() {
    bridge?.pause();
    set({ queue: [], index: -1, playing: false, pos: 0, dur: 0 });
  },
  // Events from the player
  onPlaying: () => set({ playing: true, buffering: false, error: null }),
  onPaused: () => set({ playing: false, buffering: false }),
  onBuffering: () => set({ buffering: true }),
  onEnded() {
    set({ playing: false });
    music.next();
  },
  onTime: (pos: number, dur: number) => set({ pos, dur }),
  onError(msg: string, fatal: boolean) {
    set({ error: msg, playing: false, buffering: false });
    if (!fatal) setTimeout(() => music.next(), 1200);
  },
};

export function useMusic(): MusicState {
  return useSyncExternalStore(music.subscribe, () => state);
}
