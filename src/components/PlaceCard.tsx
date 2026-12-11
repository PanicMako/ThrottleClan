// Bottom card for a selected place / dropped pin — like tapping a place in a
// maps app: directions, add as a stop, start here, nearby, share position.
import { useApp, setState, getState } from '../state/app';
import { addWaypoint, showPlace, planCurrent } from '../state/controller';
import { placeIcon } from '../lib/geocode';
import { haversine, fmtDist } from '../lib/geo';
import { STOP_META, type StopKind } from '../lib/trip';

export function PlaceCard() {
  const place = useApp((s) => s.place)!;
  const fix = useApp((s) => s.fix);
  const plan = useApp((s) => s.plan);
  const units = useApp((s) => s.settings.units);
  const trip = plan.trip?.stops.find((s) => s.id === place.id);
  const dist = fix ? haversine([fix.lat, fix.lng], place.point) : null;

  const go = async (as: 'start' | 'via' | 'end') => {
    const label = place.name === 'Dropped pin' ? undefined : place.name;
    const at = place.point;
    showPlace(null);
    setState({ tab: 'plan', follow: false });
    if (getState().plan.mode === 'loop' && as !== 'start') setState((s) => ({ plan: { ...s.plan, mode: 'ab' } }));
    const wps = getState().plan.waypoints;
    // "Directions" replaces the destination (like a maps app); stops are added with "Add stop".
    if (as === 'end' && wps.length >= 2) {
      setState((s) => ({ plan: { ...s.plan, waypoints: [...wps.slice(0, -1), { id: Math.random().toString(36).slice(2), point: at, label: label ?? 'Destination' }] } }));
      return void planCurrent();
    }
    // "Directions" with no start yet: start from my position when known.
    if (as === 'end' && wps.length === 0 && fix) await addWaypoint([fix.lat, fix.lng], 'start', 'My location');
    await addWaypoint(at, as, label);
  };

  const icon = trip ? STOP_META[trip.kind as StopKind].icon : place.dropped ? '📍' : placeIcon(place.kind);
  return (
    <div className="place-card" onClick={(e) => e.stopPropagation()}>
      <button className="icon close" onClick={() => setState({ place: null })} aria-label="Close">✕</button>
      <div className="place-head">
        <div className="place-icon">{icon}</div>
        <div className="grow">
          <h3>{place.name}</h3>
          <small>
            {place.detail}
            {dist !== null && <> · {fmtDist(dist, units)} away</>}
          </small>
          {trip && (
            <small className="accent-text">
              Day {trip.day} · {[trip.kind, ...trip.also].map((k) => STOP_META[k as StopKind].label).join(' + ')} · arrive{' '}
              {new Date(trip.arriveAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
            </small>
          )}
        </div>
      </div>
      <div className="place-actions">
        <button className="primary" onClick={() => go('end')}>
          <span>➜</span> Directions
        </button>
        {plan.waypoints.length >= 2 && plan.mode === 'ab' && (
          <button onClick={() => go('via')}>
            <span>＋</span> Add stop
          </button>
        )}
        <button onClick={() => go('start')}>
          <span>◉</span> Start here
        </button>
        <button onClick={() => (setState({ pickHazardAt: place.point, tab: 'group' }), showPlace(null))}>
          <span>⚠</span> Hazard
        </button>
        <button onClick={() => navigator.clipboard?.writeText(`${place.point[0].toFixed(6)}, ${place.point[1].toFixed(6)}`)} title="Copy coordinates">
          <span>⧉</span> Copy
        </button>
      </div>
      {trip?.options && trip.options.length > 1 && <TripOptions stopId={trip.id} />}
    </div>
  );
}

function TripOptions({ stopId }: { stopId: string }) {
  const trip = useApp((s) => s.plan.trip);
  const stop = trip?.stops.find((s) => s.id === stopId);
  if (!stop?.options) return null;
  return (
    <div className="place-options">
      <small className="muted">Other places nearby</small>
      {stop.options.map((o) => (
        <button
          key={o.id}
          className={`option ${stop.poi?.id === o.id ? 'on' : ''}`}
          onClick={async () => {
            const { chooseStopPlace, focusStop } = await import('../state/controller');
            chooseStopPlace(stopId, o.id);
            const s2 = getState().plan.trip?.stops.find((s) => s.id === stopId);
            if (s2) focusStop(s2);
          }}
        >
          <b>{o.name}</b>
          <small>{(o.offRouteM / 1000).toFixed(1)} km off route{o.tags['addr:full'] ? ` · ${o.tags['addr:full']}` : ''}</small>
        </button>
      ))}
    </div>
  );
}
