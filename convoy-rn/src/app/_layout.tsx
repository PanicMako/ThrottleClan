// Root: fonts, theme, startup (settings, library, location, crew resume),
// the five tabs with the Grip nav, the music mini-player and toasts.
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router/tabs';
import { usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_700Bold_Italic,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Grip } from '../components/Grip';
import { MiniPlayer } from '../components/MiniPlayer';
import { InAppBrowser } from '../components/InAppBrowser';
import { Logo } from '../components/Icon';
import { FONT, useTheme } from '../theme';
import { getState, loadSettings, setState, useApp } from '../state/store';
import { library } from '../state/library';
import { group } from '../state/crew';
import { startLocation } from '../state/ride';
import { wireCrewEvents } from '../state/crewActions';

export default function Root() {
  const [fonts] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_700Bold_Italic,
    PlusJakartaSans_800ExtraBold,
  });
  const ready = useApp((s) => s.ready);

  useEffect(() => {
    (async () => {
      await Promise.all([loadSettings(), library.load()]);
      setState({ ready: true });
      const s = getState().settings;
      group.setProfile({ name: s.riderName || 'Rider', bike: s.bike || (s.vehicle === 'car' ? 'Car' : 'Motorcycle'), color: s.color });
      wireCrewEvents();
      void group.tryResume();
      void startLocation();
    })();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>{fonts && ready ? <Shell /> : <Splash />}</SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Splash() {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Logo size={72} color={t.text} acc={t.acc} />
    </View>
  );
}

function Shell() {
  const t = useTheme();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(t.bg);
  }, [t.bg]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Tabs
        tabBar={(props) => <Grip {...props} />}
        // Plain views, not native screens: a native screen's view controller sets the iOS status
        // bar style itself (following the phone), which overrode Look → Light/Dark.
        detachInactiveScreens={false}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg }, animation: 'fade' }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="ride" options={{ title: 'Ride' }} />
        <Tabs.Screen name="crew" options={{ title: 'Crew' }} />
        <Tabs.Screen name="music" options={{ title: 'Music' }} />
        <Tabs.Screen name="garage" options={{ title: 'Garage' }} />
      </Tabs>
      <PlayerDock />
      <InAppBrowser />
      <Toast />
    </View>
  );
}

/** The mini-player floats above the Grip on Home, Music and Garage; on Ride and Crew it tucks away (audio keeps playing). */
function PlayerDock() {
  const path = usePathname();
  const hidden = path.startsWith('/ride') || path.startsWith('/crew');
  return <MiniPlayer hidden={hidden} />;
}

function Toast() {
  const t = useTheme();
  const toast = useApp((s) => s.toast);
  const ins = useSafeAreaInsets();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!toast) return;
    a.setValue(0);
    Animated.spring(a, { toValue: 1, useNativeDriver: true, friction: 7 }).start();
  }, [toast?.id]);
  if (!toast) return null;
  const color = toast.kind === 'bad' ? t.bad : toast.kind === 'ok' ? t.ok : t.onInv;
  return (
    <Animated.View pointerEvents="none" style={[styles.toastWrap, { top: ins.top + 8, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] }]}>
      <View style={[styles.toast, { backgroundColor: t.inv }]}>
        {toast.kind !== 'info' && <View style={[styles.toastDot, { backgroundColor: color }]} />}
        <Text style={{ fontFamily: FONT.semibold, color: t.onInv, fontSize: 14 }}>{toast.text}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toastWrap: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999, maxWidth: 420 },
  toastDot: { width: 8, height: 8, borderRadius: 4 },
});
