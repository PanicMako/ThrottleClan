// The full-screen trip planner: route, how many days, when you leave, the
// plan day by day (breaks, fuel, lunch, where you sleep and hotels), and
// food / tea / fuel / hotels / viewpoints you can add along the way.
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, useTheme } from '../theme';
import { openInApp } from './InAppBrowser';
import { Icon } from './Icon';
import { PlaceSearch } from './PlaceSearch';
import { RouteLegs, type LegField } from './RouteLegs';
import { SlideButton } from './SlideButton';
import { TripList, dayName, reviewsUrl, time, tomorrowAt } from './TripList';
import { getState, setPlan, useApp } from '../state/store';
import { addStop, pinNight, plan, rideHours, setDays, setDeparture, startNavigation, unpinNight } from '../state/ride';
import { findPlaces, prettyType, type PlaceKind, type Poi } from '../lib/trip';
import { cumulative, fmtDist, fmtDurationShort, haversine, pointAlong, type LatLng } from '../lib/geo';
import { nearby } from '../lib/geocode';
import type { Route } from '../lib/routing';

export function TripPlanner({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const p = useApp((s) => s.plan);
  const units = useApp((s) => s.settings.units);
  const [search, setSearch] = useState<LegField | null>(null);
  const trip = p.trip;
  const hours = rideHours(p.route);

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={[styles.head, { borderBottomColor: t.line }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 12.5, letterSpacing: 0.6, textTransform: 'uppercase', color: t.text3 }}>Trip plan</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.extrabold, fontSize: 22, letterSpacing: -0.6, color: t.text }}>
              {p.from?.name ?? 'My location'} → {p.to?.name ?? '…'}
            </Text>
          </View>
          <Pressable hitSlop={10} onPress={onClose} style={[styles.round, { backgroundColor: t.surface2 }]} accessibilityLabel="Back to the map">
            <Icon.close size={18} color={t.text2} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 130 + ins.bottom }} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { backgroundColor: t.surface }]}>
            <RouteLegs onSearch={setSearch} onClear={onClose} />
          </View>

          {p.busy ? (
            <View style={styles.busy}>
              <ActivityIndicator color={t.text3} />
              <Text style={{ flex: 1, fontFamily: FONT.medium, color: t.text3 }}>{p.progress || 'Finding roads…'}</Text>
            </View>
          ) : p.error ? (
            <Text style={{ fontFamily: FONT.medium, color: t.bad }}>{p.error}</Text>
          ) : null}

          {p.route ? (
            <>
              <View style={styles.stats}>
                <Stat v={fmtDist(p.route.distanceM, units)} k="distance" />
                <Stat v={fmtDurationShort(hours * 3600)} k="riding" />
                <Stat v={trip ? String(trip.days) : '–'} k={trip?.days === 1 ? 'day' : 'days'} />
                <Stat v={trip ? time(trip.arriveAt) : '–'} k={trip && trip.days > 1 ? `arrive ${dayName(trip.arriveAt).split(',')[0]}` : 'arrive'} />
              </View>

              <Section title="How many days?" sub="Pick a number and we'll find where to sleep each night.">
                <DayPicker hours={hours} />
                {p.nights.length ? (
                  <View style={{ gap: 6 }}>
                    {p.nights.map((n, i) => (
                      <View key={`${n.label}-${i}`} style={[styles.pin, { backgroundColor: t.surface2 }]}>
                        <Text style={{ fontSize: 16 }}>🛏</Text>
                        <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.semibold, fontSize: 14, color: t.text }}>Sleep in {n.label}</Text>
                        <Pressable hitSlop={8} onPress={() => unpinNight(i)} accessibilityLabel={`Don't stop in ${n.label}`}>
                          <Icon.close size={16} color={t.text3} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Pressable onPress={() => setSearch('night')} style={styles.link}>
                  <Icon.plus size={16} color={t.accent} />
                  <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: t.accent }}>Choose a town to sleep in</Text>
                </Pressable>
              </Section>

              <Section title="When do you leave?">
                <LeavePicker />
              </Section>

              <Section title="Your plan" right={p.tripBusy ? <ActivityIndicator size="small" color={t.text3} /> : null}>
                <TripList />
              </Section>

              <Section title="Find on the way" sub="Places along your route. Add one and the route goes through it.">
                <AlongRoute route={p.route} />
              </Section>
            </>
          ) : null}
        </ScrollView>

        <View style={[styles.foot, { paddingBottom: ins.bottom + 12, backgroundColor: t.bg, borderTopColor: t.line }]}>
          <SlideButton
            label="Slide to ride"
            disabled={!p.route || p.busy}
            onDone={() => {
              const r = getState().plan.route;
              if (!r) return;
              onClose();
              void startNavigation(r);
            }}
          />
        </View>

        {search ? (
          <View style={StyleSheet.absoluteFill}>
            <PlaceSearch
              field={search === 'night' ? 'stop' : search}
              onClose={() => setSearch(null)}
              onPick={(hit) => {
                setSearch(null);
                if (search === 'night') return hit && pinNight(hit);
                if (search === 'stop') return hit && addStop(hit);
                if (search === 'to') setPlan({ to: hit, loopKm: null, route: null, error: null, days: null, nights: [] });
                else setPlan({ from: hit, route: null, error: null, nights: [] });
                void plan();
              }}
            />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function Section({ title, sub, right, children }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: FONT.extrabold, fontSize: 18, letterSpacing: -0.4, color: t.text }}>{title}</Text>
          {right}
        </View>
        {sub ? <Text style={{ fontFamily: FONT.medium, fontSize: 13, color: t.text3 }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Stat({ v, k }: { v: string; k: string }) {
  const t = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: t.surface }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: FONT.extrabold, fontSize: 18, letterSpacing: -0.5, color: t.text }}>{v}</Text>
      <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12, color: t.text3 }}>{k}</Text>
    </View>
  );
}

/** "Auto" plus the sensible day counts for this route, each with its riding hours a day. */
function DayPicker({ hours }: { hours: number }) {
  const t = useTheme();
  const days = useApp((s) => s.plan.days);
  const min = Math.max(1, Math.ceil(hours / 14));
  const max = Math.min(7, Math.max(min + 2, Math.ceil(hours / 4)));
  const opts: (number | null)[] = [null];
  for (let d = min; d <= max; d++) opts.push(d);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {opts.map((d) => {
        const on = d === days;
        const per = d ? hours / d : 0;
        return (
          <Pressable key={String(d)} onPress={() => setDays(d)} accessibilityState={{ selected: on }} style={[styles.dayChip, { backgroundColor: on ? t.inv : t.surface, borderColor: on ? t.inv : t.line }]}>
            <Text style={{ fontFamily: FONT.extrabold, fontSize: 16, color: on ? t.onInv : t.text }}>{d ? `${d} day${d > 1 ? 's' : ''}` : 'Auto'}</Text>
            <Text style={{ fontFamily: FONT.medium, fontSize: 12, color: on ? t.onInv : per > 10 ? t.warn : t.text3, opacity: on ? 0.8 : 1 }}>
              {d ? `${fmtDurationShort(per * 3600)} a day` : 'your pace'}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function LeavePicker() {
  const t = useTheme();
  const leave = useApp((s) => s.plan.departAt);
  const opts = [
    { label: 'Now', at: null as number | null },
    { label: 'Tomorrow 5 am', at: tomorrowAt(5) },
    { label: 'Tomorrow 6 am', at: tomorrowAt(6) },
    { label: 'Tomorrow 8 am', at: tomorrowAt(8) },
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {opts.map((o) => {
        const on = o.at === null ? leave === null : leave === o.at;
        return (
          <Pressable key={o.label} onPress={() => setDeparture(o.at)} style={[styles.chip, { backgroundColor: on ? t.inv : t.surface2 }]}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: on ? t.onInv : t.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

type Along = { id: string; name: string; type: string; point: LatLng; alongM: number; offRouteM: number };
const KINDS: { id: string; label: string; kind?: PlaceKind }[] = [
  { id: 'food', label: '🍽 Food', kind: 'lunch' },
  { id: 'tea', label: '☕ Tea & dhabas', kind: 'break' },
  { id: 'fuel', label: '⛽ Fuel', kind: 'fuel' },
  { id: 'stay', label: '🛏 Hotels', kind: 'overnight' },
  { id: 'views', label: '🌄 Viewpoints' },
];

/** Sample the route every ~80 km and look for places of one kind near each point. */
async function searchAlong(kindId: string, route: Route, photonUrl: string, onProgress: (done: number, total: number) => void): Promise<Along[]> {
  const g = route.geometry;
  const cum = cumulative(g);
  const total = cum[cum.length - 1];
  const n = Math.min(12, Math.max(3, Math.round(total / 80000)));
  const pts = Array.from({ length: n }, (_, i) => ({ along: (total * (i + 0.5)) / n, point: pointAlong(g, cum, (total * (i + 0.5)) / n).point }));
  const kind = KINDS.find((k) => k.id === kindId)?.kind;
  const out = new Map<string, Along>();
  let done = 0;
  const run = async (q: { along: number; point: LatLng }) => {
    try {
      const found: Poi[] = kind
        ? await findPlaces(kind, q.point, { routeGeom: g, cum, photonUrl })
        : (await nearby(photonUrl, 'views', q.point, 12)).map((h) => ({ id: h.id, name: h.name, type: h.kind, point: h.point, offRouteM: haversine(q.point, h.point), tags: {} }));
      for (const f of found.slice(0, 4)) if (!out.has(f.id)) out.set(f.id, { ...f, alongM: q.along });
    } catch {
      /* skip this stretch */
    }
    onProgress(++done, n);
  };
  for (let i = 0; i < pts.length; i += 3) await Promise.all(pts.slice(i, i + 3).map(run));
  return [...out.values()].sort((a, b) => a.alongM - b.alongM);
}

function AlongRoute({ route }: { route: Route }) {
  const t = useTheme();
  const units = useApp((s) => s.settings.units);
  const photonUrl = useApp((s) => s.settings.photonUrl);
  const [kind, setKind] = useState<string | null>(null);
  const [list, setList] = useState<Along[]>([]);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const pick = async (id: string) => {
    setKind(id);
    setList([]);
    setProg([0, 1]);
    const res = await searchAlong(id, route, photonUrl, (d, n) => setProg([d, n]));
    setList(res);
    setProg(null);
  };
  return (
    <View style={{ gap: 10 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {KINDS.map((k) => (
          <Pressable key={k.id} onPress={() => void pick(k.id)} style={[styles.chip, { backgroundColor: kind === k.id ? t.inv : t.surface2 }]}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: kind === k.id ? t.onInv : t.text }}>{k.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {prog ? (
        <View style={styles.busy}>
          <ActivityIndicator color={t.text3} />
          <Text style={{ fontFamily: FONT.medium, color: t.text3 }}>Looking along the route… {prog[0]}/{prog[1]}</Text>
        </View>
      ) : kind && !list.length ? (
        <Text style={{ fontFamily: FONT.medium, fontSize: 13.5, color: t.text3 }}>Nothing listed on OpenStreetMap along this route. Try another kind, or Add stop to search by name.</Text>
      ) : null}
      {list.slice(0, 30).map((o) => (
        <View key={o.id} style={[styles.along, { backgroundColor: t.surface }]}>
          <View style={[styles.km, { backgroundColor: t.surface2 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: FONT.bold, fontSize: 12.5, color: t.text }}>{fmtDist(o.alongM, units)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 14.5, color: t.text }}>{o.name}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>
              {prettyType(o.type)} · {o.offRouteM > 200 ? `${fmtDist(o.offRouteM, units)} off route` : 'on the way'}
            </Text>
            <Pressable hitSlop={6} onPress={() => openInApp(reviewsUrl(o.name, o.point))}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.accent, marginTop: 2 }}>Reviews ↗</Text>
            </Pressable>
          </View>
          <Pressable
            onPress={() => addStop({ id: o.id, name: o.name, detail: prettyType(o.type), point: o.point, category: 'poi', kind: o.type })}
            style={[styles.add, { backgroundColor: t.inv }]}
            accessibilityLabel={`Add ${o.name} as a stop`}
          >
            <Icon.plus size={16} color={t.onInv} />
            <Text style={{ fontFamily: FONT.bold, fontSize: 13, color: t.onInv }}>Add</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, paddingLeft: 14, paddingRight: 8, paddingVertical: 4 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 10, gap: 2 },
  dayChip: { minWidth: 96, borderRadius: 18, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14, gap: 2 },
  chip: { height: 38, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center' },
  pin: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingHorizontal: 12, height: 44 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36 },
  along: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 12 },
  km: { width: 62, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 12, borderRadius: 999 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
