// Photo slots. Files live in public/img (see docs/IMAGE_PROMPTS.md); swapping a
// file there changes it everywhere.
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

export const photo = (slot: PhotoSlot) => `${import.meta.env.BASE_URL}img/${slot}.jpg`;

/** Pick a hero photo for a ride so the same ride keeps the same picture. */
export function heroFor(seed: string): string {
  const n = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const pool: PhotoSlot[] = ['hero-ghat', 'hero-valley', 'route-top', 'stop-stay'];
  return photo(pool[n % pool.length]);
}
