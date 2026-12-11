// Home: greeting, "Where to?", the route vibe, a hero card and shortcuts
// (layout after the web app's HomeView: .home-head, .home-search, .vibes, .hero, .quick-row).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Avatar, Card, Page, T, H } from '../components/ui';
import { Icon, Glyph } from '../components/Icon';
import { FONT, shadow, useTheme } from '../theme';
import { setPlan, useApp } from '../state/store';
import { useCrew } from '../state/crew';
import { current, useMusic } from '../state/music';
import type { RouteStyle } from '../lib/routing';
import { fmtDist, fmtDurationShort } from '../lib/geo';

const VIBES: { v: RouteStyle; label: string }[] = [
  { v: 'curvy', label: '〰️ Curvy' },
  { v: 'extra-curvy', label: '🌀 Twistiest' },
  { v: 'fastest', label: '⚡ Fastest' },
];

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

      <View style={[styles.search, { backgroundColor: t.surface }, shadow(t)]}>
        <Pressable style={styles.searchPill} onPress={() => router.navigate('/ride?search=1')} accessibilityRole="search">
          <Icon.search size={20} color={t.text3} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.medium, fontSize: 16, color: t.text3 }}>
            {to ? to.name : 'Where to?'}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.navigate('/ride')} style={[styles.round, { backgroundColor: t.inv }]} accessibilityLabel="Open the map">
          <Glyph.ride size={20} color={t.onInv} />
        </Pressable>
      </View>

      <H>How do you want to ride?</H>
      <View style={styles.vibes}>
        {VIBES.map((v) => {
          const on = v.v === style;
          return (
            <Pressable key={v.v} onPress={() => setPlan({ style: v.v })} style={[styles.vibe, { backgroundColor: on ? t.inv : t.surface }, !on && shadow(t, 0.4)]}>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 14.5, color: on ? t.onInv : t.text }}>{v.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable onPress={() => router.navigate(route || nav ? '/ride' : '/ride?search=1')} style={styles.heroWrap} accessibilityRole="button">
        <LinearGradient colors={t.dark ? ['#2b1f4f', '#5a1d3c', '#7a4a12'] : ['#7b5cff', '#ff3d7f', '#ffb13d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTag}>
            <View style={[styles.liveDot, { backgroundColor: from ? '#fff' : hasFix ? '#7CFFB2' : denied ? '#ffb4b4' : '#ffe08a' }]} />
            <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 12.5, color: '#fff' }}>
              {nav ? 'Riding now' : from ? `From ${from.name}` : hasFix ? 'From your live location' : denied ? 'Location off · pick a start' : 'Finding your location…'}
            </Text>
          </View>
          <View style={{ gap: 4 }}>
            <Text numberOfLines={2} style={{ fontFamily: FONT.extrabold, fontSize: 27, letterSpacing: -1, lineHeight: 30, color: '#fff' }}>
              {to ? to.name : style === 'fastest' ? 'Plan a quick ride' : style === 'extra-curvy' ? 'Plan the twistiest ride' : 'Plan a curvy ride'}
            </Text>
            <Text numberOfLines={2} style={{ fontFamily: FONT.medium, fontSize: 13.5, color: 'rgba(255,255,255,0.9)' }}>
              {route
                ? [fmtDist(route.distanceM, s.units), fmtDurationShort(route.durationS) + ' riding', trip && trip.days > 1 ? `${trip.days} days` : null, trip ? `${trip.stops.length - 2} stops` : null].filter(Boolean).join(' · ')
                : 'Pick where you’re going. We plan the roads, breaks, fuel and stays.'}
            </Text>
          </View>
          <View style={styles.heroGo}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 15.5, color: '#fff' }}>{nav ? 'Back to the map' : route ? 'See route & stops' : 'Pick a destination'}</Text>
            <View style={styles.heroKnob}>
              <Icon.arrow size={20} color="#111" />
            </View>
          </View>
        </LinearGradient>
      </Pressable>

      <View style={styles.quick}>
        <Tile label="Crew" sub={crew.room ? `${crew.room.members.filter((m) => m.online).length} online` : 'Ride together'} onPress={() => router.navigate('/crew')} icon={<Glyph.crew size={22} color={t.text} />} dot={crew.room ? t.ok : undefined} />
        <Tile label="Music" sub={track ? track.title : 'YouTube Music'} onPress={() => router.navigate('/music')} icon={<Glyph.music size={22} color={t.text} />} />
        <Tile label={s.vehicle === 'car' ? 'Car' : 'Bike'} sub={s.bike || 'Garage'} onPress={() => router.navigate('/garage')} icon={s.vehicle === 'car' ? <Icon.car color={t.text} /> : <Icon.bike color={t.text} />} />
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

function Tile({ label, sub, icon, onPress, dot }: { label: string; sub: string; icon: React.ReactNode; onPress: () => void; dot?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow(t)]}>
      <View style={[styles.tileIcon, { backgroundColor: t.surface2 }]}>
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
  search: { marginTop: 20, height: 60, borderRadius: 999, flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  searchPill: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 20, paddingRight: 8 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  vibes: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  vibe: { height: 44, paddingHorizontal: 18, borderRadius: 999, justifyContent: 'center' },
  heroWrap: { marginTop: 16, borderRadius: 32, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 20 } },
  hero: { borderRadius: 32, padding: 16, gap: 18 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  heroTag: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  heroGo: { height: 60, borderRadius: 999, backgroundColor: 'rgba(30,30,30,0.42)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 60 },
  heroKnob: { position: 'absolute', right: 5, width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  quick: { marginTop: 16, flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 8, alignItems: 'center', gap: 2 },
  tileIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileDot: { position: 'absolute', top: 2, right: 2, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
});
