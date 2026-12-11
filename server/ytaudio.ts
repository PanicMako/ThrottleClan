// GET /yta/<videoId>: ad-free YouTube audio for the website.
// YouTube ties each stream URL to the IP that asked for it, so the server that
// resolves the URL must also fetch the bytes. Seeking works: the browser's
// Range header is passed through. Used by the website server and the dev server.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { resolveAudio, isVideoId, type AudioStream } from '../shared/ytstream';

const cache = new Map<string, AudioStream>();
const CACHE_MAX = 300;

async function streamFor(id: string, fresh = false): Promise<AudioStream> {
  const hit = cache.get(id);
  if (!fresh && hit && hit.expires - Date.now() > 10 * 60e3) return hit;
  const s = await resolveAudio(id, async (url, headers, body) => {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(12000) });
    return { status: r.status, data: await r.json() };
  });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(id, s);
  return s;
}

/** Returns true if it handled the request. */
export function handleYtAudio(req: IncomingMessage, res: ServerResponse): boolean {
  const m = /^\/yta\/([A-Za-z0-9_-]{11})(?:\?|$)/.exec(req.url ?? '');
  if (!m) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return true;
  }
  const id = m[1];
  if (!isVideoId(id)) {
    res.writeHead(400).end();
    return true;
  }
  void (async () => {
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    try {
      let s = await streamFor(id);
      const get = (u: string) =>
        fetch(u, {
          headers: { ...(req.headers.range ? { range: req.headers.range } : {}), 'user-agent': 'Mozilla/5.0' },
          signal: ac.signal,
        });
      let up = await get(s.url);
      // A stale or rejected URL: resolve once more with a fresh one.
      if (up.status === 403 || up.status === 410) {
        s = await streamFor(id, true);
        up = await get(s.url);
      }
      if (!up.ok && up.status !== 206) {
        res.writeHead(502, { 'content-type': 'text/plain' }).end(`YouTube refused the audio (${up.status})`);
        return;
      }
      const headers: Record<string, string> = {
        'content-type': up.headers.get('content-type') ?? s.mime,
        'accept-ranges': 'bytes',
        'cache-control': 'no-store',
      };
      for (const h of ['content-length', 'content-range']) {
        const v = up.headers.get(h);
        if (v) headers[h] = v;
      }
      res.writeHead(up.status, headers);
      if (req.method === 'HEAD' || !up.body) return void res.end();
      Readable.fromWeb(up.body as any).on('error', () => res.destroy()).pipe(res);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`Could not get audio: ${(e as Error).message}`);
    }
  })();
  return true;
}
