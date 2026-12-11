// "Ride from here": pick how far you feel like going and get a few real rides
// from where you are, ready to go. Close enough beats exact: a 50 km ride
// might be 46 or 57 if that's the better road.
import { useEffect, useState } from 'react';
import { useApp, updatePlan, setState } from '../state/app';
import { suggestRides, openRideIdea, type RideIdea } from '../state/controller';
import { location } from '../lib/location';
import { fmtDist, fmtDurationShort, type LatLng } from '../lib/geo';

const DISTANCES = [25, 50, 100, 150];

/** The ride's outline, scaled into a small box. */
function Shape({ pts, start }: { pts: LatLng[]; start: LatLng }) {
  const step = Math.max(1, Math.floor(pts.length / 120));
  const s = pts.filter((_, i) => i % step === 0);
  const k = Math.cos((start[0] * Math.PI) / 180);
  const xs = s.map((p) => p[1] * k);
  const ys = s.map((p) => -p[0]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = 132;
  const h = 72;
  const sc = Math.min((w - 12) / Math.max(1e-6, x1 - x0), (h - 12) / Math.max(1e-6, y1 - y0));
  const ox = (w - (x1 - x0) * sc) / 2;
  const oy = (h - (y1 - y0) * sc) / 2;
  const P = (x: number, y: number) => `${(ox + (x - x0) * sc).toFixed(1)},${(oy + (y - y0) * sc).toFixed(1)}`;
  const d = 'M' + xs.map((x, i) => P(x, ys[i])).join('L');
  const [sx, sy] = P(start[1] * k, -start[0]).split(',');
  return (
    <svg className="idea-shape" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={d} />
      <circle cx={sx} cy={sy} r="4.5" />
    </svg>
  );
}

export function RideIdeas() {
  const units = useApp((x) => x.settings.units);
  const here = useApp((x) => (x.fix ? `${x.fix.lat.toFixed(2)},${x.fix.lng.toFixed(2)}` : null));
  const locState = useApp((x) => x.locStatus.state);
  const [km, setKm] = useState(50);
  const [ideas, setIdeas] = useState<RideIdea[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!here) return;
    let live = true;
    setIdeas(null);
    setErr(null);
    suggestRides(km)
      ?.then((x) => live && setIdeas(x))
      .catch((e) => live && setErr((e as Error).message));
    return () => {
      live = false;
    };
  }, [km, here]);

  return (
    <section className="ideas">
      <div className="ideas-head">
        <h3 className="h-sec">Ride from here</h3>
        <div className="km-chips" role="radiogroup" aria-label="How far">
          {DISTANCES.map((d) => (
            <button key={d} role="radio" aria-checked={d === km} className={d === km ? 'on' : ''} onClick={() => setKm(d)}>
              {d} km
            </button>
          ))}
        </div>
      </div>

      {!here ? (
        <button className="idea-empty" onClick={() => location.startSystem()}>
          <span aria-hidden>📍</span>
          <span>
            <b>{locState === 'idle' || !locState ? 'Turn on location' : 'Finding you…'}</b>
            <small>We'll suggest twisty rides that start where you are.</small>
          </span>
        </button>
      ) : err ? (
        <div className="idea-empty">
          <span aria-hidden>😕</span>
          <span>
            <b>Couldn't find rides right now</b>
            <small>{err}</small>
          </span>
        </div>
      ) : (
        <div className="idea-row">
          {(ideas ?? [null, null, null]).map((it, i) =>
            it ? (
              <button key={i} className="idea" onClick={() => openRideIdea(it, km)}>
                <Shape pts={it.route.geometry} start={it.start} />
                <span className="idea-tag">{it.outBack ? 'There & back' : 'Loop'}</span>
                <b>{it.name}</b>
                <small>
                  {fmtDist(it.route.distanceM, units)} · {fmtDurationShort(it.route.durationS * 1.1)} · {it.route.curvature.score >= 55 ? 'very twisty' : it.route.curvature.score >= 30 ? 'twisty' : 'easy roads'}
                </small>
              </button>
            ) : (
              <div key={i} className="idea skel" aria-hidden>
                <i />
                <b />
                <small />
              </div>
            ),
          )}
        </div>
      )}
      {ideas && ideas.length === 0 && <p className="muted small">No good rides that far from here. Try another distance.</p>}
      <button className="link ideas-more" onClick={() => (updatePlan({ mode: 'loop', loopKm: km }), setState({ tab: 'plan' }))}>Make my own round trip →</button>
    </section>
  );
}
