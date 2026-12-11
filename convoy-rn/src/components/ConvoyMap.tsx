// The map: MapLibre Native with OpenFreeMap vector tiles, using the web app's
// looks ("Convoy" night tint in dark mode, Liberty in light), the route
// coloured by twistiness, the rider, crew members and hazards.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Map, Camera, GeoJSONSource, Layer, Marker, type CameraRef, type MapProps, type StyleSpecification, type LayerSpecification } from '@maplibre/maplibre-react-native';
import { curvature, cumulative, resample, boundsOf, type LatLng } from '../lib/geo';
import type { Route } from '../lib/routing';
import type { Hazard, MemberState } from '../lib/protocol';
import { FONT, useTheme } from '../theme';

/** Colour ramp for twistiness: calm blue → teal → yellow → orange → hot red (web: curveColor). */
export function curveColor(score: number): string {
  if (score < 20) return '#4c8dff';
  if (score < 40) return '#36c2b4';
  if (score < 60) return '#f5c542';
  if (score < 78) return '#ff8a2c';
  return '#ff3d5a';
}

export const HAZARD_ICONS: Record<Hazard['kind'], string> = { police: '🚓', debris: '🪨', gravel: '⚠️', accident: '💥', roadworks: '🚧', fuel: '⛽', stop: '☕', other: '❗' };
export const HAZARD_LABELS: Record<Hazard['kind'], string> = { police: 'Police', debris: 'Debris', gravel: 'Gravel / slippery', accident: 'Accident', roadworks: 'Roadworks', fuel: 'Fuel stop', stop: 'Break / café', other: 'Other' };

const ll = (p: LatLng): [number, number] => [p[1], p[0]];
type FC = GeoJSON.FeatureCollection;
const emptyFC = (): FC => ({ type: 'FeatureCollection', features: [] });

function coloredRouteFC(geometry: LatLng[]): FC {
  const len = cumulative(geometry).at(-1) ?? 0;
  const pts = resample(geometry, len > 300_000 ? 150 : 40);
  const chunk = 10;
  const features: GeoJSON.Feature[] = [];
  for (let i = 0; i < pts.length - 1; i += chunk) {
    const seg = pts.slice(i, Math.min(pts.length, i + chunk + 1));
    const win = pts.slice(Math.max(0, i - 5), Math.min(pts.length, i + chunk + 6));
    features.push({ type: 'Feature', properties: { color: curveColor(curvature(win).score) }, geometry: { type: 'LineString', coordinates: seg.map(ll) } });
  }
  return { type: 'FeatureCollection', features };
}

// ---------------------------------------------------------------- styles
const NIGHT = {
  background: '#0a0d12', water: '#0c1726', wood: '#0d1712', park: '#0f1b15', residential: '#10141b', building: '#161b24',
  minor: '#252c37', major: '#323b4a', motorway: '#4a3a2c', motorwayCasing: '#1a140f', label: '#9aa6b6', labelStrong: '#d7deea', halo: '#0a0d12', boundary: '#3a4456',
};

/** The web app's "Convoy" night treatment of the OpenFreeMap dark style (src/lib/mapStyles.ts). */
function tintNight(layer: LayerSpecification): LayerSpecification {
  const l = JSON.parse(JSON.stringify(layer)) as any;
  const id: string = l.id;
  const p = (l.paint ??= {});
  if (l.type === 'background') p['background-color'] = NIGHT.background;
  else if (id === 'water' || id.startsWith('water')) {
    if (l.type === 'fill') p['fill-color'] = NIGHT.water;
    if (l.type === 'line') p['line-color'] = NIGHT.water;
  } else if (/wood|forest|grass|landcover/.test(id) && l.type === 'fill') p['fill-color'] = NIGHT.wood;
  else if (/park/.test(id) && l.type === 'fill') p['fill-color'] = NIGHT.park;
  else if (/residential|landuse/.test(id) && l.type === 'fill') p['fill-color'] = NIGHT.residential;
  else if (/building/.test(id) && l.type === 'fill') p['fill-color'] = NIGHT.building;
  else if (l.type === 'line' && /motorway/.test(id)) p['line-color'] = /casing/.test(id) ? NIGHT.motorwayCasing : NIGHT.motorway;
  else if (l.type === 'line' && /major/.test(id)) p['line-color'] = /casing/.test(id) ? NIGHT.background : NIGHT.major;
  else if (l.type === 'line' && /minor|path|highway/.test(id)) p['line-color'] = NIGHT.minor;
  else if (l.type === 'line' && /boundary/.test(id)) p['line-color'] = NIGHT.boundary;
  if (l.type === 'symbol') {
    p['text-color'] = /city|country|state/.test(id) ? NIGHT.labelStrong : NIGHT.label;
    p['text-halo-color'] = NIGHT.halo;
    p['text-halo-width'] = 1.4;
  }
  return l;
}

const STYLE_URL = { dark: 'https://tiles.openfreemap.org/styles/dark', light: 'https://tiles.openfreemap.org/styles/liberty' };
const styleCache: Partial<Record<'dark' | 'light', StyleSpecification>> = {};

async function loadStyle(look: 'dark' | 'light'): Promise<StyleSpecification> {
  const hit = styleCache[look];
  if (hit) return hit;
  const res = await fetch(STYLE_URL[look]);
  if (!res.ok) throw new Error(`Map style ${res.status}`);
  let style = (await res.json()) as StyleSpecification;
  if (look === 'dark') style = { ...style, layers: style.layers.map(tintNight) };
  styleCache[look] = style;
  return style;
}

function useMapStyle(dark: boolean): string | StyleSpecification {
  const look = dark ? 'dark' : 'light';
  const [style, setStyle] = useState<string | StyleSpecification>(styleCache[look] ?? STYLE_URL[look]);
  useEffect(() => {
    let live = true;
    setStyle(styleCache[look] ?? STYLE_URL[look]);
    loadStyle(look)
      .then((s) => live && setStyle(s))
      .catch(() => {
        /* fall back to the plain style URL */
      });
    return () => {
      live = false;
    };
  }, [look]);
  return style;
}

// ---------------------------------------------------------------- component
export interface ConvoyMapHandle {
  fitRoute(route: Route, padding?: { top: number; bottom: number; left: number; right: number }): void;
  centerOn(p: LatLng, zoom?: number): void;
}

export interface ConvoyMapProps {
  style?: StyleProp<ViewStyle>;
  route?: Route | null;
  /** Shared crew route, dashed violet. */
  shared?: LatLng[] | null;
  dest?: LatLng | null;
  /** Your own stops (white numbered pins) and planned breaks/stays (emoji pins). */
  vias?: LatLng[];
  pois?: { id: string; point: LatLng; icon: string }[];
  me?: { lat: number; lng: number; heading: number | null } | null;
  members?: MemberState[];
  youId?: string | null;
  hazards?: Hazard[];
  /** Follow the rider, heading-up (navigation). */
  follow?: boolean;
  initial?: LatLng | null;
  /** Bottom inset so the camera centres above sheets and bars. */
  bottomInset?: number;
  onLongPress?: (p: LatLng) => void;
  /** Where the (i) attribution button sits; keep it clear of floating controls. */
  attributionPosition?: MapProps['attributionPosition'];
}

export const ConvoyMap = forwardRef<ConvoyMapHandle, ConvoyMapProps>(function ConvoyMap(
  { style, route, shared, dest, vias, pois, me, members, youId, hazards, follow, initial, bottomInset = 0, onLongPress, attributionPosition },
  ref,
) {
  const t = useTheme();
  const mapStyle = useMapStyle(t.dark);
  const cam = useRef<CameraRef>(null);
  const routeFC = useMemo(() => (route ? coloredRouteFC(route.geometry) : emptyFC()), [route]);
  const sharedFC = useMemo<FC>(
    () => (shared && shared.length > 1 ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: shared.map(ll) } }] } : emptyFC()),
    [shared],
  );

  useImperativeHandle(ref, () => ({
    fitRoute(r, padding) {
      const [sw, ne] = boundsOf(r.geometry);
      void cam.current?.fitBounds([sw[1], sw[0], ne[1], ne[0]], { padding: padding ?? { top: 120, bottom: bottomInset + 40, left: 40, right: 40 }, duration: 700 });
    },
    centerOn(p, zoom = 14) {
      void cam.current?.flyTo({ center: ll(p), zoom, duration: 900 });
    },
  }));

  // Follow mode: keep the rider low on screen, heading-up, tilted.
  useEffect(() => {
    if (!follow || !me) return;
    void cam.current?.easeTo({ center: [me.lng, me.lat], zoom: 16.5, pitch: 50, bearing: me.heading ?? undefined, padding: { top: 260, bottom: bottomInset, left: 0, right: 0 }, duration: 900 });
  }, [follow, me?.lat, me?.lng, me?.heading, bottomInset]);
  // Leaving follow mode flattens the map again.
  useEffect(() => {
    if (!follow) void cam.current?.setStop({ pitch: 0, bearing: 0, padding: { top: 0, bottom: bottomInset, left: 0, right: 0 }, duration: 500, easing: 'ease' });
  }, [follow]);

  const start = initial ?? (me ? ([me.lat, me.lng] as LatLng) : null);
  const w = (base: number): any => ['interpolate', ['exponential', 1.5], ['zoom'], 5, base * 0.45, 10, base * 0.8, 16, base * 1.6];

  return (
    <Map
      style={[StyleSheet.absoluteFill, style]}
      mapStyle={mapStyle}
      logo={false}
      attribution
      attributionPosition={attributionPosition ?? { bottom: 8, left: 8 }}
      compass={false}
      onLongPress={onLongPress ? (e: any) => {
        const c = e.nativeEvent?.lngLat ?? e.nativeEvent?.coordinates;
        if (Array.isArray(c)) onLongPress([c[1], c[0]]);
      } : undefined}
    >
      <Camera ref={cam} initialViewState={start ? { center: ll(start), zoom: 12 } : { center: [78.9, 21.5], zoom: 4 }} />
      <GeoJSONSource id="tc-shared" data={sharedFC}>
        <Layer id="tc-shared" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#b86bff', 'line-width': w(5), 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.85 }} />
      </GeoJSONSource>
      <GeoJSONSource id="tc-route" data={routeFC}>
        <Layer id="tc-route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#05070a', 'line-width': w(10), 'line-opacity': 0.6 }} />
        <Layer id="tc-route" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': w(6) }} />
      </GeoJSONSource>
      {dest ? (
        <Marker id="dest" lngLat={ll(dest)} anchor="bottom">
          <View style={styles.destPin}>
            <View style={styles.destDot} />
          </View>
        </Marker>
      ) : null}
      {(vias ?? []).map((p, i) => (
        <Marker key={`via-${i}`} id={`via-${i}`} lngLat={ll(p)}>
          <View style={[styles.via, { backgroundColor: t.surface, borderColor: t.text }]}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: t.text }}>{i + 1}</Text>
          </View>
        </Marker>
      ))}
      {(pois ?? []).map((p) => (
        <Marker key={p.id} id={`poi-${p.id}`} lngLat={ll(p.point)}>
          <View style={[styles.hazard, { backgroundColor: t.surface }]}>
            <Text style={{ fontSize: 15 }}>{p.icon}</Text>
          </View>
        </Marker>
      ))}
      {(hazards ?? []).map((h) => (
        <Marker key={h.id} id={`hz-${h.id}`} lngLat={[h.lng, h.lat]}>
          <View style={[styles.hazard, { backgroundColor: t.surface }]}>
            <Text style={{ fontSize: 16 }}>{HAZARD_ICONS[h.kind]}</Text>
          </View>
        </Marker>
      ))}
      {(members ?? [])
        .filter((m) => m.position && m.id !== youId)
        .map((m) => (
          <Marker key={m.id} id={`m-${m.id}`} lngLat={[m.position!.lng, m.position!.lat]}>
            <View style={{ alignItems: 'center' }}>
              <View style={[styles.rider, { backgroundColor: m.color, opacity: m.online ? 1 : 0.5 }]}>
                <Text style={styles.riderTxt}>{(m.name[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={[styles.riderTag, { backgroundColor: t.float }]}>
                <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 11, color: t.text }}>{m.name}</Text>
              </View>
            </View>
          </Marker>
        ))}
      {me ? (
        <Marker id="me" lngLat={[me.lng, me.lat]}>
          <View style={styles.meHalo}>
            {/* Marker views are screen-aligned: in follow mode the map is already heading-up, so the arrow points up. */}
            <View style={[styles.me, { transform: [{ rotate: `${follow ? 0 : me.heading ?? 0}deg` }] }]}>
              {me.heading !== null ? <View style={styles.meArrow} /> : null}
            </View>
          </View>
        </Marker>
      ) : null}
    </Map>
  );
});

const styles = StyleSheet.create({
  via: { width: 24, height: 24, borderRadius: 12, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  destPin: { width: 30, height: 30, borderRadius: 15, borderBottomRightRadius: 2, transform: [{ rotate: '45deg' }], backgroundColor: '#ff3d7f', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' },
  destDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff' },
  hazard: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  rider: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  riderTxt: { color: '#fff', fontFamily: FONT.extrabold, fontSize: 13 },
  riderTag: { marginTop: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, maxWidth: 110 },
  meHalo: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(59,130,246,0.22)', alignItems: 'center', justifyContent: 'center' },
  me: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#3b82f6', borderWidth: 3, borderColor: '#fff', alignItems: 'center' },
  meArrow: { position: 'absolute', top: -9, width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#3b82f6' },
});
