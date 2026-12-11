import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { RideDone } from './components/RideDone';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/plus-jakarta-sans/wght-italic.css';
import { useApp, setState, getState, loadPersisted, type Tab } from './state/app';
import { wireServices, applySettings, voice, stopNavigation } from './state/controller';
import { fmtDist, fmtDuration } from './lib/geo';
import { useGroup, useVoice } from './state/hooks';
import { group } from './lib/groupClient';
import { MapView } from './components/MapView';
import { SearchBar } from './components/SearchBar';
import { DevicePickers } from './components/DevicePicker';
import { PlanView } from './views/PlanView';
import { RideView, NavOverlay } from './views/RideView';
import { GroupView } from './views/GroupView';
import { MusicView } from './views/MusicView';
import { DashView } from './views/DashView';
import { HomeView } from './views/HomeView';
import { GarageView } from './views/GarageView';
import { Onboarding } from './views/Onboarding';
import { Icon } from './components/Icon';
import { BRAND } from './brand';

export type Section = 'home' | 'map' | 'crew' | 'music' | 'garage';

// Filled glyphs for the Grip nav (the bar reads best with solid shapes).
const G = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="23" height="23" fill="currentColor" aria-hidden="true">
    {d}
  </svg>
);
const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Home', icon: G(<path d="M3 11.2 12 3.5l9 7.7V20a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H4.5A1.5 1.5 0 0 1 3 20z" />) },
  { id: 'map', label: 'Ride', icon: G(<path d="M20.6 3.4 3.8 10.2c-.9.4-.8 1.6.1 1.9l6.6 1.5 1.5 6.6c.2.9 1.5 1 1.9.1l6.8-16.8c.3-.7-.4-1.4-1.1-1.1z" />) },
  {
    id: 'crew',
    label: 'Crew',
    icon: G(
      <>
        <path d="M8.5 4.5a6 6 0 0 1 6 6v2.5H4.6a1.6 1.6 0 0 1-1.6-1.6V10a5.5 5.5 0 0 1 5.5-5.5zM3 14.5h11.5v2.2A2.3 2.3 0 0 1 12.2 19H5.3A2.3 2.3 0 0 1 3 16.7z" />
        <path d="M16 6.2a5.5 5.5 0 0 1 5 5.5v1.3h-4.9v-2.5c0-1.6-.4-3.1-1.2-4.3zM16.1 14.5H21v1.8a2.2 2.2 0 0 1-2.2 2.2h-3z" opacity=".55" />
      </>,
    ),
  },
  { id: 'music', label: 'Music', icon: G(<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z" />) },
  {
    id: 'garage',
    label: 'Garage',
    icon: G(
      <path
        fillRule="evenodd"
        d="M13.6 2.2l.5 2.4c.7.2 1.3.5 1.9.9l2.2-1.1 2.2 2.2-1.1 2.2c.4.6.7 1.2.9 1.9l2.4.5v3.2l-2.4.5c-.2.7-.5 1.3-.9 1.9l1.1 2.2-2.2 2.2-2.2-1.1c-.6.4-1.2.7-1.9.9l-.5 2.4h-3.2l-.5-2.4c-.7-.2-1.3-.5-1.9-.9l-2.2 1.1-2.2-2.2 1.1-2.2c-.4-.6-.7-1.2-.9-1.9l-2.4-.5v-3.2l2.4-.5c.2-.7.5-1.3.9-1.9L3.6 6.6l2.2-2.2L8 5.5c.6-.4 1.2-.7 1.9-.9l.5-2.4zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"
      />,
    ),
  },
];

/** Resolve the Look setting and put it on <html data-theme>. */
function useTheme() {
  const pref = useApp((s) => s.settings.theme ?? 'auto');
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const t = pref === 'auto' ? (mq.matches ? 'light' : 'dark') : pref;
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f4f3ef' : '#0b0b0c');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
}

export const sectionOf = (t: Tab): Section =>
  t === 'home' ? 'home' : t === 'plan' || t === 'ride' ? 'map' : t === 'group' ? 'crew' : t === 'music' ? 'music' : 'garage';

let lastGarage: Tab = 'garage';

export function goSection(s: Section) {
  const nav = getState().nav;
  const tab: Tab = s === 'home' ? 'home' : s === 'map' ? (nav ? 'ride' : 'plan') : s === 'crew' ? 'group' : s === 'music' ? 'music' : lastGarage;
  setState({ tab });
}

export function App() {
  const ready = useApp((s) => s.ready);
  const tab = useApp((s) => s.tab);
  const toast = useApp((s) => s.toast);
  const nav = useApp((s) => s.nav);
  const onboarded = useApp((s) => s.settings.onboarded);
  const dash = useApp((s) => s.dash);
  const hasRoute = useApp((s) => !!s.plan.route);
  const hasTrip = useApp((s) => !!s.plan.trip);
  // Phones: on the Map section the panel is a bottom sheet over the map.
  const [sheet, setSheet] = useState<'min' | 'half' | 'full'>('half');
  const section = sectionOf(tab);
  if (section === 'garage') lastGarage = tab;
  const v = useVoice();
  useTheme();
  // Starting a ride drops the sheet so the road is what you see.
  const riding = !!nav;
  useEffect(() => {
    if (riding) setSheet('min');
  }, [riding]);
  // A fresh route: show it on the map with its card below.
  useEffect(() => {
    if (hasRoute) setSheet('half');
  }, [hasRoute]);
  // A multi-stop trip is a plan to read: give it the whole screen.
  useEffect(() => {
    if (hasTrip && !riding) setSheet('full');
  }, [hasTrip]);

  useEffect(() => {
    const on = (e: Event) => setSheet((e as CustomEvent).detail);
    window.addEventListener('convoy:sheet', on);
    return () => window.removeEventListener('convoy:sheet', on);
  }, []);

  useEffect(() => {
    loadPersisted().then(() => {
      wireServices();
      applySettings();
      group.tryResume();
    });
  }, []);

  if (!ready)
    return (
      <div className="splash">
        <Logo big animated />
      </div>
    );

  if (dash)
    return (
      <div className="app dash-mode">
        <main className="stage">
          <MapView />
          <DashView />
        </main>
        {toast && <div className={`toast toast-${toast.kind}`} key={toast.id}>{toast.text}</div>}
        <DevicePickers />
      </div>
    );

  const mapSection = section === 'map';
  // Planning gets the whole screen on a phone; the map comes back once there's a route to look at.
  const planFull = tab === 'plan' && !hasRoute && !hasTrip;
  const cycle = () => setSheet((x) => (x === 'min' ? 'half' : x === 'half' ? 'full' : 'min'));

  return (
    <div className={`app sec-${section} sheet-${sheet} ${planFull ? 'plan-full' : ''}`}>
      <aside className={`panel ${mapSection ? `sheet sheet-${sheet}` : 'page'}`}>
        {mapSection && (
          <button className="sheet-grab" aria-label="Resize panel" onClick={cycle}>
            <i />
          </button>
        )}
        <div className="panel-body" key={tab}>
          {tab === 'home' && <HomeView />}
          {tab === 'plan' && <PlanView />}
          {tab === 'ride' && <RideView />}
          {tab === 'group' && <GroupView />}
          {tab === 'music' && <MusicView />}
          {(tab === 'garage' || tab === 'rides' || tab === 'settings') && <GarageView />}
        </div>
      </aside>
      <main className="stage">
        <MapView />
        {nav && mapSection && <RideHud />}
        {!(nav && tab === 'ride') && <SearchBar />}
        <NavOverlay />
        <StatusChips />
      </main>
      <PillNav section={section} onReselect={() => mapSection && cycle()} />
      {v.active && (
        <button
          className={`float-ptt ${v.talking ? 'on' : ''}`}
          onPointerDown={() => voice.ptt(true)}
          onPointerUp={() => voice.ptt(false)}
          onPointerLeave={() => v.talking && voice.ptt(false)}
          aria-label="Hold to talk"
        >
          <Icon.mic />
        </button>
      )}
      {toast && <div className={`toast toast-${toast.kind}`} key={toast.id}>{toast.text}</div>}
      <DevicePickers />
      {!onboarded && <Onboarding />}
      <RideDone />
    </div>
  );
}

/** Grip: a dark bar with a light pill that springs to the active tab. */
function PillNav({ section, onReselect }: { section: Section; onReselect: () => void }) {
  const g = useGroup();
  const nav = useApp((s) => s.nav);
  const dot = (id: Section) =>
    (id === 'crew' && g.room && (g.unread ? 'accent' : 'ok')) || (id === 'map' && nav && 'rec') || null;
  const track = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  // The pill follows the active tab's real box, so the two can never drift apart.
  useLayoutEffect(() => {
    const t = track.current;
    if (!t) return;
    const place = () => {
      const on = t.querySelector<HTMLElement>('.grip-btn.on');
      const p = pill.current;
      if (!on || !p) return;
      // First placement (app launch) is instant; after that the pill slides between tabs.
      const first = !placed.current;
      if (first) p.style.transition = 'none';
      p.style.transform = `translateX(${on.offsetLeft}px)`;
      p.style.width = `${on.offsetWidth}px`;
      if (first) {
        void p.offsetWidth; // commit the jump before turning the slide back on
        p.style.transition = '';
        placed.current = on.offsetWidth > 0;
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(t);
    return () => ro.disconnect();
  }, [section]);
  return (
    <nav className="grip" aria-label="Sections">
      <div className="grip-track" ref={track}>
        <span className="grip-pill" aria-hidden="true" ref={pill} />
        {SECTIONS.map((s) => {
          const on = s.id === section;
          const d = dot(s.id);
          return (
            <button key={s.id} className={`grip-btn ${on ? 'on' : ''}`} onClick={() => (on ? onReselect() : goSection(s.id))} aria-current={on ? 'page' : undefined} aria-label={s.label}>
              {s.icon}
              {on && <b key={s.id}>{s.label}</b>}
              {d && <i className={`grip-dot ${d}`} />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function StatusChips() {
  const g = useGroup();
  const v = useVoice();
  const rec = useApp((s) => s.recording);
  return (
    <div className="chips">
      {rec.active && <span className="chip rec">● {rec.paused ? 'Paused' : 'Recording'}</span>}
      {g.room && (
        <button className="chip clickable" onClick={() => setState({ tab: 'group' })}>
          {g.room.name} · {g.room.members.filter((m) => m.online).length}
        </button>
      )}
      {v.active && <span className={`chip ${v.talking ? 'live' : ''}`}>{v.talking ? 'On air' : 'Voice on'}</span>}
    </div>
  );
}

/** Convoy mark: three riders in staggered formation. */
export function Logo({ big, animated }: { big?: boolean; animated?: boolean }) {
  return (
    <svg className={`logo ${big ? 'big' : ''} ${animated ? 'animated' : ''}`} viewBox="0 0 64 64" role="img" aria-label={BRAND.name}>
      <path className="c1" d="M22 22l10-10 10 10" fill="none" stroke="var(--accent)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="c2" d="M10 38l10-10 10 10" fill="none" stroke="var(--accent)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="c3" d="M34 38l10-10 10 10" fill="none" stroke="var(--sun)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 54h36" stroke="currentColor" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Phone riding card over the map: speed, distance left, arrival, end. */
function RideHud() {
  const nav = useApp((s) => s.nav);
  const fix = useApp((s) => s.fix);
  const units = useApp((s) => s.settings.units);
  const st = nav?.state;
  const kmh = fix?.speedKmh ?? null;
  return (
    <div className="ride-hud">
      <div className="rh-speed">
        <b>{kmh === null ? '–' : Math.round(units === 'imperial' ? kmh / 1.609 : kmh)}</b>
        <small>{units === 'imperial' ? 'mph' : 'km/h'}</small>
      </div>
      <div className="rh-mid">
        <b>{st ? new Date(Date.now() + st.remainingS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</b>
        <small>{st ? `${fmtDist(st.remainingM, units)} · ${fmtDuration(st.remainingS)}` : 'Finding you…'}</small>
      </div>
      <button className="rh-end" onClick={stopNavigation}>End</button>
    </div>
  );
}
