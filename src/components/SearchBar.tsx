// Floating "Search here" box over the map: as-you-type suggestions (Photon),
// recent searches, and one-tap nearby categories (fuel, food, hotels…).
import { useEffect, useRef, useState } from 'react';
import { useApp, setState, toast } from '../state/app';
import { showPlace } from '../state/controller';
import { searchAny, nearbyAny, placeIcon, NEARBY_CATEGORIES, type PlaceHit } from '../lib/geocode';
import { store } from '../lib/platform';
import { mapCenter } from './MapView';
import { haversine, fmtDist, type LatLng } from '../lib/geo';

let recentCache: PlaceHit[] | null = null;

/** Ask the map's search bar to focus, or to show a nearby category. */
export const requestSearch = (detail: { focus?: boolean; nearby?: string }) => window.dispatchEvent(new CustomEvent('tc:search', { detail }));

export function SearchBar() {
  const settings = useApp((s) => s.settings);
  const fix = useApp((s) => s.fix);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [recent, setRecent] = useState<PlaceHit[]>(recentCache ?? []);
  const [cat, setCat] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Other screens (Home) can ask the search bar to focus or run a nearby search.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ focus?: boolean; nearby?: string }>).detail;
      if (d.focus) setTimeout(() => (input.current?.focus(), setOpen(true)), 250);
      if (d.nearby) void runNearby(d.nearby);
    };
    window.addEventListener('tc:search', h);
    return () => window.removeEventListener('tc:search', h);
  });

  useEffect(() => {
    if (!recentCache) store.get<PlaceHit[]>('recentPlaces', []).then((r) => setRecent((recentCache = r)));
  }, []);

  const near = (): LatLng | undefined => (fix ? [fix.lat, fix.lng] : mapCenter());

  useEffect(() => {
    abort.current?.abort();
    if (q.trim().length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    const t = setTimeout(() => {
      searchAny(settings, q, near(), ac.signal)
        .then((h) => !ac.signal.aborted && (setHits(h), setSel(0)))
        .catch((e) => (e as Error).name !== 'AbortError' && toast((e as Error).message, 'error'))
        .finally(() => !ac.signal.aborted && setBusy(false));
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const choose = (h: PlaceHit) => {
    setOpen(false);
    setQ(h.name);
    input.current?.blur();
    setCat(null);
    setState({ pins: [h], follow: false });
    showPlace(h);
    const next = [h, ...recent.filter((r) => r.id !== h.id)].slice(0, 8);
    setRecent((recentCache = next));
    void store.set('recentPlaces', next);
  };

  const runNearby = async (id: string) => {
    if (cat === id) {
      setCat(null);
      setState({ pins: [] });
      return;
    }
    setCat(id);
    setOpen(false);
    const at = mapCenter() ?? near();
    if (!at) return;
    try {
      setBusy(true);
      const res = await nearbyAny(settings, id, at, 12);
      setState({ pins: res, follow: false, place: null });
      if (!res.length) toast('Nothing found around here — try zooming out or moving the map', 'info');
      else fitPins(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const list = q.trim().length >= 2 ? hits : recent;
  const here = near();
  return (
    <div className="searchbar-wrap" onClick={(e) => e.stopPropagation()}>
      <div className={`searchbar ${open ? 'open' : ''}`}>
        <span className="sb-icon">{busy ? <i className="spinner" /> : '⌕'}</span>
        <input
          ref={input}
          placeholder="Search places, towns, petrol pumps…"
          value={q}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => (setQ(e.target.value), setOpen(true))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setSel((i) => Math.min(list.length - 1, i + 1)));
            else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((i) => Math.max(0, i - 1)));
            else if (e.key === 'Enter' && list[sel]) choose(list[sel]);
            else if (e.key === 'Escape') (setOpen(false), input.current?.blur());
          }}
        />
        {q && (
          <button className="icon" onClick={() => (setQ(''), setHits([]), setState({ pins: [], place: null }), input.current?.focus())} aria-label="Clear">
            ✕
          </button>
        )}
      </div>
      {open && list.length > 0 && (
        <div className="sb-results">
          {q.trim().length < 2 && <div className="sb-head">Recent</div>}
          {list.map((h, i) => (
            <button key={h.id + i} className={`sb-hit ${i === sel ? 'sel' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(h)} onMouseEnter={() => setSel(i)}>
              <span className="sb-hit-icon">{q.trim().length < 2 ? '🕘' : placeIcon(h.kind)}</span>
              <span className="grow">
                <b>{h.name}</b>
                <small>{h.rating ? `★ ${h.rating.toFixed(1)} (${(h.ratings ?? 0).toLocaleString()}) · ` : ""}{h.detail}</small>
              </span>
              {here && <small className="sb-dist">{fmtDist(haversine(here, h.point), settings.units)}</small>}
            </button>
          ))}
        </div>
      )}
      {open && q.trim().length >= 2 && !busy && hits.length === 0 && (
        <div className="sb-results">
          <div className="sb-empty">No matches. Try a town, landmark or “lat, lng”.</div>
        </div>
      )}
      <div className="sb-chips">
        {NEARBY_CATEGORIES.slice(0, 6).map((c) => (
          <button key={c.id} className={`sb-chip ${cat === c.id ? 'on' : ''}`} onClick={() => runNearby(c.id)}>
            <span>{c.icon}</span>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function fitPins(res: PlaceHit[]) {
  const m = (window as any).__tcMap;
  if (!m || !res.length) return;
  const lats = res.map((r) => r.point[0]);
  const lngs = res.map((r) => r.point[1]);
  m.fitBounds(
    [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ],
    { padding: 90, maxZoom: 15, duration: 800 },
  );
}
