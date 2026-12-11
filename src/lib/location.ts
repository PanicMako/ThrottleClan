// Position sources: system location, NMEA GPS over Web Serial, a ride
// simulator that drives along a route, or a manually placed position.
import { isNative } from './native';
import { type LatLng, bearing, haversine, cumulative, pointAlong, curvature } from './geo';
import { NmeaParser } from './nmea';

export type LocationSource = 'system' | 'serial' | 'simulate' | 'manual';

export interface Fix {
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  accuracy: number | null;
  altitude: number | null;
  ts: number;
  source: LocationSource;
}

type Listener = (f: Fix) => void;
type StatusListener = (s: LocationStatus) => void;

export interface LocationStatus {
  source: LocationSource | null;
  state: 'idle' | 'searching' | 'active' | 'error';
  message?: string;
  satellites?: number | null;
}

export class LocationService {
  private listeners = new Set<Listener>();
  private statusListeners = new Set<StatusListener>();
  private stopCurrent: (() => void) | null = null;
  private lastFix: Fix | null = null;
  status: LocationStatus = { source: null, state: 'idle' };

  get fix() {
    return this.lastFix;
  }

  onFix(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  onStatus(fn: StatusListener) {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  private setStatus(s: LocationStatus) {
    this.status = s;
    this.statusListeners.forEach((f) => f(s));
  }

  /** Fill speed/heading from movement when the source doesn't provide them. */
  private emit(f: Fix) {
    const prev = this.lastFix;
    if (prev && prev.source === f.source) {
      const dt = (f.ts - prev.ts) / 1000;
      const d = haversine([prev.lat, prev.lng], [f.lat, f.lng]);
      if (f.speedKmh === null && dt > 0) f.speedKmh = (d / dt) * 3.6;
      if (f.heading === null && d > 3) f.heading = bearing([prev.lat, prev.lng], [f.lat, f.lng]);
      if (f.heading === null) f.heading = prev.heading;
    }
    this.lastFix = f;
    this.listeners.forEach((l) => l(f));
  }

  stop() {
    this.stopCurrent?.();
    this.stopCurrent = null;
    this.setStatus({ source: null, state: 'idle' });
  }

  startSystem() {
    this.stop();
    if (isNative) return void this.startNative();
    if (!('geolocation' in navigator)) {
      this.setStatus({ source: 'system', state: 'error', message: 'System location is not available on this computer.' });
      return;
    }
    this.setStatus({ source: 'system', state: 'searching' });
    const id = navigator.geolocation.watchPosition(
      (p) => {
        this.setStatus({ source: 'system', state: 'active' });
        this.emit({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          speedKmh: p.coords.speed !== null ? p.coords.speed * 3.6 : null,
          heading: p.coords.heading,
          accuracy: p.coords.accuracy,
          altitude: p.coords.altitude,
          ts: p.timestamp,
          source: 'system',
        });
      },
      (err) =>
        this.setStatus({
          source: 'system',
          state: 'error',
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Location permission denied. Allow Convoy in System Settings → Privacy → Location Services.'
              : 'Could not get a location fix. Try a USB GPS receiver or set your position on the map.',
        }),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
    this.stopCurrent = () => navigator.geolocation.clearWatch(id);
  }

  /** iOS/Android: native GPS that keeps running with the screen off (group sharing, ride recording). */
  private async startNative() {
    this.setStatus({ source: 'system', state: 'searching' });
    const { BackgroundGeolocation } = await import('./native');
    let id: string | null = null;
    let stopped = false;
    this.stopCurrent = () => {
      stopped = true;
      if (id) void BackgroundGeolocation.removeWatcher({ id });
    };
    try {
      id = await BackgroundGeolocation.addWatcher(
        { backgroundTitle: 'Convoy is riding', backgroundMessage: 'Sharing your position with your group and recording the ride.', requestPermissions: true, stale: false, distanceFilter: 3 },
        (loc, err) => {
          if (err) {
            this.setStatus({
              source: 'system',
              state: 'error',
              message: err.code === 'NOT_AUTHORIZED' ? 'Location permission denied — allow "Always" or "While using" in Settings.' : err.message,
            });
            if (err.code === 'NOT_AUTHORIZED' && confirm('Convoy needs your location. Open Settings?')) void BackgroundGeolocation.openSettings();
            return;
          }
          if (!loc) return;
          this.setStatus({ source: 'system', state: 'active' });
          this.emit({
            lat: loc.latitude,
            lng: loc.longitude,
            speedKmh: loc.speed !== null && loc.speed >= 0 ? loc.speed * 3.6 : null,
            heading: loc.bearing !== null && loc.bearing >= 0 ? loc.bearing : null,
            accuracy: loc.accuracy,
            altitude: loc.altitude,
            ts: loc.time ?? Date.now(),
            source: 'system',
          });
        },
      );
      if (stopped) void BackgroundGeolocation.removeWatcher({ id });
    } catch (e) {
      this.setStatus({ source: 'system', state: 'error', message: (e as Error).message });
    }
  }

  /** Connect a serial GPS receiver (u-blox, GlobalSat, phone-as-GPS over BT serial…). */
  async startSerial(baudRate = 9600) {
    this.stop();
    if (!('serial' in navigator)) {
      this.setStatus({ source: 'serial', state: 'error', message: 'Serial GPS needs the desktop app (Web Serial).' });
      return;
    }
    this.setStatus({ source: 'serial', state: 'searching', message: 'Choose your GPS receiver…' });
    let port: SerialPort;
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate });
    } catch (e) {
      this.setStatus({ source: 'serial', state: 'error', message: `GPS not connected: ${(e as Error).message}` });
      return;
    }
    let cancelled = false;
    const parser = new NmeaParser();
    const decoder = new TextDecoder();
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    this.stopCurrent = () => {
      cancelled = true;
      reader?.cancel().catch(() => {});
      port.close().catch(() => {});
    };
    this.setStatus({ source: 'serial', state: 'searching', message: 'Waiting for satellite fix…' });
    (async () => {
      while (!cancelled && port.readable) {
        reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            for (const fix of parser.feed(decoder.decode(value, { stream: true }))) {
              if (!fix.valid) {
                this.setStatus({ source: 'serial', state: 'searching', message: 'Waiting for satellite fix…', satellites: fix.satellites });
                continue;
              }
              if (this.status.state !== 'active') this.setStatus({ source: 'serial', state: 'active', satellites: fix.satellites });
              this.emit({
                lat: fix.lat,
                lng: fix.lng,
                speedKmh: fix.speedKmh,
                heading: fix.heading,
                accuracy: fix.hdop !== null ? fix.hdop * 5 : null,
                altitude: fix.altitude,
                ts: Date.now(),
                source: 'serial',
              });
            }
          }
        } catch (e) {
          if (!cancelled) this.setStatus({ source: 'serial', state: 'error', message: `GPS disconnected: ${(e as Error).message}` });
        } finally {
          reader.releaseLock();
        }
      }
    })();
  }

  setManual(p: LatLng) {
    if (this.status.source !== 'manual') {
      this.stop();
      this.setStatus({ source: 'manual', state: 'active' });
    }
    this.emit({ lat: p[0], lng: p[1], speedKmh: 0, heading: this.lastFix?.heading ?? null, accuracy: 5, altitude: null, ts: Date.now(), source: 'manual' });
  }

  /**
   * Ride simulator: follows a polyline at a speed that eases off in bends,
   * with a speed multiplier for faster testing. Useful for demoing navigation
   * and group rides without leaving your desk.
   */
  simulate(path: LatLng[], opts: { speedKmh?: number; multiplier?: number; startAlong?: number } = {}) {
    this.stop();
    if (path.length < 2) return;
    const cum = cumulative(path);
    const total = cum[cum.length - 1];
    const cruise = opts.speedKmh ?? 80;
    let along = opts.startAlong ?? 0;
    let speed = 30;
    let mult = opts.multiplier ?? 1;
    let last = performance.now();
    // Virtual clock so recorded durations/speeds stay realistic when sped up.
    let clock = Date.now();
    this.setStatus({ source: 'simulate', state: 'active' });
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(2, (now - last) / 1000) * mult;
      last = now;
      clock += dt * 1000;
      // Look ahead ~150 m: slow down for bends.
      const ahead = [pointAlong(path, cum, along).point, pointAlong(path, cum, along + 75).point, pointAlong(path, cum, along + 150).point];
      const bend = curvature(ahead).degPerKm;
      const targetSpeed = Math.max(25, cruise * Math.exp(-bend / 900));
      speed += Math.sign(targetSpeed - speed) * Math.min(Math.abs(targetSpeed - speed), 12 * dt);
      along = Math.min(total, along + (speed / 3.6) * dt);
      const { point, heading } = pointAlong(path, cum, along);
      this.emit({ lat: point[0], lng: point[1], speedKmh: speed, heading, accuracy: 4, altitude: null, ts: clock, source: 'simulate' });
      if (along >= total) {
        this.emit({ lat: point[0], lng: point[1], speedKmh: 0, heading, accuracy: 4, altitude: null, ts: clock + 1000, source: 'simulate' });
        clearInterval(timer);
        this.setStatus({ source: 'simulate', state: 'idle', message: 'Simulation finished' });
      }
    };
    const timer = setInterval(tick, 500);
    this.stopCurrent = () => clearInterval(timer);
    return { setMultiplier: (m: number) => (mult = m) };
  }
}

export const location = new LocationService();
