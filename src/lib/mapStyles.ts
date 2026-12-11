// Map themes for MapLibre GL. Vector tiles come from OpenFreeMap (free, no
// key, OSM data); terrain relief from the open AWS Terrain Tiles (Terrarium).
// "Night ride" is our own colour treatment of the OpenFreeMap dark style.
import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';

export type MapTheme = 'night' | 'day' | 'bright' | 'topo' | 'google';

export const MAP_THEMES: Record<MapTheme, { label: string; dark: boolean; base: string }> = {
  night: { label: 'Convoy', dark: true, base: 'https://tiles.openfreemap.org/styles/dark' },
  day: { label: 'Convoy (day)', dark: false, base: 'https://tiles.openfreemap.org/styles/liberty' },
  bright: { label: 'Bright', dark: false, base: 'https://tiles.openfreemap.org/styles/bright' },
  topo: { label: 'Topo', dark: false, base: 'raster:opentopomap' },
  google: { label: 'Google', dark: false, base: 'google:' },
};

export const TERRAIN_SOURCE = {
  type: 'raster-dem' as const,
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium' as const,
  tileSize: 256,
  maxzoom: 14,
  attribution: 'Terrain: Mapzen/AWS Terrain Tiles',
};

const cache = new Map<string, StyleSpecification>();

const NIGHT = {
  background: '#0a0d12',
  water: '#0c1726',
  wood: '#0d1712',
  park: '#0f1b15',
  residential: '#10141b',
  building: '#161b24',
  minor: '#252c37',
  major: '#323b4a',
  motorway: '#4a3a2c',
  motorwayCasing: '#1a140f',
  label: '#9aa6b6',
  labelStrong: '#d7deea',
  halo: '#0a0d12',
  boundary: '#3a4456',
};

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

function rasterStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      topo: {
        type: 'raster',
        tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 17,
        attribution: '© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)',
      },
    },
    layers: [{ id: 'topo', type: 'raster', source: 'topo' }],
  };
}

/** Build the full style for a theme, with hillshade relief added under the roads. */
export async function loadStyle(theme: MapTheme, opts: { hillshade: boolean; googleKey?: string; look?: 'light' | 'dark' }): Promise<StyleSpecification> {
  const key = `${theme}:${opts.hillshade}:${theme === 'google' ? `${opts.look}:${opts.googleKey}` : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const t = MAP_THEMES[theme] ?? MAP_THEMES.night;
  let style: StyleSpecification;
  if (theme === 'google') {
    style = await googleStyle(opts.googleKey ?? '', opts.look ?? 'light');
    cache.set(key, style);
    return style;
  }
  if (t.base.startsWith('raster:')) style = rasterStyle();
  else {
    const res = await fetch(t.base);
    if (!res.ok) throw new Error(`Map style failed to load (${res.status})`);
    style = (await res.json()) as StyleSpecification;
    if (theme === 'night') style = { ...style, layers: style.layers.map(tintNight) };
  }
  style = { ...style, sources: { ...style.sources, terrain: TERRAIN_SOURCE } };
  if (opts.hillshade && theme !== 'topo') {
    const firstLine = style.layers.findIndex((l) => l.type === 'line' || l.type === 'symbol');
    const hill: LayerSpecification = {
      id: 'tc-hillshade',
      type: 'hillshade',
      source: 'terrain',
      paint: t.dark
        ? { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#000000', 'hillshade-highlight-color': '#2a3242', 'hillshade-accent-color': '#05070a' }
        : { 'hillshade-exaggeration': 0.25, 'hillshade-shadow-color': '#5a5a6e' },
    };
    const layers = [...style.layers];
    layers.splice(firstLine < 0 ? layers.length : firstLine, 0, hill);
    style = { ...style, layers };
  }
  cache.set(key, style);
  return style;
}

/** Legacy raster tile ids (Leaflet era) → new themes. */
export function migrateTiles(tiles: string): MapTheme {
  if (tiles in MAP_THEMES) return tiles as MapTheme;
  if (tiles === 'topo') return 'topo';
  if (tiles === 'osm' || tiles === 'humanitarian') return 'day';
  return 'night';
}

// ------------------------------------------------------------- Google Maps
// Google's Map Tiles API (2D tiles) with our own colours. Needs the rider's
// own key with "Map Tiles API" enabled; Google bills past the free monthly
// quota. A session is created per look (light/dark) and lasts about 2 weeks.
type GStyle = { featureType?: string; elementType?: string; stylers: Record<string, string | number>[] };
const G_LIGHT: GStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#f4f4f2' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#4a4a4f' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe1f0' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#eef1ea' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#dcefd8' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ saturation: -60 }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#ffe2b0' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#f0c27a' }] },
  { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
];
const G_DARK: GStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#141417' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9a9aa1' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0b0c' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0c1a28' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#16191a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#132018' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ saturation: -80 }, { lightness: -30 }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2a30' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#b9b9bf' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#4a3b2a' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

export async function googleStyle(key: string, look: 'light' | 'dark'): Promise<StyleSpecification> {
  if (!key) throw new Error('Add your Google Maps key in Garage → All settings → Map to use Google Maps.');
  const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mapType: 'roadmap', language: navigator.language || 'en-US', region: 'IN', scale: 'scaleFactor2x', highDpi: true, styles: look === 'dark' ? G_DARK : G_LIGHT }),
  });
  if (!res.ok) throw new Error(`Google Maps refused the key (${res.status}). Enable "Map Tiles API" for it in Google Cloud.`);
  const { session } = (await res.json()) as { session: string };
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      google: {
        type: 'raster',
        tiles: [`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${session}&key=${encodeURIComponent(key)}`],
        tileSize: 256,
        maxzoom: 22,
        attribution: 'Map data © Google',
      },
      terrain: TERRAIN_SOURCE,
    },
    layers: [{ id: 'google', type: 'raster', source: 'google' }],
  };
}
