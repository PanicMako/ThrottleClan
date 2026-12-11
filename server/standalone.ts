// Convoy website server: `npm run site` builds and starts it (PORT env var overrides the port).
// One process, one address, deployable anywhere Node runs (VPS, Render, Fly, Railway…):
//   • serves the built website from ./dist (or $CONVOY_WEB_DIR)
//   • /ytm/…  same-origin hop to YouTube Music search (browsers can't call it directly: CORS)
//   • /yta/<id> ad-free YouTube audio (server/ytaudio.ts)
//   • WebSocket crew rides on the same port, so the website connects to wss://<this host>
//   • /health JSON for uptime checks
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { startRideServer } from './rideServer';
import { handleYtAudio } from './ytaudio';
import { DEFAULT_SERVER_PORT } from '../shared/protocol';

const port = Number(process.env.PORT) || DEFAULT_SERVER_PORT;
const webDir = resolve(process.env.CONVOY_WEB_DIR || join(process.cwd(), 'dist'));
const hasWeb = existsSync(join(webDir, 'index.html'));

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'geolocation=(self), microphone=(self), camera=()',
};

function serveFile(res: ServerResponse, file: string, immutable: boolean) {
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'content-type': type,
    'content-length': statSync(file).size,
    // Vite fingerprints everything in /assets, so those can be cached forever.
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...SECURITY_HEADERS,
  });
  createReadStream(file).pipe(res);
}

function serveWeb(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  let path: string;
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = normalize(join(webDir, path));
  if (file !== webDir && !file.startsWith(webDir + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isFile()) return serveFile(res, file, path.startsWith('/assets/'));
  // A missing asset is a real 404; anything else is an app route → index.html.
  if (extname(path)) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found\n');
    return;
  }
  serveFile(res, join(webDir, 'index.html'), false);
}

// Only the InnerTube calls the app makes, so this can't be used as an open proxy.
const YTM_ALLOWED = /^\/ytm\/youtubei\/v1\/(search|next|browse|player)(\?|$)/;
const YTM_MAX_BODY = 64 * 1024;

async function proxyYtm(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST' || !YTM_ALLOWED.test(req.url ?? '')) {
    res.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > YTM_MAX_BODY) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(c as Buffer);
  }
  try {
    const upstream = await fetch(`https://music.youtube.com${(req.url ?? '').slice(4)}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://music.youtube.com',
        referer: 'https://music.youtube.com/',
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(15000),
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(body);
  } catch (e) {
    res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: String(e) }));
  }
}

let handle: Awaited<ReturnType<typeof startRideServer>>;
const http = createServer((req, res) => {
  const url = req.url ?? '/';
  if (url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, web: hasWeb, ...handle?.stats() }));
    return;
  }
  if (url.startsWith('/yta/') && handleYtAudio(req, res)) return;
  if (url.startsWith('/ytm/')) {
    void proxyYtm(req, res);
    return;
  }
  if (hasWeb) return serveWeb(req, res);
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('Convoy ride server. Build the website first (npm run web) to serve it from here.\n');
});

http.listen(port, '0.0.0.0', async () => {
  handle = await startRideServer({ server: http, log: (m) => console.log(`[convoy] ${m}`) });
  console.log(`[convoy] ${hasWeb ? `website + ` : ''}crew rides on http://0.0.0.0:${port}${hasWeb ? '' : ' (no ./dist found, serving rides only)'}`);
});

const shutdown = async () => {
  await handle?.close();
  http.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
