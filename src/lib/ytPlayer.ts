// Plays YouTube Music tracks through YouTube's own embedded player, kept
// off-screen and driven by Convoy's player controls.
type YTPlayer = {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allow: boolean): void;
  setVolume(v: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
};

export interface YtEvents {
  playing(): void;
  paused(): void;
  buffering(): void;
  ended(): void;
  time(pos: number, dur: number): void;
  /** fatal: every track will fail the same way, so don't skip through the queue. */
  error(msg: string, fatal?: boolean): void;
}

let api: Promise<any> | null = null;
function loadApi(): Promise<any> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (api) return api;
  api = new Promise((res, rej) => {
    w.onYouTubeIframeAPIReady = () => res(w.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      api = null;
      rej(new Error('Could not reach YouTube'));
    };
    document.head.appendChild(s);
  });
  return api;
}

const ERRORS: Record<number, string> = {
  2: 'YouTube did not accept this track',
  5: 'This track cannot play here',
  100: 'Track was removed from YouTube',
  101: 'The owner blocks playing this outside YouTube — skipping',
  150: 'The owner blocks playing this outside YouTube — skipping',
  152: 'YouTube won’t play inside the iPhone app yet. Search works; play from the website or Android for now.',
  153: 'YouTube won’t play inside the iPhone app yet. Search works; play from the website or Android for now.',
};

export class YtAudio {
  private player: YTPlayer | null = null;
  private ready: Promise<YTPlayer> | null = null;
  private timer = 0;
  volume = 1;

  constructor(private ev: YtEvents) {}

  private get(): Promise<YTPlayer> {
    if (this.ready) return this.ready;
    this.ready = loadApi().then(
      (YT) =>
        new Promise<YTPlayer>((res) => {
          const host = document.createElement('div');
          host.className = 'yt-host';
          host.setAttribute('aria-hidden', 'true');
          const slot = document.createElement('div');
          host.appendChild(slot);
          document.body.appendChild(host);
          const p: YTPlayer = new YT.Player(slot, {
            width: 200,
            height: 200,
            playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin.startsWith('http') ? location.origin : undefined },
            events: {
              onReady: () => res(p),
              onStateChange: (e: { data: number }) => {
                if (e.data === 1) this.ev.playing();
                else if (e.data === 2) this.ev.paused();
                else if (e.data === 3) this.ev.buffering();
                else if (e.data === 0) this.ev.ended();
              },
              onError: (e: { data: number }) => this.ev.error(ERRORS[e.data] ?? `YouTube error ${e.data}`, e.data === 152 || e.data === 153 || e.data === 5),
            },
          });
        }),
    );
    this.ready.catch(() => (this.ready = null));
    return this.ready;
  }

  async load(videoId: string) {
    try {
      const p = (this.player = await this.get());
      p.setVolume(Math.round(this.volume * 100));
      p.loadVideoById(videoId);
      clearInterval(this.timer);
      this.timer = window.setInterval(() => this.ev.time(p.getCurrentTime() || 0, p.getDuration() || 0), 500);
    } catch (e) {
      this.ev.error((e as Error).message);
    }
  }
  play() {
    this.player?.playVideo();
  }
  pause() {
    this.player?.pauseVideo();
  }
  get paused() {
    return !this.player || this.player.getPlayerState() !== 1;
  }
  seek(s: number) {
    this.player?.seekTo(s, true);
  }
  setVolume(v: number) {
    this.volume = v;
    this.player?.setVolume(Math.round(v * 100));
  }
  stop() {
    clearInterval(this.timer);
    this.player?.pauseVideo();
  }
}
