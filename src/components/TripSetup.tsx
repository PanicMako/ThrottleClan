// A few plain questions before a long trip: how you want to do it, when you
// leave, where you'd like to sleep (and rest), what kind of hotel, how many
// of you. Every answer re-plans the itinerary straight away.
import { SlideButton } from './SlideButton';
import { useEffect, useMemo, useState } from 'react';
import { useApp, updatePlan, updateSettings, getState } from '../state/app';
import { planTrip, previewTrip, defaultDeparture, setTripVehicle } from '../state/controller';
import { VEHICLE_PRESETS } from '../lib/trip';
import { autocomplete, type PlaceHit } from '../lib/geocode';
import { BUDGETS } from '../lib/hotels';
import { fmtDurationShort } from '../lib/geo';

const arriveLabel = (t: number) =>
  `${new Date(t).toLocaleDateString(undefined, { weekday: 'short' })} ${new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;

/** Every sensible way to do this trip, side by side: days, riding a day, arrival, fuel, breaks, nights. */
function TripOptions() {
  const route = useApp((x) => x.plan.route);
  const chosen = useApp((x) => x.plan.tripDays);
  const nights = useApp((x) => x.plan.tripOvernights);
  const dep = useApp((x) => x.plan.tripDepartAt);
  const s = useApp((x) => x.settings);
  const hours = route ? (route.durationS * s.tripPace) / 3600 : 0;
  const options = useMemo(() => {
    if (!route) return [];
    // "In one go" is always offered up to about a day of riding.
    const min = hours <= 26 ? 1 : Math.ceil(hours / 14);
    const max = Math.min(7, Math.max(min + 3, Math.ceil(hours / 4)));
    const list: (number | null)[] = [null];
    for (let d = min; d <= max; d++) list.push(d);
    return list.map((d) => {
      const t = previewTrip(d);
      const count = (k: 'fuel' | 'break') => t?.stops.filter((x) => x.kind === k || x.also.includes(k)).length ?? 0;
      return { d, t, per: t ? t.ridingS / 3600 / t.days : 0, fuel: count('fuel'), breaks: count('break') };
    });
    // Re-preview whenever an answer that changes the schedule changes.
  }, [route, hours, nights, dep, s.tripPace, s.tripTankKm, s.tripBreakEveryMin, s.tripMaxHours, s.tripDaylight, s.tripLunch, s.tripStyle]);
  // Only real choices: a day count the schedule can actually keep, and "My
  // pace" only when it isn't the same as one of those.
  const mine = options.find((o) => o.d === null);
  const real = options.filter((o) => o.d && o.t && o.t.days === o.d);
  const sameAsMine = (o: (typeof options)[number]) => !!mine?.t && !!o.t && o.t.days === mine.t.days && Math.abs(o.t.arriveAt - mine.t.arriveAt) < 60_000;
  const shown = mine && !real.some(sameAsMine) ? [mine, ...real] : real;
  const pick = (d: number | null) => {
    updatePlan({ tripDays: d });
    if (d) updateSettings({ tripStyle: 'comfy' });
    if (d === 1) updatePlan({ tripOvernights: [] });
    if (getState().plan.route) planTrip();
  };
  return (
    <div className="ts-opts" role="radiogroup" aria-label="How many days">
      {shown.map((o) => {
        const { d, t, per, fuel, breaks } = o;
        if (!t) return null;
        const yours = d === null || sameAsMine(o);
        const on = d === chosen || (chosen === null && yours);
        return (
          <button key={String(d)} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => pick(d)}>
            <span className="ts-opt-h">
              <b>{d === null ? 'My pace' : d === 1 ? 'In one go' : `${d} days`}</b>
              {per > 11 ? <i className="warn">Long days</i> : yours ? <i className="good">Your pace</i> : null}
            </span>
            <strong>{fmtDurationShort(per * 3600)}<small> {t.days > 1 ? 'a day' : 'riding'}</small></strong>
            <span className="ts-opt-l">Arrive {arriveLabel(t.arriveAt)}</span>
            <span className="ts-opt-l">⛽ {fuel} · ☕ {breaks}{t.days > 1 ? ` · 🛏 ${t.days - 1}` : ''}</span>
          </button>
        );
      })}
    </div>
  );
}

/** How you ride: a quick checklist that every plan option uses. */
const PACES = [
  { k: 'relaxed', t: 'Relaxed', d: 'Easy speeds, photo stops', f: 1.15 },
  { k: 'steady', t: 'Steady', d: 'Normal touring', f: 1 },
  { k: 'spirited', t: 'Spirited', d: 'Quick, few pauses', f: 0.9 },
] as const;

function RidingChecklist() {
  const s = useApp((x) => x.settings);
  const base = VEHICLE_PRESETS[s.tripVehicle].pace;
  const pace = PACES.reduce((a, b) => (Math.abs(base * b.f - s.tripPace) < Math.abs(base * a.f - s.tripPace) ? b : a));
  const set = (patch: Parameters<typeof updateSettings>[0]) => {
    updateSettings(patch);
    if (getState().plan.trip) planTrip();
  };
  const step = (v: number, by: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v + by));
  return (
    <div className="ts-check">
      <div className="ts-pace" role="radiogroup" aria-label="Riding pace">
        {PACES.map((p) => (
          <button key={p.k} role="radio" aria-checked={p.k === pace.k} className={p.k === pace.k ? 'on' : ''} onClick={() => set({ tripPace: Math.round(base * p.f * 100) / 100 })}>
            <b>{p.t}</b>
            <small>{p.d}</small>
          </button>
        ))}
      </div>
      <div className="ts-row">
        <span className="ts-ic" aria-hidden>⛽</span>
        <span className="f1"><b>Fuel range</b><small>Refuel at about 85% of it</small></span>
        <div className="stepper">
          <button aria-label="Less range" onClick={() => set({ tripTankKm: step(s.tripTankKm, -25, 100, 1200) })}>−</button>
          <span>{s.tripTankKm} km</span>
          <button aria-label="More range" onClick={() => set({ tripTankKm: step(s.tripTankKm, 25, 100, 1200) })}>+</button>
        </div>
      </div>
      <div className="ts-row">
        <span className="ts-ic" aria-hidden>☕</span>
        <span className="f1"><b>Break every</b><small>{s.tripBreakMin} min each</small></span>
        <div className="stepper">
          <button aria-label="Shorter gap between breaks" onClick={() => set({ tripBreakEveryMin: step(s.tripBreakEveryMin, -15, 45, 240) })}>−</button>
          <span>{fmtDurationShort(s.tripBreakEveryMin * 60)}</span>
          <button aria-label="Longer gap between breaks" onClick={() => set({ tripBreakEveryMin: step(s.tripBreakEveryMin, 15, 45, 240) })}>+</button>
        </div>
      </div>
      <div className="ts-row">
        <span className="ts-ic" aria-hidden>🕗</span>
        <span className="f1"><b>Most riding a day</b><small>Used by “My pace”</small></span>
        <div className="stepper">
          <button aria-label="Fewer hours" onClick={() => set({ tripMaxHours: step(s.tripMaxHours, -1, 3, 14) })}>−</button>
          <span>{s.tripMaxHours} h</span>
          <button aria-label="More hours" onClick={() => set({ tripMaxHours: step(s.tripMaxHours, 1, 3, 14) })}>+</button>
        </div>
      </div>
      <div className="ts-row">
        <span className="ts-ic" aria-hidden>🍛</span>
        <span className="f1"><b>Stop for lunch</b><small>About 45 min around {s.tripLunchAt || '12:30'}</small></span>
        <button role="switch" aria-checked={s.tripLunch} aria-label="Stop for lunch" className={`tog ${s.tripLunch ? 'on' : ''}`} onClick={() => set({ tripLunch: !s.tripLunch })} />
      </div>
      <div className="ts-row">
        <span className="ts-ic" aria-hidden>🌇</span>
        <span className="f1"><b>Daylight only</b><small>Finish each day before sunset</small></span>
        <button role="switch" aria-checked={s.tripDaylight} aria-label="Daylight only" className={`tog ${s.tripDaylight ? 'on' : ''}`} onClick={() => set({ tripDaylight: !s.tripDaylight })} />
      </div>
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

      <h4 className="pl-h">How do you ride?</h4>
      <p className="ts-hint">Your pace, fuel and breaks. Every option below follows these.</p>
      <RidingChecklist />

      <h4 className="pl-h">Pick your plan</h4>
      <p className="ts-hint">Each option shows riding a day, arrival, fuel stops (⛽), breaks (☕) and nights (🛏).</p>
      <TripOptions />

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
