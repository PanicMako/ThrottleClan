// "Ride from here": pick how far you feel like going and get a few real rides
// from where you are. Close enough beats exact: a 50 km ride might be 46 or 57
// if that's the better road.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { router } from 'expo-router';
import { FONT, useTheme } from '../theme';
import { useApp } from '../state/store';
import { openRideIdea, startLocation, suggestRides, type RideIdea } from '../state/ride';
import { fmtDist, fmtDurationShort, type LatLng } from '../lib/geo';
import { Chips } from './ui';

const DISTANCES = [25, 50, 100, 150];
const W = 180;
const H = 92;

function Shape({ pts, start, color, dot, bg }: { pts: LatLng[]; start: LatLng; color: string; dot: string; bg: string }) {
  const step = Math.max(1, Math.floor(pts.length / 120));
  const s = pts.filter((_, i) => i % step === 0);
  const k = Math.cos((start[0] * Math.PI) / 180);
  const xs = s.map((p) => p[1] * k);
  const ys = s.map((p) => -p[0]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min((W - 16) / Math.max(1e-6, x1 - x0), (H - 16) / Math.max(1e-6, y1 - y0));
  const ox = (W - (x1 - x0) * sc) / 2;
  const oy = (H - (y1 - y0) * sc) / 2;
  const X = (x: number) => ox + (x - x0) * sc;
  const Y = (y: number) => oy + (y - y0) * sc;
  const d = 'M' + xs.map((x, i) => `${X(x).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join('L');
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ backgroundColor: bg, borderRadius: 14 }}>
      <Path d={d} stroke={color} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={X(start[1] * k)} cy={Y(-start[0])} r={4.5} fill={dot} stroke={bg} strokeWidth={2} />
    </Svg>
  );
}

export function RideIdeas() {
  const t = useTheme();
  const units = useApp((s) => s.settings.units);
  const here = useApp((s) => (s.fix ? `${s.fix.lat.toFixed(2)},${s.fix.lng.toFixed(2)}` : null));
  const [km, setKm] = useState(50);
  const [ideas, setIdeas] = useState<RideIdea[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!here) return;
    let live = true;
    setIdeas(null);
    setErr(null);
    suggestRides(km)
      ?.then((x) => live && setIdeas(x))
      .catch((e) => live && setErr((e as Error).message));
    return () => {
      live = false;
    };
  }, [km, here]);

  return (
    <View style={{ gap: 10, marginTop: 6 }}>
      <Text style={{ fontFamily: FONT.extrabold, fontSize: 19, letterSpacing: -0.5, color: t.text }}>Ride from here</Text>
      <Chips value={km} onChange={(v) => setKm(v as number)} options={DISTANCES.map((d) => ({ v: d, label: `${d} km` }))} />
      {!here ? (
        <Pressable onPress={() => void startLocation()} style={[styles.empty, { backgroundColor: t.surface, borderColor: t.line }]}>
          <Text style={{ fontSize: 24 }}>📍</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: t.text }}>Turn on location</Text>
            <Text style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>We'll suggest twisty rides that start where you are.</Text>
          </View>
        </Pressable>
      ) : err ? (
        <View style={[styles.empty, { backgroundColor: t.surface, borderColor: t.line }]}>
          <Text style={{ fontSize: 24 }}>😕</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: t.text }}>Couldn't find rides right now</Text>
            <Text numberOfLines={2} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>{err}</Text>
          </View>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
          {(ideas ?? [null, null, null]).map((it, i) =>
            it ? (
              <Pressable
                key={i}
                onPress={() => (openRideIdea(it, km), router.navigate('/ride'))}
                style={({ pressed }) => [styles.card, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.85 : 1 }]}
                accessibilityLabel={`${it.name}, ${fmtDist(it.route.distanceM, units)}`}
              >
                <Shape pts={it.route.geometry} start={it.start} color={t.accent} dot={t.text} bg={t.surface2} />
                <View style={[styles.tag, { backgroundColor: t.surface }]}>
                  <Text style={{ fontFamily: FONT.bold, fontSize: 10.5, color: t.text2 }}>{it.outBack ? 'There & back' : 'Loop'}</Text>
                </View>
                <Text numberOfLines={1} style={{ fontFamily: FONT.extrabold, fontSize: 16, letterSpacing: -0.3, color: t.text, marginTop: 6 }}>{it.name}</Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>
                  {fmtDist(it.route.distanceM, units)} · {fmtDurationShort(it.route.durationS * 1.1)} · {it.route.curvature.score >= 55 ? 'very twisty' : it.route.curvature.score >= 30 ? 'twisty' : 'easy roads'}
                </Text>
              </Pressable>
            ) : (
              <View key={i} style={[styles.card, styles.skel, { backgroundColor: t.surface, borderColor: t.line }]}>
                <View style={{ height: H, borderRadius: 14, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  {i === 0 ? <ActivityIndicator color={t.text3} /> : null}
                </View>
                <View style={{ height: 14, width: '70%', borderRadius: 6, backgroundColor: t.surface2, marginTop: 8 }} />
                <View style={{ height: 11, width: '50%', borderRadius: 6, backgroundColor: t.surface2, marginTop: 6 }} />
              </View>
            ),
          )}
        </ScrollView>
      )}
      {ideas && ideas.length === 0 ? <Text style={{ fontFamily: FONT.medium, color: t.text3 }}>No good rides that far from here. Try another distance.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 212, padding: 12, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  skel: { opacity: 0.8 },
  tag: { position: 'absolute', top: 18, left: 18, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
});
