import { useApp, setState } from '../state/app';
import { deleteRide, exportRideGpx } from '../state/controller';
import { fmtDist, fmtDuration, fmtSpeed } from '../lib/geo';
import { Section, Empty, Stat, Badge } from '../components/ui';
import { twistLabel } from './PlanView';

export function RidesView() {
  const rides = useApp((s) => s.rides);
  const viewRide = useApp((s) => s.viewRide);
  const units = useApp((s) => s.settings.units);
  const total = rides.reduce((a, r) => ({ d: a.d + r.stats.distanceM, t: a.t + r.stats.movingS }), { d: 0, t: 0 });

  return (
    <div className="panel-scroll">
      <div className="panel-title">
        <h2>My rides</h2>
      </div>
      <div className="stats-row hero">
        <Stat label="Rides" value={rides.length} />
        <Stat label="Total distance" value={fmtDist(total.d, units)} />
        <Stat label="Saddle time" value={fmtDuration(total.t)} />
      </div>
      <Section>
        {rides.length === 0 && <Empty>Recorded rides show up here. Start recording from the Ride tab. It starts automatically when you navigate.</Empty>}
        {rides.map((r) => (
          <div key={r.id} className={`ride-card ${viewRide === r.id ? 'sel' : ''}`} onClick={() => setState({ viewRide: r.id })}>
            <div className="row between">
              <b>{r.name}</b>
              {r.groupCode && <Badge tone="accent">group {r.groupCode}</Badge>}
            </div>
            <small className="muted">
              {new Date(r.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
              {new Date(r.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </small>
            <div className="stats-row compact">
              <Stat label="Distance" value={fmtDist(r.stats.distanceM, units)} />
              <Stat label="Moving" value={fmtDuration(r.stats.movingS)} />
              <Stat label="Avg" value={fmtSpeed(r.stats.avgMovingKmh, units)} />
              <Stat label="Max" value={fmtSpeed(r.stats.maxSpeedKmh, units)} />
            </div>
            <div className="row between">
              <small>
                Twistiness {r.stats.curvatureScore} · {twistLabel(r.stats.curvatureScore)}
              </small>
              <span className="row gap">
                <button className="xs" onClick={(e) => (e.stopPropagation(), exportRideGpx(r))}>GPX</button>
                <button className="xs ghost" onClick={(e) => (e.stopPropagation(), confirm(`Delete “${r.name}”?`) && deleteRide(r.id))}>Delete</button>
              </span>
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}
