import { useEffect, useRef, useState } from 'react';
import { RIDER_COLORS } from '../lib/profile';
import { useApp, updateSettings, setState, toast, updatePlan, uid } from '../state/app';
import { groupProfile, applySettings, voice, reportHazard, shareRouteWithGroup, planCurrent, sendSos, sosPoint } from '../state/controller';
import { useGroup, useVoice } from '../state/hooks';
import { group } from '../lib/groupClient';
import { desktop, isDesktop } from '../lib/platform';
import { haversine, fmtDist } from '../lib/geo';
import { Segmented, Badge, Field, Meter } from '../components/ui';
import { Icon } from '../components/Icon';
import { HAZARD_ICONS, HAZARD_LABELS } from '../components/hazards';
import { DEFAULT_SERVER_PORT, type HazardKind, type MemberState } from '../../shared/protocol';
import type { TalkMode } from '../lib/voice';

export function GroupView() {
  const g = useGroup();
  return <div className="panel-scroll crew-view">{g.room ? <InRide /> : <Lobby />}</div>;
}

const COLORS = RIDER_COLORS;
/** Soft card colour from a rider's map colour (works in light and dark). */
const tint = (c: string) => `color-mix(in srgb, ${c} 55%, #fff4ec)`;

function Lobby() {
  const settings = useApp((s) => s.settings);
  const g = useGroup();
  const [code, setCode] = useState('');
  const [rideName, setRideName] = useState('Sunday ride');
  const [host, setHost] = useState<{ running: boolean; port?: number; addresses?: string[] } | null>(null);

  useEffect(() => {
    desktop?.server.status().then(setHost);
  }, []);

  const ensureProfile = () => {
    if (!settings.riderName.trim()) {
      toast('Add your name first, so the crew knows who you are', 'error');
      return false;
    }
    applySettings();
    group.setProfile(groupProfile());
    return true;
  };

  const startHost = async () => {
    const res = await desktop!.server.start(DEFAULT_SERVER_PORT);
    setHost(res);
    updateSettings({ serverUrl: `ws://localhost:${res.port}` });
    toast(`Ride server running on port ${res.port}`, 'success');
  };

  return (
    <>
      <header className="page-head">
        <h2>Crew</h2>
        <p className="muted">Ride together. Everyone shows up on the map and can talk hands-free over voice.</p>
      </header>

      <div className="crew-me">
        <span className="avatar" style={{ background: settings.color }}>{(settings.riderName.trim()[0] ?? '?').toUpperCase()}</span>
        <input value={settings.riderName} maxLength={32} onChange={(e) => updateSettings({ riderName: e.target.value })} placeholder="Your name" aria-label="Your name" />
      </div>
      <div className="swatches" role="group" aria-label="Your colour on the map">
        {COLORS.map((c) => (
          <button key={c} className={`swatch ${settings.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => updateSettings({ color: c })} aria-label={`Colour ${c}`} />
        ))}
      </div>

      <div className="crew-start">
        <b>Start a crew</b>
        <span>You lead. Share the code with friends.</span>
        <div className="row gap">
          <input className="grow" value={rideName} onChange={(e) => setRideName(e.target.value)} placeholder="Ride name" aria-label="Ride name" />
          <button className="primary" onClick={() => ensureProfile() && group.create(settings.serverUrl, rideName)} disabled={g.conn === 'connecting'}>
            Start
          </button>
        </div>
      </div>

      <div className="crew-join">
        <b>Got a code?</b>
        <div className="row gap">
          <input className="grow code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} placeholder="KX-42" maxLength={8} aria-label="Crew code" />
          <button className="primary" onClick={() => ensureProfile() && group.join(settings.serverUrl, code)} disabled={code.length < 4 || g.conn === 'connecting'}>
            Join
          </button>
        </div>
      </div>
      {g.conn === 'connecting' && <small className="muted">Connecting…</small>}
      {g.error && <div className="error-box">{g.error}</div>}

      <details className="advanced">
        <summary>Advanced: ride server</summary>
        <Field label="Server address" hint="Everyone in the crew must use the same server.">
          <input value={settings.serverUrl} onChange={(e) => updateSettings({ serverUrl: e.target.value })} />
        </Field>
        {isDesktop && (
          <div className="host-box">
            {host?.running ? (
              <>
                <Badge tone="ok">Hosting on this computer</Badge>
                <small>
                  Riders on the same network join with:
                  {(host.addresses ?? []).map((a) => (
                    <code key={a} className="block">
                      ws://{a}:{host.port}
                    </code>
                  ))}
                </small>
                <button className="xs ghost" onClick={async () => setHost(await desktop!.server.stop())}>
                  Stop hosting
                </button>
              </>
            ) : (
              <button onClick={startHost}>Host a server on this computer</button>
            )}
          </div>
        )}
      </details>
    </>
  );
}

function InRide() {
  const g = useGroup();
  const v = useVoice();
  const settings = useApp((s) => s.settings);
  const fix = useApp((s) => s.fix);
  const plan = useApp((s) => s.plan);
  const pickHazardAt = useApp((s) => s.pickHazardAt);
  const room = g.room!;
  const me = room.members.find((m) => m.id === g.you);
  const isLeader = me?.role === 'leader';
  const [text, setText] = useState('');
  const [hzOpen, setHzOpen] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'nearest' });
    group.markRead();
  }, [room.chat.length]);

  const nameOf = (id: string) => (id === 'system' ? '' : (room.members.find((m) => m.id === id)?.name ?? 'Rider'));
  const distTo = (m: MemberState) => (fix && m.position ? haversine([fix.lat, fix.lng], [m.position.lat, m.position.lng]) : null);
  const sorted = [...room.members].sort((a, b) => (a.role === 'leader' ? -1 : b.role === 'leader' ? 1 : a.joinedAt - b.joinedAt));

  const rideShared = () => {
    const r = room.route!;
    updatePlan({
      mode: 'ab',
      style: 'fastest',
      name: r.name,
      waypoints: r.waypoints.map((p, i) => ({ id: uid(), point: p, label: i === 0 ? 'Start' : i === r.waypoints.length - 1 ? 'Destination' : `Via ${i}` })),
    });
    setState({ tab: 'plan' });
    void planCurrent();
  };
  const share = () => {
    const text = `Join my ride "${room.name}" on Convoy with code ${room.code}`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else navigator.clipboard?.writeText(room.code).then(() => toast('Code copied', 'success'));
  };
  const report = (k: HazardKind) => {
    reportHazard(k, pickHazardAt ?? undefined, '');
    setHzOpen(false);
  };

  const card = (m: MemberState, big: boolean) => {
    const d = distTo(m);
    const peer = v.peers[m.id];
    const status = m.talking
      ? null
      : !m.online
        ? 'Offline'
        : m.id === g.you
          ? 'You'
          : d !== null
            ? `${fmtDist(d, settings.units)} away`
            : m.position?.speedKmh != null
              ? `${Math.round(m.position.speedKmh)} km/h`
              : 'Online';
    return (
      <div key={m.id} className={`ccard ${big ? 'big' : ''} ${m.online ? '' : 'offline'}`} style={{ background: tint(m.color) }}>
        <span className="tile">{(m.name[0] ?? '?').toUpperCase()}</span>
        {m.role !== 'rider' && <em className="role">{m.role}</em>}
        <b>{m.name}</b>
        {m.talking ? (
          <span className="live">
            <i className="wave"><u /><u /><u /><u /></i>Talking
          </span>
        ) : (
          <span>{status}</span>
        )}
        {big && (m.headset || m.bike) && <em className="gear">{[m.bike, m.headset].filter(Boolean).join(' · ')}</em>}
        {peer && m.id !== g.you && (
          <button className="ccard-mute" onClick={() => voice.setPeerVolume(m.id, peer.volume, !peer.muted)} aria-label={peer.muted ? `Unmute ${m.name}` : `Mute ${m.name}`}>
            {peer.muted ? '🔇' : '🔊'}
          </button>
        )}
        {isLeader && m.id !== g.you && (
          <select className="ccard-role" value={m.role} onChange={(e) => group.setRole(m.id, e.target.value as MemberState['role'])} aria-label={`Role for ${m.name}`}>
            <option value="rider">Rider</option>
            <option value="sweep">Sweep</option>
            <option value="leader">Make leader</option>
          </select>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="crew-head">
        <div>
          <h2>{room.name}</h2>
          <small className={g.conn === 'online' ? 'ok-text' : 'warn-text'}>
            {g.conn === 'online' ? `${room.members.filter((m) => m.online).length} online${g.latencyMs !== null ? ` · ${g.latencyMs} ms` : ''}` : g.conn}
          </small>
        </div>
        <button className="code-chip" onClick={share} aria-label={`Share crew code ${room.code}`}>
          {room.code} <Icon.share />
        </button>
      </header>

      <div className="crew-grid">
        <div className="crew-cards">
          {sorted[0] && card(sorted[0], true)}
          <div className="two">{sorted.slice(1).map((m) => card(m, false))}</div>
        </div>
        <div className="fab" aria-label="Crew actions">
          <button
            className={`f inv ${v.talking ? 'on' : ''}`}
            aria-label={v.active ? 'Hold to talk' : 'Join voice'}
            onClick={() => !v.active && voice.start()}
            onPointerDown={() => v.active && voice.ptt(true)}
            onPointerUp={() => v.active && voice.ptt(false)}
            onPointerLeave={() => v.talking && voice.ptt(false)}
          >
            <Icon.mic />
          </button>
          <button className={`f ${hzOpen ? 'on' : ''}`} aria-label="Report a hazard" onClick={() => setHzOpen(!hzOpen)}>
            <Icon.bolt />
            {room.hazards.length > 0 && <em>{room.hazards.length}</em>}
          </button>
          <button className="f" aria-label="Ask everyone to regroup" onClick={() => group.chat('Regroup at next safe stop', 'regroup')}>
            <Icon.regroup />
          </button>
          <button className="f sos" aria-label="Send SOS" onClick={() => confirm('Send SOS with your position to the crew?') && void sendSos()}>
            SOS
          </button>
        </div>
      </div>

      {hzOpen && (
        <div className="hz-pick">
          <b>{pickHazardAt ? 'What’s at the picked point?' : 'What’s on the road here?'}</b>
          <div className="hz-grid">
            {(Object.keys(HAZARD_LABELS) as HazardKind[]).map((k) => (
              <button key={k} onClick={() => report(k)} disabled={!fix && !pickHazardAt}>
                <span>{HAZARD_ICONS[k]}</span>
                {HAZARD_LABELS[k]}
              </button>
            ))}
          </div>
          {!fix && !pickHazardAt && <small className="muted">Turn on location, or long-press the map to pick a spot.</small>}
        </div>
      )}

      <div className={`voice-card ${v.active ? 'on' : ''}`}>
        {!v.active ? (
          <>
            <span>
              <b>Crew voice is off</b>
              <small>Hands-free voice with any earphones or helmet speakers.</small>
            </span>
            <button className="accent" onClick={() => voice.start()}>Join voice</button>
          </>
        ) : (
          <>
            <span>
              <b>{v.talking ? 'You’re on air' : 'Voice on'}</b>
              <Meter value={(v.micLevel + 70) / 60} />
            </span>
            <button className="ghost" onClick={() => voice.stop()}>Leave</button>
          </>
        )}
      </div>
      {v.active && (
        <Segmented<TalkMode>
          value={settings.talkMode}
          onChange={(talkMode) => {
            updateSettings({ talkMode });
            applySettings();
          }}
          options={[
            { value: 'ptt', label: 'Hold to talk' },
            { value: 'vox', label: 'When I speak' },
            { value: 'open', label: 'Always on' },
          ]}
        />
      )}
      {v.error && <div className="error-box">{v.error}</div>}

      <h3 className="h-sec">Route</h3>
      {room.route ? (
        <button className="route-row" onClick={rideShared}>
          <span>
            <b>{room.route.name}</b>
            <small>{fmtDist(room.route.distanceM, settings.units)} · from {nameOf(room.route.sharedBy)}</small>
          </span>
          <i><Icon.arrow /></i>
        </button>
      ) : (
        <p className="muted small">{isLeader ? 'Plan a route, then share it here.' : 'Waiting for the leader to share a route.'}</p>
      )}
      {isLeader && plan.route && (
        <button className="full" onClick={() => (shareRouteWithGroup(plan.route!, plan.name || 'Group route'), toast('Route shared', 'success'))}>
          Share my planned route
        </button>
      )}

      {room.hazards.length > 0 && (
        <>
          <h3 className="h-sec">On the road</h3>
          {room.hazards.map((h) => (
            <div key={h.id} className="list-item">
              <span className="hazard-icon">{HAZARD_ICONS[h.kind]}</span>
              <div className="grow">
                <b>{HAZARD_LABELS[h.kind]}</b>
                <small>
                  {h.note && `${h.note} · `}
                  {nameOf(h.by)} · {new Date(h.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {fix ? ` · ${fmtDist(haversine([fix.lat, fix.lng], [h.lat, h.lng]), settings.units)}` : ''}
                </small>
              </div>
              <button className="icon" onClick={() => group.clearHazard(h.id)} aria-label="Clear hazard">✕</button>
            </div>
          ))}
        </>
      )}

      <h3 className="h-sec">Chat</h3>
      <div className="chat">
        {room.chat.map((c) => (
          <div key={c.id} className={`msg msg-${c.kind} ${c.from === g.you ? 'mine' : ''}`}>
            {c.kind !== 'system' && <b>{nameOf(c.from)}</b>}
            {c.kind === 'sos' && '🚨 SOS: '}
            {c.kind === 'regroup' && '⟲ '}
            <span>{c.text}</span>
            {c.kind === 'sos' && <SosMapButton text={c.text} from={c.from} name={nameOf(c.from)} />}
            <time>{new Date(c.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          </div>
        ))}
        <div ref={chatEnd} />
      </div>
      <form
        className="chat-send"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) group.chat(text.trim());
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the crew" maxLength={500} aria-label="Message" />
        <button type="submit" className="round inv" aria-label="Send">
          <Icon.arrow />
        </button>
      </form>
      <button className="link" onClick={() => confirm('Leave this crew?') && (voice.stop(), group.leave())}>
        Leave crew
      </button>
    </>
  );
}

function SosMapButton({ text, from, name }: { text: string; from: string; name: string }) {
  const at = sosPoint(text, from);
  if (!at) return null;
  return (
    <button
      className="xs sos-map"
      onClick={() => {
        setState({ place: { id: `sos:${from}`, name: `SOS · ${name || 'Rider'}`, detail: `${at[0].toFixed(5)}, ${at[1].toFixed(5)}`, point: at, category: 'sos', kind: 'sos' }, follow: false });
        window.dispatchEvent(new CustomEvent('convoy:sheet', { detail: 'sheet-min' }));
      }}
    >
      📍 Show on map
    </button>
  );
}
