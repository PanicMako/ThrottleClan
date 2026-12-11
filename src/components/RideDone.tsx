// "Ride done": the moment a ride is saved. Big distance, the line you rode,
// four numbers, level progress, then one tap to add photos or share.
import { useApp, setState } from '../state/app';
import { fmtDist, fmtDurationShort, fmtSpeed } from '../lib/geo';
import { levelFor, routePath } from '../lib/profile';

function quip(km: number) {
  if (km < 15) return 'Nice spin.';
  if (km < 80) return 'Good ride.';
  if (km < 250) return 'Solid day out.';
  if (km < 500) return 'Big day.';
  return 'Legend.';
}

export function RideDone() {
  const id = useApp((s) => s.rideDone);
  const rides = useApp((s) => s.rides);
  const units = useApp((s) => s.settings.units);
  const ride = id ? rides.find((r) => r.id === id) : null;
  if (!ride) return null;

  const km = ride.stats.distanceM / 1000;
  const totalKm = rides.reduce((a, r) => a + r.stats.distanceM, 0) / 1000;
  const now = levelFor(totalKm);
  const before = levelFor(totalKm - km);
  const levelUp = now.n > before.n;
  const path = routePath(ride.points, 320, 150, 10);
  // "104 km/h" doesn't fit a quarter-width tile on phones: number big, unit in the label.
  const [, unit] = fmtSpeed(0, units).split(' ');
  const num = (kmh: number) => fmtSpeed(kmh, units).split(' ')[0];
  const close = () => setState({ rideDone: null });
  const openInProfile = () => setState({ rideDone: null, openRide: ride.id, tab: 'rides' });

  return (
    <div className="rd-done" role="dialog" aria-modal="true" aria-label="Ride saved">
      <div className="rdd-card">
        <small className="rdd-eyebrow">Ride saved</small>
        <h1 className="rdd-title">
          {fmtDist(ride.stats.distanceM, units)}.<br />
          <span>{quip(km)}</span>
        </h1>
        {path && (
          <svg className="rdd-route" viewBox="0 0 320 150" aria-hidden>
            <defs>
              <linearGradient id="rdd-g" x1="0" x2="1">
                <stop offset="0" stopColor="#4c8dff" />
                <stop offset="0.5" stopColor="#36c2b4" />
                <stop offset="1" stopColor="#ff6b2c" />
              </linearGradient>
            </defs>
            <path d={path} fill="none" stroke="url(#rdd-g)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        <div className="rdd-stats">
          <div><b>{fmtDurationShort(ride.stats.movingS)}</b><small>riding</small></div>
          <div><b>{num(ride.stats.avgMovingKmh)}</b><small>{unit} avg</small></div>
          <div><b>{num(ride.stats.maxSpeedKmh)}</b><small>{unit} top</small></div>
          <div><b>{Math.round(ride.stats.curvatureScore)}</b><small>twistiness</small></div>
        </div>
        <div className={`rdd-level ${levelUp ? 'up' : ''}`}>
          <span aria-hidden>{now.emoji}</span>
          <div>
            <b>{levelUp ? `Level up! ${now.name}` : `Level ${now.n} · ${now.name}`}</b>
            <small>{now.next ? `${now.toNext} km to ${now.next.name}` : 'Top level. Respect.'}</small>
          </div>
        </div>
        <button className="cta" onClick={openInProfile}>Add photos & a note</button>
        <button className="cta ghosty" onClick={close}>Done</button>
      </div>
    </div>
  );
}
