// From → stops → To, like Google Maps: tap a row to change it, ✕ to drop a
// stop, ⇅ to swap the ends, "Add stop" to put a place in between.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { FONT, useTheme } from '../theme';
import { useApp } from '../state/store';
import { clearPlan, removeStop, swapEnds } from '../state/ride';

export type LegField = 'from' | 'to' | 'stop' | 'night';

export function RouteLegs({ onSearch, onClear }: { onSearch: (f: LegField) => void; onClear?: () => void }) {
  const t = useTheme();
  const p = useApp((s) => s.plan);
  const fix = useApp((s) => !!s.fix);
  if (!p.to) return null;
  return (
    <View style={styles.wrap}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Leg dot="from" label={p.from ? p.from.name : fix ? 'My location' : 'My location (finding you…)'} onPress={() => onSearch('from')} />
        {p.stops.map((st, i) => (
          <Leg key={`${st.id}-${i}`} dot="stop" n={i + 1} label={st.name} onRemove={() => removeStop(i)} />
        ))}
        <Leg dot="to" label={p.to.name} onPress={() => onSearch('to')} />
        <Pressable onPress={() => onSearch('stop')} style={styles.addStop} accessibilityLabel="Add a stop on the way">
          <Icon.plus size={16} color={t.accent} />
          <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: t.accent }}>Add stop</Text>
        </Pressable>
      </View>
      <View style={{ gap: 6, alignItems: 'center', paddingTop: 4 }}>
        <Pressable hitSlop={6} onPress={onClear ?? clearPlan} style={[styles.btn, { backgroundColor: t.surface2 }]} accessibilityLabel="Clear route">
          <Icon.close size={17} color={t.text2} />
        </Pressable>
        <Pressable hitSlop={6} onPress={swapEnds} style={[styles.btn, { backgroundColor: t.surface2 }]} accessibilityLabel="Swap start and destination">
          <Icon.swap size={17} color={t.text2} />
        </Pressable>
      </View>
    </View>
  );
}

function Leg({ dot, n, label, onPress, onRemove }: { dot: 'from' | 'stop' | 'to'; n?: number; label: string; onPress?: () => void; onRemove?: () => void }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.leg, { borderBottomColor: t.line, opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.dot}>
        {dot === 'from' ? (
          <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: '#3b82f6' }} />
        ) : dot === 'to' ? (
          <Icon.pin size={17} color={t.accent} />
        ) : (
          <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 10, color: t.text }}>{n}</Text>
          </View>
        )}
      </View>
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: dot === 'to' ? FONT.bold : FONT.semibold, fontSize: 15, color: t.text }}>
        {label}
      </Text>
      {onRemove ? (
        <Pressable hitSlop={10} onPress={onRemove} accessibilityLabel={`Remove stop ${label}`}>
          <Icon.close size={16} color={t.text3} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  leg: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  dot: { width: 20, alignItems: 'center' },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  addStop: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 30 },
});
