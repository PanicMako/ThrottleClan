// Garage: you, every machine you own (pick the one you're riding), how you
// like to travel, settings (units, look, voice, crew server), sign out / reset.
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Avatar, Btn, Card, Chips, VehicleBadge, Field, H, Label, Page, Segmented, T, Title, Toggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { FONT, shadow, useTheme } from '../theme';
import { DEFAULT_SETTINGS, activeMachine, getState, removeMachine, resetAll, rideMachine, saveMachine, setSettings, toast, useApp, type Machine, type Settings } from '../state/store';
import { BUDGETS } from '../lib/hotels';
import { group } from '../state/crew';
import { library } from '../state/library';
import { music } from '../state/music';
import { stopNavigation } from '../state/ride';

const COLORS = ['#ff6f61', '#ff3d7f', '#7b5cff', '#3b82f6', '#14b8a6', '#22c55e', '#f59e0b', '#121212'];

/** Text fields save when you leave them, so typing doesn't write storage on every key. */
function useDraft(key: 'riderName' | 'serverUrl' | 'routingUrl') {
  const v = useApp((s) => s.settings[key]);
  const [d, setD] = useState(v);
  useEffect(() => setD(v), [v]);
  return [d, setD, () => d !== v && setSettings({ [key]: d.trim() } as Partial<Settings>)] as const;
}

export default function Garage() {
  const t = useTheme();
  const s = useApp((x) => x.settings);
  const [name, setName, saveName] = useDraft('riderName');
  const [editing, setEditing] = useState<Machine | null>(null);
  const ride = activeMachine(s);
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

      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={s.riderName || 'Rider'} color={s.color} size={58} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="extrabold" size={20} numberOfLines={1}>{s.riderName || 'Add your name'}</T>
            <T muted numberOfLines={1}>{ride ? `Riding ${ride.name}` : 'No vehicle yet'}</T>
          </View>
        </View>
        <Field label="Name" value={name} onChangeText={setName} onBlur={() => (saveName(), syncProfile())} placeholder="What your crew sees" />
        <Label>Your colour on the crew map</Label>
        <View style={styles.colors}>
          {COLORS.map((c) => (
            <Pressable key={c} onPress={() => (setSettings({ color: c }), syncProfile())} accessibilityLabel={`Colour ${c}`} style={[styles.swatch, { backgroundColor: c, borderColor: s.color === c ? t.text : 'transparent' }]} />
          ))}
        </View>
      </Card>

      <H>My garage</H>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }} style={{ marginHorizontal: -2, flexGrow: 0 }}>
        {s.vehicles.map((m) => {
          const on = m.id === ride?.id;
          return (
            <Pressable
              key={m.id}
              onPress={() => (on ? setEditing(m) : (rideMachine(m.id), syncProfile(), toast(`Riding ${m.name}`)))}
              onLongPress={() => setEditing(m)}
              accessibilityLabel={on ? `${m.name}, riding now. Tap to edit` : `Ride ${m.name}`}
              style={[styles.machine, { backgroundColor: on ? t.inv : t.surface, borderColor: on ? t.inv : t.line }, on ? shadow(t, 1) : null]}
            >
              <VehicleBadge type={m.type} size={48} color={s.color} on={on} />
              <View style={{ gap: 2 }}>
                <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15, color: on ? t.onInv : t.text }}>{m.name}</Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: on ? t.onInv : t.text3, opacity: on ? 0.75 : 1 }}>
                  {m.tankRangeKm} km a tank
                </Text>
              </View>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 12, color: on ? t.onInv : t.accent, opacity: on ? 0.85 : 1 }}>{on ? 'Riding · Edit' : 'Tap to ride'}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setEditing({ id: `v${Date.now()}`, name: '', type: s.vehicles.length ? 'car' : 'motorcycle', tankRangeKm: s.vehicles.length ? 600 : 250 })}
          accessibilityLabel="Add a vehicle"
          style={[styles.machine, styles.addMachine, { borderColor: t.line2 }]}
        >
          <Icon.plus size={26} color={t.text2} />
          <Text style={{ fontFamily: FONT.bold, fontSize: 14.5, color: t.text2, textAlign: 'center' }}>{s.vehicles.length ? 'Add another' : 'Add your bike or car'}</Text>
        </Pressable>
      </ScrollView>

      <H>How you like to travel</H>
      <Card>
        <T muted size={13.5}>The trip planner uses these to place breaks, lunch and overnight stops.</T>
        <Label>Riding per day</Label>
        <Chips
          value={s.tripHoursPerDay}
          onChange={(v) => setSettings({ tripHoursPerDay: v })}
          options={[
            { v: null, label: 'Auto' },
            { v: 4, label: '4 h' },
            { v: 6, label: '6 h' },
            { v: 8, label: '8 h' },
            { v: 10, label: '10 h' },
            { v: 12, label: '12 h' },
          ]}
        />
        <Label>Rest break every</Label>
        <Chips
          value={s.tripBreakEvery}
          onChange={(v) => setSettings({ tripBreakEvery: v })}
          options={[
            { v: null, label: 'Auto' },
            { v: 60, label: '1 h' },
            { v: 90, label: '1½ h' },
            { v: 120, label: '2 h' },
            { v: 180, label: '3 h' },
          ]}
        />
        <Label>Hotels</Label>
        <Chips value={s.hotelBudget} onChange={(v) => setSettings({ hotelBudget: v })} options={BUDGETS.map((b) => ({ v: b.v, label: `${b.e} ${b.t}` }))} />
        <Toggle label="Plan a lunch stop" hint="Around 12:30 on riding days" value={s.tripLunch} onChange={(v) => setSettings({ tripLunch: v })} />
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
      <MachineSheet m={editing} onClose={() => setEditing(null)} onSaved={syncProfile} />
    </Page>
  );
}

const RANGES = [150, 200, 250, 350, 450, 600, 800];

/** Add or edit one vehicle. */
function MachineSheet({ m, onClose, onSaved }: { m: Machine | null; onClose: () => void; onSaved: () => void }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const [d, setD] = useState<Machine | null>(m);
  useEffect(() => setD(m), [m]);
  const isNew = !!m && !getState().settings.vehicles.some((v) => v.id === m.id);
  const save = () => {
    if (!d) return;
    saveMachine({ ...d, name: d.name.trim() || (d.type === 'car' ? 'My car' : 'My bike') });
    onSaved();
    onClose();
  };
  return (
    <Modal visible={!!m} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {d ? (
        <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: ins.bottom + 30 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T w="extrabold" size={24} style={{ flex: 1 }}>{isNew ? 'Add a vehicle' : 'Edit vehicle'}</T>
            <Pressable hitSlop={10} onPress={onClose} accessibilityLabel="Close" style={[styles.closeBtn, { backgroundColor: t.surface2 }]}>
              <Icon.close size={18} color={t.text2} />
            </Pressable>
          </View>
          <Label>Type</Label>
          <Segmented
            value={d.type}
            onChange={(v) => setD({ ...d, type: v, tankRangeKm: v === 'car' ? 600 : 250 })}
            options={[
              { v: 'motorcycle', label: 'Motorcycle' },
              { v: 'car', label: 'Car' },
            ]}
          />
          <Field label="Name" value={d.name} onChangeText={(name) => setD({ ...d, name })} placeholder={d.type === 'car' ? 'e.g. Mahindra Thar' : 'e.g. Himalayan 450'} autoFocus={isNew} />
          <Label>Distance on a full tank</Label>
          <Chips value={d.tankRangeKm} onChange={(v) => setD({ ...d, tankRangeKm: v })} options={RANGES.map((r) => ({ v: r, label: `${r} km` }))} />
          <T muted size={13}>Fuel stops are planned at about 85% of this.</T>
          <Btn title={isNew ? 'Add to garage' : 'Save'} kind="primary" onPress={save} style={{ marginTop: 8 }} />
          {!isNew ? (
            <Btn
              title="Remove from garage"
              kind="danger"
              onPress={() => {
                removeMachine(d.id);
                onSaved();
                onClose();
              }}
            />
          ) : null}
        </ScrollView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  machine: { width: 168, minHeight: 150, borderRadius: 24, borderWidth: 1, padding: 14, gap: 10, justifyContent: 'space-between' },
  machineIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  addMachine: { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
});
