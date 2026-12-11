// Pictures. Real photos only on Home (files in public/img); everywhere else
// the app uses plain emoji, so nothing looks like stock art.
export type HomePhoto = 'hero-ghat' | 'hero-valley' | 'route-top' | 'ride-road';

export const homePhoto = (slot: HomePhoto) => `${import.meta.env.BASE_URL}img/${slot}.jpg`;

/** Pick a Home photo for a ride so the same ride keeps the same picture. */
export function heroFor(seed: string): string {
  const n = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const pool: HomePhoto[] = ['hero-ghat', 'hero-valley', 'route-top', 'ride-road'];
  return homePhoto(pool[n % pool.length]);
}

/** The emoji for what you ride. */
export const vehicleEmoji = (v: 'motorcycle' | 'car' | string) => (v === 'car' ? '🚙' : '🏍️');
