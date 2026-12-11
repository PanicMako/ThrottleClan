// MapLibre GL vector map shared by every tab: planned route (coloured by
// twistiness), waypoints, trip stops, search pins, your position (heading-up
// 3D camera while navigating), group riders, hazards and the shared route.
import { currentPosition } from '../lib/native';
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap, Marker, GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// The worker is a self-contained ES module; point MapLibre at the copy Vite
// emits (bundlers break its import.meta.url based lookup).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(new URL(workerUrl, location.href).href);
import { useApp, setState, getState } from '../state/app';
import { addWaypoint, moveWaypoint, showPlace, focusStop } from '../state/controller';
import { useGroup } from '../state/hooks';
import { resample, curvature, boundsOf, cumulative, type LatLng } from '../lib/geo';
import { loadStyle, MAP_THEMES, migrateTiles } from '../lib/mapStyles';
import { photonReverse, placeIcon } from '../lib/geocode';
import { STOP_META } from '../lib/trip';
import { HAZARD_ICONS } from './hazards';
import { trafficTileUrl } from '../lib/traffic';
import { PlaceCard } from './PlaceCard';

/** Colour ramp for twistiness: calm blue → teal → yellow → orange → hot red. */
export function curveColor(score: number): string {
  if (score < 20) return '#4c8dff';
  if (score < 40) return '#36c2b4';
  if (score < 60) return '#f5c542';
  if (score < 78) return '#ff8a2c';
  return '#ff3d5a';
}

const ll = (p: LatLng): [number, number] => [p[1], p[0]];
const emptyFC = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

function coloredRouteFC(geometry: LatLng[]): GeoJSON.FeatureCollection {
  const len = cumulative(geometry).at(-1) ?? 0;
  const pts = resample(geometry, len > 300_000 ? 150 : 40); // ~1,000 segments max for long trips
  const chunk = 10;
  const features: GeoJSON.Feature[] = [];
  for (let i = 0; i < pts.length - 1; i += chunk) {
    const seg = pts.slice(i, Math.min(pts.length, i + chunk + 1));
    const win = pts.slice(Math.max(0, i - 5), Math.min(pts.length, i + chunk + 6));
    features.push({ type: 'Feature', properties: { color: curveColor(curvature(win).score) }, geometry: { type: 'LineString', coordinates: seg.map(ll) } });
  }
  return { type: 'FeatureCollection', features };
}
const lineFC = (pts: LatLng[] | null | undefined): GeoJSON.FeatureCollection =>
  pts && pts.length > 1 ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(ll) } }] } : emptyFC();

const SOURCES = ['tc-route', 'tc-shared', 'tc-ride', 'tc-trail'] as const;

// Latest data per source, so a style reload (theme switch) recreates sources
// with their current content instead of relying on a later setData.
const srcData: Record<string, GeoJSON.FeatureCollection> = {};
function setSrc(m: MlMap | null, id: (typeof SOURCES)[number], fc: GeoJSON.FeatureCollection) {
  srcData[id] = fc;
  if (!m) return;
  const src = m.getSource(id) as GeoJSONSource | undefined;
  if (src) src.setData(fc);
}

function ensureLayers(m: MlMap) {
  for (const id of SOURCES) if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: srcData[id] ?? emptyFC(), tolerance: 0.6 });
  const add = (layer: maplibregl.LayerSpecification) => !m.getLayer(layer.id) && m.addLayer(layer);
  const w = (base: number): maplibregl.DataDrivenPropertyValueSpecification<number> => ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.45, 10, base * 0.8, 16, base * 1.6];
  add({ id: 'tc-ride', type: 'line', source: 'tc-ride', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ff6b2c', 'line-width': w(5) } });
  add({ id: 'tc-shared', type: 'line', source: 'tc-shared', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#b86bff', 'line-width': w(5), 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.85 } });
  add({ id: 'tc-route-casing', type: 'line', source: 'tc-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#05070a', 'line-width': w(10), 'line-opacity': 0.6 } });
  add({ id: 'tc-route', type: 'line', source: 'tc-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(6) } });
  add({ id: 'tc-trail', type: 'line', source: 'tc-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#8a94a6', 'line-width': w(5), 'line-opacity': 0.7 } });
}

type MarkerSpec = { id: string; at: LatLng; html: string; z?: number; draggable?: boolean; onDragEnd?: (p: LatLng) => void; onClick?: () => void; title?: string; rotate?: number };

/** Create / update / remove HTML markers keyed by id. */
function syncMarkers(m: MlMap | null, store: Map<string, { mk: Marker; html: string }>, specs: MarkerSpec[]) {
  if (!m) return;
  // A bad coordinate (corrupt GPX, old saved plan) must never take the whole map down.
  specs = specs.filter((s) => Array.isArray(s.at) && Number.isFinite(s.at[0]) && Number.isFinite(s.at[1]));
  const keep = new Set(specs.map((s) => s.id));
  for (const [id, v] of store) if (!keep.has(id)) (v.mk.remove(), store.delete(id));
  for (const s of specs) {
    let v = store.get(s.id);
    if (!v) {
      const el = document.createElement('div');
      el.className = 'tc-marker';
      el.innerHTML = s.html;
      if (s.title) el.title = s.title;
      if (s.z) el.style.zIndex = String(s.z);
      const mk = new maplibregl.Marker({ element: el, draggable: !!s.draggable, rotationAlignment: s.rotate !== undefined ? 'map' : 'viewport', pitchAlignment: s.rotate !== undefined ? 'map' : 'viewport' }).setLngLat(ll(s.at)).addTo(m);
      if (s.onClick) el.addEventListener('click', (e) => (e.stopPropagation(), s.onClick!()));
      if (s.onDragEnd) mk.on('dragend', () => { const p = mk.getLngLat(); s.onDragEnd!([p.lat, p.lng]); });
      v = { mk, html: s.html };
      store.set(s.id, v);
    } else {
      v.mk.setLngLat(ll(s.at));
      if (v.html !== s.html) (v.mk.getElement().innerHTML = s.html), (v.html = s.html);
      v.mk.setDraggable(!!s.draggable);
    }
    if (s.rotate !== undefined) v.mk.setRotation(s.rotate);
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const escapeHtml = esc;

export function MapView() {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [styleTick, setStyleTick] = useState(0);
  const cumRef = useRef<{ route: unknown; cum: number[] }>({ route: null, cum: [] });
  const markers = useRef({
    wps: new Map<string, { mk: Marker; html: string }>(),
    me: new Map<string, { mk: Marker; html: string }>(),
    riders: new Map<string, { mk: Marker; html: string }>(),
    hazards: new Map<string, { mk: Marker; html: string }>(),
    stops: new Map<string, { mk: Marker; html: string }>(),
    pins: new Map<string, { mk: Marker; html: string }>(),
    place: new Map<string, { mk: Marker; html: string }>(),
  });

  const settings = useApp((s) => s.settings);
  const look = useLook(settings.theme ?? 'auto');
  // The Night/Day pair follows the app's Look; Bright and Topo stay as picked.
  const picked = migrateTiles(settings.tiles);
  const theme = picked === 'night' && look === 'light' ? 'day' : picked === 'day' && look === 'dark' ? 'night' : picked;
  const plan = useApp((s) => s.plan);
  const fix = useApp((s) => s.fix);
  const follow = useApp((s) => s.follow);
  const nav = useApp((s) => s.nav);
  const tab = useApp((s) => s.tab);
  const viewRide = useApp((s) => s.viewRide);
  const rides = useApp((s) => s.rides);
  const pins = useApp((s) => s.pins);
  const place = useApp((s) => s.place);
  const dash = useApp((s) => s.dash);
  const g = useGroup();

  // ---------------------------------------------------------------- init
  useEffect(() => {
    if (!el.current || map.current) return;
    let disposed = false;
    const m = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#0a0d12' } }] },
      center: [78.9, 20.6],
      zoom: 4.2,
      attributionControl: { compact: true },
      maxPitch: 75,
      fadeDuration: 150,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    m.addControl(new maplibregl.ScaleControl({ unit: getState().settings.units === 'imperial' ? 'imperial' : 'metric' }), 'bottom-left');
    m.on('style.load', () => {
      ensureLayers(m);
      setStyleTick((t) => t + 1);
    });
    const drop = (p: LatLng) => {
      const s = getState();
      if (s.nav && s.tab === 'ride') return;
      const hit = { id: `drop-${Date.now()}`, name: 'Dropped pin', detail: `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`, point: p, category: 'drop', kind: 'drop' };
      showPlace(hit, true);
      void photonReverse(s.settings.photonUrl, p).then((name) => {
        const cur = getState().place;
        if (cur?.id === hit.id) setState({ place: { ...cur, name: name.split(', ')[0], detail: name.split(', ').slice(1).join(', ') || hit.detail } });
      });
    };
    m.on('click', (e) => drop([e.lngLat.lat, e.lngLat.lng]));
    m.on('contextmenu', (e) => drop([e.lngLat.lat, e.lngLat.lng]));
    m.on('dragstart', () => setState({ follow: false }));
    m.on('rotatestart', (e) => (e as any).originalEvent && setState({ follow: false }));
    map.current = m;
    // Start with credits collapsed behind the (i) button; tap to read them.
    m.once('load', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    (window as any).__tcMap = m; // handy for debugging
    void currentPosition().then((p) => p && !disposed && !getState().fix && !getState().plan.route && m.jumpTo({ center: [p[1], p[0]], zoom: 11 }));
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => {
      disposed = true;
      ro.disconnect();
    };
  }, []);

  // ---------------------------------------------------------------- theme
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let cancelled = false;
    loadStyle(theme, { hillshade: settings.hillshade, googleKey: settings.googleMapsKey, look })
      .then((style) => !cancelled && m.setStyle(style, { diff: false }))
      .catch((e) => setState({ toast: { id: Date.now(), text: `Map: ${(e as Error).message}`, kind: 'error' } }));
    el.current?.classList.toggle('map-dark', theme === 'google' ? look === 'dark' : MAP_THEMES[theme].dark);
    return () => {
      cancelled = true;
    };
  }, [theme, settings.hillshade, settings.googleMapsKey, look]);

  // Live traffic overlay (TomTom flow tiles) just under our route lines.
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    const want = settings.trafficLayer && !!settings.tomtomKey;
    if (m.getLayer('tc-traffic')) m.removeLayer('tc-traffic');
    if (m.getSource('tc-traffic')) m.removeSource('tc-traffic');
    if (!want) return;
    m.addSource('tc-traffic', { type: 'raster', tiles: [trafficTileUrl(settings.tomtomKey)], tileSize: 256, attribution: 'Traffic © TomTom' });
    m.addLayer({ id: 'tc-traffic', type: 'raster', source: 'tc-traffic', paint: { 'raster-opacity': 0.85 } }, m.getLayer('tc-ride') ? 'tc-ride' : undefined);
  }, [settings.trafficLayer, settings.tomtomKey, styleTick]);

  // 3D terrain while riding (and on the dash) — tilted, heading-up camera.
  const riding = !!nav && (tab === 'ride' || dash);
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    try {
      m.setTerrain(settings.terrain3d && (riding || m.getPitch() > 20) ? { source: 'terrain', exaggeration: 1.3 } : null);
    } catch {
      /* style without terrain source */
    }
    if (!riding && m.getPitch() > 0 && follow) m.easeTo({ pitch: 0, bearing: 0, duration: 600 });
  }, [riding, settings.terrain3d, styleTick]);

  // ---------------------------------------------------------------- route
  const shownRoute = nav?.route ?? plan.route;
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    setSrc(m, 'tc-route', shownRoute ? coloredRouteFC(shownRoute.geometry) : emptyFC());
  }, [shownRoute, styleTick]);
  useEffect(() => {
    const m = map.current;
    if (!m || !plan.route || nav || plan.planning) return;
    const b = boundsOf(plan.route.geometry);
    // On a phone the route card covers the lower half: frame the route in what's left.
    const phone = window.innerWidth <= 760;
    const padding = phone ? { top: 150, bottom: Math.round(window.innerHeight * 0.52) + 24, left: 40, right: 76 } : { top: 90, bottom: 90, left: 60, right: 60 };
    m.fitBounds([ll(b[0]), ll(b[1])], { padding, maxZoom: 14, duration: 900 });
  }, [plan.route]);

  // Travelled part of the route (greyed) while navigating.
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    const st = nav?.state;
    if (!nav || !st) return void setSrc(m, 'tc-trail', emptyFC());
    if (cumRef.current.route !== nav.route) cumRef.current = { route: nav.route, cum: cumulative(nav.route.geometry) };
    const cum = cumRef.current.cum;
    let i = 0;
    while (i < cum.length - 1 && cum[i + 1] <= st.alongM) i++;
    setSrc(m, 'tc-trail', lineFC([...nav.route.geometry.slice(0, i + 1), st.snapped]));
  }, [nav?.state, styleTick]);

  // ---------------------------------------------------------------- waypoints
  useEffect(() => {
    const wps = plan.waypoints;
    syncMarkers(
      map.current,
      markers.current.wps,
      wps.map((w, i) => {
        const kind = plan.mode === 'loop' || i === 0 ? 'start' : i === wps.length - 1 ? 'end' : 'via';
        const label = kind === 'start' ? 'A' : kind === 'end' ? 'B' : String(i);
        return { id: w.id, at: w.point, html: `<div class="wp-marker wp-${kind}">${label}</div>`, title: w.label, draggable: tab === 'plan' && !nav, onDragEnd: (p) => moveWaypoint(w.id, p), z: 3 };
      }),
    );
  }, [plan.waypoints, plan.mode, tab, nav, styleTick]);

  // ---------------------------------------------------------------- trip stops
  useEffect(() => {
    const trip = plan.trip;
    const show = trip && plan.route && (!nav || nav.route === plan.route);
    syncMarkers(
      map.current,
      markers.current.stops,
      show
        ? trip!.stops
            .filter((s) => s.kind !== 'start' && s.kind !== 'end')
            .map((s) => ({
              id: s.id,
              at: s.poi?.point ?? s.point,
              html: `<div class="stop-marker stop-${s.kind}"><span>${STOP_META[s.kind].icon}</span>${s.also.includes('fuel') && s.kind !== 'fuel' ? '<i>⛽</i>' : ''}<b>D${s.day}</b></div>`,
              title: `${STOP_META[s.kind].label}${s.poi ? ' · ' + s.poi.name : ''}`,
              onClick: () => focusStop(s),
              z: 2,
            }))
        : [],
    );
  }, [plan.trip, plan.route, nav, styleTick]);

  // ---------------------------------------------------------------- search pins + place card pin
  useEffect(() => {
    syncMarkers(
      map.current,
      markers.current.pins,
      pins.map((p) => ({ id: `pin-${p.id}`, at: p.point, html: `<div class="pin-marker"><span>${placeIcon(p.kind)}</span></div>`, title: p.name, onClick: () => showPlace(p), z: 2 })),
    );
  }, [pins, styleTick]);
  useEffect(() => {
    syncMarkers(map.current, markers.current.place, place ? [{ id: 'place', at: place.point, html: '<div class="drop-pin"></div>', z: 5 }] : []);
    const m = map.current;
    if (m && place && !place.dropped) {
      const z = m.getZoom();
      m.flyTo({ center: ll(place.point), zoom: Math.max(z, place.category.startsWith('place:') ? 11 : 14.5), duration: 900, padding: { bottom: 200, top: 0, left: 0, right: 0 } });
    }
  }, [place?.id, styleTick]);

  // ---------------------------------------------------------------- me + camera
  useEffect(() => {
    const m = map.current;
    syncMarkers(
      m,
      markers.current.me,
      fix ? [{ id: 'me', at: [fix.lat, fix.lng], html: `<div class="me-marker ${fix.heading === null ? 'no-heading' : ''}"><div class="me-arrow"></div></div>`, rotate: fix.heading ?? 0, z: 10 }] : [],
    );
    if (!m || !fix || !follow) return;
    if (riding) {
      const speed = fix.speedKmh ?? 0;
      const zoom = speed > 90 ? 15.2 : speed > 50 ? 15.8 : 16.6;
      m.easeTo({ center: [fix.lng, fix.lat], bearing: fix.heading ?? m.getBearing(), pitch: settings.terrain3d ? 60 : 45, zoom, duration: 900, easing: (t) => t, padding: { top: Math.round(m.getContainer().clientHeight * 0.35), bottom: 0, left: 0, right: 0 } });
    } else {
      m.easeTo({ center: [fix.lng, fix.lat], duration: 600, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    }
  }, [fix, follow, riding]);

  // ---------------------------------------------------------------- group riders, hazards, shared route
  useEffect(() => {
    const room = g.room;
    const now = Date.now();
    syncMarkers(
      map.current,
      markers.current.riders,
      (room?.members ?? [])
        .filter((mm) => mm.id !== g.you && mm.position)
        .map((mm) => {
          const stale = !mm.online || now - mm.position!.ts > 90_000;
          const spd = mm.position!.speedKmh !== null ? ` · ${Math.round(mm.position!.speedKmh!)}` : '';
          return {
            id: mm.id,
            at: [mm.position!.lat, mm.position!.lng] as LatLng,
            z: 4,
            html: `<div class="rider-marker ${mm.talking ? 'talking' : ''} ${stale ? 'stale' : ''}" style="--c:${mm.color}">
              ${mm.position!.heading !== null ? `<div class="rider-heading" style="transform:rotate(${mm.position!.heading}deg)"></div>` : ''}
              <div class="rider-dot">${esc((mm.name[0] ?? '?').toUpperCase())}</div>
              <div class="rider-name">${esc(mm.name)}${spd}${mm.role !== 'rider' ? ` · ${mm.role}` : ''}</div></div>`,
          };
        }),
    );
    syncMarkers(
      map.current,
      markers.current.hazards,
      (room?.hazards ?? []).map((h) => ({ id: h.id, at: [h.lat, h.lng] as LatLng, html: `<div class="hazard-marker">${HAZARD_ICONS[h.kind]}</div>`, title: `${h.kind}${h.note ? ': ' + h.note : ''}`, z: 3 })),
    );
    const m = map.current;
    if (m && styleTick) {
      const showShared = room?.route && !(nav && nav.route.geometry.length === room.route.geometry.length);
      setSrc(m, 'tc-shared', showShared ? lineFC(room!.route!.geometry) : emptyFC());
    }
  }, [g.room, g.you, nav, styleTick]);

  // ---------------------------------------------------------------- ride history
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    const ride = rides.find((r) => r.id === viewRide);
    const pts = ride && tab === 'rides' ? ride.points.map((p) => [p[0], p[1]] as LatLng) : null;
    setSrc(m, 'tc-ride', lineFC(pts));
    if (pts && pts.length > 1) {
      const b = boundsOf(pts);
      m.fitBounds([ll(b[0]), ll(b[1])], { padding: 60, duration: 800 });
    }
  }, [viewRide, rides, tab, styleTick]);

  return (
    <div className="map-wrap">
      <div ref={el} className="map" />
      {place && !dash && <PlaceCard />}
      {!follow && fix && (
        <button className="recenter" onClick={() => setState({ follow: true })} title="Back to my position" aria-label="Back to my position">
          <span aria-hidden>◎</span>
          <b>Recenter</b>
        </button>
      )}
      {plan.route && !nav && !dash && <CurveLegend />}
    </div>
  );
}

function CurveLegend() {
  return (
    <div className="curve-legend">
      <span>Straight</span>
      {['#4c8dff', '#36c2b4', '#f5c542', '#ff8a2c', '#ff3d5a'].map((c) => (
        <i key={c} style={{ background: c }} />
      ))}
      <span>Twisty</span>
    </div>
  );
}

/** Exposed for other components (search box) to read the current map centre. */
export function mapCenter(): LatLng | undefined {
  const m = (window as any).__tcMap as MlMap | undefined;
  if (!m) return undefined;
  const c = m.getCenter();
  return [c.lat, c.lng];
}

export { addWaypoint };

function useLook(pref: 'auto' | 'light' | 'dark'): 'light' | 'dark' {
  const q = () => (pref === 'auto' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : pref);
  const [v, setV] = useState(q);
  useEffect(() => {
    setV(q());
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const on = () => setV(q());
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pref]);
  return v;
}
