// GPX 1.1 import/export for routes and recorded rides.
import type { LatLng } from './geo';

export interface GpxTrackPoint {
  lat: number;
  lng: number;
  ele?: number;
  time?: number;
  speedKmh?: number;
}

export interface GpxData {
  name: string;
  /** Route points (<rtept>) or waypoints (<wpt>) — used as planning waypoints. */
  waypoints: LatLng[];
  /** Track geometry (<trkpt>) — recorded rides or exported routes. */
  track: GpxTrackPoint[];
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
const num = (n: number) => n.toFixed(7).replace(/0+$/, '').replace(/\.$/, '');

export interface GpxPoi {
  lat: number;
  lng: number;
  name: string;
  desc?: string;
  sym?: string;
  time?: number;
}

export function toGpx(opts: { name: string; waypoints?: LatLng[]; track?: GpxTrackPoint[]; geometry?: LatLng[]; pois?: GpxPoi[] }): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Convoy" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${esc(opts.name)}</name><time>${new Date().toISOString()}</time></metadata>`,
  ];
  for (const w of opts.pois ?? []) {
    const inner = [
      w.time !== undefined ? `<time>${new Date(w.time).toISOString()}</time>` : '',
      `<name>${esc(w.name)}</name>`,
      w.desc ? `<desc>${esc(w.desc)}</desc>` : '',
      w.sym ? `<sym>${esc(w.sym)}</sym>` : '',
    ].join('');
    lines.push(`  <wpt lat="${num(w.lat)}" lon="${num(w.lng)}">${inner}</wpt>`);
  }
  if (opts.waypoints?.length) {
    lines.push(`  <rte><name>${esc(opts.name)}</name>`);
    opts.waypoints.forEach(([la, ln], i) => lines.push(`    <rtept lat="${num(la)}" lon="${num(ln)}"><name>WP${i + 1}</name></rtept>`));
    lines.push('  </rte>');
  }
  const trk: GpxTrackPoint[] = opts.track ?? opts.geometry?.map(([lat, lng]) => ({ lat, lng })) ?? [];
  if (trk.length) {
    lines.push(`  <trk><name>${esc(opts.name)}</name><trkseg>`);
    for (const p of trk) {
      const inner = [
        p.ele !== undefined ? `<ele>${p.ele.toFixed(1)}</ele>` : '',
        p.time !== undefined ? `<time>${new Date(p.time).toISOString()}</time>` : '',
      ].join('');
      lines.push(`    <trkpt lat="${num(p.lat)}" lon="${num(p.lng)}">${inner}</trkpt>`);
    }
    lines.push('  </trkseg></trk>');
  }
  lines.push('</gpx>');
  return lines.join('\n');
}

/** Minimal tolerant GPX parser (no DOM dependency so it also runs in tests). */
export function parseGpx(xml: string): GpxData {
  const name = xml.match(/<name>([^<]*)<\/name>/)?.[1]?.trim() || 'Imported route';
  const pointRe = (tag: string) => new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g');
  const attr = (s: string, a: string) => {
    const m = s.match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`));
    return m ? Number(m[1]) : NaN;
  };
  const collect = (tag: string): GpxTrackPoint[] => {
    const out: GpxTrackPoint[] = [];
    for (const m of xml.matchAll(pointRe(tag))) {
      const lat = attr(m[1], 'lat');
      const lng = attr(m[1], 'lon');
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const body = m[2] ?? '';
      const ele = body.match(/<ele>([^<]+)<\/ele>/)?.[1];
      const time = body.match(/<time>([^<]+)<\/time>/)?.[1];
      out.push({ lat, lng, ele: ele ? Number(ele) : undefined, time: time ? Date.parse(time) : undefined });
    }
    return out;
  };
  const rte = collect('rtept');
  const wpt = collect('wpt');
  const track = collect('trkpt');
  const waypoints = (rte.length ? rte : wpt).map((p) => [p.lat, p.lng] as LatLng);
  return { name: unescapeXml(name), waypoints, track };
}

const unescapeXml = (s: string) =>
  s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e as 'lt']!);

/** Pick at most `max` evenly spaced waypoints from a dense track (for re-routing an imported track). */
export function thinToWaypoints(track: LatLng[], max = 20): LatLng[] {
  if (track.length <= max) return track;
  const out: LatLng[] = [];
  for (let i = 0; i < max; i++) out.push(track[Math.round((i * (track.length - 1)) / (max - 1))]);
  return out;
}
