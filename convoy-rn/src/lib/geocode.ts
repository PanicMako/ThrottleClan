// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Nominatim (OpenStreetMap) geocoding. Policy: max 1 request/second, no
// search-as-you-type, identify the application (done in Electron main).
import { haversine } from './geo';
import { googleSearch, googleNearby } from './places';
import type { LatLng } from './geo';

export interface Place {
  name: string;
  detail: string;
  point: LatLng;
}

let last = 0;
async function throttle() {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

const shortName = (r: any): string => {
  const a = r.address ?? {};
  return r.name || a.road || a.village || a.town || a.city || String(r.display_name).split(',')[0];
};

export async function searchPlaces(endpoint: string, query: string, near?: LatLng, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  // Accept raw "lat, lng" input.
  const m = q.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return [{ name: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, detail: 'Coordinates', point: [lat, lng] }];
  }
  await throttle();
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '8', addressdetails: '1' });
  if (near) {
    const d = 1.5;
    params.set('viewbox', `${near[1] - d},${near[0] + d},${near[1] + d},${near[0] - d}`);
  }
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/search?${params}`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = (await res.json()) as any[];
  return json.map((r) => ({
    name: shortName(r),
    detail: String(r.display_name),
    point: [Number(r.lat), Number(r.lon)] as LatLng,
  }));
}

export async function reverseGeocode(endpoint: string, p: LatLng, signal?: AbortSignal): Promise<string> {
  await throttle();
  const params = new URLSearchParams({ lat: String(p[0]), lon: String(p[1]), format: 'jsonv2', zoom: '16', addressdetails: '1' });
  try {
    const res = await fetch(`${endpoint.replace(/\/$/, '')}/reverse?${params}`, { signal });
    if (!res.ok) throw new Error();
    const r = await res.json();
    const a = r.address ?? {};
    const parts = [r.name || a.road, a.village || a.town || a.city || a.county].filter(Boolean);
    return parts.join(', ') || `${p[0].toFixed(4)}, ${p[1].toFixed(4)}`;
  } catch {
    return `${p[0].toFixed(4)}, ${p[1].toFixed(4)}`;
  }
}

// ------------------------------------------------------------------ Photon
// Photon (komoot, open source, OSM data) is built for search-as-you-type, so
// the search box autocompletes like a commercial maps app.
export interface PlaceHit extends Place {
  id: string;
  /** OSM category, e.g. "amenity:fuel", "place:city". */
  category: string;
  kind: string;
  /** Distance from the searcher, when known. */
  km?: number;
  /** Google rating (1–5) and how many people rated, when searched via Google. */
  rating?: number;
  ratings?: number;
}

const CATEGORY_ICONS: Record<string, string> = {
  fuel: '⛽', restaurant: '🍽', cafe: '☕', fast_food: '🍔', hotel: '🛏', guest_house: '🛏', motel: '🛏', hostel: '🛏',
  city: '🏙', town: '🏘', village: '🏡', hamlet: '🏡', suburb: '🏘', peak: '⛰', viewpoint: '🌄', attraction: '📸',
  motorcycle: '🏍', parking: '🅿', hospital: '🏥', police: '🚓', atm: '🏧', toilets: '🚻', camp_site: '⛺',
  beach: '🏖', lake: '🌊', waterfall: '💧', temple: '🛕', place_of_worship: '🛕', museum: '🏛', railway_station: '🚉', station: '🚉', aerodrome: '✈',
};
export const placeIcon = (kind: string) => CATEGORY_ICONS[kind] ?? '📍';

function photonDetail(p: any): string {
  const parts = [p.street && (p.housenumber ? `${p.street} ${p.housenumber}` : p.street), p.district, p.city ?? p.town ?? p.village, p.county, p.state, p.country];
  const seen = new Set<string>();
  const out = parts.filter((x) => x && x !== p.name && !seen.has(x) && seen.add(x)) as string[];
  // Keep it short like a maps app: street/locality, town, state.
  return (out.length > 3 ? [out[0], ...out.slice(-3, -1)] : out).join(', ');
}

export function parsePhotonHits(json: any): PlaceHit[] {
  const out: PlaceHit[] = [];
  const seen = new Set<string>();
  for (const f of json?.features ?? []) {
    const p = f.properties ?? {};
    const c = f.geometry?.coordinates;
    if (!Array.isArray(c)) continue;
    const name = p.name ?? p.street ?? p.city ?? 'Unnamed place';
    const detail = photonDetail(p);
    const key = `${name.toLowerCase()}|${detail.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `${p.osm_type}${p.osm_id}`, name, detail, point: [c[1], c[0]], category: `${p.osm_key}:${p.osm_value}`, kind: p.osm_value ?? '' });
  }
  return out;
}

/**
 * Order hits like a maps app: things near you first, then the rest. Towns and
 * cities whose name matches what you typed always stay on top, so "Mumbai"
 * still finds the city from Vizag. Each hit gets its distance from you.
 */
export function rankHits(hits: PlaceHit[], q: string, near?: LatLng): PlaceHit[] {
  const qn = q.trim().toLowerCase();
  const kindRank = (h: PlaceHit) => (/^(railway|highway|boundary|waterway|power|landuse):/.test(h.category) ? 2 : /^place:/.test(h.category) ? 0 : 1);
  return hits
    .map((h, i) => {
      const km = near ? haversine(near, h.point) / 1000 : undefined;
      const bigPlace = /^place:(city|town|state|country|county|district)$/.test(h.category) && h.name.toLowerCase().startsWith(qn);
      // A town named like what you typed only jumps the queue if it's within
      // reach: "Goa" from Vizag is the Indian state, not the town in the Philippines.
      const tier = km === undefined ? 0 : bigPlace && km < 2500 ? 0 : km < 150 ? 0 : km < 800 ? 1 : km < 2500 ? 2 : 3;
      return { h: km === undefined ? h : { ...h, km }, i, tier, k: kindRank(h), km: km ?? 0 };
    })
    .sort((a, b) => a.tier - b.tier || a.k - b.k || (a.tier >= 2 ? a.km - b.km : a.i - b.i))
    .map((x) => x.h);
}

/** Autocomplete: biased to `near` (current position or map centre). */
export async function autocomplete(base: string, query: string, near?: LatLng, signal?: AbortSignal, lang = 'en'): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const m = q.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
      return [{ id: 'coord', name: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, detail: 'Coordinates', point: [lat, lng], category: 'coord', kind: 'coord' }];
  }
  const qs = new URLSearchParams({ q, limit: '8', lang });
  if (near) {
    qs.set('lat', near[0].toFixed(4));
    qs.set('lon', near[1].toFixed(4));
    qs.set('location_bias_scale', '0.5');
    qs.set('zoom', '8'); // regional bias: towns nearby first, but famous places still win
  }
  qs.set('limit', '14');
  const res = await fetch(`${base.replace(/\/$/, '')}/api/?${qs}`, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const hits = parsePhotonHits(await res.json());
  // Photon matches loosely ("rk beach" → any "Private Beach"). Keep hits that
  // contain every word typed, unless that leaves nothing.
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const strict = hits.filter((h) => words.every((w) => `${h.name} ${h.detail}`.toLowerCase().includes(w)));
  return rankHits(strict.length ? strict : hits, q, near).slice(0, 8);
}

/** Search with Google when the rider added a key, else free OSM search. */
export async function searchAny(s: { photonUrl: string; googleMapsKey?: string }, q: string, near?: LatLng, signal?: AbortSignal): Promise<PlaceHit[]> {
  if (s.googleMapsKey && q.trim().length >= 2 && !/^-?\d/.test(q.trim())) {
    try {
      return rankHits(await googleSearch(s.googleMapsKey, q, near, signal), q, near);
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  return autocomplete(s.photonUrl, q, near, signal);
}

export async function nearbyAny(s: { photonUrl: string; googleMapsKey?: string }, categoryId: string, at: LatLng, radiusKm = 10, signal?: AbortSignal): Promise<PlaceHit[]> {
  if (s.googleMapsKey) {
    try {
      return await googleNearby(s.googleMapsKey, categoryId, at, radiusKm, signal);
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  return nearby(s.photonUrl, categoryId, at, radiusKm, signal);
}

export const NEARBY_CATEGORIES: { id: string; label: string; icon: string; tags: string[] }[] = [
  { id: 'fuel', label: 'Fuel', icon: '⛽', tags: ['amenity:fuel'] },
  { id: 'food', label: 'Food', icon: '🍽', tags: ['amenity:restaurant', 'amenity:fast_food', 'amenity:food_court'] },
  { id: 'cafe', label: 'Coffee', icon: '☕', tags: ['amenity:cafe'] },
  { id: 'stay', label: 'Hotels', icon: '🛏', tags: ['tourism:hotel', 'tourism:guest_house', 'tourism:motel', 'tourism:hostel'] },
  { id: 'views', label: 'Viewpoints', icon: '🌄', tags: ['tourism:viewpoint', 'natural:peak', 'natural:waterfall'] },
  { id: 'moto', label: 'Bike shops', icon: '🔧', tags: ['shop:motorcycle', 'shop:motorcycle_repair', 'craft:motorcycle_repair'] },
  { id: 'atm', label: 'ATM', icon: '🏧', tags: ['amenity:atm', 'amenity:bank'] },
  { id: 'hospital', label: 'Hospital', icon: '🏥', tags: ['amenity:hospital', 'amenity:clinic'] },
];

/** Places of a category around a point (Photon reverse with tag filter). */
export async function nearby(base: string, categoryId: string, at: LatLng, radiusKm = 10, signal?: AbortSignal): Promise<PlaceHit[]> {
  const cat = NEARBY_CATEGORIES.find((c) => c.id === categoryId);
  if (!cat) return [];
  const qs = new URLSearchParams({ lat: at[0].toFixed(5), lon: at[1].toFixed(5), radius: String(radiusKm), limit: '20' });
  cat.tags.forEach((t) => qs.append('osm_tag', t));
  const res = await fetch(`${base.replace(/\/$/, '')}/reverse?${qs}`, { signal });
  if (!res.ok) throw new Error(`Nearby search failed (${res.status})`);
  return parsePhotonHits(await res.json());
}

/** Fast reverse geocode via Photon, falling back to coordinates. */
export async function photonReverse(base: string, p: LatLng, signal?: AbortSignal): Promise<string> {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/reverse?lat=${p[0].toFixed(5)}&lon=${p[1].toFixed(5)}&limit=1`, { signal });
    const hit = parsePhotonHits(await res.json())[0];
    if (hit) return [hit.name, hit.detail.split(', ').slice(0, 2).join(', ')].filter(Boolean).join(', ');
  } catch {
    /* fall through */
  }
  return `${p[0].toFixed(4)}, ${p[1].toFixed(4)}`;
}
/** The town, village or area at a point (not a shop or street), or '' if unknown. */
export async function placeName(base: string, p: LatLng, signal?: AbortSignal): Promise<string> {
  try {
    const q = `lat=${p[0].toFixed(5)}&lon=${p[1].toFixed(5)}&limit=1&layer=locality&layer=district&layer=city`;
    const res = await fetch(`${base.replace(/\/$/, '')}/reverse?${q}`, { signal });
    const f = (await res.json())?.features?.[0]?.properties;
    return (f?.name || f?.locality || f?.district || f?.city || '') as string;
  } catch {
    return '';
  }
}
