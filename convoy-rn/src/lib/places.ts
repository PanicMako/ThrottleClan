// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Google Places (New) — used for search and "nearby" when the rider has added
// their own Google key (Garage → All settings). It is much faster than the
// free OSM search and brings Google review ratings, so food stops can be
// ranked by what people actually think of them.
import type { LatLng } from './geo';
import type { PlaceHit } from './geocode';

const BASE = 'https://places.googleapis.com/v1/places';
const MASK = 'places.id,places.displayName,places.shortFormattedAddress,places.formattedAddress,places.location,places.primaryType,places.rating,places.userRatingCount';

const TYPE_KIND: Record<string, string> = {
  gas_station: 'fuel', restaurant: 'restaurant', cafe: 'cafe', fast_food_restaurant: 'fast_food', lodging: 'hotel', hotel: 'hotel',
  tourist_attraction: 'attraction', hospital: 'hospital', atm: 'atm', beach: 'beach', locality: 'town', hindu_temple: 'temple', train_station: 'railway_station', airport: 'aerodrome',
};

export const GOOGLE_NEARBY: Record<string, string[]> = {
  fuel: ['gas_station'],
  food: ['restaurant', 'fast_food_restaurant'],
  cafe: ['cafe', 'coffee_shop'],
  stay: ['lodging'],
  views: ['tourist_attraction', 'park'],
  moto: ['car_repair'],
  atm: ['atm', 'bank'],
  hospital: ['hospital'],
};

async function call(path: string, key: string, body: object, signal?: AbortSignal): Promise<any[]> {
  const res = await fetch(`${BASE}:${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': MASK },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(res.status === 403 ? 'Google key refused: turn on “Places API (New)” for it' : `Google search failed (${res.status})`);
  return (await res.json()).places ?? [];
}

export function parseGooglePlaces(places: any[]): PlaceHit[] {
  return places
    .filter((p) => p?.location)
    .map((p) => ({
      id: `g:${p.id}`,
      name: p.displayName?.text ?? 'Place',
      detail: p.shortFormattedAddress ?? p.formattedAddress ?? '',
      point: [p.location.latitude, p.location.longitude] as LatLng,
      category: `google:${p.primaryType ?? ''}`,
      kind: TYPE_KIND[p.primaryType] ?? p.primaryType ?? '',
      rating: p.rating,
      ratings: p.userRatingCount,
    }));
}

/** "How good, really": rating pulled towards 4.0 when few people rated it. */
export const trustScore = (h: { rating?: number; ratings?: number }) => (h.rating ? (h.rating * (h.ratings ?? 0) + 4 * 20) / ((h.ratings ?? 0) + 20) : 0);

export async function googleSearch(key: string, q: string, near?: LatLng, signal?: AbortSignal): Promise<PlaceHit[]> {
  const body: any = { textQuery: q, pageSize: 8, languageCode: 'en' };
  if (near) body.locationBias = { circle: { center: { latitude: near[0], longitude: near[1] }, radius: 50000 } };
  return parseGooglePlaces(await call('searchText', key, body, signal));
}

export async function googleNearby(key: string, categoryId: string, at: LatLng, radiusKm = 10, signal?: AbortSignal): Promise<PlaceHit[]> {
  const types = GOOGLE_NEARBY[categoryId];
  if (!types) return [];
  const hits = parseGooglePlaces(
    await call('searchNearby', key, { includedTypes: types, maxResultCount: 20, rankPreference: 'POPULARITY', locationRestriction: { circle: { center: { latitude: at[0], longitude: at[1] }, radius: Math.min(50000, radiusKm * 1000) } } }, signal),
  );
  // Best-reviewed first for things you choose by taste; nearest-ish order otherwise.
  return categoryId === 'food' || categoryId === 'cafe' || categoryId === 'stay' ? hits.sort((a, b) => trustScore(b) - trustScore(a)) : hits;
}
