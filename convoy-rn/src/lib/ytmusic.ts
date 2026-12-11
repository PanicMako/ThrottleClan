// Port of the web app's src/lib/ytmusic.ts (transport changed to plain fetch).
// YouTube Music search, the same way sigma67/ytmusicapi does it: a POST to
// the InnerTube API that music.youtube.com itself uses, no login or key.
// ytmusicapi is Python, so this is a small TypeScript port of its search
// parser. Personal use only: this is an unofficial API.
import type { Track } from '../state/music';

const CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'en', gl: 'IN' };
/** ytmusicapi's filter param for "Songs". */
const SONGS = 'EgWKAQIIAWoMEA4QChADEAQQCRAF';

/** React Native's fetch is not bound by CORS, so the app calls YouTube Music directly (no proxy). */
async function innertube(path: string, body: object, signal?: AbortSignal): Promise<any> {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com', referer: 'https://music.youtube.com/' },
    body: JSON.stringify({ context: { client: CLIENT }, ...body }),
    signal,
  });
  if (!r.ok) throw new Error(`YouTube Music search failed (${r.status})`);
  return r.json();
}

export async function searchYtMusic(q: string, signal?: AbortSignal): Promise<Track[]> {
  return parseSearch(await innertube('search', { query: q, params: SONGS }, signal));
}

const runsText = (runs?: { text: string }[]) => (runs ?? []).map((r) => r.text).join('');

/** Turn an InnerTube search response into tracks (songs shelf only). */
export function parseSearch(d: any): Track[] {
  const tabs = d?.contents?.tabbedSearchResultsRenderer?.tabs ?? [];
  const sections: any[] = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
  const out: Track[] = [];
  for (const s of sections) {
    for (const it of s?.musicShelfRenderer?.contents ?? []) {
      const r = it?.musicResponsiveListItemRenderer;
      const videoId: string | undefined = r?.playlistItemData?.videoId;
      if (!videoId) continue;
      const cols = (r.flexColumns ?? []).map((c: any) => c?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []);
      const title = runsText(cols[0]);
      // Column 2 reads "Artist • Album • 3:45"; ytmusicapi splits it on the bullet runs.
      const parts: string[] = [];
      let cur = '';
      for (const run of cols[1] ?? []) {
        if (run.text.trim() === '•') {
          parts.push(cur.trim());
          cur = '';
        } else cur += run.text;
      }
      if (cur.trim()) parts.push(cur.trim());
      const duration = parts.find((p) => /^\d+(:\d{2}){1,2}$/.test(p));
      const artist = parts[0] && parts[0] !== duration ? parts[0] : undefined;
      const album = parts.length > 2 ? parts[1] : undefined;
      const thumbs: any[] = r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
      const art = bigThumb(thumbs[thumbs.length - 1]?.url);
      out.push({ id: `yt:${videoId}`, title, artist, src: videoId, kind: 'youtube', art, meta: [album, duration].filter(Boolean).join(' · ') || undefined });
    }
  }
  return out;
}

/** Search thumbnails are 60–120 px; the same URL serves any size. */
export const bigThumb = (url?: string) => (url ? url.replace(/=w\d+-h\d+/, '=w544-h544') : undefined);

export const YT_PICKS = ['Bollywood road trip', 'Arijit Singh', 'Punjabi hits', 'Lo-fi drive', 'Classic rock', 'Telugu hits', 'AR Rahman', 'Prateek Kuhad'];
