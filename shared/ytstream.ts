// Direct, ad-free audio for a YouTube / YouTube Music video id: the same
// approach as open-source players (NewPipe, InnerTune, yt-dlp). Ask the
// InnerTube "player" endpoint as one of YouTube's own app clients, whose
// stream URLs come unsigned, and pick the best audio-only format.
// Unofficial and personal-use only: YouTube can change this at any time.
//
// Shared by the website server (Node) and the phone apps (Capacitor), so the
// HTTP call is passed in.

export type Post = (url: string, headers: Record<string, string>, body: unknown) => Promise<{ status: number; data: any }>;

export interface AudioStream {
  url: string;
  mime: string;
  bitrate: number;
  /** Duration in seconds. */
  duration: number;
  /** ms since epoch when the URL stops working. */
  expires: number;
}

interface Client {
  name: string;
  id: string;
  version: string;
  ua: string;
  extra: Record<string, unknown>;
}

// Clients whose streams need no signature deciphering. Tried in order.
const CLIENTS: Client[] = [
  {
    name: 'ANDROID_VR',
    id: '28',
    version: '1.60.19',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    extra: { deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' },
  },
  {
    name: 'IOS',
    id: '5',
    version: '19.45.4',
    ua: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
    extra: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.1.0.22B83' },
  },
];

export const isVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);

/** AAC (audio/mp4) plays everywhere, including iPhone; Opus/WebM is the fallback. */
function pickAudio(formats: any[], preferMp4: boolean) {
  const audio = formats.filter((f) => typeof f.url === 'string' && String(f.mimeType).startsWith('audio/'));
  const rank = (f: any) => (preferMp4 && String(f.mimeType).includes('mp4') ? 1e7 : 0) + (Number(f.bitrate) || 0);
  return audio.sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

export async function resolveAudio(videoId: string, post: Post, opts: { preferMp4?: boolean; gl?: string } = {}): Promise<AudioStream> {
  if (!isVideoId(videoId)) throw new Error('Not a YouTube video id');
  let lastErr = 'YouTube did not return audio';
  for (const c of CLIENTS) {
    try {
      const r = await post(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
          'content-type': 'application/json',
          'user-agent': c.ua,
          'x-youtube-client-name': c.id,
          'x-youtube-client-version': c.version,
          origin: 'https://www.youtube.com',
        },
        {
          context: { client: { clientName: c.name, clientVersion: c.version, hl: 'en', gl: opts.gl ?? 'IN', ...c.extra } },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        },
      );
      const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      const status = d?.playabilityStatus?.status;
      if (r.status >= 400 || status !== 'OK') {
        lastErr = d?.playabilityStatus?.reason || `YouTube said ${status ?? r.status}`;
        continue;
      }
      const f = pickAudio(d?.streamingData?.adaptiveFormats ?? [], opts.preferMp4 ?? true);
      if (!f) continue;
      const exp = Number(new URL(f.url).searchParams.get('expire')) * 1000 || Date.now() + 5 * 3600e3;
      return {
        url: f.url,
        mime: String(f.mimeType).split(';')[0],
        bitrate: Number(f.bitrate) || 0,
        duration: Number(f.approxDurationMs) / 1000 || Number(d?.videoDetails?.lengthSeconds) || 0,
        expires: exp,
      };
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(lastErr);
}
