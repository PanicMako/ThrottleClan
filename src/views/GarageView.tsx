// Garage: your vehicle and the settings people actually change, as plain
// rows. Every other setting is one tap deeper.
import type { ReactNode } from 'react';
import { useApp, setState, updateSettings } from '../state/app';
import { applySettings, setTripVehicle } from '../state/controller';
import { Icon } from '../components/Icon';
import { vehicleEmoji } from '../components/Art';
import { ProfileView } from './ProfileView';
import { SettingsView } from './SettingsView';

const TITLES: Record<string, string> = { rides: 'My rides', settings: 'All settings' };

export function GarageView() {
  const tab = useApp((s) => s.tab);
  if (tab === 'garage') return <Overview />;
  if (tab === 'rides') return <ProfileView />;
  return (
    <div className="garage">
      <header className="sub-top">
        <button className="round" aria-label="Back to garage" onClick={() => setState({ tab: 'garage' })}>
          <Icon.back />
        </button>
        <b>{TITLES[tab]}</b>
        <span style={{ width: 48 }} />
      </header>
      {tab === 'settings' && <SettingsView />}
    </div>
  );
}

function Overview() {
  const s = useApp((x) => x.settings);
  const car = s.tripVehicle === 'car';
  const brk = s.tripBreakEveryMin;
  const fmtBreak = (m: number) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  const setBreak = (d: number) => updateSettings({ tripBreakEveryMin: Math.min(240, Math.max(45, brk + d)) });
  const set = (p: Partial<typeof s>) => (updateSettings(p), applySettings());

  return (
    <div className="garage-home">
      <header className="garage-head">
        <h2>Garage</h2>
      </header>

      {/* You: tap to open your profile, rides and photos. */}
      <button className="me-card" onClick={() => setState({ tab: 'rides' })}>
        <span className="me-av" style={{ ['--c' as string]: s.color }}>{(s.riderName.trim() || '?').slice(0, 1).toUpperCase()}</span>
        <span className="me-txt">
          <b>{s.riderName.trim() || 'Add your name'}</b>
          <small>Profile, ride log and photos</small>
        </span>
        <Icon.chevron />
      </button>

      <div className="vcard">
        <div className="vph emo">
          <span className="v-emo" aria-hidden>{vehicleEmoji(car ? 'car' : 'motorcycle')}</span>
          <div className="vtype" role="group" aria-label="Vehicle type">
            <button className={!car ? 'on' : ''} onClick={() => setTripVehicle('motorcycle')} aria-pressed={!car}>
              <span aria-hidden>🏍️</span> Bike
            </button>
            <button className={car ? 'on' : ''} onClick={() => setTripVehicle('car')} aria-pressed={car}>
              <span aria-hidden>🚙</span> Car
            </button>
          </div>
          <label className="vname-wrap">
            <small>Your {car ? 'car' : 'bike'}</small>
            <input className="vname" value={s.bike} placeholder={car ? 'Tap to name your car' : 'Tap to name your bike'} maxLength={48} onChange={(e) => updateSettings({ bike: e.target.value })} aria-label="Vehicle name" />
          </label>
        </div>
        <div className="vstats">
          <span>
            <b>{s.tripTankKm} km</b>on a tank
          </span>
          <span>
            <b>{fmtBreak(brk)}</b>break every
          </span>
          <span>
            <b>{s.tripDaylight ? 'Daylight' : 'Any time'}</b>riding
          </span>
        </div>
      </div>

      <div className="group">
        <Row icon={<Icon.sun />} tone="amber">
          <b className="f1">Look</b>
          <div className="seg3" role="group" aria-label="Look">
            {(['light', 'dark', 'auto'] as const).map((t) => (
              <button key={t} className={(s.theme ?? 'auto') === t ? 'on' : ''} onClick={() => updateSettings({ theme: t })}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </Row>
        <Row icon={<Icon.fuel />} tone="violet">
          <b className="f1">Break every</b>
          <div className="stepper">
            <button aria-label="Shorter" onClick={() => setBreak(-15)}>−</button>
            <span>{fmtBreak(brk)}</span>
            <button aria-label="Longer" onClick={() => setBreak(15)}>+</button>
          </div>
        </Row>
        <Row icon={<Icon.pin />} tone="green">
          <b className="f1">Share my location with the crew</b>
          <Toggle on={s.shareLocation} onChange={(v) => set({ shareLocation: v })} label="Share my location" />
        </Row>
        <Row icon={<Icon.mic />} tone="pink">
          <b className="f1">Spoken directions</b>
          <Toggle on={s.voiceGuidance} onChange={(v) => set({ voiceGuidance: v })} label="Spoken directions" />
        </Row>
        <Row icon={<Icon.dash />} tone="blue">
          <b className="f1">Units</b>
          <div className="seg3" role="group" aria-label="Units">
            <button className={s.units === 'metric' ? 'on' : ''} onClick={() => set({ units: 'metric' })}>km</button>
            <button className={s.units === 'imperial' ? 'on' : ''} onClick={() => set({ units: 'imperial' })}>miles</button>
          </div>
        </Row>
      </div>

      <div className="group">
        <Row icon={<Icon.history />} tone="amber" onClick={() => setState({ tab: 'rides' })}>
          <b className="f1">Profile, rides &amp; photos</b>
          <Icon.arrow />
        </Row>
        <Row icon={<Icon.gear />} tone="grey" onClick={() => setState({ tab: 'settings' })}>
          <b className="f1">All settings</b>
          <Icon.arrow />
        </Row>
      </div>
    </div>
  );
}

function Row({ icon, tone, children, onClick }: { icon: ReactNode; tone: string; children: ReactNode; onClick?: () => void }) {
  const body = (
    <>
      <i className={`ic tone-${tone}`}>{icon}</i>
      {children}
    </>
  );
  return onClick ? (
    <button className="grow-row" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="grow-row">{body}</div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={`tog ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}
