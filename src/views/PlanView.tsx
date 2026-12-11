import { SlideButton } from '../components/SlideButton';

import { useState } from 'react';
import { useApp, setState, toast } from '../state/app';
import {
  clearPlan,
  saveCurrentRoute,
  loadSavedRoute,
  exportRouteGpx,
  importGpx,
  startNavigation,
  shareRouteWithGroup,
} from '../state/controller';
import { useGroup } from '../state/hooks';
import { fmtDist, fmtDuration, fmtDurationShort } from '../lib/geo';
import { TripItinerary } from './TripItinerary';
import { Planner } from '../components/Planner';
import { Section, Empty } from '../components/ui';

export function twistLabel(score: number) {
  if (score < 20) return 'Mostly straight';
  if (score < 40) return 'Some bends';
  if (score < 60) return 'Twisty';
  if (score < 78) return 'Very twisty';
  return 'Mountain pass heaven';
}

export function PlanView() {
  const plan = useApp((s) => s.plan);
  const settings = useApp((s) => s.settings);
  const saved = useApp((s) => s.savedRoutes);
  const g = useGroup();
  const [name, setName] = useState('');

  const me = g.room?.members.find((m) => m.id === g.you);
  const r = plan.route;

  return (
    <div className="panel-scroll">
      <div className="panel-title">
        <h2>Plan a ride</h2>
        <span className="row gap">
          {(plan.waypoints.length > 0 || r) && <button className="link" onClick={clearPlan}>Clear</button>}
          <button className="link" onClick={importGpx} title="Import a GPX route or track">Import GPX</button>
        </span>
      </div>

      <Planner>
      {plan.error && <div className="error-box">{plan.error}</div>}
      {r && !plan.planning && (
        <div className="route-card2">
          <div className="rc-photo emo">
            <span className="rc-emo" aria-hidden>{r.curvature.score >= 55 ? '🌀' : r.curvature.score >= 30 ? '〰️' : '🛣️'}</span>
            <span className="rc-tag">{twistLabel(r.curvature.score)}</span>
            <div className="rc-cap">
              <small>{plan.mode === 'loop' ? 'Round trip' : 'A → B'}</small>
              <b>{name || plan.name || (plan.mode === 'loop' ? `${plan.waypoints[0]?.label ?? 'Your'} loop` : `${plan.waypoints[0]?.label ?? ''} → ${plan.waypoints[plan.waypoints.length - 1]?.label ?? ''}`)}</b>
            </div>
          </div>
          <div className="facts">
            <span><i>📏</i><b>{fmtDist(r.distanceM, settings.units)}</b>distance</span>
            <span><i>⏱️</i><b>{fmtDurationShort(r.durationS)}</b>riding</span>
            <span><i>🌀</i><b>{r.curvature.bends}</b>bends</span>
          </div>
          {plan.traffic && (
            <div className={`traffic-row ${plan.traffic.error ? 'err' : plan.traffic.delayS > 600 ? 'bad' : plan.traffic.delayS > 120 ? 'warn' : 'ok'}`}>
              {plan.traffic.error ? (
                <span>🚦 {plan.traffic.error}</span>
              ) : (
                <>
                  <span>🚦 {plan.traffic.delayS < 60 ? 'Traffic is clear' : `+${fmtDuration(plan.traffic.delayS)} in traffic`}</span>
                  <small>{plan.traffic.jams.length ? `${plan.traffic.jams.length} slowdown${plan.traffic.jams.length > 1 ? 's' : ''} · ` : ''}live · TomTom</small>
                </>
              )}
            </div>
          )}
          <div className="twist">
            <div className="twist-bar">
              <div style={{ width: `${r.curvature.score}%` }} />
            </div>
            <span>
              Twistiness <b>{r.curvature.score}</b>/100
            </span>
          </div>
          <div className="row gap wrap">
            <input className="grow" placeholder="Route name" value={name || plan.name} onChange={(e) => setName(e.target.value)} />
            <button onClick={() => saveCurrentRoute(name || plan.name)}>Save</button>
            <button onClick={() => exportRouteGpx(r, name || plan.name || 'route')} title="Route, track and planned stops">GPX</button>
          </div>
          {g.room && (
            <button
              className="full"
              disabled={me?.role !== 'leader'}
              title={me?.role !== 'leader' ? 'Only the ride leader can share the route' : ''}
              onClick={() => {
                shareRouteWithGroup(r, name || plan.name || 'Group route');
                toast('Route shared with the group', 'success');
              }}
            >
              Share with “{g.room.name}”
            </button>
          )}
        </div>
      )}
      </Planner>

      {r && !plan.planning && plan.mode === 'ab' && <TripItinerary />}

      <Section title={`Saved routes (${saved.length})`}>
        {saved.length === 0 && <Empty>Routes you save appear here.</Empty>}
        {saved.map((s) => (
          <div key={s.id} className="list-item">
            <div className="grow clickable" onClick={() => loadSavedRoute(s)}>
              <b>{s.name}</b>
              <small>
                {fmtDist(s.route.distanceM, settings.units)} · {fmtDuration(s.route.durationS)} · twist {s.route.curvature.score}
                {s.route.roundTrip ? ' · loop' : ''}
              </small>
            </div>
            <button className="icon" title="Delete" onClick={() => setState((st) => ({ savedRoutes: st.savedRoutes.filter((x) => x.id !== s.id) }))}>
              ✕
            </button>
          </div>
        ))}
      </Section>
      {r && !plan.planning && (
        <div className="go-bar" role="region" aria-label="Start this route">
          <div className="go-sum">
            <b>{fmtDurationShort(r.durationS)}</b>
            <small>{fmtDist(r.distanceM, settings.units)} · {twistLabel(r.curvature.score)}</small>
          </div>
          <SlideButton label="Slide to ride" onDone={() => startNavigation(r)} />
        </div>
      )}
    </div>
  );
}
