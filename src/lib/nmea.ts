// NMEA 0183 parser for USB/Bluetooth-serial GPS receivers (GGA, RMC, VTG).

export interface NmeaFix {
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  altitude: number | null;
  satellites: number | null;
  hdop: number | null;
  /** UTC milliseconds if the sentence carried date+time, else receive time. */
  ts: number;
  valid: boolean;
}

export function checksumOk(sentence: string): boolean {
  const star = sentence.lastIndexOf('*');
  if (star < 0) return true; // checksum is optional
  const body = sentence.slice(sentence.indexOf('$') + 1, star);
  let cs = 0;
  for (let i = 0; i < body.length; i++) cs ^= body.charCodeAt(i);
  return cs === parseInt(sentence.slice(star + 1, star + 3), 16);
}

function coord(v: string, hemi: string): number {
  if (!v) return NaN;
  const dot = v.indexOf('.');
  const degLen = (dot < 0 ? v.length : dot) - 2;
  const deg = Number(v.slice(0, degLen));
  const min = Number(v.slice(degLen));
  const out = deg + min / 60;
  return hemi === 'S' || hemi === 'W' ? -out : out;
}

function utc(time: string, date?: string): number | null {
  if (!time || time.length < 6) return null;
  const hh = +time.slice(0, 2), mm = +time.slice(2, 4), ss = +time.slice(4);
  if (date && date.length === 6) {
    const d = +date.slice(0, 2), mo = +date.slice(2, 4), yy = +date.slice(4, 6), y = yy < 80 ? 2000 + yy : 1900 + yy;
    return Date.UTC(y, mo - 1, d, hh, mm, Math.floor(ss), Math.round((ss % 1) * 1000));
  }
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm, Math.floor(ss));
}

/**
 * Stateful parser: GGA gives altitude/satellites, RMC gives speed/course/date.
 * Emits a fix on every RMC (or GGA if the receiver sends no RMC).
 */
export class NmeaParser {
  private partial: Partial<NmeaFix> = {};
  private sawRmc = false;
  private buf = '';

  /** Feed raw text from the serial port; returns zero or more fixes. */
  feed(chunk: string): NmeaFix[] {
    this.buf += chunk;
    const out: NmeaFix[] = [];
    let nl: number;
    while ((nl = this.buf.search(/\r?\n/)) >= 0) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1).replace(/^\n/, '');
      const fix = this.line(line);
      if (fix) out.push(fix);
    }
    if (this.buf.length > 4096) this.buf = '';
    return out;
  }

  line(line: string): NmeaFix | null {
    if (!line.startsWith('$') || !checksumOk(line)) return null;
    const star = line.indexOf('*');
    const f = line.slice(1, star < 0 ? undefined : star).split(',');
    const type = f[0].slice(-3);
    if (type === 'GGA') {
      const q = Number(f[6]);
      this.partial.lat = coord(f[2], f[3]);
      this.partial.lng = coord(f[4], f[5]);
      this.partial.altitude = f[9] ? Number(f[9]) : null;
      this.partial.satellites = f[7] ? Number(f[7]) : null;
      this.partial.hdop = f[8] ? Number(f[8]) : null;
      this.partial.valid = q > 0;
      if (!this.sawRmc) return this.emit(utc(f[1]));
    } else if (type === 'RMC') {
      this.sawRmc = true;
      this.partial.valid = f[2] === 'A';
      this.partial.lat = coord(f[3], f[4]);
      this.partial.lng = coord(f[5], f[6]);
      this.partial.speedKmh = f[7] ? Number(f[7]) * 1.852 : null;
      this.partial.heading = f[8] ? Number(f[8]) : null;
      return this.emit(utc(f[1], f[9]));
    } else if (type === 'VTG') {
      if (f[7]) this.partial.speedKmh = Number(f[7]);
      if (f[1]) this.partial.heading = Number(f[1]);
    }
    return null;
  }

  private emit(ts: number | null): NmeaFix | null {
    const p = this.partial;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
    return {
      lat: p.lat!,
      lng: p.lng!,
      speedKmh: p.speedKmh ?? null,
      heading: p.heading ?? null,
      altitude: p.altitude ?? null,
      satellites: p.satellites ?? null,
      hdop: p.hdop ?? null,
      ts: ts ?? Date.now(),
      valid: !!p.valid,
    };
  }
}
