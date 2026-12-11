// Dash mode: a glanceable, glove-friendly full-screen ride display for a
// handlebar screen (Raspberry Pi / Android head unit / tablet / phone mount).
// Big speed, next turn, next stop, group riders, crew voice and music — with
// large touch targets for push-to-talk, regroup, hazard and SOS.
import { useEffect, useState } from 'react';
import { useApp, setState } from '../state/app';
import { voice, sendSos, reportHazard, startNavigation } from '../state/controller';
import { useGroup, useVoice, useMusic } from '../state/hooks';
import { group } from '../lib/groupClient';
import { music } from '../lib/music';
import { haversine, fmtDist, fmtDuration } from '../lib/geo';
import { STOP_META } from '../lib/trip';
import { wmo } from '../lib/weather';
import { NavOverlay } from './RideView';
import { location } from '../lib/location';
import { isNative, keepAwake } from '../lib/native';

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (isNative) {
      void keepAwake(true);
      return () => void keepAwake(false);
    }
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    void get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}

export function DashView() {
  const fix = useApp((s) => s.fix);
  const nav = useApp((s) => s.nav);
  const plan = useApp((s) => s.plan);
  const settings = useApp((s) => s.settings);
  const follow = useApp((s) => s.follow);
  const g = useGroup();
  const v = useVoice();
  const m = useMusic();
  const [now, setNow] = useState(Date.now());
  useWakeLock(settings.dashKeepAwake);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const speed = fix?.speedKmh ?? null;
  const imperial = settings.units === 'imperial';
  const shownSpeed = speed === null ? '–' : Math.round(imperial ? speed / 1.609 : speed);
  const st = nav?.state;

  // Next planned trip stop ahead of us.
  const trip = plan.trip && nav && nav.route === plan.route ? plan.trip : null;
  const along = st?.alongM ?? 0;
  const nextStop = trip?.stops.find((s) => s.kind !== 'start' && s.alongM > along + 50);

  const me = [fix?.lat ?? 0, fix?.lng ?? 0] as [number, number];
  const riders = (g.room?.members ?? []).filter((x) => x.id !== g.you);
  const track = m.queue[m.index];

  return (
    <div className="dash">
      <div className="dash-top">
        <NavOverlay />
      </div>

      <div className="dash-left">
        <div className={`dash-speed ${speed === null ? 'nofix' : ''}`}>
          <b>{shownSpeed}</b>
          <span>{imperial ? 'mph' : 'km/h'}</span>
        </div>
        <div className="dash-clock">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
        {st && (
          <div className="dash-card">
            <small>Arrive</small>
            <b>{new Date(now + st.remainingS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
            <small>{fmtDist(st.remainingM, settings.units)} · {fmtDuration(st.remainingS)}</small>
          </div>
        )}
        {nextStop && (
          <div className="dash-card stop">
            <small>Next stop · {STOP_META[nextStop.kind].label}</small>
            <b>
              {STOP_META[nextStop.kind].icon} {nextStop.poi?.name ?? STOP_META[nextStop.kind].label}
            </b>
            <small>
              in {fmtDist(nextStop.alongM - along, settings.units)}
              {nextStop.weather ? ` · ${wmo(nextStop.weather.code).icon} ${Math.round(nextStop.weather.tempC)}°` : ''}
            </small>
          </div>
        )}
        {!fix && (
          <button className="dash-btn wide" onClick={() => location.startSystem()}>📍 Use GPS</button>
        )}
        {!nav && plan.route && (
          <button className="dash-btn wide primary" onClick={() => startNavigation(plan.route!)}>▶ Start route</button>
        )}
      </div>

      <div className="dash-right">
        {g.room ? (
          <div className="dash-card riders">
            <small>{g.room.name} · {riders.filter((r) => r.online).length + 1} riding</small>
            {riders.slice(0, 6).map((r) => (
              <div key={r.id} className={`dash-rider ${r.talking ? 'talking' : ''} ${r.online ? '' : 'off'}`}>
                <i style={{ background: r.color }}>{r.name[0]?.toUpperCase()}</i>
                <span>{r.name}</span>
                <small>{r.position && fix ? fmtDist(haversine(me, [r.position.lat, r.position.lng]), settings.units) : r.online ? '' : 'offline'}</small>
              </div>
            ))}
            {!riders.length && <small className="muted">Waiting for riders…</small>}
          </div>
        ) : (
          <div className="dash-card">
            <small>Group</small>
            <b>Solo ride</b>
            <small>Join a group from the Group tab</small>
          </div>
        )}
        <div className="dash-card">
          <small>Crew voice</small>
          <b>{v.active ? (v.talking ? '🎙 On air' : 'Listening') : 'Off'}</b>
          <small>{v.active ? (settings.talkMode === 'ptt' ? 'Push to talk' : 'Hands-free') : 'Turn on in the Crew tab'}</small>
        </div>
        <div className="dash-card music">
          <small>{track ? (track.kind === 'radio' ? 'Radio' : 'Music') : 'Music'}</small>
          <b>{track?.title ?? 'Nothing playing'}</b>
          <div className="dash-music-ctrl">
            <button onClick={() => music.prev()}>⏮</button>
            <button className="play" onClick={() => music.toggle()}>{m.playing ? '⏸' : '▶'}</button>
            <button onClick={() => music.next()}>⏭</button>
          </div>
        </div>
      </div>

      <div className="dash-bottom">
        {v.active && (
          <button
            className={`dash-btn ptt ${v.talking ? 'on' : ''}`}
            onPointerDown={() => voice.ptt(true)}
            onPointerUp={() => voice.ptt(false)}
            onPointerLeave={() => v.talking && voice.ptt(false)}
          >
            🎙 {v.talking ? 'Talking' : 'Hold to talk'}
          </button>
        )}
        {g.room && <button className="dash-btn" onClick={() => group.chat('Regroup at the next safe stop', 'regroup')}>⟲ Regroup</button>}
        {g.room && <button className="dash-btn" onClick={() => reportHazard('other')}>⚠ Hazard</button>}
        {!follow && fix && <button className="dash-btn" onClick={() => setState({ follow: true })}>◎ Center</button>}
        <button className="dash-btn sos" onClick={() => confirm('Send SOS with your location to the group?') && void sendSos()}>SOS</button>
        <button className="dash-btn ghost" onClick={() => setState({ dash: false })}>✕</button>
      </div>
    </div>
  );
}
