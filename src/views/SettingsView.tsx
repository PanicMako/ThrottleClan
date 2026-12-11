import { useEffect, useState } from 'react';
import { SpotifySetup } from '../components/SpotifySetup';
import { useApp, updateSettings, DEFAULT_SETTINGS, type Settings } from '../state/app';
import { applySettings } from '../state/controller';
import { VoiceMesh } from '../lib/voice';
import { voices, say } from '../lib/speech';
import { Section, Segmented, Toggle, Field } from '../components/ui';
import { MAP_THEMES, migrateTiles } from '../lib/mapStyles';
import { isDesktop } from '../lib/platform';

export function SettingsView() {
  const s = useApp((x) => x.settings);
  const [devs, setDevs] = useState<{ inputs: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }>({ inputs: [], outputs: [] });
  const [vs, setVs] = useState<SpeechSynthesisVoice[]>([]);
  const set = (p: Partial<Settings>) => {
    updateSettings(p);
    applySettings();
  };

  useEffect(() => {
    VoiceMesh.listDevices().then(setDevs).catch(() => {});
    const load = () => setVs(voices());
    load();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = load;
  }, []);

  return (
    <div className="panel-scroll">
      <div className="panel-title">
        <h2>Settings</h2>
      </div>

      <Section title="General">
        <Field label="Appearance">
          <Segmented value={s.theme ?? 'auto'} onChange={(theme) => set({ theme })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Match phone' }]} />
        </Field>
        <Field label="Units">
          <Segmented value={s.units} onChange={(units) => set({ units })} options={[{ value: 'metric', label: 'km · km/h' }, { value: 'imperial', label: 'mi · mph' }]} />
        </Field>
        <Field label="Map style">
          <Segmented value={migrateTiles(s.tiles) === 'day' ? 'night' : migrateTiles(s.tiles)} onChange={(tiles) => set({ tiles })} options={Object.entries(MAP_THEMES).filter(([id]) => id !== 'day').map(([id, p]) => ({ value: id as any, label: p.label }))} />
        </Field>
        <Toggle checked={s.hillshade} onChange={(hillshade) => set({ hillshade })} label="Terrain shading (hills and valleys)" />
        <Toggle checked={s.terrain3d} onChange={(terrain3d) => set({ terrain3d })} label="3D terrain while riding" hint="Tilted, heading-up camera with real elevation. Turn off on slow hardware." />
        <Toggle checked={s.autoRecord} onChange={(autoRecord) => set({ autoRecord })} label="Record rides automatically when navigating" />
        <Toggle checked={s.shareLocation} onChange={(shareLocation) => set({ shareLocation })} label="Share my live location with my group" />
      </Section>

      <Section title="Voice guidance">
        <Toggle checked={s.voiceGuidance} onChange={(voiceGuidance) => set({ voiceGuidance })} label="Spoken turn-by-turn directions" hint="Plays through the system output. Set your headset as the output to hear it in your helmet." />
        <div className="row gap">
          <select className="grow" value={s.guidanceVoice ?? ''} onChange={(e) => set({ guidanceVoice: e.target.value || null })}>
            <option value="">System default voice</option>
            {vs.map((v) => (
              <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
            ))}
          </select>
          <button onClick={() => say('In 400 metres, turn left onto the pass road', 'urgent')}>Test</button>
        </div>
      </Section>

      <Section title="Group voice">
        <Field label="Microphone">
          <select value={s.inputDeviceId} onChange={(e) => set({ inputDeviceId: e.target.value })}>
            <option value="">System default</option>
            {devs.inputs.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>
            ))}
          </select>
        </Field>
        <Field label="Speaker">
          <select value={s.outputDeviceId} onChange={(e) => set({ outputDeviceId: e.target.value })}>
            <option value="">System default</option>
            {devs.outputs.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>{d.label || 'Speaker'}</option>
            ))}
          </select>
        </Field>
        <Field label="Talk mode">
          <Segmented value={s.talkMode} onChange={(talkMode) => set({ talkMode })} options={[{ value: 'ptt', label: 'Push to talk' }, { value: 'vox', label: 'Voice activated' }, { value: 'open', label: 'Open mic' }]} />
        </Field>
        {s.talkMode === 'vox' && (
          <label className="slider-row">
            <span>VOX sensitivity</span>
            <input type="range" min={-70} max={-15} value={s.voxThresholdDb} onChange={(e) => set({ voxThresholdDb: Number(e.target.value) })} />
            <b>{s.voxThresholdDb} dB</b>
          </label>
        )}
        <Toggle checked={s.noiseSuppression} onChange={(noiseSuppression) => set({ noiseSuppression })} label="Wind & noise suppression" />
        <Field label="Push-to-talk key (while app focused)">
          <select value={s.pttKey} onChange={(e) => set({ pttKey: e.target.value })}>
            {['Space', 'KeyT', 'KeyV', 'ShiftRight', 'ControlRight', 'F13', 'F14', 'F15'].map((k) => (
              <option key={k} value={k}>{k.replace('Key', '')}</option>
            ))}
          </select>
        </Field>
        {isDesktop && (
          <>
            <Field label="Global talk toggle shortcut" hint="Works even when the app is in the background. Electron accelerator syntax.">
              <input value={s.pttGlobalShortcut} onChange={(e) => updateSettings({ pttGlobalShortcut: e.target.value })} onBlur={applySettings} />
            </Field>
            <Toggle checked={s.mediaButtonPtt} onChange={(mediaButtonPtt) => set({ mediaButtonPtt })} label="Headset play/pause button toggles talk" hint="Sena/Cardo buttons send media keys over Bluetooth." />
          </>
        )}
        <details>
          <summary>TURN relay (for riders on mobile data)</summary>
          <p className="muted small">Peer-to-peer voice usually works over home and office networks. Carrier NAT on mobile data often needs a TURN relay (coturn, Twilio, Cloudflare…).</p>
          <Field label="TURN URL">
            <input placeholder="turn:turn.example.com:3478" value={s.turnUrl} onChange={(e) => updateSettings({ turnUrl: e.target.value })} onBlur={applySettings} />
          </Field>
          <div className="grid2">
            <Field label="Username">
              <input value={s.turnUser} onChange={(e) => updateSettings({ turnUser: e.target.value })} onBlur={applySettings} />
            </Field>
            <Field label="Credential">
              <input type="password" value={s.turnPass} onChange={(e) => updateSettings({ turnPass: e.target.value })} onBlur={applySettings} />
            </Field>
          </div>
        </details>
      </Section>

      <Section title="Long trips">
        <p className="muted small">Used to plan breaks, fuel, lunch and overnight stops on long rides.</p>
        <div className="grid2">
          <Field label="Break every (min)"><input type="number" min={30} max={300} step={5} value={s.tripBreakEveryMin} onChange={(e) => updateSettings({ tripBreakEveryMin: Number(e.target.value) || 120 })} /></Field>
          <Field label="Break length (min)"><input type="number" min={5} max={90} step={5} value={s.tripBreakMin} onChange={(e) => updateSettings({ tripBreakMin: Number(e.target.value) || 20 })} /></Field>
          <Field label="Tank range (km)"><input type="number" min={60} max={800} step={10} value={s.tripTankKm} onChange={(e) => updateSettings({ tripTankKm: Number(e.target.value) || 250 })} /></Field>
          <Field label="Max riding h/day"><input type="number" min={2} max={14} step={0.5} value={s.tripMaxHours} onChange={(e) => updateSettings({ tripMaxHours: Number(e.target.value) || 8 })} /></Field>
          <Field label="Start riding at"><input type="time" value={s.tripDayStart} onChange={(e) => updateSettings({ tripDayStart: e.target.value })} /></Field>
          <Field label="Stop riding by"><input type="time" value={s.tripRideUntil} onChange={(e) => updateSettings({ tripRideUntil: e.target.value })} /></Field>
          <Field label="Lunch at"><input type="time" value={s.tripLunchAt} disabled={!s.tripLunch} onChange={(e) => updateSettings({ tripLunchAt: e.target.value })} /></Field>
          <Field label="Pace" hint="1.0 = car time"><input type="number" min={0.8} max={1.8} step={0.05} value={s.tripPace} onChange={(e) => updateSettings({ tripPace: Number(e.target.value) || 1.1 })} /></Field>
        </div>
        <Toggle checked={s.tripLunch} onChange={(tripLunch) => updateSettings({ tripLunch })} label="Plan a lunch stop each day" />
        <Toggle checked={s.tripDaylight} onChange={(tripDaylight) => updateSettings({ tripDaylight })} label="Finish each day before sunset" hint="Sunset is calculated for where you'll be that evening." />
      </Section>

      <Section title="Spotify (your library)">
        <SpotifySetup />
      </Section>

      <Section title="Google (search, reviews, map)">
        <p className="muted small">
          Paste your own Google Maps Platform key to make search instant and rank food, coffee and stays by Google reviews. Turn on “Places API (New)” for search and reviews, and “Map Tiles API” if you also want Google’s map (pick it above). Google gives a free monthly quota and bills past it. The key stays on this device.
        </p>
        <Field label="Google Maps key">
          <input type="password" value={s.googleMapsKey} placeholder="Paste your key" onChange={(e) => updateSettings({ googleMapsKey: e.target.value.trim() })} />
        </Field>
      </Section>

      <Section title="Live traffic">
        <p className="muted small">
          Live traffic colours on the map and traffic-aware arrival times use TomTom’s free developer tier (about 2,500 route checks and 50,000 map tiles a day). Create a free key at developer.tomtom.com and paste it here — it stays on this device.
        </p>
        <Field label="TomTom API key">
          <input type="password" value={s.tomtomKey} placeholder="Paste your key" onChange={(e) => updateSettings({ tomtomKey: e.target.value.trim() })} />
        </Field>
        <Toggle checked={s.trafficLayer} onChange={(trafficLayer) => set({ trafficLayer })} label="Show traffic on the map" />
      </Section>

      <Section title="Services">
        <Field label="Routing server (OSRM-compatible)" hint="The public demo server is for light use. Self-host OSRM for heavy use.">
          <input value={s.routingUrl} onChange={(e) => updateSettings({ routingUrl: e.target.value })} />
        </Field>
        <Field label="Search server (Photon-compatible)" hint="Search-as-you-type, nearby places and trip stops.">
          <input value={s.photonUrl} onChange={(e) => updateSettings({ photonUrl: e.target.value })} />
        </Field>
        <button className="ghost" onClick={() => set({ routingUrl: DEFAULT_SETTINGS.routingUrl, geocodeUrl: DEFAULT_SETTINGS.geocodeUrl, photonUrl: DEFAULT_SETTINGS.photonUrl })}>Reset to defaults</button>
      </Section>

      <Section title="For developers">
        <Toggle checked={s.devTools} onChange={(devTools) => updateSettings({ devTools })} label="Route simulator" hint="Adds a “Simulate route” button on the ride screen to test navigation at a desk. Off means the app only ever uses your real location." />
        {s.devTools && (
          <Field label="Simulator cruise speed (km/h)">
            <input type="number" min={20} max={200} value={s.simSpeedKmh} onChange={(e) => updateSettings({ simSpeedKmh: Number(e.target.value) || 80 })} />
          </Field>
        )}
      </Section>

      <p className="muted small center">Convoy 0.1 · Map data © OpenStreetMap contributors · Routing by OSRM</p>
    </div>
  );
}
