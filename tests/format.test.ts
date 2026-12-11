import { describe, expect, it } from 'vitest';
import { fmtDuration, fmtDurationShort } from '../src/lib/geo';

describe('duration formatting', () => {
  it('never shows 60 minutes', () => {
    expect(fmtDuration(3599)).toBe('1 h 00 min');
    expect(fmtDuration(2 * 3600 - 10)).toBe('2 h 00 min');
    expect(fmtDuration(45 * 60)).toBe('45 min');
  });
  it('has a compact form for tight tiles', () => {
    expect(fmtDurationShort(6 * 3600 + 50 * 60)).toBe('6h 50m');
    expect(fmtDurationShort(2 * 3600)).toBe('2h');
    expect(fmtDurationShort(45 * 60)).toBe('45m');
    expect(fmtDurationShort(3599)).toBe('1h');
  });
});
