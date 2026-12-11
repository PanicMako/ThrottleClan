// Slide to go: drag the knob to the end to act. A tap only nudges the knob,
// so a bump in a pocket or tank bag can't start a ride (web: SlideButton.tsx).
import { useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Icon } from './Icon';
import { FONT, useTheme } from '../theme';

const KNOB = 50;
const PAD = 6;

export function SlideButton({ label, onDone, disabled }: { label: string; onDone: () => void; disabled?: boolean }) {
  const t = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(0);
  const [done, setDone] = useState(false);
  const max = () => Math.max(0, width.current - KNOB - PAD * 2);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 6 }).start();
  const finish = () => {
    Animated.timing(x, { toValue: max(), duration: 120, useNativeDriver: false }).start();
    setDone(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => doneRef.current(), 160);
    setTimeout(() => {
      setDone(false);
      x.setValue(0);
    }, 900);
  };
  const nudge = () =>
    Animated.sequence([
      Animated.timing(x, { toValue: 26, duration: 160, useNativeDriver: false }),
      Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 4 }),
    ]).start();

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(max(), g.dx))),
      onPanResponderRelease: (_, g) => {
        if (g.dx >= max() * 0.82) finish();
        else if (Math.abs(g.dx) < 5) nudge();
        else back();
      },
      onPanResponderTerminate: back,
    }),
  ).current;

  const labelOpacity = x.interpolate({ inputRange: [0, 160], outputRange: [1, 0], extrapolate: 'clamp' });
  const fillW = Animated.add(x, KNOB + PAD);

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${label} (slide to confirm)`}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => {
        if (!disabled) finish();
        void AccessibilityInfo.announceForAccessibility(label);
      }}
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: t.inv, opacity: disabled ? 0.45 : 1 }]}
      {...(disabled ? {} : pan.panHandlers)}
    >
      <Animated.View pointerEvents="none" style={[styles.fill, { width: fillW, backgroundColor: t.dark ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)' }]} />
      <Animated.View pointerEvents="none" style={[styles.labelWrap, { opacity: labelOpacity }]}>
        <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 16, color: t.onInv }}>
          {label}
        </Text>
        <Text style={{ fontFamily: FONT.bold, fontSize: 16, color: t.onInv, opacity: 0.5, letterSpacing: -2 }}>›››</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.knob, { backgroundColor: done ? '#34c759' : t.onInv, transform: [{ translateX: x }] }]}>
        {done ? <Icon.check color="#fff" /> : <Icon.arrow color={t.inv} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 62, borderRadius: 999, overflow: 'hidden', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 999 },
  labelWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingLeft: 64, paddingRight: 20 },
  knob: {
    position: 'absolute',
    left: PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
  },
});
