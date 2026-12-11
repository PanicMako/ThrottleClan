// Day-by-day itinerary for long rides: departure time, rest breaks, fuel,
// lunch and overnight stops with real places, arrival time per stop.
import { useApp, updatePlan, getState } from '../state/app';
import { planTrip, focusStop, routeViaTripStops, chooseStopPlace } from '../state/controller';
import { TripSetup } from '../components/TripSetup';
import { bookingLinks, hotelTier, townOf, TIER_LABEL } from '../lib/hotels';
import { openExternal } from '../lib/platform';
import { wmo } from '../lib/weather';
import { STOP_META, type TripStop } from '../lib/trip';
import { fmtDist, fmtDurationShort } from '../lib/geo';
import { Section, Badge } from '../components/ui';

/** "7:05" + "am" as separate parts, so the timeline shows a deliberate two-line time instead of a wrapped one. */
function clock(t: number) {
  const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(new Date(t));
  const hm = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  const ap = parts.find((p) => p.type === 'dayPeriod')?.value.toLowerCase().replace(/\./g, '') ?? '';
  return { hm, ap };
}
/** Inline text form, e.g. "6:12 pm". */
const time = (t: number) => { const c = clock(t); return c.ap ? `${c.hm} ${c.ap}` : c.hm; };
const Time = ({ t }: { t: number }) => {
  const c = clock(t);
  return (
    <>
      {c.hm}
      {c.ap && <small> {c.ap}</small>}
    </>
  );
};

const dayName = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });

export function TripItinerary() {
  const plan = useApp((s) => s.plan);
  const s = useApp((x) => x.settings);
  const trip = plan.trip;
  const units = s.units;

  if (!trip) {
    return (
      <Section title="Plan stops & stays" className="trip">
        <p className="muted small">Breaks, fuel, lunch and places to sleep along this route, with real pumps, dhabas and hotels, and the weather at each stop.</p>
        <TripSetup />
      </Section>
    );
  }

  const days: TripStop[][] = [];
  for (const st of trip.stops) (days[st.day - 1] ??= []).push(st);
  const fuelStops = trip.stops.filter((x) => x.kind === 'fuel' || x.also.includes('fuel')).length;
  const breaks = trip.stops.filter((x) => x.kind === 'break' || x.also.includes('break')).length;

  return (
    <Section
      title="Trip itinerary"
      className="trip"
      right={plan.tripPlaces ? <Badge tone="accent">Finding places {plan.tripPlaces.done}/{plan.tripPlaces.total}</Badge> : <Badge>{trip.days} day{trip.days > 1 ? 's' : ''}</Badge>}
    >
      <TripSetup compact />

      <div className="trip-summary">
        <div><b>{trip.days}</b><small>{trip.days === 1 ? 'day' : 'days'}</small></div>
        <div><b>{fmtDurationShort(trip.ridingS)}</b><small>riding</small></div>
        <div><b>{time(trip.arriveAt)}</b><small>arrive {new Date(trip.arriveAt).toLocaleDateString([], { weekday: 'short' })}</small></div>
      </div>
      <p className="trip-sub">
        {breaks} break{breaks === 1 ? '' : 's'} · {fuelStops} fuel stop{fuelStops === 1 ? '' : 's'} · {fmtDurationShort(trip.stoppedS)} stopped{trip.days > 1 ? ` · ${trip.days - 1} night${trip.days > 2 ? 's' : ''}` : ''}
      </p>

      {days.map((stops, di) => {
        const first = stops[0];
        const last = stops[stops.length - 1];
        const km = (last.alongM - (di === 0 ? 0 : days[di - 1][days[di - 1].length - 1].alongM)) / 1000;
        return (
          <div key={di} className="trip-day">
            <div className="trip-day-head">
              <span className="day-pill">Day {di + 1}</span>
              <span className="grow">{dayName(first.departAt)}</span>
              <small className="muted">{fmtDist(km * 1000, units)}</small>
            </div>
            <ol className="timeline">
              {di > 0 && (
                <li className="tl-start" onClick={() => focusStop(days[di - 1][days[di - 1].length - 1])}>
                  <span className="tl-time"><Time t={days[di - 1][days[di - 1].length - 1].departAt} /></span>
                  <span className="tl-dot">🏍</span>
                  <span className="tl-body">
                    <b>Ride on</b>
                    <small>{days[di - 1][days[di - 1].length - 1].poi?.name ?? 'From last night’s stop'}</small>
                  </span>
                </li>
              )}
              {stops.map((st) => {
                const meta = STOP_META[st.kind];
                const extra = st.also.filter((k) => !(st.kind === 'overnight' && k === 'break')).map((k) => STOP_META[k].label).join(' + ');
                const stopMin = Math.round((st.departAt - st.arriveAt) / 60000);
                return (
                  <li key={st.id} className={`tl-${st.kind}`} onClick={() => st.kind !== 'start' && focusStop(st)}>
                    <span className="tl-time"><Time t={st.kind === 'start' ? st.departAt : st.arriveAt} /></span>
                    <span className="tl-dot">{meta.icon}</span>
                    <span className="tl-body">
                      <b>
                        {st.kind === 'overnight' ? (st.label ? `${st.restDays ? 'Stay & rest' : 'Stay'} in ${st.label}` : `Overnight${townOf(st.poi) ? ` in ${townOf(st.poi)}` : ''}`) : meta.label}
                        {extra && <em> + {extra}</em>}
                      </b>
                      <small>
                        {st.kind === 'start'
                          ? plan.waypoints[0]?.label ?? 'Start'
                          : st.kind === 'end'
                            ? plan.waypoints[plan.waypoints.length - 1]?.label ?? 'Destination'
                            : st.poi
                              ? `${st.poi.name}${st.poi.offRouteM > 300 ? ` · ${(st.poi.offRouteM / 1000).toFixed(1)} km off route` : ''}`
                              : plan.tripPlaces
                                ? 'Looking for a place…'
                                : 'Pull over somewhere safe'}
                      </small>
                      {st.weather && (
                        <small className="tl-weather">
                          {wmo(st.weather.code).icon} {Math.round(st.weather.tempC)}°C · {wmo(st.weather.code).text}
                          {st.weather.rainPct >= 30 ? ` · ${st.weather.rainPct}% rain` : ''}
                          {st.weather.gustKmh >= 45 ? ` · gusts ${Math.round(st.weather.gustKmh)} km/h` : ''}
                        </small>
                      )}
                      {st.advice && <small className="tl-advice">⚠ {st.advice}</small>}
                      {st.kind === 'overnight' && st.sunsetAt && <small className="muted">Sunset {time(st.sunsetAt)}</small>}
                      {st.kind === 'overnight' && <HotelBox st={st} />}
                      <small className="muted">
                        km {Math.round(st.alongM / 1000)}
                        {st.kind === 'overnight' ? ` · leave ${dayName(st.departAt).split(' ')[0]} ${time(st.departAt)}` : stopMin > 0 && st.kind !== 'end' ? ` · ${stopMin} min` : ''}
                      </small>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}

      <div className="row gap wrap">
        <button className="grow" onClick={() => planTrip()} title="Recalculate with the current settings">↻ Re-plan stops</button>
        <button className="grow" onClick={routeViaTripStops} disabled={!!plan.tripPlaces} title="Add the chosen pumps, dhabas and hotels as waypoints so navigation takes you there">
          Route via stops
        </button>
      </div>
      <small className="muted">Times include a {Math.round((s.tripPace - 1) * 100)}% slower pace than car estimates. Change break, tank and day settings in Settings → Long trips.</small>
    </Section>
  );
}

/** Hotel for an overnight stop: tier, other options, rest day, and booking links. */
function HotelBox({ st }: { st: TripStop }) {
  const adults = useApp((x) => x.settings.tripTravellers ?? 2);
  const nightsList = useApp((x) => x.plan.tripOvernights ?? []);
  const p = st.poi;
  const town = townOf(p, st.label ?? '');
  const nights = 1 + (st.restDays ?? 0);
  const links = bookingLinks({ hotel: p?.name, town, checkIn: st.arriveAt, nights, adults });
  const fixedIdx = nightsList.findIndex((n) => n.label === st.label);
  const toggleRest = () => {
    const list = [...nightsList];
    if (fixedIdx >= 0) list[fixedIdx] = { ...list[fixedIdx], restDays: list[fixedIdx].restDays ? 0 : 1 };
    else list.push({ point: p?.point ?? st.point, label: town || p?.name || 'this stop', restDays: 1 });
    updatePlan({ tripOvernights: list });
    if (getState().plan.trip) planTrip();
  };
  return (
    <div className="hotel" onClick={(e) => e.stopPropagation()}>
      {p && <span className={`tier t-${hotelTier(p)}`}>{TIER_LABEL[hotelTier(p)]}</span>}
      {st.options && st.options.length > 1 && (
        <div className="hotel-opts">
          {st.options.slice(0, 4).map((o) => (
            <button key={o.id} className={o.id === p?.id ? 'on' : ''} onClick={() => chooseStopPlace(st.id, o.id)} title={TIER_LABEL[hotelTier(o)]}>
              {o.name}
            </button>
          ))}
        </div>
      )}
      <div className="hotel-links">
        {links.map((l) => (
          <button key={l.id} className={l.id === 'google' ? 'prime' : ''} onClick={() => openExternal(l.url)}>
            {l.label}
          </button>
        ))}
      </div>
      <button className="link rest" onClick={toggleRest}>{st.restDays ? '✓ Rest day here (tap to undo)' : '＋ Take a rest day here'}</button>
    </div>
  );
}
