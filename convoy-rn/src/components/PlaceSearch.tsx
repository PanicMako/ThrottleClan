// "Where to?": Photon autocomplete (same as the web app's SearchBar), biased
// to where you are. Shown as a full-screen panel over the map.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { autocomplete, placeIcon, type PlaceHit } from '../lib/geocode';
import { fmtDist } from '../lib/geo';
import { Icon } from './Icon';
import { FONT, useTheme } from '../theme';
import { getState, useApp } from '../state/store';
import { here } from '../state/ride';

const MY_LOCATION = 'My location';

export function PlaceSearch({ field, onPick, onClose }: { field: 'from' | 'to' | 'stop'; onPick: (hit: PlaceHit | null) => void; onClose: () => void }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const units = useApp((s) => s.settings.units);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Android back closes the search instead of leaving the Ride screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const timer = setTimeout(async () => {
      abort.current?.abort();
      const ac = (abort.current = new AbortController());
      setBusy(true);
      setErr(null);
      try {
        const res = await autocomplete(getState().settings.photonUrl, query, here() ?? undefined, ac.signal);
        if (!ac.signal.aborted) setHits(res);
      } catch (e) {
        if (!ac.signal.aborted) setErr((e as Error).message || 'Search failed');
      } finally {
        if (!ac.signal.aborted) setBusy(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, paddingTop: ins.top + 10 }]}>
      <View style={styles.head}>
        <Pressable onPress={onClose} hitSlop={10} style={[styles.back, { backgroundColor: t.surface }]} accessibilityLabel="Back">
          <Icon.back color={t.text} />
        </Pressable>
        <View style={[styles.input, { backgroundColor: t.surface, borderColor: t.line }]}>
          <Icon.search size={19} color={t.text3} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder={field === 'to' ? 'Where to?' : field === 'stop' ? 'Add a stop on the way…' : 'Start from…'}
            placeholderTextColor={t.text3}
            returnKeyType="search"
            autoCorrect={false}
            style={{ flex: 1, height: '100%', fontFamily: FONT.medium, fontSize: 16, color: t.text, letterSpacing: 0 }}
          />
          {busy ? <ActivityIndicator size="small" color={t.text3} /> : q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel="Clear">
              <Icon.close size={18} color={t.text3} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={hits}
        keyExtractor={(h, i) => `${h.id}-${i}`}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        ListHeaderComponent={
          <>
            {field === 'from' && (
              <Row icon="📍" title={MY_LOCATION} sub="Use where you are now" onPress={() => onPick(null)} />
            )}
            {err ? <Text style={{ fontFamily: FONT.medium, color: t.bad, paddingVertical: 12 }}>{err}</Text> : null}
            {!q && field === 'to' ? <Text style={{ fontFamily: FONT.medium, color: t.text3, paddingVertical: 12 }}>Search a town, a café, a pass… Results near you come first.</Text> : null}
            {!q && field === 'stop' ? <Text style={{ fontFamily: FONT.medium, color: t.text3, paddingVertical: 12 }}>A town to pass through, a viewpoint, a friend's place, a hotel… It's added just before your destination.</Text> : null}
          </>
        }
        renderItem={({ item }) => <Row icon={placeIcon(item.kind)} title={item.name} sub={item.detail} right={item.km !== undefined ? fmtDist(item.km * 1000, units) : undefined} onPress={() => onPick(item)} />}
      />
    </View>
  );
}

function Row({ icon, title, sub, right, onPress }: { icon: string; title: string; sub: string; right?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { borderBottomColor: t.line, opacity: pressed ? 0.6 : 1 }]}>
      <View style={[styles.rowIcon, { backgroundColor: t.surface2 }]}>
        <Text style={{ fontSize: 17 }}>{icon}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15.5, color: t.text }}>{title}</Text>
        {sub ? <Text numberOfLines={1} style={{ fontFamily: FONT.regular, fontSize: 13, color: t.text3 }}>{sub}</Text> : null}
      </View>
      {right ? <Text style={{ fontFamily: FONT.semibold, fontSize: 12.5, color: t.text3 }}>{right}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  back: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, height: 52, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
