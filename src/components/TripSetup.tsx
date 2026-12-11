// A few plain questions before a long trip: how you want to do it, when you
// leave, where you'd like to sleep (and rest), what kind of hotel, how many
// of you. Every answer re-plans the itinerary straight away.
import { SlideButton } from './SlideButton';
import { useEffect, useState } from 'react';
import { useApp, updatePlan, updateSettings, getState } from '../state/app';
import { planTrip, defaultDeparture, setTripVehicle } from '../state/controller';
import { autocomplete, type PlaceHit } from '../lib/geocode';
import { BUDGETS } from '../lib/hotels';
import { fmtDurationShort } from '../lib/geo';

/** "Your pace" plus the sensible day counts for this route, each with its riding a day. */
function DayPicker() {
  const route = useApp((x) => x.plan.route);
  const days = useApp((x) => x.plan.tripDays);
  const pace = useApp((x) => x.settings.tripPace);
  const maxH = useApp((x) => x.settings.tripMaxHours);
  const hours = route ? (route.durationS * pace) / 3600 : 0;
  const min = Math.max(1, Math.ceil(hours / 14));
  const max = Math.min(8, Math.max(min + 2, Math.ceil(hours / 4)));
  const pick = (d: number | null) => {
    updatePlan({ tripDays: d });
    if (d) updateSettings({ tripStyle: 'comfy' });
    if (d === 1) updatePlan({ tripOvernights: [] });
    if (getState().plan.route) planTrip();
  };
  const opts: (number | null)[] = [null];
  for (let d = min; d <= max; d++) opts.push(d);
  return (
    <div className="ts-days" role="radiogroup" aria-label="How many days">
      {opts.map((d) => {
        const per = d ? hours / d : maxH;
        return (
          <button key={String(d)} role="radio" aria-checked={d === days} className={d === days ? 'on' : ''} onClick={() => pick(d)}>
            <b>{d ? `${d} day${d > 1 ? 's' : ''}` : 'My pace'}</b>
            <small className={d && per > 10 ? 'warn' : ''}>{d ? `${fmtDurationShort(per * 3600)} a day` : `≤ ${maxH} h a day`}</small>
          </button>
        );
      })}
    </div>
  );
}

const toLocalInput = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function TripSetup({ compact }: { compact?: boolean }) {
  const plan = useApp((s) => s.plan);
  const s = useApp((x) => x.settings);
  const [open, setOpen] = useState(!compact);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const nights = plan.tripOvernights ?? [];
  const replan = () => getState().plan.trip && planTrip();

  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const ac = new AbortController();
    const mid = plan.route?.geometry[Math.floor((plan.route?.geometry.length ?? 1) / 2)];
    const t = setTimeout(() => autocomplete(s.photonUrl, q, mid, ac.signal).then((h) => !ac.signal.aborted && setHits(h.slice(0, 5))).catch(() => {}), 250);
    return () => (clearTimeout(t), ac.abort());
  }, [q, s.photonUrl, plan.route]);

  const setNights = (list: typeof nights) => {
    updatePlan({ tripOvernights: list });
    replan();
  };
  const addTown = (h: PlaceHit) => {
    setQ('');
    setHits([]);
    if (s.tripStyle === 'onego') updateSettings({ tripStyle: 'comfy' });
    if (plan.tripDays === 1) updatePlan({ tripDays: null });
    setNights([...nights, { point: h.point, label: h.name, restDays: 0 }]);
  };

  if (compact && !open)
    return (
      <button className="ts-collapsed" onClick={() => (setOpen(true), window.dispatchEvent(new CustomEvent('convoy:sheet', { detail: 'full' })))}>
        <span>
          <b>Trip setup</b>
          <small>
            {plan.tripDays ? `${plan.tripDays} day${plan.tripDays > 1 ? 's' : ''}` : 'Your pace'} · {BUDGETS.find((b) => b.v === s.tripHotelBudget)?.t ?? 'Any'} hotels · {s.tripTravellers} {s.tripTravellers === 1 ? 'person' : 'people'}
            {nights.length ? ` · stay in ${nights.map((n) => n.label).join(', ')}` : ''}
          </small>
        </span>
        <i>Edit</i>
      </button>
    );

  return (
    <div className="ts">
      {compact && (
        <div className="row between">
          <b className="ts-title">Trip setup</b>
          <button className="link" onClick={() => setOpen(false)}>Done</button>
        </div>
      )}

      <h4 className="pl-h">Going by</h4>
      <div className="pl-chips">
        <button className={s.tripVehicle === 'motorcycle' ? 'on' : ''} onClick={() => (setTripVehicle('motorcycle'), replan())}><span className="pl-mode-e" aria-hidden>🏍</span>Motorcycle</button>
        <button className={s.tripVehicle === 'car' ? 'on' : ''} onClick={() => (setTripVehicle('car'), replan())}><span className="pl-mode-e" aria-hidden>🚗</span>Car</button>
      </div>

      <h4 className="pl-h">How many days?</h4>
      <p className="ts-hint">Pick a number and we'll share the riding out and find where to sleep each night.</p>
      <DayPicker />

      <h4 className="pl-h">When do you leave?</h4>
      <input
        className="ts-date"
        type="datetime-local"
        value={toLocalInput(plan.tripDepartAt ?? defaultDeparture())}
        onChange={(e) => {
          if (!e.target.value) return;
          const t = new Date(e.target.value).getTime();
          updatePlan({ tripDepartAt: t });
          if (getState().plan.trip) planTrip(t);
        }}
      />

      {plan.tripDays !== 1 && (
        <>
          <h4 className="pl-h">Want to stay somewhere on the way?</h4>
          <p className="ts-hint">Add a town like Hyderabad. We’ll end a day there and plan the rest around it. Add a rest day to explore.</p>
          {nights.map((n, i) => (
            <div key={i} className="ts-town">
              <span className="pl-ic">🛏️</span>
              <b>{n.label}</b>
              <div className="stepper">
                <button aria-label="Fewer rest days" onClick={() => setNights(nights.map((x, j) => (j === i ? { ...x, restDays: Math.max(0, x.restDays - 1) } : x)))}>−</button>
                <span>{n.restDays ? `${n.restDays} rest day${n.restDays > 1 ? 's' : ''}` : 'Just a night'}</span>
                <button aria-label="More rest days" onClick={() => setNights(nights.map((x, j) => (j === i ? { ...x, restDays: Math.min(5, x.restDays + 1) } : x)))}>+</button>
              </div>
              <button className="pl-x" aria-label={`Remove ${n.label}`} onClick={() => setNights(nights.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div className="ts-add">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="＋ Add a town to stay in" aria-label="Add a town to stay in" />
            {hits.length > 0 && (
              <div className="pl-sugg">
                {hits.map((h) => (
                  <button key={h.id} className="pl-hit" onClick={() => addTown(h)}>
                    <i className="pl-ic">📍</i>
                    <span><b>{h.name}</b><small>{h.detail}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <h4 className="pl-h">What kind of hotel?</h4>
          <div className="pl-chips">
            {BUDGETS.map((b) => (
              <button key={b.v} className={(s.tripHotelBudget ?? 'any') === b.v ? 'on' : ''} onClick={() => (updateSettings({ tripHotelBudget: b.v }), replan())}>
                <span className="pl-mode-e" aria-hidden>{b.e}</span>
                {b.t}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="ts-row">
        <b className="f1">How many of you?</b>
        <div className="stepper">
          <button aria-label="Fewer people" onClick={() => updateSettings({ tripTravellers: Math.max(1, s.tripTravellers - 1) })}>−</button>
          <span>{s.tripTravellers}</span>
          <button aria-label="More people" onClick={() => updateSettings({ tripTravellers: Math.min(12, s.tripTravellers + 1) })}>+</button>
        </div>
      </div>

      {!plan.trip && (
        <SlideButton label="Plan my trip" icon={<b className="slide-emoji">🗓️</b>} onDone={() => planTrip()} />
      )}
    </div>
  );
}
