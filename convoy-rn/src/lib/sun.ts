// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Sunrise / sunset (NOAA solar position approximation), accurate to ~1-2 min.
// Used to end riding days before dark.
import type { LatLng } from './geo';

const rad = Math.PI / 180;

/** Returns sunrise and sunset as epoch ms for the local calendar day containing `t`, or null in polar day/night. */
export function sunTimes(p: LatLng, t: number): { sunrise: number; sunset: number } | null {
  const d = new Date(t);
  const day0 = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const n = Math.floor((day0 - Date.UTC(d.getFullYear(), 0, 1)) / 86_400_000) + 1;
  const [lat, lng] = p;
  const gamma = ((2 * Math.PI) / 365) * (n - 1);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / rad;
  const riseMin = 720 - 4 * (lng + ha) - eqtime; // minutes after UTC midnight
  const setMin = 720 - 4 * (lng - ha) - eqtime;
  return { sunrise: day0 + riseMin * 60_000, sunset: day0 + setMin * 60_000 };
}
