// Ride: plan A → B on the map (Photon search, OSRM with Fastest / Curvy /
// Twistiest, twistiness score), then slide to ride into turn-by-turn.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { ConvoyMap, type ConvoyMapHandle } from '../components/ConvoyMap';
import { PlaceSearch } from '../components/PlaceSearch';
import { SlideButton } from '../components/SlideButton';
import { Icon } from '../components/Icon';
import { navBottom } from '../components/Grip';
import { Segmented } from '../components/ui';
import { FONT, NAV_H, shadow, useTheme } from '../theme';
import { setPlan, setState, useApp } from '../state/store';
import { addStop, clearPlan, here, plan, removeStop, startLocation, startNavigation, stopNavigation, swapEnds } from '../state/ride';
import { TripList } from '../components/TripList';
import { STOP_META } from '../lib/trip';
import { useCrew } from '../state/crew';
import { fmtDist, fmtDuration, fmtDurationShort } from '../lib/geo';
import { maneuverIcon } from '../lib/navigation';
import type { RouteStyle } from '../lib/routing';
import { twistLabel } from '../lib/format';

const STYLES: { v: RouteStyle; label: string }[] = [
  { v: 'fastest', label: 'Fastest' },
  { v: 'curvy', label: 'Curvy' },
  { v: 'extra-curvy', label: 'Twistiest' },
];

export default function Ride() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const p = useApp((s) => s.plan);
  const nav = useApp((s) => s.nav);
  const fix = useApp((s) => s.fix);
  const denied = useApp((s) => s.locationDenied);
  const units = useApp((s) => s.settings.units);
  const crew = useCrew();
  const map = useRef<ConvoyMapHandle>(null);
  const [search, setSearch] = useState<'from' | 'to' | 'stop' | null>(null);
  const [cardH, setCardH] = useState(0);
  const [topH, setTopH] = useState(0);
  const { height: screenH } = useWindowDimensions();
  const bottom = navBottom(ins.bottom) + NAV_H + 12;
  const params = useLocalSearchParams<{ search?: string }>();

  useEffect(() => {
    setState({ hideNav: !!search });
    return () => setState({ hideNav: false });
  }, [search]);

  // Home's "Where to?" opens the search straight away.
  useEffect(() => {
    if (params.search) {
      setSearch('to');
      router.setParams({ search: undefined });
    }
  }, [params.search]);

  // A fresh route: show all of it above the card.
  useEffect(() => {
    if (p.route && !nav) map.current?.fitRoute(p.route, { top: ins.top + topH + 30, bottom: cardH + bottom + 20, left: 40, right: 40 });
  }, [p.route, cardH > 0]);
  const tripPois = (p.trip?.stops ?? []).filter((x) => x.kind !== 'start' && x.kind !== 'end').map((x) => ({ id: x.id, point: x.poi?.point ?? x.point, icon: STOP_META[x.kind].icon }));

  const route = nav?.route ?? p.route;
  const me = fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading } : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ConvoyMap
        ref={map}
        route={route}
        dest={(nav ? nav.route.waypoints.at(-1) : p.to?.point) ?? null}
        vias={nav ? undefined : p.stops.map((x) => x.point)}
        pois={nav ? undefined : tripPois}
        me={me}
        members={crew.room?.members}
        youId={crew.you}
        hazards={crew.room?.hazards}
        shared={crew.room?.route?.geometry}
        follow={!!nav}
        bottomInset={nav ? 200 : cardH + bottom}
        attributionPosition={{ top: ins.top + 124, right: 22 }}
      />

      {nav ? (
        <NavigationHud />
      ) : (
        <>
          {/* Where to? — then From / stops / To, like Google Maps. */}
          <View onLayout={(e) => setTopH(e.nativeEvent.layout.height)} style={[styles.top, { top: ins.top + 10 }]}>
            {!p.to ? (
              <Pressable onPress={() => setSearch('to')} style={[styles.where, { backgroundColor: t.surface }, shadow(t, 1.5)]} accessibilityRole="search">
                <Icon.search size={20} color={t.text3} />
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.medium, fontSize: 16, color: t.text3 }}>Where to?</Text>
              </Pressable>
            ) : (
              <View style={[styles.legs, { backgroundColor: t.surface }, shadow(t, 1.5)]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Leg dot="from" label={p.from ? p.from.name : fix ? 'My location' : 'My location (finding you…)'} onPress={() => setSearch('from')} />
                  {p.stops.map((st, i) => (
                    <Leg key={`${st.id}-${i}`} dot="stop" n={i + 1} label={st.name} onPress={() => {}} onRemove={() => removeStop(i)} />
                  ))}
                  <Leg dot="to" label={p.to.name} onPress={() => setSearch('to')} />
                  <Pressable onPress={() => setSearch('stop')} style={styles.addStop} accessibilityLabel="Add a stop">
                    <Icon.plus size={16} color={t.accent} />
                    <Text style={{ fontFamily: FONT.semibold, fontSize: 13.5, color: t.accent }}>Add stop</Text>
                  </Pressable>
                </View>
                <View style={{ gap: 6, alignItems: 'center' }}>
                  <Pressable hitSlop={6} onPress={clearPlan} style={[styles.legBtn, { backgroundColor: t.surface2 }]} accessibilityLabel="Clear route">
                    <Icon.close size={17} color={t.text2} />
                  </Pressable>
                  <Pressable hitSlop={6} onPress={swapEnds} style={[styles.legBtn, { backgroundColor: t.surface2 }]} accessibilityLabel="Swap start and destination">
                    <Icon.swap size={17} color={t.text2} />
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          <Pressable
            onPress={() => {
              const h = here();
              if (h) map.current?.centerOn(h, 14);
              else void startLocation();
            }}
            style={[styles.locate, { backgroundColor: t.surface, bottom: (p.to ? cardH : 0) + bottom + 12 }, shadow(t)]}
            accessibilityLabel="Centre on me"
          >
            <Icon.locate color={t.text} />
          </Pressable>

          {denied && !p.to ? (
            <View style={[styles.card, { bottom, backgroundColor: t.surface }, shadow(t)]}>
              <Text style={{ fontFamily: FONT.bold, fontSize: 15, color: t.text }}>Location is off</Text>
              <Text style={{ fontFamily: FONT.regular, fontSize: 13.5, color: t.text3 }}>Allow location in Settings to plan from where you are and get turn-by-turn. You can still pick a start point.</Text>
            </View>
          ) : null}

          {p.to ? (
            <View onLayout={(e) => setCardH(e.nativeEvent.layout.height)} style={[styles.card, { bottom, backgroundColor: t.surface, maxHeight: Math.max(260, screenH - bottom - ins.top - topH - 40) }, shadow(t, 1.5)]}>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14 }} showsVerticalScrollIndicator={false}>
                <Segmented value={p.style} options={STYLES} onChange={(v) => void plan(v)} />
                {p.busy ? (
                  <View style={styles.busy}>
                    <ActivityIndicator color={t.text3} />
                    <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.medium, color: t.text3 }}>{p.progress || 'Finding roads…'}</Text>
                  </View>
                ) : p.error ? (
                  <Text style={{ fontFamily: FONT.medium, color: t.bad, fontSize: 13.5 }}>{p.error}</Text>
                ) : p.route ? (
                  <>
                    <View style={styles.facts}>
                      <Fact v={fmtDist(p.route.distanceM, units)} k="distance" />
                      <Fact v={fmtDurationShort(p.route.durationS)} k="riding" />
                      <Fact v={String(p.route.curvature.bends)} k="bends" />
                    </View>
                    <View style={{ gap: 6 }}>
                      <View style={[styles.twistBar, { backgroundColor: t.surface2 }]}>
                        <View style={{ width: `${Math.max(3, p.route.curvature.score)}%`, height: '100%', borderRadius: 4, backgroundColor: t.acc }} />
                      </View>
                      <Text style={{ fontFamily: FONT.medium, fontSize: 13, color: t.text3 }}>
                        Twistiness <Text style={{ fontFamily: FONT.bold, color: t.text }}>{p.route.curvature.score}</Text>/100 · {twistLabel(p.route.curvature.score)}
                      </Text>
                    </View>
                    <TripList />
                  </>
                ) : null}
              </ScrollView>
              <SlideButton label="Slide to ride" disabled={!p.route || p.busy} onDone={() => p.route && void startNavigation(p.route)} />
            </View>
          ) : null}
        </>
      )}

      {search ? (
        <PlaceSearch
          field={search}
          onClose={() => setSearch(null)}
          onPick={(hit) => {
            setSearch(null);
            if (search === 'stop') {
              if (hit) addStop(hit);
              return;
            }
            if (search === 'to') setPlan({ to: hit, route: null, error: null });
            else setPlan({ from: hit, route: null, error: null });
            void plan();
          }}
        />
      ) : null}
    </View>
  );
}

function Leg({ dot, n, label, onPress, onRemove }: { dot: 'from' | 'stop' | 'to'; n?: number; label: string; onPress: () => void; onRemove?: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.leg, { borderBottomColor: t.line, opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.legDot}>
        {dot === 'from' ? (
          <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: t.blue }} />
        ) : dot === 'to' ? (
          <Icon.pin size={17} color={t.accent} />
        ) : (
          <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 10, color: t.text }}>{n}</Text>
          </View>
        )}
      </View>
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: dot === 'to' ? FONT.bold : FONT.semibold, fontSize: 15, color: t.text }}>{label}</Text>
      {onRemove ? (
        <Pressable hitSlop={8} onPress={onRemove} accessibilityLabel={`Remove stop ${label}`}>
          <Icon.close size={16} color={t.text3} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Fact({ v, k }: { v: string; k: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text numberOfLines={1} style={{ fontFamily: FONT.extrabold, fontSize: 20, letterSpacing: -0.6, color: t.text }}>{v}</Text>
      <Text style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>{k}</Text>
    </View>
  );
}

/** Guidance banner on top, speed / arrival / end on the bottom. */
function NavigationHud() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const nav = useApp((s) => s.nav)!;
  const fix = useApp((s) => s.fix);
  const units = useApp((s) => s.settings.units);
  const st = nav.state;
  const next = st?.next ?? nav.route.steps[0];
  const kmh = fix?.speedKmh ?? null;
  const bottom = navBottom(ins.bottom) + NAV_H + 12;
  return (
    <>
      <View style={[styles.banner, { top: ins.top + 8, backgroundColor: '#121212' }]}>
        <Text style={styles.arrow}>{next ? maneuverIcon(next.maneuver.type, next.maneuver.modifier) : '↑'}</Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 26, color: '#fff', letterSpacing: -0.8 }}>
            {nav.rerouting ? 'Rerouting…' : st ? fmtDist(st.distToNextM, units) : 'Starting'}
          </Text>
          <Text numberOfLines={2} style={{ fontFamily: FONT.semibold, fontSize: 15, color: 'rgba(255,255,255,0.85)' }}>
            {next?.instruction ?? 'Head out'}
          </Text>
          {st?.following && st.following.maneuver.type !== 'arrive' ? (
            <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: 'rgba(255,255,255,0.55)', marginTop: 2 }}>
              Then {maneuverIcon(st.following.maneuver.type, st.following.maneuver.modifier)} {st.following.instruction}
            </Text>
          ) : null}
        </View>
      </View>
      {st?.offRoute && !nav.rerouting ? (
        <View style={[styles.offRoute, { top: ins.top + 130, backgroundColor: t.bad }]}>
          <Text style={{ fontFamily: FONT.bold, color: '#fff' }}>Off route</Text>
        </View>
      ) : null}
      <View style={[styles.hud, { bottom, backgroundColor: t.surface }, shadow(t, 1.5)]}>
        <View style={{ alignItems: 'center', minWidth: 62 }}>
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, color: t.text, letterSpacing: -1 }}>
            {kmh === null ? '–' : Math.round(units === 'imperial' ? kmh / 1.609 : kmh)}
          </Text>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 11.5, color: t.text3 }}>{units === 'imperial' ? 'mph' : 'km/h'}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: FONT.extrabold, fontSize: 20, color: t.text }}>
            {st ? new Date(Date.now() + st.remainingS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 13, color: t.text3 }}>
            {st ? `${fmtDist(st.remainingM, units)} · ${fmtDuration(st.remainingS)}` : 'Finding you…'}
          </Text>
        </View>
        <Pressable onPress={stopNavigation} style={({ pressed }) => [styles.end, { opacity: pressed ? 0.7 : 1 }]} accessibilityLabel="End ride">
          <Text style={{ fontFamily: FONT.bold, color: '#fff', fontSize: 15 }}>End</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 16, right: 16, gap: 8 },
  legs: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 26, paddingVertical: 6, paddingLeft: 14, paddingRight: 8 },
  leg: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  legDot: { width: 20, alignItems: 'center' },
  legBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  addStop: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 30 },
  where: { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  locate: { position: 'absolute', right: 16, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', left: 14, right: 14, borderRadius: 28, padding: 14, gap: 14 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  facts: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  twistBar: { height: 8, borderRadius: 4, overflow: 'hidden', marginHorizontal: 4 },
  banner: { position: 'absolute', left: 12, right: 12, borderRadius: 26, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  arrow: { fontSize: 44, color: '#fff', width: 52, textAlign: 'center' },
  offRoute: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  hud: { position: 'absolute', left: 14, right: 14, borderRadius: 28, padding: 12, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  end: { height: 48, paddingHorizontal: 22, borderRadius: 999, backgroundColor: '#ff3b30', alignItems: 'center', justifyContent: 'center' },
});
