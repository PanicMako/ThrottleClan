// Home: greeting, one "Where are you riding?" card (from, to, road style),
// your current trip, and shortcuts to crew, music and the garage.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Card, Page, Segmented, T, VehicleBadge } from '../components/ui';
import { Icon, Glyph } from '../components/Icon';
import { FONT, shadow, useTheme } from '../theme';
import { setPlan, useApp } from '../state/store';
import { useCrew } from '../state/crew';
import { current, useMusic } from '../state/music';
import { fmtDist, fmtDurationShort } from '../lib/geo';
import { RideIdeas } from '../components/RideIdeas';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Night ride?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const t = useTheme();
  const s = useApp((x) => x.settings);
  const style = useApp((x) => x.plan.style);
  const route = useApp((x) => x.plan.route);
  const to = useApp((x) => x.plan.to);
  const nav = useApp((x) => !!x.nav);
  const from = useApp((x) => x.plan.from);
  const loopKm = useApp((x) => x.plan.loopKm);
  const trip = useApp((x) => x.plan.trip);
  const hasFix = useApp((x) => !!x.fix);
  const denied = useApp((x) => x.locationDenied);
  const crew = useCrew();
  useMusic();
  const track = current();
  const name = s.riderName.trim() || 'Rider';

  return (
    <Page gap={0}>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T muted>{greeting()},</T>
          <Text numberOfLines={2} style={{ fontFamily: FONT.extrabold, fontSize: 28, letterSpacing: -1.1, lineHeight: 32, color: t.text }}>
            {name}
          </Text>
        </View>
        <Pressable onPress={() => router.navigate('/garage')} accessibilityLabel="Profile and settings">
          <Avatar name={name} color={s.color} ring />
        </Pressable>
      </View>

      {/* One card to plan from: where you start, where you're going, how you like the roads. */}
      <View style={[styles.planCard, { backgroundColor: t.surface }, shadow(t)]}>
        <Text style={{ fontFamily: FONT.extrabold, fontSize: 19, letterSpacing: -0.5, color: t.text }}>Where are you riding?</Text>
        <View style={styles.rows}>
          <View style={[styles.rail, { backgroundColor: t.line2 }]} />
          <Pressable onPress={() => router.navigate('/ride')} style={[styles.row, { borderBottomColor: t.line, borderBottomWidth: StyleSheet.hairlineWidth, marginLeft: 0 }]} accessibilityLabel="Start point">
            <View style={styles.dotCol}>
              <View style={[styles.fromDot, { borderColor: hasFix || from ? '#3b82f6' : t.text3 }]} />
            </View>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.semibold, fontSize: 15.5, color: t.text }}>{from ? from.name : 'My location'}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: from ? t.text3 : hasFix ? t.ok : denied ? t.bad : t.text3 }}>
              {from ? 'Start' : hasFix ? '● Live' : denied ? 'Location off' : 'Finding you…'}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.navigate('/ride?search=1')} style={styles.row} accessibilityRole="search" accessibilityLabel="Where to?">
            <View style={styles.dotCol}>
              <Icon.pin size={18} color={t.accent} />
            </View>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: to ? FONT.bold : FONT.medium, fontSize: 15.5, color: to ? t.text : t.text3 }}>{to ? to.name : 'Where to?'}</Text>
            <Icon.search size={18} color={t.text3} />
          </Pressable>
        </View>
        <Segmented
          value={style}
          onChange={(v) => setPlan({ style: v })}
          options={[
            { v: 'curvy', label: 'Curvy' },
            { v: 'extra-curvy', label: 'Twistiest' },
            { v: 'fastest', label: 'Fastest' },
          ]}
        />
      </View>

      {to && (route || nav) ? (
        <Pressable onPress={() => router.navigate(nav ? '/ride' : '/ride?plan=1')} style={({ pressed }) => [styles.tripCard, { backgroundColor: t.inv, opacity: pressed ? 0.9 : 1 }]} accessibilityLabel="Open your trip">
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: t.onInv, opacity: 0.6 }}>{nav ? 'Riding now' : 'Your trip'}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.extrabold, fontSize: 18, letterSpacing: -0.4, color: t.onInv }}>
              {loopKm ? `${to.name} · round trip` : `${from ? from.name : 'My location'} → ${to.name}`}
            </Text>
            {route ? (
              <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 13, color: t.onInv, opacity: 0.7 }}>
                {[fmtDist(route.distanceM, s.units), `${fmtDurationShort(route.durationS)} riding`, trip && trip.days > 1 ? `${trip.days} days` : null].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
          </View>
          <View style={[styles.tripGo, { backgroundColor: t.onInv }]}>
            <Icon.arrow size={18} color={t.inv} />
          </View>
        </Pressable>
      ) : null}

      <RideIdeas />

      <View style={styles.quick}>
        <Tile label="Crew" sub={crew.room ? `${crew.room.members.filter((m) => m.online).length} online` : 'Ride together'} onPress={() => router.navigate('/crew')} icon={<Glyph.crew size={22} color={t.text} />} dot={crew.room ? t.ok : undefined} />
        <Tile label="Music" sub={track ? track.title : 'YouTube Music'} onPress={() => router.navigate('/music')} icon={<Glyph.music size={22} color={t.text} />} />
        <Tile label="Garage" sub={s.bike || 'Add your ride'} onPress={() => router.navigate('/garage')} icon={<VehicleBadge type={s.vehicle} size={44} color={s.color} />} bare />
      </View>

      {crew.room ? (
        <Card style={{ marginTop: 14 }}>
          <T w="bold">{crew.room.name}</T>
          <T muted>
            Code {crew.room.code} · {crew.room.members.length} rider{crew.room.members.length === 1 ? '' : 's'} · {crew.conn}
          </T>
        </Card>
      ) : null}
    </Page>
  );
}

function Tile({ label, sub, icon, onPress, dot, bare }: { label: string; sub: string; icon: React.ReactNode; onPress: () => void; dot?: string; bare?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow(t)]}>
      <View style={[styles.tileIcon, { backgroundColor: bare ? 'transparent' : t.surface2 }]}>
        {icon}
        {dot ? <View style={[styles.tileDot, { backgroundColor: dot, borderColor: t.surface }]} /> : null}
      </View>
      <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 14.5, color: t.text }}>{label}</Text>
      <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12, color: t.text3 }}>{sub}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  planCard: { marginTop: 20, borderRadius: 28, padding: 18, gap: 14 },
  rows: { position: 'relative' },
  rail: { position: 'absolute', left: 9.5, top: 35, height: 32, width: 2, borderRadius: 1 },
  row: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 0 },
  dotCol: { width: 21, alignItems: 'center' },
  fromDot: { width: 13, height: 13, borderRadius: 7, borderWidth: 3 },
  tripCard: { marginTop: 14, borderRadius: 24, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tripGo: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  quick: { marginTop: 16, flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 8, alignItems: 'center', gap: 2 },
  tileIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileDot: { position: 'absolute', top: 2, right: 2, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
});
