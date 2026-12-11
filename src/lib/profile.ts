// Rider profile maths: level, badges and the year in bars. Pure, so it is tested.
import type { Ride } from './recorder';

export const LEVELS = [
  { km: 0, name: 'Fresh tyres', emoji: '🛞' },
  { km: 100, name: 'Weekend warrior', emoji: '☕' },
  { km: 500, name: 'Ghat hopper', emoji: '⛰️' },
  { km: 1500, name: 'Highway nomad', emoji: '🛣️' },
  { km: 5000, name: 'Long hauler', emoji: '🧭' },
  { km: 15000, name: 'Road legend', emoji: '👑' },
];

export function levelFor(totalKm: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && totalKm >= LEVELS[i + 1].km) i++;
  const cur = LEVELS[i];
  const next = LEVELS[i + 1] ?? null;
  const progress = next ? (totalKm - cur.km) / (next.km - cur.km) : 1;
  return { n: i + 1, ...cur, next, progress: Math.max(0, Math.min(1, progress)), toNext: next ? Math.max(0, Math.ceil(next.km - totalKm)) : 0 };
}

export interface Badge {
  id: string;
  emoji: string;
  name: string;
  how: string;
  got: boolean;
}

export function badgesFor(rides: Ride[]): Badge[] {
  const km = (r: Ride) => r.stats.distanceM / 1000;
  const hour = (r: Ride) => new Date(r.startedAt).getHours();
  const photos = rides.reduce((a, r) => a + (r.photos?.length ?? 0), 0);
  const total = rides.reduce((a, r) => a + km(r), 0);
  return [
    { id: 'first', emoji: '🏁', name: 'First ride', how: 'Save your first ride', got: rides.length > 0 },
    { id: 'century', emoji: '💯', name: 'Century', how: 'Ride 100 km in one go', got: rides.some((r) => km(r) >= 100) },
    { id: 'twisty', emoji: '🌀', name: 'Bend hunter', how: 'Ride a properly twisty road', got: rides.some((r) => r.stats.curvatureScore >= 50) },
    { id: 'early', emoji: '🌅', name: 'Early bird', how: 'Start a ride before 6 am', got: rides.some((r) => hour(r) >= 3 && hour(r) < 6) },
    { id: 'night', emoji: '🦉', name: 'Night owl', how: 'Start a ride after 8 pm', got: rides.some((r) => hour(r) >= 20) },
    { id: 'crew', emoji: '🤝', name: 'Crew rider', how: 'Ride with a crew', got: rides.some((r) => !!r.groupCode) },
    { id: 'photo', emoji: '📸', name: 'Shutterbug', how: 'Add 5 photos to your rides', got: photos >= 5 },
    { id: 'saddle', emoji: '🔥', name: 'Saddle sore', how: 'Ride 500 km in one trip', got: rides.some((r) => km(r) >= 500) },
    { id: 'k1', emoji: '🚀', name: '1,000 club', how: 'Ride 1,000 km in total', got: total >= 1000 },
  ];
}

/** Kilometres per month of the given year, January first. */
export function monthsKm(rides: Ride[], year = new Date().getFullYear()): number[] {
  const m = Array(12).fill(0);
  for (const r of rides) {
    const d = new Date(r.startedAt);
    if (d.getFullYear() === year) m[d.getMonth()] += r.stats.distanceM / 1000;
  }
  return m.map((v) => Math.round(v));
}

/** Route outline as an SVG path in a w×h box (Strava-style thumbnail). */
export function routePath(points: [number, number, ...number[]][], w = 120, h = 72, pad = 6): string {
  if (points.length < 2) return '';
  const step = Math.max(1, Math.floor(points.length / 200));
  const pts = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const lat0 = pts[0][0];
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p[1] * kx);
  const ys = pts.map((p) => -p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((w - 2 * pad) / (maxX - minX || 1e-9), (h - 2 * pad) / (maxY - minY || 1e-9));
  const ox = (w - (maxX - minX) * s) / 2;
  const oy = (h - (maxY - minY) * s) / 2;
  return pts.map((_, i) => `${i ? 'L' : 'M'}${(ox + (xs[i] - minX) * s).toFixed(1)} ${(oy + (ys[i] - minY) * s).toFixed(1)}`).join('');
}

export type Visibility = 'private' | 'public';
export const VIS: Record<Visibility, { icon: string; label: string; hint: string }> = {
  private: { icon: '🔒', label: 'Private', hint: 'Only you see it. It stays on this phone.' },
  public: { icon: '🌍', label: 'Public', hint: 'Goes on your profile card and can be shared.' },
};

/** Rider colours (map dot, avatar, crew card), one list for onboarding, profile and crew. */
export const RIDER_COLORS = ['#ff6b2c', '#ff3d5a', '#f2c443', '#34c3b5', '#4a8cff', '#b46bff', '#7bd55a'];
