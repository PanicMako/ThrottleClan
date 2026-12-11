// Built-in, ad-free music player for the ride: your own audio files plus
// free internet radio from the open Radio Browser directory (radio-browser.info,
// community-run, no key). Integrates with headset/steering media buttons via the
// Media Session API and ducks under navigation prompts and group voice.

import { YtAudio } from './ytPlayer';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { resolveAudio } from '../../shared/ytstream';
import { searchYtMusic } from './ytmusic';

/** Spotify songs play from YouTube Music (as Melo does): find the same song there once, then remember it. */
const matches = new Map<string, string>();
const norm = (x = '') => x.toLowerCase().replace(/\(.*?\)|\[.*?\]|feat\..*|ft\..*/g, '').replace(/[^a-z0-9\u0900-\u0fff]+/g, ' ').trim();
const secs = (meta?: string) => {
  const m = meta?.match(/(\d+):(\d{2})(?!.*\d+:\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
export async function matchOnYouTube(t: Track): Promise<string> {
  const hit = matches.get(t.id);
  if (hit) return hit;
  const artist = (t.artist ?? '').split(',')[0].trim();
  const found = await searchYtMusic(`${t.title} ${artist}`.trim());
  if (!found.length) throw new Error('not found');
  const want = secs(t.meta);
  const score = (c: Track) =>
    (norm(c.title).includes(norm(t.title)) || norm(t.title).includes(norm(c.title)) ? 0 : 4) +
    (artist && norm(c.artist).includes(norm(artist)) ? 0 : 2) +
    (want && secs(c.meta) ? Math.min(3, Math.abs(secs(c.meta) - want) / 10) : 1);
  const best = found.slice(0, 6).reduce((a, c) => (score(c) < score(a) ? c : a));
  matches.set(t.id, best.src);
  return best.src;
}

/** Direct (ad-free) audio for a YouTube id: the website asks its own server, the phone apps ask YouTube. */
async function directYtSrc(id: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) return `${import.meta.env.BASE_URL}yta/${id}`;
  const s = await resolveAudio(id, async (url, headers, data) => {
    const r = await CapacitorHttp.post({ url, headers, data });
    return { status: r.status, data: r.data };
  });
  return s.url;
}

export interface Track {
  id: string;
  title: string;
  artist?: string;
  src: string;
  kind: 'file' | 'radio' | 'stream' | 'youtube' | 'spotify';
  art?: string;
  /** Radio: codec / bitrate / country, for display. */
  meta?: string;
}

export interface MusicState {
  queue: Track[];
  index: number;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: boolean;
  error: string | null;
  favorites: Track[];
}

const canPlayHls = () => typeof document !== 'undefined' && !!document.createElement('audio').canPlayType('application/vnd.apple.mpegurl');
const RADIO_MIRRORS = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://de2.api.radio-browser.info'];

export async function searchRadio(opts: { q?: string; country?: string; tag?: string; limit?: number }, signal?: AbortSignal): Promise<Track[]> {
  const qs = new URLSearchParams({ order: 'clickcount', reverse: 'true', hidebroken: 'true', limit: String(opts.limit ?? 40) });
  if (opts.q) qs.set('name', opts.q);
  if (opts.country) qs.set('countrycode', opts.country);
  if (opts.tag) qs.set('tag', opts.tag);
  let lastErr: unknown;
  for (const base of RADIO_MIRRORS) {
    try {
      const res = await fetch(`${base}/json/stations/search?${qs}`, { signal });
      if (!res.ok) throw new Error(`Radio directory ${res.status}`);
      const list = (await res.json()) as any[];
      return list
        .filter((s) => s.url_resolved && /^https:/.test(s.url_resolved)) // https only (mixed content)
        .filter((s) => !(s.hls || /\.m3u8/i.test(s.url_resolved)) || canPlayHls())
        .map((s) => ({
          id: `radio:${s.stationuuid}`,
          title: String(s.name).trim(),
          artist: [s.state, s.country].filter(Boolean).join(', '),
          src: s.url_resolved,
          kind: 'radio' as const,
          art: s.favicon && /^https:/.test(s.favicon) ? s.favicon : undefined,
          meta: [s.codec, s.bitrate ? `${s.bitrate} kbps` : '', s.tags?.split(',').slice(0, 2).join(' · ')].filter(Boolean).join(' · '),
        }));
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Radio directory unreachable');
}

// ---------------------------------------------------------------- song search
// Audius: open, free, ad-free catalogue with a public API (no key). Mostly
// independent artists, remixes and covers. Internet Archive: public-domain and
// freely licensed recordings, old film songs, radio archives, live concerts.
const AUDIUS = 'https://api.audius.co/v1';
const APP = 'moto_rider_app';

/** Uploaded titles are often file names: "Song_Name__Artist_(256k)". */
export const cleanTitle = (t: string) =>
  t
    .replace(/\.(mp3|m4a|wav|flac)$/i, '')
    .replace(/\((\d+k|official.*?|lyrics?.*?|audio)\)/gi, '')
    .replace(/_+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

const dedupe = (list: Track[]) => {
  const seen = new Set<string>();
  return list.filter((t) => {
    const k = t.title.toLowerCase().replace(/[^a-z0-9\u0900-\u0fff]+/g, '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const audiusTrack = (t: any): Track => ({
  id: `audius:${t.id}`,
  title: cleanTitle(String(t.title)),
  artist: t.user?.name,
  src: `${AUDIUS}/tracks/${t.id}/stream?app_name=${APP}`,
  kind: 'stream',
  art: t.artwork?.['480x480'] ?? t.artwork?.['150x150'],
  meta: ['Audius', t.genre, t.duration ? `${Math.floor(t.duration / 60)}:${String(t.duration % 60).padStart(2, '0')}` : ''].filter(Boolean).join(' · '),
});

export async function searchSongs(q: string, signal?: AbortSignal): Promise<Track[]> {
  const res = await fetch(`${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&app_name=${APP}&limit=30`, { signal });
  if (!res.ok) throw new Error(`Song search failed (${res.status})`);
  return dedupe(((await res.json()).data as any[]).filter((t) => t.is_streamable !== false).map(audiusTrack));
}

export async function trendingSongs(genre?: string, signal?: AbortSignal): Promise<Track[]> {
  const g = genre ? `&genre=${encodeURIComponent(genre)}` : '';
  const res = await fetch(`${AUDIUS}/tracks/trending?app_name=${APP}&time=week${g}`, { signal });
  if (!res.ok) throw new Error(`Trending failed (${res.status})`);
  return ((await res.json()).data as any[]).slice(0, 30).map(audiusTrack);
}

export interface ArchiveAlbum {
  id: string;
  title: string;
  artist?: string;
  art: string;
}

export async function searchArchive(q: string, signal?: AbortSignal): Promise<ArchiveAlbum[]> {
  const qs = new URLSearchParams({ q: `(${q}) AND mediatype:audio`, rows: '24', output: 'json', sort: 'downloads desc' });
  for (const f of ['identifier', 'title', 'creator']) qs.append('fl[]', f);
  const res = await fetch(`https://archive.org/advancedsearch.php?${qs}`, { signal });
  if (!res.ok) throw new Error(`Archive search failed (${res.status})`);
  return ((await res.json()).response.docs as any[]).map((d) => ({
    id: d.identifier,
    title: String(d.title ?? d.identifier),
    artist: Array.isArray(d.creator) ? d.creator[0] : d.creator,
    art: `https://archive.org/services/img/${d.identifier}`,
  }));
}

/** All playable MP3s inside an Internet Archive item, in track order. */
export async function archiveTracks(a: ArchiveAlbum, signal?: AbortSignal): Promise<Track[]> {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(a.id)}`, { signal });
  if (!res.ok) throw new Error(`Archive item failed (${res.status})`);
  const files = ((await res.json()).files ?? []) as any[];
  return dedupe(files
    .filter((f) => /\.mp3$/i.test(f.name) && !/_64kb|_vbr\.m3u/i.test(f.name))
    .sort((x, y) => (Number(x.track) || 0) - (Number(y.track) || 0) || String(x.name).localeCompare(y.name, undefined, { numeric: true }))
    .map((f) => ({
      id: `ia:${a.id}/${f.name}`,
      title: cleanTitle(f.title || String(f.name).split('/').pop()),
      artist: [f.artist, f.creator, a.artist].find((x) => x && !/^(artist|unknown|various)$/i.test(String(x).trim())) ?? a.title,
      src: `https://archive.org/download/${encodeURIComponent(a.id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      kind: 'stream' as const,
      art: a.art,
      meta: `Internet Archive · ${a.title}`,
    })));
}

/** Tracks from audio files the user picked (kept for this session). */
export function tracksFromFiles(files: FileList | File[]): Track[] {
  return [...files]
    .filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|flac|ogg|opus|wav)$/i.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((f) => {
      const base = f.name.replace(/\.[^.]+$/, '');
      const m = base.match(/^(.*?)\s+-\s+(.*)$/);
      return { id: `file:${f.name}:${f.size}`, title: m ? m[2] : base, artist: m ? m[1] : undefined, src: URL.createObjectURL(f), kind: 'file' as const };
    });
}

export class MusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<() => void>();
  private duck = 1;
  state: MusicState = { queue: [], index: -1, playing: false, loading: false, position: 0, duration: 0, volume: 0.8, shuffle: false, repeat: true, error: null, favorites: [] };

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(p: Partial<MusicState>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  }

  private ytAudio: YtAudio | null = null;
  /** YouTube tracks play in YouTube's embedded player; everything else in <audio>. */
  private yt(): YtAudio {
    if (this.ytAudio) return this.ytAudio;
    this.ytAudio = new YtAudio({
      playing: () => this.set({ playing: true, loading: false, error: null }),
      paused: () => this.set({ playing: false }),
      buffering: () => this.set({ loading: true }),
      ended: () => this.next(),
      time: (position, duration) => this.isYt && this.set({ position, duration }),
      error: (msg, fatal) => {
        const t = this.current;
        this.set({ loading: false, playing: false, error: msg });
        if (!fatal && this.state.queue.length > 1) setTimeout(() => this.current === t && this.next(), 1500);
      },
    });
    return this.ytAudio;
  }
  /** True while the current YouTube track plays in the embedded player (fallback) rather than <audio>. */
  private ytEmbedded = false;
  /** After direct audio fails, use the embedded player for a while instead of failing every track. */
  private directOffUntil = 0;
  private get isYt() {
    return isYtKind(this.current) && this.ytEmbedded;
  }
  /** The YouTube video id being played for the current YouTube or Spotify track. */
  private ytId = '';
  private playEmbedded(t: Track) {
    this.audio?.pause();
    this.ytEmbedded = true;
    const y = this.yt();
    y.setVolume(this.state.volume * this.duck);
    void y.load(this.ytId || t.src);
    this.updateSession(t);
  }
  private directFailed(t: Track) {
    this.directOffUntil = Date.now() + 30 * 60e3;
    this.playEmbedded(t);
  }
  private playYt(t: Track, id: string) {
    if (this.current !== t) return;
    this.ytId = id;
    // Ad-free direct audio first; YouTube's embedded player only if that's unavailable.
    if (Date.now() < this.directOffUntil) return this.playEmbedded(t);
    void directYtSrc(id)
      .then((src) => {
        if (this.current !== t) return;
        const a = this.el();
        a.src = src;
        a.volume = this.state.volume * this.duck;
        void a.play().catch((e) => {
          if ((e as Error).name === 'NotAllowedError') this.set({ loading: false, error: 'Tap play to start audio' });
        });
      })
      .catch(() => this.current === t && this.directFailed(t));
  }

  private el(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.addEventListener('playing', () => this.set({ playing: true, loading: false, error: null }));
    a.addEventListener('pause', () => this.set({ playing: false }));
    a.addEventListener('waiting', () => this.set({ loading: true }));
    a.addEventListener('timeupdate', () => this.set({ position: a.currentTime, duration: Number.isFinite(a.duration) ? a.duration : 0 }));
    a.addEventListener('ended', () => this.next());
    a.addEventListener('error', () => {
      const t = this.current;
      if (isYtKind(t) && !this.ytEmbedded) return this.directFailed(t!);
      this.set({ loading: false, playing: false, error: t?.kind === 'radio' ? 'Station is offline — try another' : t?.kind === 'stream' ? 'Could not stream this track — skipping' : 'Could not play this file' });
      // Keep the ride soundtrack going: skip a dead track in a playlist.
      if (t?.kind === 'stream' && this.state.queue.length > 1) setTimeout(() => this.current === t && this.next(), 1200);
    });
    this.audio = a;
    return a;
  }

  get current(): Track | null {
    return this.state.queue[this.state.index] ?? null;
  }

  setQueue(queue: Track[], start = 0) {
    this.set({ queue, index: -1 });
    if (queue.length) this.playAt(start);
  }
  enqueue(tracks: Track[]) {
    this.set({ queue: [...this.state.queue, ...tracks] });
    if (this.state.index < 0 && tracks.length) this.playAt(0);
  }
  playAt(i: number) {
    const t = this.state.queue[i];
    if (!t) return;
    this.set({ index: i, loading: true, error: null, position: 0, duration: 0 });
    if (isYtKind(t)) {
      this.ytAudio?.stop();
      this.audio?.pause();
      this.ytEmbedded = false;
      this.ytId = '';
      this.updateSession(t);
      if (t.kind === 'youtube') return this.playYt(t, t.src);
      void matchOnYouTube(t)
        .then((id) => this.playYt(t, id))
        .catch(() => {
          if (this.current !== t) return;
          this.set({ loading: false, playing: false, error: 'Couldn’t find this song on YouTube Music — skipping' });
          if (this.state.queue.length > 1) setTimeout(() => this.current === t && this.next(), 1500);
        });
      return;
    }
    this.ytAudio?.stop();
    this.ytEmbedded = false;
    const a = this.el();
    a.src = t.src;
    a.volume = this.state.volume * this.duck;
    void a.play().catch((e) => {
      // NotSupported/network errors also fire 'error' with a friendlier message; only surface autoplay blocks here.
      if ((e as Error).name === 'NotAllowedError') this.set({ loading: false, error: 'Tap play to start audio' });
    });
    this.updateSession(t);
  }
  toggle() {
    if (this.isYt && this.ytAudio) return this.ytAudio.paused ? this.ytAudio.play() : this.ytAudio.pause();
    const a = this.audio;
    if (!a || this.state.index < 0) return this.state.queue.length ? this.playAt(0) : undefined;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  }
  pause() {
    this.ytAudio?.pause();
    this.audio?.pause();
  }
  next() {
    const { queue, index, shuffle, repeat } = this.state;
    if (!queue.length) return;
    if (this.current?.kind === 'radio' && queue.length === 1) return;
    let i = shuffle ? Math.floor(Math.random() * queue.length) : index + 1;
    if (i >= queue.length) {
      if (!repeat) return this.set({ playing: false });
      i = 0;
    }
    this.playAt(i);
  }
  prev() {
    if (this.isYt && this.state.position > 4) return this.ytAudio?.seek(0);
    const a = this.audio;
    if (!this.isYt && a && a.currentTime > 4 && this.current?.kind !== 'radio') {
      a.currentTime = 0;
      return;
    }
    this.playAt(Math.max(0, this.state.index - 1));
  }
  seek(s: number) {
    if (this.isYt) return this.ytAudio?.seek(s);
    if (this.audio && this.current?.kind !== 'radio') this.audio.currentTime = s;
  }
  setVolume(v: number) {
    this.set({ volume: v });
    if (this.audio) this.audio.volume = v * this.duck;
    this.ytAudio?.setVolume(v * this.duck);
  }
  /** Lower the music while navigation speaks or a rider talks. */
  setDuck(on: boolean) {
    this.duck = on ? 0.2 : 1;
    if (this.audio) this.audio.volume = this.state.volume * this.duck;
    this.ytAudio?.setVolume(this.state.volume * this.duck);
  }
  async setOutput(deviceId: string) {
    const a = this.el() as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    try {
      await a.setSinkId?.(deviceId || '');
    } catch {
      /* not supported */
    }
  }
  setFlags(p: Partial<Pick<MusicState, 'shuffle' | 'repeat'>>) {
    this.set(p);
  }
  toggleFavorite(t: Track) {
    if (t.kind !== 'radio') return;
    const has = this.state.favorites.some((f) => f.id === t.id);
    this.set({ favorites: has ? this.state.favorites.filter((f) => f.id !== t.id) : [t, ...this.state.favorites] });
  }
  setFavorites(f: Track[]) {
    this.set({ favorites: f });
  }

  private updateSession(t: Track) {
    const ms = navigator.mediaSession;
    if (!ms) return;
    try {
      ms.metadata = new MediaMetadata({ title: t.title, artist: t.artist ?? (t.kind === 'radio' ? 'Live radio' : ''), album: 'Convoy', artwork: t.art ? [{ src: t.art, sizes: '256x256' }] : [] });
      ms.setActionHandler('play', () => this.toggle());
      ms.setActionHandler('pause', () => this.toggle());
      ms.setActionHandler('nexttrack', () => this.next());
      ms.setActionHandler('previoustrack', () => this.prev());
    } catch {
      /* partial support */
    }
  }
}

export const music = new MusicPlayer();

const isYtKind = (t: Track | null | undefined) => t?.kind === 'youtube' || t?.kind === 'spotify';
