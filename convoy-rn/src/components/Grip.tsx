// Grip: a dark floating bar with a light pill that springs to the active tab
// (port of PillNav in the web app's src/App.tsx and .grip in styles.css).
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, Easing } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';
import * as Haptics from 'expo-haptics';
import { Glyph } from './Icon';
import { FONT, GRIP, NAV_GAP, NAV_H, useTheme } from '../theme';
import { useApp } from '../state/store';
import { useCrew } from '../state/crew';

/**
 * The active tab takes more shares of the bar than the others (one each), scaled by its label
 * length so "Garage" still fits on a 375 pt phone. Only flexGrow changes between states: under
 * Fabric, switching flexBasis between 'auto' and 0 left previously active tabs wide and pushed
 * Garage off the bar.
 */
const activeGrow = (label: string) => 1.4 + 0.2 * label.length;

const TABS: Record<string, { label: string; glyph: keyof typeof Glyph }> = {
  index: { label: 'Home', glyph: 'home' },
  ride: { label: 'Ride', glyph: 'ride' },
  crew: { label: 'Crew', glyph: 'crew' },
  music: { label: 'Music', glyph: 'music' },
  garage: { label: 'Garage', glyph: 'garage' },
};

export function Grip({ state, navigateToTab }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useApp((s) => !!s.nav);
  const hidden = useApp((s) => s.hideNav);
  const crew = useCrew();
  const boxes = useRef<Record<string, { x: number; w: number }>>({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  const [, force] = useState(0);
  const active = state.routes[state.index]?.name;

  const place = () => {
    const b = boxes.current[active];
    if (!b) return;
    if (!placed.current) {
      // First placement (app launch) is instant; after that the pill slides between tabs.
      x.setValue(b.x);
      w.setValue(b.w);
      placed.current = true;
      force((n) => n + 1);
      return;
    }
    const spring = { useNativeDriver: false, friction: 7, tension: 70 } as const;
    Animated.parallel([Animated.spring(x, { toValue: b.x, ...spring }), Animated.spring(w, { toValue: b.w, ...spring })]).start();
  };
  useEffect(place, [active]);

  const dot = (name: string) => (name === 'crew' && crew.room ? (crew.unread ? t.acc : '#34c759') : name === 'ride' && nav ? '#ff3b30' : null);

  if (hidden) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: navBottom(insets.bottom) }]}>
      <View style={[styles.bar, { backgroundColor: t.dark ? GRIP.barDark : GRIP.bar }, t.dark && styles.barDark]}>
        <View style={styles.track}>
          <Animated.View pointerEvents="none" style={[styles.pill, { width: w, transform: [{ translateX: x }], opacity: placed.current ? 1 : 0 }]} />
          {state.routes.map((r) => {
            const meta = TABS[r.name];
            if (!meta) return null;
            const on = r.name === active;
            const G = Glyph[meta.glyph];
            const d = dot(r.name);
            return (
              <Pressable
                key={r.key}
                accessibilityRole="tab"
                accessibilityLabel={meta.label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (!on) {
                    void Haptics.selectionAsync();
                    navigateToTab(r.key);
                  }
                }}
                onLayout={(e) => {
                  const { x: bx, width } = e.nativeEvent.layout;
                  boxes.current[r.name] = { x: bx, w: width };
                  if (on) place();
                }}
                style={({ pressed }) => [styles.btn, { flexGrow: on ? activeGrow(meta.label) : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
              >
                <PopIn on={on}>
                  <G size={21} color={on ? GRIP.iconOn : GRIP.icon} />
                </PopIn>
                {on && <Label text={meta.label} />}
                {d && <View style={[styles.dot, { backgroundColor: d, borderColor: t.dark ? GRIP.barDark : GRIP.bar }]} />}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** The active glyph pops in (grip-pop). */
function PopIn({ on, children }: { on: boolean; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) return;
    v.setValue(0);
    Animated.spring(v, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
  }, [on, v]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['-20deg', '0deg'] });
  return <Animated.View style={{ transform: [{ scale }, { rotate }] }}>{children}</Animated.View>;
}

/** The active label slides in, italic (grip-in). */
function Label({ text }: { text: string }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
  }, [v]);
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return (
    <Animated.Text numberOfLines={1} style={[styles.label, { opacity: v, transform: [{ translateX }] }]}>
      {text}
    </Animated.Text>
  );
}

/** Distance from the screen bottom to the Grip, shared with screens that stack things above it. */
export const navBottom = (inset: number) => NAV_GAP + Math.max(inset - 12, 0);
/** Space screens leave free at the bottom so content clears the Grip. */
export const navSpace = (inset: number) => navBottom(inset) + NAV_H + NAV_GAP;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: NAV_GAP },
  bar: {
    width: '100%',
    maxWidth: 420,
    height: NAV_H,
    borderRadius: 999,
    padding: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  barDark: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)', shadowOpacity: 0.5 },
  track: { flex: 1, flexDirection: 'row' },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 999, backgroundColor: GRIP.pill },
  btn: { flexBasis: 0, flexShrink: 1, minWidth: 44, height: '100%', borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  label: { fontFamily: FONT.boldItalic, fontSize: 16, letterSpacing: -0.3, color: GRIP.iconOn },
  dot: { position: 'absolute', top: 6, left: '50%', marginLeft: 7, width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
});
