// First run in three taps: what you ride → your name → switch on location.
// Car or motorcycle sets break rules, pace and daylight riding for long trips.
import { useState, type ReactElement } from 'react';
import { useApp, updateSettings, setState } from '../state/app';
import { applySettings, setTripVehicle } from '../state/controller';
import { location } from '../lib/location';
import { Icon } from '../components/Icon';
import { Logo } from '../App';
import { BRAND } from '../brand';
import { photo } from '../components/Art';
import { RIDER_COLORS } from '../lib/profile';

type Pick = 'motorcycle' | 'car' | 'crew';

export function Onboarding() {
  const s = useApp((x) => x.settings);
  const loc = useApp((x) => x.locStatus);
  const [step, setStep] = useState(0);
  const [pick, setPick] = useState<Pick>('motorcycle');
  const [name, setName] = useState(s.riderName);
  const [color, setColor] = useState(s.color);

  const finish = () => {
    updateSettings({ riderName: name.trim(), color, onboarded: true });
    applySettings();
    setTripVehicle(pick === 'car' ? 'car' : 'motorcycle');
    setState({ tab: pick === 'crew' ? 'group' : 'home' });
  };
  const next = () => (step < 2 ? setStep(step + 1) : finish());

  const tiles: { id: Pick; label: string; note: string; art: ReactElement }[] = [
    { id: 'motorcycle', label: 'Motorcycle', note: 'Break every 1 h 45', art: <img className="pick-photo" src={photo('vehicle-bike')} alt="" /> },
    { id: 'car', label: 'Car', note: 'Break every 2 h', art: <img className="pick-photo" src={photo('vehicle-car')} alt="" /> },
  ];

  return (
    <div className={`onboard step-${step}`}>
      {step === 0 && <div className="onboard-photo" style={{ backgroundImage: `url(${photo('hero-ghat')})` }} />}
      <div className="onboard-top">
        {step > 0 ? (
          <button className="round" aria-label="Back" onClick={() => setStep(step - 1)}>
            <Icon.back />
          </button>
        ) : (
          <Logo animated />
        )}
        <span className="steps" aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />)}
        </span>
        <button className="link" onClick={finish}>Skip</button>
      </div>

      {step === 0 && (
        <>
          <div className="onboard-sheet-start" />
          <h1 className="onboard-title" key="t0">Every road is<br />better together.</h1>
          <p className="onboard-note">First, what are you riding? We plan breaks, fuel and roads around it.</p>
          <div className="pick-list" role="radiogroup" aria-label="What do you ride?">
            {tiles.map((t) => (
              <button key={t.id} role="radio" aria-checked={pick === t.id} className={`pick ${pick === t.id ? 'on' : ''}`} onClick={() => setPick(t.id)}>
                {t.art}
                <span className="pick-text">
                  <b>{t.label}</b>
                  <small>{t.note}</small>
                </span>
                {pick === t.id && <i className="pick-tick"><Icon.check /></i>}
              </button>
            ))}
          </div>
          <button className={`link pick-crew ${pick === 'crew' ? 'on' : ''}`} onClick={() => (setPick('crew'), setStep(1))}>
            Just joining a friend’s crew? Tap here
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <h1 className="onboard-title" key="t1">What should<br />your crew<br />call you?</h1>
          <div className="ob-me" aria-hidden>
            <span className="ob-avatar" style={{ ['--c' as string]: color }}>{(name.trim() || '?').slice(0, 1).toUpperCase()}</span>
            <span className="ob-tag" style={{ ['--c' as string]: color }}>{name.trim() || 'You'}</span>
          </div>
          <input className="onboard-input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={32} onKeyDown={(e) => e.key === 'Enter' && next()} />
          <p className="onboard-note">Pick your colour. It’s your dot on the crew map.</p>
          <div className="ob-colors" role="radiogroup" aria-label="Your colour on the map">
            {RIDER_COLORS.map((c) => (
              <button key={c} role="radio" aria-checked={color === c} aria-label={`Colour ${c}`} className={color === c ? 'on' : ''} style={{ ['--c' as string]: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1 className="onboard-title" key="t2">Last thing:<br />where are<br />you now?</h1>
          <div className="perm-list">
            <button className={`perm ${loc.state === 'active' ? 'done' : ''}`} onClick={() => location.startSystem()}>
              <i><Icon.pin /></i>
              <span><b>Location</b><small>{loc.state === 'active' ? 'On — thanks!' : loc.state === 'error' ? loc.message : 'For the map, turn-by-turn and your crew'}</small></span>
              {loc.state === 'active' ? <Icon.check /> : <em>Allow</em>}
            </button>
            <div className="perm muted-perm">
              <i><Icon.mic /></i>
              <span><b>Microphone</b><small>Asked later, only when you start crew voice</small></span>
            </div>
          </div>
        </>
      )}

      <button className="cta onboard-go" onClick={next}>
        {step < 2 ? 'Continue' : `Start riding with ${BRAND.name}`}
        <i>{step < 2 ? <Icon.arrow /> : <Icon.check />}</i>
      </button>
      {step === 2 && <button className="link onboard-skip" onClick={finish}>Skip for now</button>}
    </div>
  );
}

