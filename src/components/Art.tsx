// Picture slots, drawn as flat-colour emoji scenes (no stock photos). Each
// slot is a small SVG, so it's crisp at any size, works offline and costs
// nothing to load. Change a slot's emoji or colour here and it changes
// everywhere.
export type PhotoSlot =
  | 'hero-ghat'
  | 'hero-valley'
  | 'route-top'
  | 'stop-chai'
  | 'stop-fuel'
  | 'stop-stay'
  | 'ride-road'
  | 'vehicle-bike'
  | 'vehicle-car'
  | 'music-cover';

/** Main emoji, a few small ones around it, and a deep colour white text reads well on. */
const SCENES: Record<PhotoSlot, { e: string; bits: string[]; bg: string }> = {
  'hero-ghat': { e: '🏍️', bits: ['⛰️', '🌲', '☁️'], bg: '#1f4d3a' },
  'hero-valley': { e: '🏞️', bits: ['🌤️', '🌲', '🦅'], bg: '#1e4e5c' },
  'route-top': { e: '🌄', bits: ['🏍️', '☁️', '⭐'], bg: '#2e3a6b' },
  'stop-chai': { e: '☕', bits: ['🥐', '🍪', '♨️'], bg: '#5a3a22' },
  'stop-fuel': { e: '⛽', bits: ['🏍️', '💨', '🛢️'], bg: '#7a2e2e' },
  'stop-stay': { e: '🏨', bits: ['🌙', '⭐', '🛏️'], bg: '#3e2f5b' },
  'ride-road': { e: '🛣️', bits: ['🏍️', '🌤️', '🌳'], bg: '#2b3440' },
  'vehicle-bike': { e: '🏍️', bits: ['💨', '⛰️', '✨'], bg: '#b4532a' },
  'vehicle-car': { e: '🚙', bits: ['💨', '🌴', '✨'], bg: '#2a5da8' },
  'music-cover': { e: '🎧', bits: ['🎵', '🎶', '✨'], bg: '#6b2a5e' },
};

const FONT = `'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif`;
const cache = new Map<PhotoSlot, string>();

function scene(slot: PhotoSlot): string {
  const s = SCENES[slot];
  const t = (x: number, y: number, size: number, ch: string, extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central" font-family="${FONT}"${extra}>${ch}</text>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">` +
    `<rect width="400" height="300" fill="${s.bg}"/>` +
    `<circle cx="200" cy="92" r="80" fill="#fff" fill-opacity="0.09"/>` +
    `<path d="M0 252 Q200 214 400 252 V300 H0Z" fill="#000" fill-opacity="0.14"/>` +
    t(112, 48, 30, s.bits[0], ' opacity="0.9"') +
    t(292, 52, 26, s.bits[1], ' opacity="0.85"') +
    t(302, 132, 22, s.bits[2], ' opacity="0.8"') +
    t(200, 94, 96, s.e) +
    `</svg>`;
  // Also escape ' ( ) so the URL is safe inside an unquoted CSS url().
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
}

export const photo = (slot: PhotoSlot) => {
  let u = cache.get(slot);
  if (!u) cache.set(slot, (u = scene(slot)));
  return u;
};

/** Pick a scene for a ride so the same ride keeps the same picture. */
export function heroFor(seed: string): string {
  const n = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const pool: PhotoSlot[] = ['hero-ghat', 'hero-valley', 'route-top', 'ride-road'];
  return photo(pool[n % pool.length]);
}
