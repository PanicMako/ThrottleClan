// Vercel version of the /ytm/… hop in server/standalone.ts: the website asks
// YouTube Music for search results through here, because browsers can't call
// music.youtube.com directly (CORS). vercel.json rewrites /ytm/<path> here.
export const config = { runtime: 'edge' };

// Only the InnerTube calls the app makes, so this can't be used as an open proxy.
const ALLOWED = /^youtubei\/v1\/(search|next|browse|player)$/;
const MAX_BODY = 64 * 1024;

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.searchParams.get('p') ?? '';
  url.searchParams.delete('p');
  if (req.method !== 'POST' || !ALLOWED.test(path)) return new Response(null, { status: 404 });
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BODY) return new Response(null, { status: 413 });
  const qs = url.searchParams.toString();
  try {
    const upstream = await fetch(`https://music.youtube.com/${path}${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://music.youtube.com',
        referer: 'https://music.youtube.com/',
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}
