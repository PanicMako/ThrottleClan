import { describe, it, expect } from 'vitest';
import { NmeaParser, checksumOk } from '../src/lib/nmea';
import { toGpx, parseGpx } from '../src/lib/gpx';

describe('nmea', () => {
  it('parses RMC + GGA', () => {
    const p = new NmeaParser();
    const gga = '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47';
    const rmc = '$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A';
    expect(checksumOk(gga)).toBe(true);
    expect(checksumOk(rmc)).toBe(true);
    const fixes = p.feed(gga + '\r\n' + rmc + '\r\n');
    const f = fixes[fixes.length - 1];
    expect(f.lat).toBeCloseTo(48.1173, 4);
    expect(f.lng).toBeCloseTo(11.516667, 4);
    expect(f.speedKmh).toBeCloseTo(41.48, 1);
    expect(f.heading).toBeCloseTo(84.4, 1);
    expect(f.altitude).toBeCloseTo(545.4, 1);
    expect(f.satellites).toBe(8);
    expect(f.valid).toBe(true);
    expect(new Date(f.ts).toISOString()).toBe('1994-03-23T12:35:19.000Z');
  });
  it('rejects bad checksum and handles split chunks', () => {
    const p = new NmeaParser();
    expect(p.feed('$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*00\n')).toEqual([]);
    expect(p.feed('$GPRMC,123519,A,4807.038,N,011')).toEqual([]);
    expect(p.feed('31.000,W,022.4,084.4,230394,003.1,W*78\n')[0]?.lng).toBeLessThan(0);
  });
});

describe('gpx', () => {
  it('round trips route + track with escaping', () => {
    const xml = toGpx({ name: 'Pass <&> "Ride"', waypoints: [[46.5, 8.4], [46.6, 8.5]], track: [{ lat: 46.5, lng: 8.4, time: 1700000000000 }, { lat: 46.51, lng: 8.41 }] });
    const g = parseGpx(xml);
    expect(g.name).toBe('Pass <&> "Ride"');
    expect(g.waypoints).toEqual([[46.5, 8.4], [46.6, 8.5]]);
    expect(g.track.length).toBe(2);
    expect(g.track[0].time).toBe(1700000000000);
  });
  it('parses self-closing trkpt and wpt-only files', () => {
    const g = parseGpx(`<gpx><wpt lat='1' lon='2'/><wpt lat="3" lon="4"><name>x</name></wpt><trk><trkseg><trkpt lat="5" lon="6"/></trkseg></trk></gpx>`);
    expect(g.waypoints).toEqual([[1, 2], [3, 4]]);
    expect(g.track).toEqual([{ lat: 5, lng: 6, ele: undefined, time: undefined }]);
  });
});
