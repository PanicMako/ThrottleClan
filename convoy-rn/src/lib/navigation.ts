// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Turn-by-turn navigation engine: tracks progress along a route, picks the
// next maneuver, decides when to speak, and detects going off-route.
import { type LatLng, cumulative, projectOnPolyline } from './geo';
import type { Route, RouteStep } from './routing';

export interface NavState {
  alongM: number;
  remainingM: number;
  remainingS: number;
  offRouteM: number;
  offRoute: boolean;
  next: RouteStep | null;
  following: RouteStep | null;
  distToNextM: number;
  arrived: boolean;
  snapped: LatLng;
  progress: number;
}

export interface Announcement {
  text: string;
  key: string;
}

/** Distances (m) at which we announce an upcoming maneuver; scaled with speed. */
const announceAt = (speedKmh: number) => {
  const fast = speedKmh > 90;
  return fast ? [2000, 800, 250] : [1000, 400, 80];
};

export class Navigator {
  private cum: number[];
  private hint = 0;
  private offCount = 0;
  private spoken = new Set<string>();
  private lastAlong = 0;

  constructor(readonly route: Route) {
    this.cum = cumulative(route.geometry);
  }

  get total() {
    return this.cum[this.cum.length - 1] || this.route.distanceM;
  }

  update(pos: LatLng, speedKmh: number | null, accuracy: number | null): { state: NavState; say: Announcement[] } {
    const proj = projectOnPolyline(pos, this.route.geometry, this.cum, this.hint);
    this.hint = proj.index;
    // Don't jump backwards on loops / when the projection grabs the return leg.
    let along = proj.along;
    if (along < this.lastAlong - 150 && proj.distance < 40) along = this.lastAlong;
    this.lastAlong = Math.max(this.lastAlong, along);

    const tolerance = Math.max(45, (accuracy ?? 10) * 1.5);
    this.offCount = proj.distance > tolerance ? this.offCount + 1 : 0;
    const offRoute = this.offCount >= 3;

    const steps = this.route.steps;
    let idx = steps.findIndex((s) => s.alongM > along + 5);
    if (idx < 0) idx = steps.length - 1;
    const next = steps[idx] ?? null;
    const following = steps[idx + 1] ?? null;
    const distToNext = next ? Math.max(0, next.alongM - along) : 0;
    const remaining = Math.max(0, this.total - along);
    const arrived = remaining < 30 || (next?.maneuver.type === 'arrive' && distToNext < 25);
    const avgSpeed = this.route.distanceM / Math.max(1, this.route.durationS);

    const say: Announcement[] = [];
    if (next && !offRoute) {
      const marks = announceAt(speedKmh ?? 50);
      for (const m of marks) {
        const key = `${idx}@${m}`;
        if (distToNext <= m && !this.spoken.has(key)) {
          // Mark this and all larger thresholds as spoken so we never stack announcements.
          marks.filter((x) => x >= m).forEach((x) => this.spoken.add(`${idx}@${x}`));
          const isLast = m === marks[marks.length - 1];
          let text = isLast ? next.instruction : `In ${speakDistance(distToNext)}, ${lowerFirst(next.instruction)}`;
          if (isLast && following && following.alongM - next.alongM < 150 && following.maneuver.type !== 'arrive')
            text += `, then ${lowerFirst(following.instruction)}`;
          say.push({ text, key });
          break;
        }
      }
    }
    if (arrived && !this.spoken.has('arrive')) {
      this.spoken.add('arrive');
      say.push({ text: 'You have arrived at your destination', key: 'arrive' });
    }

    return {
      state: {
        alongM: along,
        remainingM: remaining,
        remainingS: remaining / Math.max(1, avgSpeed),
        offRouteM: proj.distance,
        offRoute,
        next,
        following,
        distToNextM: distToNext,
        arrived,
        snapped: proj.point,
        progress: this.total ? along / this.total : 0,
      },
      say,
    };
  }
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function speakDistance(m: number): string {
  if (m >= 950) {
    const km = Math.round(m / 100) / 10;
    return km === 1 ? '1 kilometre' : `${km % 1 === 0 ? km.toFixed(0) : km} kilometres`;
  }
  return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
}

/** Arrow glyph for a maneuver (used in the guidance banner). */
export function maneuverIcon(type: string, modifier?: string): string {
  if (type === 'arrive') return '⚑';
  if (type === 'depart') return '↑';
  if (type.includes('roundabout') || type.includes('rotary')) return '↻';
  switch (modifier) {
    case 'left':
      return '←';
    case 'right':
      return '→';
    case 'sharp left':
      return '↰';
    case 'sharp right':
      return '↱';
    case 'slight left':
      return '↖';
    case 'slight right':
      return '↗';
    case 'uturn':
      return '↶';
    default:
      return '↑';
  }
}
