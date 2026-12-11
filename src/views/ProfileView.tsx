// Your profile, Strava-style: level, badges, your year, a photo wall and every
// ride or trip you've done. Each one is Private or Public, and you can add
// photos to any of them or log a past trip by hand.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp, getState, setState, updateSettings, toast } from '../state/app';
import { updateRide, deleteRide, exportRideGpx, logTrip } from '../state/controller';
import { fmtDist, fmtDuration, fmtSpeed } from '../lib/geo';
import type { Ride } from '../lib/recorder';
import { savePhotos, deletePhotos, usePhotoUrl, photoBlob } from '../lib/photos';
import { levelFor, badgesFor, monthsKm, routePath, VIS, type Visibility, RIDER_COLORS } from '../lib/profile';
import { Icon } from '../components/Icon';
import { vehicleEmoji } from '../components/Art';
import { resetApp } from '../lib/platform';

const COLORS = RIDER_COLORS;
const MONTHS = 'JFMAMJJASOND'.split('');
const km = (m: number, units: 'metric' | 'imperial') => (m < 1000 ? (units === 'imperial' ? '0 mi' : '0 km') : fmtDist(m, units));
const dateStr = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function ProfileView() {
  const s = useApp((x) => x.settings);
  const rides = useApp((x) => x.rides);
  const [open, setOpen] = useState<string | null>(() => getState().openRide);
  useEffect(() => {
    if (getState().openRide) setState({ openRide: null });
  }, []);
  const [logging, setLogging] = useState(false);
  const [filter, setFilter] = useState<'all' | Visibility>('all');
  const units = s.units;

  const totals = useMemo(() => {
    const km = rides.reduce((a, r) => a + r.stats.distanceM, 0) / 1000;
    const hours = rides.reduce((a, r) => a + r.stats.movingS, 0) / 3600;
    const longest = rides.reduce((a, r) => Math.max(a, r.stats.distanceM), 0);
    return { km, hours, longest };
  }, [rides]);
  const level = levelFor(totals.km);
  const badges = useMemo(() => badgesFor(rides), [rides]);
  const months = useMemo(() => monthsKm(rides), [rides]);
  const maxMonth = Math.max(1, ...months);
  const allPhotos = rides.flatMap((r) => (r.photos ?? []).map((p) => ({ p, r: r.id })));
  const list = filter === 'all' ? rides : rides.filter((r) => (r.visibility ?? 'private') === filter);
  const name = s.riderName.trim();
  const sinceRide = rides.length ? rides[rides.length - 1].startedAt : null;

  const ride = rides.find((r) => r.id === open);
  if (ride) return <RideDetail ride={ride} onBack={() => setOpen(null)} />;
  if (logging) return <LogTrip onDone={(id) => (setLogging(false), id && setOpen(id))} />;

  return (
    <div className="profile">
      <header className="sub-top">
        <button className="round" aria-label="Back" onClick={() => setState({ tab: 'home' })}>
          <Icon.back />
        </button>
        <b>Profile</b>
        <button className="round" aria-label="Settings" onClick={() => setState({ tab: 'garage' })}>
          <Icon.garage />
        </button>
      </header>

      <section className="pf-hero">
        <div className="pf-cover">{allPhotos[0] ? <PhotoImg id={allPhotos[0].p} /> : <span className="pf-cover-emo" aria-hidden>{vehicleEmoji(s.tripVehicle)}</span>}</div>
        <div className="pf-id">
          <span className="pf-avatar" style={{ ['--c' as string]: s.color }}>{(name || '?').slice(0, 1).toUpperCase()}</span>
          <input className="pf-name" value={s.riderName} placeholder="Your name" maxLength={32} onChange={(e) => updateSettings({ riderName: e.target.value })} aria-label="Your name" />
          <input className="pf-bio" value={s.bio} placeholder="Add a line about how you ride" maxLength={80} onChange={(e) => updateSettings({ bio: e.target.value })} aria-label="Bio" />
          <small className="muted">
            {s.bike || (s.tripVehicle === 'car' ? 'Car' : 'Motorcycle')}
            {sinceRide ? ` · riding since ${new Date(sinceRide).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : ''}
          </small>
          <div className="pf-colors" role="group" aria-label="Your colour">
            {COLORS.map((c) => (
              <button key={c} className={s.color === c ? 'on' : ''} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => updateSettings({ color: c })} />
            ))}
          </div>
        </div>
      </section>

      <section className="pf-level">
        <span className="pf-lv-emoji">{level.emoji}</span>
        <div className="f1">
          <b>Level {level.n} · {level.name}</b>
          <div className="pf-bar"><i style={{ width: `${level.progress * 100}%` }} /></div>
          <small className="muted">{level.next ? `${level.toNext.toLocaleString()} km to ${level.next.name} ${level.next.emoji}` : 'Top level. Respect.'}</small>
        </div>
      </section>

      <div className="pf-stats">
        <Tile v={km(totals.km * 1000, units)} l="ridden" />
        <Tile v={String(rides.length)} l={rides.length === 1 ? 'ride' : 'rides'} />
        <Tile v={`${Math.round(totals.hours)} h`} l="riding" />
        <Tile v={km(totals.longest, units)} l="longest" />
      </div>

      <div className="pf-actions">
        <button className="cta" onClick={() => setLogging(true)}>＋ Log a trip</button>
        <button className="pill-btn" onClick={() => void shareProfile(name, totals.km, rides)}>
          <Icon.share /> Share profile
        </button>
      </div>

      <h3 className="pf-h">Badges <small className="muted">{badges.filter((b) => b.got).length}/{badges.length}</small></h3>
      <div className="pf-badges">
        {badges.map((b) => (
          <button key={b.id} className={`pf-badge ${b.got ? 'got' : ''}`} onClick={() => toast(b.got ? `${b.emoji} ${b.name}: earned` : `🔒 ${b.name}: ${b.how}`, 'info')}>
            <span>{b.emoji}</span>
            <small>{b.name}</small>
          </button>
        ))}
      </div>

      <h3 className="pf-h">{new Date().getFullYear()} in kilometres</h3>
      <div className="pf-months" aria-label="Kilometres per month">
        {months.map((v, i) => (
          <div key={i} className={i === new Date().getMonth() ? 'now' : ''}>
            <i style={{ height: `${Math.max(4, (v / maxMonth) * 100)}%`, opacity: v ? 1 : 0.25 }} title={`${v} km`} />
            <small>{MONTHS[i]}</small>
          </div>
        ))}
      </div>

      {allPhotos.length > 0 && (
        <>
          <h3 className="pf-h">Photos <small className="muted">{allPhotos.length}</small></h3>
          <div className="pf-wall">
            {allPhotos.slice(0, 9).map(({ p, r }) => (
              <button key={p} onClick={() => setOpen(r)} aria-label="Open ride">
                <PhotoImg id={p} />
              </button>
            ))}
          </div>
        </>
      )}

      <div className="pf-listhead">
        <h3 className="pf-h">Rides &amp; trips</h3>
        <div className="pf-chips">
          {(['all', 'public', 'private'] as const).map((f) => (
            <button key={f} className={`sb-chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : `${VIS[f].icon} ${VIS[f].label}`}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 && (
        <div className="pf-empty">
          <span>🏍️</span>
          <b>{rides.length ? 'Nothing here yet' : 'Your rides land here'}</b>
          <small className="muted">Rides save themselves when you navigate. You can also log a past trip and add its photos.</small>
        </div>
      )}
      <div className="pf-rides">
        {list.map((r) => (
          <RideCard key={r.id} r={r} onOpen={() => setOpen(r.id)} />
        ))}
      </div>

      <h3 className="pf-h">Privacy</h3>
      <div className="group">
        <div className="grow-row">
          <b className="f1">New rides are</b>
          <div className="seg3">
            {(['private', 'public'] as const).map((v) => (
              <button key={v} className={s.rideVisibility === v ? 'on' : ''} onClick={() => updateSettings({ rideVisibility: v })}>{VIS[v].icon} {VIS[v].label}</button>
            ))}
          </div>
        </div>
      </div>

      <h3 className="pf-h">Account</h3>
      <div className="group pf-danger">
        <button className="grow-row" onClick={() => confirm('Sign out and start over from the welcome screen? Your rides and photos stay on this phone.') && void resetApp(false)}>
          <span className="f1"><b>Sign out &amp; start over</b><small className="muted">Back to the welcome screen. Rides and photos are kept.</small></span>
          <span aria-hidden>↩</span>
        </button>
        <button className="grow-row bad" onClick={() => confirm('Erase everything on this phone: settings, saved routes, rides and photos? This cannot be undone.') && void resetApp(true)}>
          <span className="f1"><b>Erase everything</b><small className="muted">Deletes all rides, photos and settings from this phone.</small></span>
          <span aria-hidden>🗑</span>
        </button>
      </div>
    </div>
  );
}

function Tile({ v, l }: { v: string; l: string }) {
  return (
    <div className="pf-tile">
      <b>{v}</b>
      <small>{l}</small>
    </div>
  );
}

function PhotoImg({ id }: { id: string }) {
  const url = usePhotoUrl(id);
  return url ? <img src={url} alt="" /> : <span className="ph-wait" />;
}

function RouteThumb({ r }: { r: Ride }) {
  const d = useMemo(() => routePath(r.points as any, 120, 72), [r.points]);
  return (
    <svg className="route-thumb" viewBox="0 0 120 72" aria-hidden>
      {d ? <path d={d} /> : <text x="60" y="42" textAnchor="middle">{r.manual ? '🧳' : '🏍️'}</text>}
    </svg>
  );
}

function RideCard({ r, onOpen }: { r: Ride; onOpen: () => void }) {
  const units = useApp((x) => x.settings.units);
  const vis = VIS[r.visibility ?? 'private'];
  const cover = r.photos?.[0];
  return (
    <button className="pf-ride" onClick={onOpen}>
      <div className="pf-ride-art">{cover ? <PhotoImg id={cover} /> : <RouteThumb r={r} />}</div>
      <div className="pf-ride-txt">
        <b>{r.name}</b>
        <small className="muted">
          {dateStr(r.startedAt)}
          {r.manual && r.endedAt - r.startedAt > 86400000 ? ` · ${Math.round((r.endedAt - r.startedAt) / 86400000)} days` : ''}
        </small>
        <span className="pf-ride-facts">
          <span>{fmtDist(r.stats.distanceM, units)}</span>
          {!r.manual && <span>{fmtDuration(r.stats.movingS)}</span>}
          {(r.photos?.length ?? 0) > 0 && <span>📸 {r.photos!.length}</span>}
        </span>
      </div>
      <span className="pf-vis" title={vis.label}>{vis.icon}</span>
    </button>
  );
}

function RideDetail({ ride: r, onBack }: { ride: Ride; onBack: () => void }) {
  const units = useApp((x) => x.settings.units);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const vis = r.visibility ?? 'private';

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids = await savePhotos(files);
      updateRide(r.id, { photos: [...(r.photos ?? []), ...ids] });
      toast(`Added ${ids.length} photo${ids.length === 1 ? '' : 's'}`, 'success');
    } catch {
      toast('Could not save those photos', 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = (id: string) => {
    void deletePhotos([id]);
    updateRide(r.id, { photos: (r.photos ?? []).filter((p) => p !== id) });
  };

  return (
    <div className="profile">
      <header className="sub-top">
        <button className="round" aria-label="Back to profile" onClick={onBack}>
          <Icon.back />
        </button>
        <b>{r.manual ? 'Trip' : 'Ride'}</b>
        <span style={{ width: 48 }} />
      </header>

      <div className="rd-photos">
        {(r.photos ?? []).map((p, i) => (
          <figure key={p}>
            <PhotoImg id={p} />
            {i === 0 && <figcaption>Cover</figcaption>}
            <button className="rd-x" aria-label="Remove photo" onClick={() => confirm('Remove this photo?') && remove(p)}>×</button>
          </figure>
        ))}
        <button className="rd-add" onClick={() => pick.current?.click()} disabled={busy}>
          <span>{busy ? '…' : '📷'}</span>
          <b>{busy ? 'Saving' : 'Add photos'}</b>
        </button>
        <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => (void add(e.target.files), (e.target.value = ''))} />
      </div>

      <input className="rd-name" value={r.name} maxLength={60} onChange={(e) => updateRide(r.id, { name: e.target.value })} aria-label="Name" />
      <small className="muted rd-date">
        {dateStr(r.startedAt)}
        {r.from || r.to ? ` · ${[r.from, r.to].filter(Boolean).join(' → ')}` : ''}
      </small>
      <textarea className="rd-note" placeholder="How was it? Roads, food, people…" value={r.note ?? ''} maxLength={600} onChange={(e) => updateRide(r.id, { note: e.target.value })} />

      <div className="rd-vis">
        {(['private', 'public'] as const).map((v) => (
          <button key={v} className={vis === v ? 'on' : ''} onClick={() => updateRide(r.id, { visibility: v })}>
            <span>{VIS[v].icon}</span>
            <b>{VIS[v].label}</b>
            <small>{VIS[v].hint}</small>
          </button>
        ))}
      </div>

      <div className="pf-stats">
        <Tile v={fmtDist(r.stats.distanceM, units)} l="distance" />
        {!r.manual && <Tile v={fmtDuration(r.stats.movingS)} l="moving" />}
        {!r.manual && <Tile v={fmtSpeed(r.stats.avgMovingKmh, units)} l="average" />}
        {!r.manual && <Tile v={fmtSpeed(r.stats.maxSpeedKmh, units)} l="top speed" />}
        {r.manual && <Tile v={`${Math.max(1, Math.round((r.endedAt - r.startedAt) / 86400000))}`} l="days" />}
      </div>
      {r.points.length > 1 && (
        <div className="rd-route">
          <RouteThumb r={r} />
        </div>
      )}

      <div className="rd-actions">
        {vis === 'public' ? (
          <button className="cta" onClick={() => void shareRide(r)}><Icon.share /> Share</button>
        ) : (
          <button className="cta ghosty" onClick={() => updateRide(r.id, { visibility: 'public' })}>🌍 Make public to share</button>
        )}
        {r.points.length > 1 && <button className="pill-btn" onClick={() => void exportRideGpx(r)}>GPX</button>}
        <button className="pill-btn bad" onClick={() => confirm(`Delete “${r.name}” and its photos?`) && (deleteRide(r.id), onBack())}>Delete</button>
      </div>
    </div>
  );
}

function LogTrip({ onDone }: { onDone: (id?: string) => void }) {
  const [f, setF] = useState({ name: '', from: '', to: '', date: new Date().toISOString().slice(0, 10), days: 1, km: '' });
  const [files, setFiles] = useState<FileList | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    setBusy(true);
    const ride = logTrip({ name: f.name.trim(), from: f.from.trim() || undefined, to: f.to.trim() || undefined, startedAt: new Date(`${f.date}T08:00`).getTime(), days: f.days, km: Number(f.km) || 0 });
    if (files?.length) updateRide(ride.id, { photos: await savePhotos(files).catch(() => []) });
    toast('Trip saved to your profile', 'success');
    onDone(ride.id);
  };
  return (
    <div className="profile">
      <header className="sub-top">
        <button className="round" aria-label="Cancel" onClick={() => onDone()}>
          <Icon.back />
        </button>
        <b>Log a trip</b>
        <span style={{ width: 48 }} />
      </header>
      <div className="lt-form">
        <Labeled l="Call it">
          <input value={f.name} placeholder="Goa with the boys" maxLength={60} onChange={(e) => set({ name: e.target.value })} />
        </Labeled>
        <div className="lt-two">
          <Labeled l="From">
            <input value={f.from} placeholder="Pune" onChange={(e) => set({ from: e.target.value })} />
          </Labeled>
          <Labeled l="To">
            <input value={f.to} placeholder="Goa" onChange={(e) => set({ to: e.target.value })} />
          </Labeled>
        </div>
        <div className="lt-two">
          <Labeled l="Started">
            <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
          </Labeled>
          <Labeled l="Days">
            <div className="stepper">
              <button onClick={() => set({ days: Math.max(1, f.days - 1) })} aria-label="Fewer days">−</button>
              <b>{f.days}</b>
              <button onClick={() => set({ days: Math.min(60, f.days + 1) })} aria-label="More days">+</button>
            </div>
          </Labeled>
        </div>
        <Labeled l="Distance (km)">
          <input inputMode="numeric" value={f.km} placeholder="450" onChange={(e) => set({ km: e.target.value.replace(/[^\d.]/g, '') })} />
        </Labeled>
        <label className="lt-photos">
          <span>📷</span>
          <b>{files?.length ? `${files.length} photo${files.length === 1 ? '' : 's'} picked` : 'Add photos'}</b>
          <input type="file" accept="image/*" multiple hidden onChange={(e) => setFiles(e.target.files)} />
        </label>
        <button className="cta" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save trip'}</button>
      </div>
    </div>
  );
}

function Labeled({ l, children }: { l: string; children: ReactNode }) {
  return (
    <label className="lt-field">
      <small>{l}</small>
      {children}
    </label>
  );
}

async function share(title: string, text: string, coverId?: string) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  try {
    if (coverId) {
      const blob = await photoBlob(coverId);
      const file = blob && new File([blob], 'convoy.jpg', { type: 'image/jpeg' });
      if (file && nav.canShare?.({ files: [file] })) return await nav.share({ title, text, files: [file] });
    }
    if (nav.share) return await nav.share({ title, text });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
  }
  await navigator.clipboard?.writeText(text).catch(() => {});
  toast('Copied to clipboard', 'success');
}

function shareRide(r: Ride) {
  const km = Math.round(r.stats.distanceM / 1000);
  const route = r.from || r.to ? `${[r.from, r.to].filter(Boolean).join(' → ')}\n` : '';
  return share(r.name, `${r.name}\n${route}${km} km · ${dateStr(r.startedAt)}${r.note ? `\n\n${r.note}` : ''}\n\nRidden with Convoy`, r.photos?.[0]);
}

function shareProfile(name: string, km: number, rides: Ride[]) {
  const pub = rides.filter((r) => r.visibility === 'public');
  const lv = levelFor(km);
  const lines = pub.slice(0, 5).map((r) => `• ${r.name}: ${Math.round(r.stats.distanceM / 1000)} km`);
  return share(`${name || 'A rider'} on Convoy`, `${name || 'A rider'} on Convoy\n${lv.emoji} Level ${lv.n} · ${lv.name}\n${Math.round(km).toLocaleString()} km ridden\n${lines.length ? `\n${lines.join('\n')}\n` : ''}`, pub.find((r) => r.photos?.length)?.photos?.[0]);
}
