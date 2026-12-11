// The ride planner, built the way people already know from Google Maps:
// one "Where to?" box, "Your location" filled in as the start, a swap button,
// "Add stop", and the route appears as soon as there is somewhere to go.
import { SlideButton } from './SlideButton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, updatePlan, getState, uid } from '../state/app';
import { setSlot, swapEnds, fromMyLocation, removeWaypoint, planCurrent, cancelPlanning } from '../state/controller';
import { searchAny, photonReverse, placeIcon, type PlaceHit } from '../lib/geocode';
import { store } from '../lib/platform';
import { mapCenter } from './MapView';
import type { RouteStyle } from '../lib/routing';
import type { LatLng } from '../lib/geo';

type Slot = 'from' | 'to' | number;

const STYLES: { v: RouteStyle; e: string; t: string; s: string }[] = [
  { v: 'fastest', e: '⚡', t: 'Fastest', s: 'Get there' },
  { v: 'curvy', e: '〰️', t: 'Curvy', s: 'Fun, small detour' },
  { v: 'extra-curvy', e: '🌀', t: 'Twistiest', s: 'Best bends' },
];
const LENGTHS = [
  { km: 50, t: '1 h', s: '50 km' },
  { km: 100, t: '2 h', s: '100 km' },
  { km: 200, t: '½ day', s: '200 km' },
  { km: 350, t: 'All day', s: '350 km' },
];
const DIRS: { t: string; v: number | null }[] = [
  { t: 'Surprise me', v: null },
  { t: 'North', v: 0 },
  { t: 'East', v: 90 },
  { t: 'South', v: 180 },
  { t: 'West', v: 270 },
];

/** Ask the app shell to resize the bottom sheet (phones). */
const sheet = (size: 'min' | 'half' | 'full') => window.dispatchEvent(new CustomEvent('convoy:sheet', { detail: size }));

/** The free public OSRM demo server ignores avoid-motorway/toll/ferry requests. */
export const canAvoid = (routingUrl: string) => !/router\.project-osrm\.org/.test(routingUrl);

/** Home's search bar: open the planner straight into typing a destination (like Google Maps). */
let wantWhereTo = false;
export function requestWhereTo() {
  wantWhereTo = true;
  window.dispatchEvent(new Event('tc:where-to'));
}

export function Planner({ children }: { children?: ReactNode }) {
  const plan = useApp((s) => s.plan);
  const fix = useApp((s) => s.fix);
  const photon = useApp((s) => s.settings.photonUrl);
  const gkey = useApp((s) => s.settings.googleMapsKey);
  const avoidOk = canAvoid(useApp((s) => s.settings.routingUrl));
  const [editing, setEditing] = useState<Slot | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<PlaceHit[]>([]);
  const [extraStop, setExtraStop] = useState(false);
  // Destination picked before we know where the ride starts (no GPS yet).
  const [pendingTo, setPendingTo] = useState<{ point: LatLng; label: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const loop = plan.mode === 'loop';
  /** Once a route is on screen the road choice shrinks to a switch above it (like Google Maps' route chips). */
  const hasRoute = !!plan.route && !plan.planning;
  const wps = plan.waypoints;
  const from = wps.length >= 1 ? wps[0] : null;
  const to = wps.length >= 2 ? wps[wps.length - 1] : null;
  const vias = wps.slice(1, -1);

  useEffect(() => void store.get<PlaceHit[]>('recentPlaces', []).then(setRecent), [editing]);

  useEffect(() => {
    if (editing === null || q.trim().length < 2) return setHits([]);
    const ac = new AbortController();
    setBusy(true);
    const near: LatLng | undefined = fix ? [fix.lat, fix.lng] : mapCenter();
    const t = setTimeout(() => {
      searchAny({ photonUrl: photon, googleMapsKey: gkey }, q, near, ac.signal)
        .then((h) => !ac.signal.aborted && setHits(h))
        .catch(() => {})
        .finally(() => !ac.signal.aborted && setBusy(false));
    }, 220);
    return () => (clearTimeout(t), ac.abort());
  }, [q, editing, photon, gkey, fix]);

  const [picking, setPicking] = useState<Slot | null>(null);
  const open = (slot: Slot) => {
    sheet('full');
    setEditing(slot);
    setQ('');
    setTimeout(() => input.current?.focus(), 30);
  };
  const close = () => (setEditing(null), setQ(''), setExtraStop(false), sheet('half'));
  useEffect(() => {
    const go = () => {
      if (!wantWhereTo) return;
      wantWhereTo = false;
      if (getState().plan.mode === 'loop') updatePlan({ mode: 'ab' });
      open('to');
    };
    go();
    window.addEventListener('tc:where-to', go);
    return () => window.removeEventListener('tc:where-to', go);
  }, []);

  const pick = async (point: LatLng, label: string, hit?: PlaceHit) => {
    const slot = editing ?? 'to';
    close();
    if (hit) {
      const next = [hit, ...recent.filter((r) => r.id !== hit.id)].slice(0, 8);
      setRecent(next);
      void store.set('recentPlaces', next);
    }
    if (extraStop && typeof slot === 'number') {
      const list = [...getState().plan.waypoints];
      list.splice(list.length - 1, 0, { id: uid(), point, label });
      updatePlan({ waypoints: list });
      void planCurrent();
      return;
    }
    if (slot === 'to' && getState().plan.waypoints.length === 0 && !getState().fix) {
      setPendingTo({ point, label });
      setTimeout(() => open('from'), 50);
      return;
    }
    if (slot === 'from' && pendingTo) {
      const to = pendingTo;
      setPendingTo(null);
      await setSlot('from', point, label);
      await setSlot('to', to.point, to.label);
      return;
    }
    await setSlot(slot, point, label);
    // Like Google Maps: once the start is set, go straight on to the destination.
    if (slot === 'from' && !loop && getState().plan.waypoints.length < 2) setTimeout(() => open('to'), 60);
  };

  /** Drop a pin: the map moves under a fixed centre pin, then "Use this spot". */
  const startPicking = () => {
    const slot = editing ?? 'to';
    const extra = extraStop;
    close();
    setExtraStop(extra);
    setPicking(slot);
    sheet('min');
  };
  const confirmPick = async () => {
    const p = mapCenter();
    const slot = picking;
    setPicking(null);
    if (!p || slot === null) return;
    setEditing(slot);
    const name = await photonReverse(photon, p).catch(() => '');
    await pick(p, name || `${p[0].toFixed(4)}, ${p[1].toFixed(4)}`);
  };

  const useMine = () => {
    if (!fix) return;
    if (editing === 'from' || editing === null) {
      close();
      fromMyLocation();
    } else void pick([fix.lat, fix.lng], 'Your location');
  };

  const setStyle = (style: RouteStyle) => {
    updatePlan({ style });
    if (getState().plan.waypoints.length >= 2 && !loop) void planCurrent();
  };
  const toggle = (k: 'avoidHighways' | 'avoidTolls' | 'avoidFerries') => {
    updatePlan({ [k]: !plan[k] });
    if (getState().plan.waypoints.length >= 2 && !loop) void planCurrent();
  };

  const field = (slot: Slot, label: string | null, ph: string, dot: string, removable?: string) =>
    editing === slot ? (
      <div className="pl-row editing" key={String(slot)}>
        <i className={`pl-dot ${dot}`} />
        <input
          ref={input}
          value={q}
          placeholder={ph}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            if (e.key === 'Enter' && hits[0]) void pick(hits[0].point, hits[0].name, hits[0]);
          }}
          aria-label={ph}
        />
        <button className="pl-x" onClick={close} aria-label="Cancel">✕</button>
      </div>
    ) : (
      <div className="pl-row" key={String(slot)}>
        <i className={`pl-dot ${dot}`} />
        <button className={`pl-field ${label ? '' : 'empty'}`} onClick={() => open(slot)}>
          {label ?? ph}
        </button>
        {removable && <button className="pl-x" onClick={() => removeWaypoint(removable)} aria-label="Remove stop">✕</button>}
      </div>
    );

  const typing = q.trim().length >= 2;
  const fromLabel = from?.label ?? (fix ? 'Your location' : null);

  return (
    <div className="planner">
      <div className="pl-mode" role="tablist">
        {(['ab', 'loop'] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={plan.mode === m}
            className={plan.mode === m ? 'on' : ''}
            onClick={() => {
              close();
              updatePlan({ mode: m, route: null, waypoints: m === 'loop' ? wps.slice(0, 1) : wps });
            }}
          >
            <span className="pl-mode-e" aria-hidden>{m === 'ab' ? '📍' : '🔁'}</span>
            {m === 'ab' ? 'Go somewhere' : 'Round trip'}
          </button>
        ))}
      </div>

      <div className="pl-card">
        <div className="pl-rows">
          {field('from', fromLabel, loop ? 'Start from…' : pendingTo ? 'Where are you starting from?' : 'Choose start', 'from')}
          {!loop && vias.map((v, i) => field(i + 1, v.label, 'Choose stop', 'via', v.id))}
          {!loop && extraStop && field(vias.length + 1, null, 'Add a stop', 'via')}
          {!loop && field('to', to?.label ?? pendingTo?.label ?? null, 'Where to?', 'to')}
          {!loop && <i className="pl-line" />}
        </div>
        {!loop && to && (
          <button className="pl-swap" onClick={swapEnds} aria-label="Swap start and destination">⇅</button>
        )}
      </div>

      {!loop && to && editing === null && (
        <button className="pl-add" onClick={() => (setExtraStop(true), open(vias.length + 1))}>
          ＋ Add stop
        </button>
      )}

      {editing === null && hasRoute && (
        <div className="pl-mode three" role="tablist" aria-label="Kind of road">
          {STYLES.map((st) => (
            <button key={st.v} role="tab" aria-selected={plan.style === st.v} className={plan.style === st.v ? 'on' : ''} onClick={() => setStyle(st.v)}>
              <span className="pl-mode-e" aria-hidden>{st.e}</span>
              {st.t}
            </button>
          ))}
        </div>
      )}
      {editing === null && children}

      {editing !== null && (
        <div className="pl-sugg">
          {typing && busy && hits.length === 0 && <small className="muted pl-note">Searching…</small>}
          {(typing ? hits : recent).map((h) => (
            <button key={h.id} className="pl-hit" onClick={() => void pick(h.point, h.name, h)}>
              <i className="pl-ic">{typing ? placeIcon(h.kind) : '🕘'}</i>
              <span><b>{h.name}</b><small>{h.rating ? `★ ${h.rating.toFixed(1)} (${(h.ratings ?? 0).toLocaleString()}) · ` : ''}{h.detail}</small></span>
              {typing && h.km !== undefined && <em className="pl-km">{h.km < 10 ? h.km.toFixed(1) : Math.round(h.km).toLocaleString()} km</em>}
            </button>
          ))}
          {typing && !busy && hits.length === 0 && <small className="muted pl-note">No places found. Try a town or landmark, or drop a pin.</small>}
          {fix && (
            <button className="pl-hit" onClick={useMine}>
              <i className="pl-ic me">◎</i>
              <span><b>Your location</b><small>Where you are now</small></span>
            </button>
          )}
          <button className="pl-hit" onClick={startPicking}>
            <i className="pl-ic">📌</i>
            <span><b>Drop a pin on the map</b><small>Move the map under the pin</small></span>
          </button>
        </div>
      )}

      {picking !== null && (
        <div className="map-pick" role="dialog" aria-label="Pick a spot on the map">
          <div className="mp-pin" aria-hidden>
            <span>📍</span>
            <i />
          </div>
          <div className="mp-card">
            <b>{picking === 'from' ? 'Set the start' : picking === 'to' ? 'Set the destination' : 'Set the stop'}</b>
            <small className="muted">Move the map so the pin sits on the spot.</small>
            <div className="mp-row">
              <button className="pill-btn" onClick={() => (setPicking(null), setExtraStop(false), sheet('half'))}>Cancel</button>
              <button className="cta" onClick={() => void confirmPick()}>Use this spot</button>
            </div>
          </div>
        </div>
      )}

      {loop && editing === null && (
        <>
          <h4 className="pl-h">How long do you want to ride?</h4>
          <div className="pl-tiles four">
            {LENGTHS.map((l) => (
              <button key={l.km} className={plan.loopKm === l.km ? 'on' : ''} onClick={() => updatePlan({ loopKm: l.km })}>
                <b>{l.t}</b>
                <small>{l.s}</small>
              </button>
            ))}
          </div>
          <label className="pl-slider">
            <input type="range" min={20} max={500} step={10} value={plan.loopKm} onChange={(e) => updatePlan({ loopKm: Number(e.target.value) })} aria-label="Loop length" />
            <b>{plan.loopKm} km</b>
          </label>
          <h4 className="pl-h">Which way?</h4>
          <div className="pl-chips">
            {DIRS.map((d) => (
              <button key={d.t} className={plan.loopHeading === d.v ? 'on' : ''} onClick={() => updatePlan({ loopHeading: d.v })}>
                {d.t}
              </button>
            ))}
          </div>
        </>
      )}

      {editing === null && (
        <>
          {!hasRoute && <h4 className="pl-h">What kind of road?</h4>}
          {!hasRoute && <div className="pl-tiles">
            {STYLES.map((s) => (
              <button key={s.v} className={plan.style === s.v ? 'on' : ''} onClick={() => setStyle(s.v)}>
                <span>{s.e}</span>
                <b>{s.t}</b>
                <small>{s.s}</small>
              </button>
            ))}
          </div>}
          <details className="pl-how">
            <summary>How is the route picked?</summary>
            <p><b>⚡ Fastest</b> is the quickest road route, straight from the routing engine.</p>
            <p><b>〰️ Curvy</b> also tries a few detours off that route (up to about 25 km to the side), measures how much each one bends, and keeps the bendiest one that adds no more than about 45% extra distance.</p>
            <p><b>🌀 Twistiest</b> searches wider (up to about 45 km) and accepts up to about twice the distance for more bends.</p>
            <p>Any detour that doubles back on itself is thrown out. Round trips are built the same way, from points on a circle around your start.</p>
          </details>
          {avoidOk && <div className="pl-chips">
            <button className={plan.avoidHighways ? 'on' : ''} onClick={() => toggle('avoidHighways')}><span className="pl-mode-e" aria-hidden>🚫</span>Motorways</button>
            <button className={plan.avoidTolls ? 'on' : ''} onClick={() => toggle('avoidTolls')}><span className="pl-mode-e" aria-hidden>🚫</span>Tolls</button>
            <button className={plan.avoidFerries ? 'on' : ''} onClick={() => toggle('avoidFerries')}><span className="pl-mode-e" aria-hidden>🚫</span>Ferries</button>
          </div>}
        </>
      )}

      {plan.planning && (
        <div className="pl-busy">
          <div className="progress">
            <div style={{ width: `${(plan.planning.done / Math.max(1, plan.planning.total)) * 100}%` }} />
          </div>
          <div className="row between">
            <small>{plan.planning.label}</small>
            <button className="link" onClick={cancelPlanning}>Cancel</button>
          </div>
        </div>
      )}

      {loop && !plan.planning && editing === null && (
        <SlideButton disabled={!from && !fix} label={plan.route ? 'Find another loop' : 'Find me a loop'} icon={<b className="slide-emoji">🔁</b>} onDone={() => void planCurrent()} />
      )}
    </div>
  );
}
