import { describe, it, expect } from 'vitest';
import { sunTimes } from '../src/lib/sun';
import { weatherAdvice } from '../src/lib/weather';

describe('sun times', () => {
  it('Mumbai sunset in December is ~18:00 IST (12:30 UTC)', () => {
    const s = sunTimes([19.076, 72.8777], Date.UTC(2026, 11, 20, 6))!;
    const setUtc = new Date(s.sunset);
    const mins = setUtc.getUTCHours() * 60 + setUtc.getUTCMinutes();
    expect(mins).toBeGreaterThan(12 * 60 + 20);
    expect(mins).toBeLessThan(12 * 60 + 45);
    const rise = new Date(s.sunrise);
    expect(rise.getUTCHours() * 60 + rise.getUTCMinutes()).toBeGreaterThan(60 + 25); // ~07:06 IST = 01:36 UTC
  });
});

describe('weather advice', () => {
  it('flags rain and heat for riders', () => {
    expect(weatherAdvice({ tempC: 25, rainPct: 80, rainMm: 3, windKmh: 10, gustKmh: 20, code: 63 }, 'motorcycle')).toMatch(/rain gear/);
    expect(weatherAdvice({ tempC: 41, rainPct: 0, rainMm: 0, windKmh: 10, gustKmh: 20, code: 0 }, 'motorcycle')).toMatch(/hot/);
    expect(weatherAdvice({ tempC: 22, rainPct: 5, rainMm: 0, windKmh: 10, gustKmh: 20, code: 1 }, 'car')).toBeNull();
  });
});
