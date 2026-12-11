import { useEffect, useState } from 'react';
import { useApp, updateSettings } from '../state/app';
import { startRecording, stopRecording, pauseRecording, stopNavigation, simulateRoute, setSimMultiplier, recorder, sendSos, reportHazard } from '../state/controller';
import { location } from '../lib/location';
import { fmtDist, fmtDuration, fmtSpeed } from '../lib/geo';
import { maneuverIcon } from '../lib/navigation';
import { Section, Stat, Badge, Segmented } from '../components/ui';
import { useGroup } from '../state/hooks';
import { group } from '../lib/groupClient';

export function RideView() {
  const fix = useApp((s) => s.fix);
  const loc = useApp((s) => s.locStatus);
  const nav = useApp((s) => s.nav);
  const rec = useApp((s) => s.recording);
  const plan = useApp((s) => s.plan);
  const settings = useApp((s) => s.settings);
  const g = useGroup();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const stats = recorder.stats();
  const simRoute = nav?.route ?? plan.route;

  return (
    <div className="panel-scroll">
      <div className="panel-title">
        <h2>Ride</h2>
        {loc.state === 'active' && <Badge tone="ok">● {loc.source === 'serial' ? 'GPS' : loc.source === 'simulate' ? 'Simulated' : loc.source === 'manual' ? 'Manual' : 'Location'}</Badge>}
        {loc.state === 'searching' && <Badge tone="warn">Searching…</Badge>}
        {loc.state === 'error' && <Badge tone="bad">No fix</Badge>}
      </div>

      <div className="speedo">
        <div className="speedo-value">{fix?.speedKmh !== null && fix?.speedKmh !== undefined ? Math.round(settings.units === 'imperial' ? fix.speedKmh / 1.609 : fix.speedKmh) : '–'}</div>
        <div className="speedo-unit">{settings.units === 'imperial' ? 'mph' : 'km/h'}</div>
      </div>

      {nav && (
        <Section title="Navigation" right={<button className="xs danger" onClick={stopNavigation}>End</button>}>
          {nav.state ? (
            <div className="stats-row">
              <Stat label="Remaining" value={fmtDist(nav.state.remainingM, settings.units)} />
              <Stat label="Time left" value={fmtDuration(nav.state.remainingS)} />
              <Stat label="ETA" value={new Date(Date.now() + nav.state.remainingS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} />
            </div>
          ) : (
            <small>Waiting for your position…</small>
          )}
          {nav.state && (
            <div className="progress thin">
              <div style={{ width: `${nav.state.progress * 100}%` }} />
            </div>
          )}
          <details className="steps">
            <summary>Turn list ({nav.route.steps.length})</summary>
            <ol>
              {nav.route.steps.map((s, i) => (
                <li key={i} className={nav.state && s.alongM < nav.state.alongM ? 'done' : ''}>
                  <span className="step-icon">{maneuverIcon(s.maneuver.type, s.maneuver.modifier)}</span>
                  <span className="grow">{s.instruction}</span>
                  <small>{fmtDist(s.distanceM, settings.units)}</small>
                </li>
              ))}
            </ol>
          </details>
        </Section>
      )}

      {(settings.devTools || loc.source === 'simulate' || loc.source === 'serial') && <Section title="Position source">
        <div className="grid2">
          <button className={loc.source === 'system' ? 'on' : ''} onClick={() => location.startSystem()}>📍 System location</button>
          <button className={loc.source === 'serial' ? 'on' : ''} onClick={() => location.startSerial()}>🛰 USB / serial GPS</button>
          {(settings.devTools || loc.source === 'simulate') && <button className={loc.source === 'simulate' ? 'on' : ''} disabled={!simRoute} onClick={() => simRoute && simulateRoute(simRoute)} title={simRoute ? '' : 'Plan a route first'}>
            🏍 Simulate route
          </button>}
          <button className={loc.source === 'manual' ? 'on' : ''} onClick={() => location.stop()}>✋ Stop</button>
        </div>
        {loc.message && <small className={loc.state === 'error' ? 'error-text' : 'muted'}>{loc.message}</small>}
        {loc.source === 'manual' && <small className="muted">Right-click the map → “Set my position here”.</small>}
        {loc.source === 'simulate' && (
          <div className="slider-row">
            <span>Sim speed</span>
            <Segmented
              small
              value={settings.simMultiplier}
              onChange={(m) => {
                updateSettings({ simMultiplier: m });
                setSimMultiplier(m);
              }}
              options={[1, 2, 4, 8, 16].map((m) => ({ value: m, label: `${m}×` }))}
            />
          </div>
        )}
        {fix && (
          <small className="muted mono">
            {fix.lat.toFixed(5)}, {fix.lng.toFixed(5)}
            {fix.accuracy !== null ? ` ±${Math.round(fix.accuracy)} m` : ''}
            {loc.satellites ? ` · ${loc.satellites} sats` : ''}
          </small>
        )}
      </Section>}

      <Section
        title="Ride recording"
        right={rec.active ? <Badge tone={rec.paused ? 'warn' : 'bad'}>{rec.paused ? 'Paused' : '● REC'}</Badge> : undefined}
      >
        {rec.active && (
          <div className="stats-row">
            <Stat label="Distance" value={fmtDist(stats.distanceM, settings.units)} />
            <Stat label="Time" value={fmtDuration(stats.durationS)} />
            <Stat label="Avg moving" value={fmtSpeed(stats.avgMovingKmh, settings.units)} />
            <Stat label="Max" value={fmtSpeed(stats.maxSpeedKmh, settings.units)} />
          </div>
        )}
        <div className="row gap">
          {!rec.active ? (
            <button className="primary grow" onClick={startRecording}>● Start recording</button>
          ) : (
            <>
              <button className="grow" onClick={() => pauseRecording(!rec.paused)}>{rec.paused ? 'Resume' : 'Pause'}</button>
              <button className="danger grow" onClick={() => stopRecording()}>Stop & save</button>
            </>
          )}
        </div>
      </Section>

      {g.room && (
        <Section title={`Group · ${g.room.name}`}>
          <div className="grid2">
            <button onClick={() => group.chat('Regroup at next safe stop', 'regroup')}>⟲ Regroup</button>
            <button onClick={() => reportHazard('gravel')}>⚠️ Gravel here</button>
            <button onClick={() => reportHazard('police')}>🚓 Police here</button>
            <button onClick={() => reportHazard('fuel')}>⛽ Fuel stop</button>
          </div>
          <button
            className="danger full"
            onClick={() => {
              if (confirm('Send an SOS with your position to everyone in the ride?')) void sendSos();
            }}
          >
            🚨 SOS to group
          </button>
        </Section>
      )}
    </div>
  );
}

/** Turn-by-turn banner drawn over the map while navigating. */
export function NavOverlay() {
  const nav = useApp((s) => s.nav);
  const units = useApp((s) => s.settings.units);
  if (!nav) return null;
  const st = nav.state;
  if (nav.rerouting) return <div className="nav-banner rerouting">↻ Recalculating…</div>;
  if (!st?.next) return <div className="nav-banner muted">Finding your location… Allow location access if asked.</div>;
  if (st.arrived) return <div className="nav-banner arrived">⚑ You have arrived</div>;
  return (
    <div className={`nav-banner ${st.offRoute ? 'off' : ''}`}>
      <div className="nav-icon">{maneuverIcon(st.next.maneuver.type, st.next.maneuver.modifier)}</div>
      <div className="nav-main">
        <div className="nav-dist">{fmtDist(st.distToNextM, units)}</div>
        <div className="nav-instr">{st.next.instruction}</div>
        {st.following && st.following.alongM - st.next.alongM < 400 && st.following.maneuver.type !== 'arrive' && (
          <div className="nav-then">
            then {maneuverIcon(st.following.maneuver.type, st.following.maneuver.modifier)} {st.following.instruction}
          </div>
        )}
      </div>
      <div className="nav-side">
        <div>{fmtDist(st.remainingM, units)}</div>
        <small>{new Date(Date.now() + st.remainingS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
      </div>
      {st.offRoute && <div className="nav-warn">Off route · {Math.round(st.offRouteM)} m</div>}
    </div>
  );
}
