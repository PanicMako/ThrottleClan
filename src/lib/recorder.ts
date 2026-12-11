// Ride recorder: filters GPS noise and keeps running statistics.
import { type LatLng, haversine, curvature } from './geo';
import type { Fix } from './location';

/** Compact point: [lat, lng, epochMs, speedKmh] */
export type RidePoint = [number, number, number, number];

export interface RideStats {
  distanceM: number;
  durationS: number;
  movingS: number;
  maxSpeedKmh: number;
  avgMovingKmh: number;
  curvatureScore: number;
}

export interface Ride {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  points: RidePoint[];
  stats: RideStats;
  groupCode?: string;
  /** Photo ids (src/lib/photos.ts). */
  photos?: string[];
  visibility?: 'private' | 'public';
  note?: string;
  /** Logged by hand (a past trip with no GPS track). */
  manual?: boolean;
  from?: string;
  to?: string;
}

const MIN_STEP_M = 5;
const MAX_JUMP_KMH = 400; // discard teleports from bad fixes
const MOVING_KMH = 4;

export class RideRecorder {
  points: RidePoint[] = [];
  startedAt = 0;
  private distance = 0;
  private moving = 0;
  private maxSpeed = 0;
  private pausedAt: number | null = null;
  private pausedTotal = 0;

  get recording() {
    return this.startedAt > 0;
  }
  get paused() {
    return this.pausedAt !== null;
  }

  start() {
    this.points = [];
    this.distance = this.moving = this.maxSpeed = this.pausedTotal = 0;
    this.pausedAt = null;
    this.startedAt = Date.now();
  }

  pause() {
    if (this.recording && this.pausedAt === null) this.pausedAt = Date.now();
  }
  resume() {
    if (this.pausedAt !== null) {
      this.pausedTotal += Date.now() - this.pausedAt;
      this.pausedAt = null;
    }
  }

  /** Returns true if the point was accepted. */
  add(f: Fix): boolean {
    if (!this.recording || this.paused) return false;
    if (f.accuracy !== null && f.accuracy > 60) return false;
    const p: RidePoint = [f.lat, f.lng, f.ts, f.speedKmh ?? 0];
    const prev = this.points[this.points.length - 1];
    if (prev) {
      const d = haversine([prev[0], prev[1]], [p[0], p[1]]);
      const dt = (p[2] - prev[2]) / 1000;
      if (d < MIN_STEP_M) return false;
      if (dt > 0 && (d / dt) * 3.6 > MAX_JUMP_KMH) return false;
      this.distance += d;
      const spd = f.speedKmh ?? (dt > 0 ? (d / dt) * 3.6 : 0);
      if (spd > MOVING_KMH && dt < 60) this.moving += dt;
    }
    if ((f.speedKmh ?? 0) > this.maxSpeed && (f.speedKmh ?? 0) < MAX_JUMP_KMH) this.maxSpeed = f.speedKmh ?? 0;
    this.points.push(p);
    return true;
  }

  stats(): RideStats {
    const end = this.pausedAt ?? Date.now();
    return {
      distanceM: this.distance,
      // Use whichever is longer: wall clock, or the span of fix timestamps (simulator runs on a virtual clock).
      durationS: this.recording
        ? Math.max((end - this.startedAt - this.pausedTotal) / 1000, this.points.length > 1 ? (this.points[this.points.length - 1][2] - this.points[0][2]) / 1000 : 0)
        : 0,
      movingS: this.moving,
      maxSpeedKmh: this.maxSpeed,
      avgMovingKmh: this.moving > 0 ? (this.distance / this.moving) * 3.6 : 0,
      curvatureScore: this.points.length > 3 ? curvature(this.points.map((p) => [p[0], p[1]] as LatLng)).score : 0,
    };
  }

  stop(name: string, groupCode?: string): Ride | null {
    if (!this.recording) return null;
    const stats = this.stats();
    const ride: Ride = {
      id: `ride-${this.startedAt.toString(36)}`,
      name,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      points: this.points,
      stats,
      groupCode,
    };
    this.startedAt = 0;
    this.pausedAt = null;
    return ride.points.length >= 2 ? ride : null;
  }
}
