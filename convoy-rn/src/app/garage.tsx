// Garage: you and your machine, plus settings (units, look, voice, crew server)
// and sign out / reset.
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Avatar, Btn, Card, Field, H, Label, Page, Segmented, T, Title, Toggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { useTheme } from '../theme';
import { DEFAULT_SETTINGS, getState, resetAll, setSettings, toast, useApp, type Settings } from '../state/store';
import { group } from '../state/crew';
import { library } from '../state/library';
import { music } from '../state/music';
import { stopNavigation } from '../state/ride';

const COLORS = ['#ff6f61', '#ff3d7f', '#7b5cff', '#3b82f6', '#14b8a6', '#22c55e', '#f59e0b', '#121212'];

/** Text fields save when you leave them, so typing doesn't write storage on every key. */
function useDraft(key: 'riderName' | 'bike' | 'serverUrl' | 'routingUrl') {
  const v = useApp((s) => s.settings[key]);
  const [d, setD] = useState(v);
  useEffect(() => setD(v), [v]);
  return [d, setD, () => d !== v && setSettings({ [key]: d.trim() } as Partial<Settings>)] as const;
}

export default function Garage() {
  const t = useTheme();
  const s = useApp((x) => x.settings);
  const [name, setName, saveName] = useDraft('riderName');
  const [bike, setBike, saveBike] = useDraft('bike');
  const [server, setServer, saveServer] = useDraft('serverUrl');
  const [routing, setRouting, saveRouting] = useDraft('routingUrl');
  const syncProfile = () => {
    const x = getState().settings;
    group.setProfile({ name: x.riderName || 'Rider', bike: x.bike || (x.vehicle === 'car' ? 'Car' : 'Motorcycle'), color: x.color });
  };

  const signOut = () =>
    Alert.alert('Sign out?', 'Leaves your crew and clears your name and bike from this phone. Liked songs and playlists stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          group.leave();
          stopNavigation();
          setSettings({ riderName: '', bike: '', color: DEFAULT_SETTINGS.color });
          syncProfile();
          toast('Signed out');
        },
      },
    ]);
  const reset = () =>
    Alert.alert('Reset Convoy?', 'Deletes all settings, liked songs and playlists on this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          group.leave();
          stopNavigation();
          music.stop();
          await resetAll();
          await library.load();
          syncProfile();
          toast('Convoy was reset');
        },
      },
    ]);

  return (
    <Page keyboard>
      <Title>Garage</Title>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={s.riderName || 'Rider'} color={s.color} size={58} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={20} numberOfLines={1}>{s.riderName || 'Rider'}</T>
          <T muted numberOfLines={1}>{s.bike || (s.vehicle === 'car' ? 'Car' : 'Motorcycle')}</T>
        </View>
        {s.vehicle === 'car' ? <Icon.car size={28} color={t.text3} /> : <Icon.bike size={28} color={t.text3} />}
      </Card>

      <H>You and your ride</H>
      <Card>
        <Field label="Name" value={name} onChangeText={setName} onBlur={() => (saveName(), syncProfile())} placeholder="What your crew sees" />
        <Label>Vehicle</Label>
        <Segmented
          value={s.vehicle}
          onChange={(v) => (setSettings({ vehicle: v }), syncProfile())}
          options={[
            { v: 'motorcycle', label: 'Motorcycle' },
            { v: 'car', label: 'Car' },
          ]}
        />
        <Field label={s.vehicle === 'car' ? 'Car' : 'Bike'} value={bike} onChangeText={setBike} onBlur={() => (saveBike(), syncProfile())} placeholder={s.vehicle === 'car' ? 'e.g. Mahindra Thar' : 'e.g. Himalayan 450'} />
        <Label>Map colour</Label>
        <View style={styles.colors}>
          {COLORS.map((c) => (
            <Pressable key={c} onPress={() => (setSettings({ color: c }), syncProfile())} accessibilityLabel={`Colour ${c}`} style={[styles.swatch, { backgroundColor: c, borderColor: s.color === c ? t.text : 'transparent' }]} />
          ))}
        </View>
      </Card>

      <H>Settings</H>
      <Card>
        <Label>Look</Label>
        <Segmented
          value={s.theme}
          onChange={(v) => setSettings({ theme: v })}
          options={[
            { v: 'light', label: 'Light' },
            { v: 'dark', label: 'Dark' },
            { v: 'auto', label: 'Match phone' },
          ]}
        />
        <Label>Units</Label>
        <Segmented
          value={s.units}
          onChange={(v) => setSettings({ units: v })}
          options={[
            { v: 'metric', label: 'km · km/h' },
            { v: 'imperial', label: 'mi · mph' },
          ]}
        />
        <Toggle label="Voice guidance" hint="Spoken turns and crew alerts" value={s.voiceGuidance} onChange={(v) => setSettings({ voiceGuidance: v })} />
        <Toggle label="Share my position" hint="With your crew while you're in a ride" value={s.shareLocation} onChange={(v) => setSettings({ shareLocation: v })} />
      </Card>

      <H>Servers</H>
      <Card>
        <Field
          label="Crew server"
          value={server}
          onChangeText={setServer}
          onBlur={saveServer}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="ws://192.168.1.20:41234"
          hint="The Convoy ride server (server/standalone.ts, port 41234). On a phone, use your computer's address instead of localhost."
        />
        <Field label="Routing (OSRM)" value={routing} onChangeText={setRouting} onBlur={saveRouting} autoCapitalize="none" keyboardType="url" />
      </Card>

      <View style={{ gap: 10, marginTop: 8 }}>
        <Btn title="Sign out" onPress={signOut} />
        <Btn title="Reset app" kind="danger" onPress={reset} />
      </View>
      <T muted size={12} style={{ textAlign: 'center', marginTop: 6 }}>
        Convoy {Constants.expoConfig?.version ?? ''} · React Native · Map data © OpenStreetMap contributors, OpenFreeMap
      </T>
    </Page>
  );
}

const styles = StyleSheet.create({
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
});
