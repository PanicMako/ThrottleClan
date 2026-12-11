// Chooser dialogs for Web Bluetooth / Web Serial (Electron forwards the
// discovered device lists here) and Bluetooth pairing prompts.
import { useEffect, useState } from 'react';
import { desktop } from '../lib/platform';

type Dev = { id: string; name: string };

export function DevicePickers() {
  const [bt, setBt] = useState<Dev[] | null>(null);
  const [serial, setSerial] = useState<Dev[] | null>(null);
  const [pairing, setPairing] = useState<{ kind: string; pin?: string } | null>(null);
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (!desktop) return;
    const a = desktop.bluetooth.onDevices((list) => setBt(list));
    const b = desktop.serial.onDevices((list) => setSerial(list));
    const c = desktop.bluetooth.onPairing((p) => setPairing(p));
    return () => {
      a();
      b();
      c();
    };
  }, []);

  const chooseBt = (id: string) => {
    desktop?.bluetooth.choose(id);
    setBt(null);
  };
  const chooseSerial = (id: string) => {
    desktop?.serial.choose(id);
    setSerial(null);
  };

  const likely = (n: string) => /sena|cardo|packtalk|freecom|spirit|50s|50r|30k|srl|spider|outrush|tc-sim/i.test(n);

  return (
    <>
      {bt && (
        <div className="modal-back">
          <div className="modal">
            <h3>Choose your headset</h3>
            <p className="muted small">Scanning… Put the headset in pairing mode if it doesn't appear.</p>
            <div className="device-list">
              {bt.length === 0 && <div className="scanning"><span className="spinner" /> Looking for devices</div>}
              {[...bt].sort((x, y) => Number(likely(y.name)) - Number(likely(x.name))).map((d) => (
                <button key={d.id} className={`device-row ${likely(d.name) ? 'likely' : ''}`} onClick={() => chooseBt(d.id)}>
                  <span>🎧</span>
                  <b>{d.name}</b>
                  {likely(d.name) && <small>motorcycle intercom</small>}
                </button>
              ))}
            </div>
            <button className="ghost full" onClick={() => chooseBt('')}>Cancel</button>
          </div>
        </div>
      )}
      {serial && (
        <div className="modal-back">
          <div className="modal">
            <h3>Choose your GPS receiver</h3>
            <div className="device-list">
              {serial.length === 0 && <div className="scanning">No serial ports found. Plug in your USB GPS.</div>}
              {serial.map((d) => (
                <button key={d.id} className="device-row" onClick={() => chooseSerial(d.id)}>
                  <span>🛰</span>
                  <b>{d.name}</b>
                </button>
              ))}
            </div>
            <button className="ghost full" onClick={() => chooseSerial('')}>Cancel</button>
          </div>
        </div>
      )}
      {pairing && (
        <div className="modal-back">
          <div className="modal">
            <h3>Bluetooth pairing</h3>
            {pairing.kind === 'providePin' ? (
              <>
                <p>Enter the PIN for the device (often 0000).</p>
                <input value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
              </>
            ) : (
              <p>
                Confirm pairing{pairing.pin ? (
                  <>
                    {' '}with code <b>{pairing.pin}</b>
                  </>
                ) : null}
                ?
              </p>
            )}
            <div className="row gap">
              <button className="primary grow" onClick={() => (desktop?.bluetooth.respondPairing({ confirmed: true, pin: pin || undefined }), setPairing(null), setPin(''))}>
                Pair
              </button>
              <button className="ghost" onClick={() => (desktop?.bluetooth.respondPairing({ confirmed: false }), setPairing(null))}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
