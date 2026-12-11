// The ride's plan, stop by stop (after the web app's TripItinerary): when you
// leave, every rest break, fuel stop, lunch and overnight stay with a real
// place for each, other nearby options, and hotel booking links for nights.
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { FONT, useTheme } from '../theme';
import { setSettings, useApp } from '../state/store';
import { chooseStopPlace, setDeparture, plan as replan } from '../state/ride';
import { STOP_META, findPlaces, prettyType, type Poi, type TripStop } from '../lib/trip';
import { BUDGETS, TIER_LABEL, bookingLinks, hotelTier, sortByBudget, townOf, type HotelBudget } from '../lib/hotels';
import { fmtDist } from '../lib/geo';

const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayName = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

function tomorrowAt(h: number) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(h, 0, 0, 0);
  return d.getTime();
}

export function TripList() {
  const t = useTheme();
  const p = useApp((s) => s.plan);
  const units = useApp((s) => s.settings.units);
  const vehicle = useApp((s) => s.settings.vehicle);
  const trip = p.trip;
  if (!trip || !p.route) return null;

  const counts = (k: TripStop['kind']) => trip.stops.filter((s) => s.kind === k || s.also.includes(k)).length;
  const parts = [
    trip.days > 1 ? `${trip.days} days` : null,
    counts('break') ? `${counts('break')} break${counts('break') === 1 ? '' : 's'}` : null,
    counts('fuel') ? `${counts('fuel')} fuel` : null,
    counts('lunch') ? 'lunch' : null,
    counts('overnight') ? `${counts('overnight')} night${counts('overnight') === 1 ? '' : 's'}` : null,
  ].filter(Boolean);

  const leave = p.departAt;
  const in1h = Date.now() + 3600e3;
  const t6 = tomorrowAt(6);
  const DEPART: { label: string; at: number | null; on: boolean }[] = [
    { label: 'Leave now', at: null, on: leave === null },
    { label: 'In 1 hour', at: in1h, on: leave !== null && Math.abs(leave - in1h) < 30 * 60e3 },
    { label: 'Tomorrow 6 am', at: t6, on: leave === t6 },
  ];

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.headRow}>
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 17, color: t.text, flex: 1 }}>Your stops</Text>
        {p.tripBusy ? <ActivityIndicator size="small" color={t.text3} /> : null}
      </View>
      <Text style={{ fontFamily: FONT.medium, fontSize: 13, color: t.text3, marginTop: -6 }}>
        {parts.length ? parts.join(' · ') : 'Short ride, no stops needed'} · arrive {trip.days > 1 ? `${dayName(trip.arriveAt)}, ` : ''}{time(trip.arriveAt)}
      </Text>
      <View style={styles.chips}>
        {DEPART.map((d) => (
          <Pressable key={d.label} onPress={() => setDeparture(d.at)} style={[styles.chip, { backgroundColor: d.on ? t.inv : t.surface2 }]}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: d.on ? t.onInv : t.text }}>{d.label}</Text>
          </Pressable>
        ))}
      </View>

      <View>
        {trip.stops.map((s, i) => (
          <StopRow key={s.id} s={s} first={i === 0} last={i === trip.stops.length - 1} multiDay={trip.days > 1} units={units} prevDay={i > 0 ? trip.stops[i - 1].day : s.day} />
        ))}
      </View>
      <DestinationStays />
      <Text style={{ fontFamily: FONT.regular, fontSize: 12, color: t.text3 }}>
        Breaks follow road-safety advice for a {vehicle === 'car' ? 'car' : 'motorcycle'} (Garage → Vehicle). Places come from OpenStreetMap; check opening hours before you rely on one.
      </Text>
    </View>
  );
}

function StopRow({ s, first, last, multiDay, units, prevDay }: { s: TripStop; first: boolean; last: boolean; multiDay: boolean; units: 'metric' | 'imperial'; prevDay: number }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const meta = STOP_META[s.kind];
  const extra = s.also.filter((k) => !(s.kind === 'overnight' && k === 'break')).map((k) => STOP_META[k].label.toLowerCase());
  const stopMin = Math.round((s.departAt - s.arriveAt) / 60000);
  const canOpen = (s.options?.length ?? 0) > 0 || s.kind === 'overnight';
  const title =
    s.kind === 'start' ? 'Leave' : s.kind === 'end' ? 'Arrive' : s.kind === 'overnight' ? `Overnight${townOf(s.poi) ? ` in ${townOf(s.poi)}` : ''}` : meta.label + (extra.length ? ` + ${extra.join(' + ')}` : '');
  const sub =
    s.kind === 'start' || s.kind === 'end'
      ? fmtDist(s.alongM, units) + (s.kind === 'end' ? ' ridden' : '')
      : s.poi
        ? `${s.poi.name} · ${prettyType(s.poi.type)}${s.poi.offRouteM > 150 ? ` · ${fmtDist(s.poi.offRouteM, units)} off route` : ''}`
        : s.options === undefined
          ? 'Finding a place…'
          : 'Nothing listed nearby. Stop where it’s safe.';

  return (
    <>
      {multiDay && s.day !== prevDay ? (
        <Text style={{ fontFamily: FONT.bold, fontSize: 12.5, color: t.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6, marginBottom: 4 }}>
          Day {s.day + 1} · {dayName(s.arriveAt)}
        </Text>
      ) : null}
      <Pressable disabled={!canOpen} onPress={() => setOpen((o) => !o)} style={({ pressed }) => [styles.stop, { opacity: pressed ? 0.75 : 1 }]}>
        <View style={styles.timeCol}>
          <Text style={{ fontFamily: FONT.bold, fontSize: 13.5, color: t.text }}>{time(s.kind === 'start' ? s.departAt : s.arriveAt)}</Text>
          {stopMin > 0 && !first && !last && s.kind !== 'overnight' ? <Text style={{ fontFamily: FONT.medium, fontSize: 11.5, color: t.text3 }}>{stopMin} min</Text> : null}
        </View>
        <View style={styles.rail}>
          <View style={[styles.railLine, { backgroundColor: first ? 'transparent' : t.line2 }]} />
          <View style={[styles.dot, { backgroundColor: s.kind === 'overnight' ? t.accent2 : first || last ? t.inv : t.surface2 }]}>
            <Text style={{ fontSize: 14 }}>{first ? '🏁' : last ? '⚑' : meta.icon}</Text>
          </View>
          <View style={[styles.railLine, { backgroundColor: last ? 'transparent' : t.line2 }]} />
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
          <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 14.5, color: t.text }}>{title}</Text>
          <Text numberOfLines={2} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>{sub}</Text>
          {s.kind === 'overnight' && s.sunsetAt ? <Text style={{ fontFamily: FONT.medium, fontSize: 12, color: t.text3 }}>Sunset {time(s.sunsetAt)} · leave {time(s.departAt)}</Text> : null}
        </View>
        {canOpen ? <Text style={{ fontFamily: FONT.bold, fontSize: 16, color: t.text3, paddingLeft: 6 }}>{open ? '–' : '+'}</Text> : null}
      </Pressable>
      {open ? <StopDetail s={s} units={units} /> : null}
    </>
  );
}

function StopDetail({ s, units }: { s: TripStop; units: 'metric' | 'imperial' }) {
  const t = useTheme();
  const budget = useApp((x) => x.settings.hotelBudget);
  const options = s.options ?? [];
  return (
    <View style={[styles.detail, { backgroundColor: t.surface2 }]}>
      {s.kind === 'overnight' ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.text3 }}>Hotels you prefer</Text>
          <View style={styles.chips}>
            {BUDGETS.map((b) => (
              <Pressable
                key={b.v}
                onPress={() => {
                  setSettings({ hotelBudget: b.v as HotelBudget });
                  void replan();
                }}
                style={[styles.chip, { backgroundColor: budget === b.v ? t.inv : t.surface }]}
              >
                <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: budget === b.v ? t.onInv : t.text }}>{b.e} {b.t}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {options.length ? <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.text3 }}>{s.kind === 'overnight' ? 'Stays near here' : 'Other places here'} · tap to pick</Text> : null}
      {options.map((o) => (
        <PoiRow key={o.id} o={o} on={s.poi?.id === o.id} units={units} hotel={s.kind === 'overnight'} onPress={() => chooseStopPlace(s.id, o.id)} />
      ))}
      {s.kind === 'overnight' ? <BookingLinks hotel={s.poi?.name} town={townOf(s.poi, '')} checkIn={s.arriveAt} nights={1 + (s.restDays ?? 0)} /> : null}
    </View>
  );
}

function PoiRow({ o, on, units, hotel, onPress }: { o: Poi; on: boolean; units: 'metric' | 'imperial'; hotel?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.poi, { backgroundColor: on ? t.surface : 'transparent', borderColor: on ? t.text : t.line }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 13.5, color: t.text }}>{o.name}</Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12, color: t.text3 }}>
          {[hotel ? TIER_LABEL[hotelTier(o)] : prettyType(o.type), o.offRouteM > 150 ? `${fmtDist(o.offRouteM, units)} off route` : 'on the way'].join(' · ')}
        </Text>
      </View>
      <Pressable hitSlop={6} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${o.point[0]},${o.point[1]}`)} accessibilityLabel={`Open ${o.name} in maps`}>
        <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.accent }}>Map</Text>
      </Pressable>
    </Pressable>
  );
}

function BookingLinks({ hotel, town, checkIn, nights }: { hotel?: string; town: string; checkIn: number; nights: number }) {
  const t = useTheme();
  if (!hotel && !town) return null;
  const links = bookingLinks({ hotel, town: town || hotel || '', checkIn, nights, adults: 1 });
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.text3 }}>Book for {new Date(checkIn).toLocaleDateString([], { day: 'numeric', month: 'short' })}</Text>
      <View style={styles.chips}>
        {links.map((l) => (
          <Pressable key={l.id} onPress={() => void Linking.openURL(l.url)} style={[styles.chip, { backgroundColor: l.id === 'google' ? t.inv : t.surface }]}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: l.id === 'google' ? t.onInv : t.text }}>{l.label} ↗</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Hotels at the destination, on request. */
function DestinationStays() {
  const t = useTheme();
  const to = useApp((s) => s.plan.to);
  const arrive = useApp((s) => s.plan.trip?.arriveAt ?? Date.now());
  const units = useApp((s) => s.settings.units);
  const budget = useApp((s) => s.settings.hotelBudget);
  const [list, setList] = useState<Poi[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  if (!to || to.id === 'me') return null;
  const load = async () => {
    setBusy(true);
    try {
      setList(sortByBudget((await findPlaces('overnight', to.point)).slice(0, 8), budget));
    } catch {
      setList([]);
    } finally {
      setBusy(false);
    }
  };
  const chosen = list?.find((x) => x.id === pick);
  return (
    <View style={[styles.detail, { backgroundColor: t.surface2 }]}>
      {list === null ? (
        <Pressable onPress={() => void load()} disabled={busy} style={styles.headRow}>
          <Text style={{ fontSize: 18 }}>🛏</Text>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.bold, fontSize: 14, color: t.text }}>Stays in {to.name}</Text>
          {busy ? <ActivityIndicator size="small" color={t.text3} /> : <Text style={{ fontFamily: FONT.semibold, fontSize: 13, color: t.accent }}>Find</Text>}
        </Pressable>
      ) : (
        <>
          <Text style={{ fontFamily: FONT.bold, fontSize: 14, color: t.text }}>🛏 Stays in {to.name}</Text>
          {list.length === 0 ? <Text style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>No hotels listed nearby on OpenStreetMap. Try the booking sites:</Text> : null}
          {list.map((o) => (
            <PoiRow key={o.id} o={o} on={pick === o.id} units={units} hotel onPress={() => setPick(o.id)} />
          ))}
          <BookingLinks hotel={chosen?.name} town={townOf(chosen, '') || to.name} checkIn={arrive} nights={1} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { height: 34, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center' },
  stop: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  timeCol: { width: 50, alignItems: 'flex-end', paddingTop: 10 },
  rail: { width: 30, alignItems: 'center' },
  railLine: { width: 2, flex: 1 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  detail: { borderRadius: 18, padding: 12, gap: 8, marginVertical: 6 },
  poi: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 1 },
});
