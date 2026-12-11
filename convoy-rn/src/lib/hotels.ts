// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Hotels for overnight stops: a budget tier for each place (from its OSM
// type, star tag and brand), and links that open the big booking sites already
// searched for that hotel and those dates. Booking APIs (Booking.com Demand
// API, Agoda, MakeMyTrip, OYO) are partner-only, so prices and rooms are shown
// on the sites themselves; Google Hotels compares them side by side.
import type { Poi } from './trip';

export type HotelBudget = 'any' | 'budget' | 'mid' | 'premium';

export const BUDGETS: { v: HotelBudget; e: string; t: string; s: string }[] = [
  { v: 'budget', e: '💸', t: 'Budget', s: 'Clean & simple' },
  { v: 'mid', e: '🛏️', t: 'Comfort', s: 'Good mid-range' },
  { v: 'premium', e: '👑', t: 'Premium', s: 'Treat yourself' },
  { v: 'any', e: '🎲', t: 'Any', s: 'Closest good one' },
];

const PREMIUM = /\b(taj|vivanta|ginger\s+premium|itc|welcomhotel|oberoi|trident|marriott|courtyard|fairfield|westin|sheraton|jw|renaissance|four points|le meridien|novotel|pullman|hyatt|leela|hilton|conrad|radisson|crowne plaza|holiday inn|intercontinental|lalit|the park|sarovar|fortune|hometel|resorts?|palace|spa)\b/i;
const BUDGET = /\b(oyo|treebo|fab ?hotels?|zostel|ginger|lodge|lodging|guest ?house|home ?stay|dormitory|dorm|rooms|stay ?inn|bunk|motel)\b/i;

export function hotelTier(p: Poi): Exclude<HotelBudget, 'any'> {
  const stars = Number(p.tags.stars ?? p.tags['tourism:stars'] ?? NaN);
  if (stars >= 4) return 'premium';
  if (stars > 0 && stars <= 2) return 'budget';
  const label = `${p.name} ${p.tags.brand ?? ''} ${p.tags.operator ?? ''}`;
  if (PREMIUM.test(label)) return 'premium';
  if (p.type === 'guest_house' || p.type === 'hostel' || p.type === 'motel' || BUDGET.test(label)) return 'budget';
  return 'mid';
}

export const TIER_LABEL: Record<Exclude<HotelBudget, 'any'>, string> = { budget: '💸 Budget', mid: '🛏️ Comfort', premium: '👑 Premium' };

/** Put places of the wanted tier first, keeping the original (distance) order inside each group. */
export function sortByBudget(pois: Poi[], want: HotelBudget): Poi[] {
  if (want === 'any') return pois;
  const order: Record<string, number> = want === 'premium' ? { premium: 0, mid: 1, budget: 2 } : want === 'mid' ? { mid: 0, premium: 1, budget: 2 } : { budget: 0, mid: 1, premium: 2 };
  return pois.map((p, i) => ({ p, i, k: order[hotelTier(p)] })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.p);
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

export interface BookingLink {
  id: string;
  label: string;
  url: string;
}

/**
 * Links to the main booking sites, checked by hand (Dec 2026):
 * - Booking.com free-text search takes the hotel name, dates and guests.
 * - Agoda, MakeMyTrip and OYO only open searches from their own city codes,
 *   so we link their public per-city pages; OYO's and Agoda's also take the
 *   dates and guests, MakeMyTrip's asks for dates on the page.
 * - Google Hotels compares the hotel's price across all of them.
 */
export function bookingLinks(opts: { hotel?: string; town: string; checkIn: number; nights: number; adults: number }): BookingLink[] {
  const inD = new Date(opts.checkIn);
  const outD = new Date(opts.checkIn + Math.max(1, opts.nights) * 86_400_000);
  const q = [opts.hotel, opts.town].filter(Boolean).join(', ');
  const a = String(Math.max(1, opts.adults));
  const slug = citySlug(opts.town);
  const links: BookingLink[] = [
    { id: 'google', label: 'Compare prices', url: `https://www.google.com/travel/search?${new URLSearchParams({ q, hl: 'en', gl: 'in' })}` },
    {
      id: 'booking',
      label: 'Booking.com',
      url: `https://www.booking.com/searchresults.html?${new URLSearchParams({ ss: q, checkin: ymd(inD), checkout: ymd(outD), group_adults: a, no_rooms: '1', group_children: '0' })}`,
    },
  ];
  if (slug) {
    links.push(
      { id: 'agoda', label: 'Agoda', url: `https://www.agoda.com/city/${slug}-in.html?${new URLSearchParams({ checkIn: ymd(inD), los: String(Math.max(1, opts.nights)), adults: a, rooms: '1' })}` },
      { id: 'mmt', label: 'MakeMyTrip', url: `https://www.makemytrip.com/hotels/${slug}-hotels.html` },
      { id: 'oyo', label: 'OYO', url: `https://www.oyorooms.com/hotels-in-${slug}/?${new URLSearchParams({ checkin: dmy(inD), checkout: dmy(outD), 'roomConfig[]': a })}` },
    );
  }
  return links;
}

/** "Navi Mumbai" → "navi-mumbai"; empty if there's no usable town name. */
export function citySlug(town: string): string {
  return town
    .toLowerCase()
    .replace(/\b(mandal|tehsil|taluk|taluka|district|subdistrict|city|municipal corporation)\b/g, '')
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Town name for a place (from its address tags), for booking-site searches. */
export function townOf(p: Poi | null | undefined, fallback = ''): string {
  const full = p?.tags['addr:full'] ?? '';
  const city = p?.tags['addr:city'] ?? full.split(',').map((x) => x.trim()).filter(Boolean).pop();
  return city || fallback;
}
