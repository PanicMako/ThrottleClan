// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Forecast along the route from Open-Meteo (free, no key, open data):
// temperature, rain probability, wind and conditions at each stop's ETA.
import type { LatLng } from './geo';

export interface Weather {
  tempC: number;
  rainPct: number;
  rainMm: number;
  windKmh: number;
  gustKmh: number;
  code: number;
}

export const WMO: Record<number, { icon: string; text: string }> = {
  0: { icon: '☀️', text: 'Clear' }, 1: { icon: '🌤', text: 'Mainly clear' }, 2: { icon: '⛅', text: 'Partly cloudy' }, 3: { icon: '☁️', text: 'Overcast' },
  45: { icon: '🌫', text: 'Fog' }, 48: { icon: '🌫', text: 'Freezing fog' }, 51: { icon: '🌦', text: 'Light drizzle' }, 53: { icon: '🌦', text: 'Drizzle' }, 55: { icon: '🌧', text: 'Heavy drizzle' },
  61: { icon: '🌦', text: 'Light rain' }, 63: { icon: '🌧', text: 'Rain' }, 65: { icon: '🌧', text: 'Heavy rain' }, 66: { icon: '🌧', text: 'Freezing rain' }, 67: { icon: '🌧', text: 'Freezing rain' },
  71: { icon: '🌨', text: 'Light snow' }, 73: { icon: '🌨', text: 'Snow' }, 75: { icon: '❄️', text: 'Heavy snow' }, 80: { icon: '🌦', text: 'Showers' }, 81: { icon: '🌧', text: 'Showers' }, 82: { icon: '⛈', text: 'Violent showers' },
  95: { icon: '⛈', text: 'Thunderstorm' }, 96: { icon: '⛈', text: 'Thunderstorm, hail' }, 99: { icon: '⛈', text: 'Thunderstorm, hail' },
};
export const wmo = (code: number) => WMO[code] ?? { icon: '🌡', text: 'Weather' };

/** Hourly forecasts for several points in one request; returns the hour nearest each `at`. */
export async function forecastAt(points: { p: LatLng; at: number }[], signal?: AbortSignal, base = 'https://api.open-meteo.com'): Promise<(Weather | null)[]> {
  if (!points.length) return [];
  const qs = new URLSearchParams({
    latitude: points.map((x) => x.p[0].toFixed(3)).join(','),
    longitude: points.map((x) => x.p[1].toFixed(3)).join(','),
    hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,weather_code',
    timezone: 'GMT',
    timeformat: 'unixtime',
    forecast_days: '16',
  });
  const res = await fetch(`${base}/v1/forecast?${qs}`, { signal });
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : [json];
  return points.map((pt, i) => {
    const h = list[i]?.hourly;
    if (!h?.time?.length) return null;
    const target = pt.at / 1000;
    let best = 0;
    for (let k = 1; k < h.time.length; k++) if (Math.abs(h.time[k] - target) < Math.abs(h.time[best] - target)) best = k;
    if (Math.abs(h.time[best] - target) > 3 * 3600) return null; // beyond the forecast range
    return {
      tempC: h.temperature_2m[best],
      rainPct: h.precipitation_probability?.[best] ?? 0,
      rainMm: h.precipitation?.[best] ?? 0,
      windKmh: h.wind_speed_10m[best],
      gustKmh: h.wind_gusts_10m?.[best] ?? 0,
      code: h.weather_code[best],
    };
  });
}

/** Rider-focused advice for a forecast. */
export function weatherAdvice(w: Weather, vehicle: 'motorcycle' | 'car'): string | null {
  const bike = vehicle === 'motorcycle';
  if ([95, 96, 99, 82].includes(w.code)) return 'Thunderstorms — consider waiting it out';
  if (w.tempC <= 3 && bike) return 'Near freezing — watch for ice, layer up';
  if (w.rainPct >= 60 || w.rainMm >= 2) return bike ? 'Rain likely — pack rain gear, allow longer braking' : 'Rain likely — slower going';
  if (w.gustKmh >= 55 && bike) return `Strong gusts (${Math.round(w.gustKmh)} km/h) — careful on open stretches`;
  if (w.tempC >= 38) return bike ? 'Very hot — drink water at every stop, vent your gear' : 'Very hot — stay hydrated';
  if ([45, 48].includes(w.code)) return 'Fog — low visibility';
  return null;
}
