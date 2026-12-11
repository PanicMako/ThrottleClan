// Crew: create or join a ride over WebSocket (shared/protocol.ts), see
// everyone live on the map, report hazards, send SOS and chat.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConvoyMap, HAZARD_ICONS, HAZARD_LABELS, type ConvoyMapHandle } from '../components/ConvoyMap';
import { Avatar, Badge, Btn, Card, ErrorBox, Field, Page, Segmented, T, Title } from '../components/ui';
import { Icon } from '../components/Icon';
import { navSpace } from '../components/Grip';
import { FONT, shadow, useTheme } from '../theme';
import { getState, useApp } from '../state/store';
import { group, useCrew } from '../state/crew';
import { call, useCall } from '../state/call';
import { openInMaps, reportHazard, sendSos, sosPoint } from '../state/crewActions';
import { fmtDist, haversine } from '../lib/geo';
import type { ChatMessage, HazardKind } from '../lib/protocol';

export default function Crew() {
  const crew = useCrew();
  useEffect(() => {
    if (crew.room) group.markRead();
  }, [crew.room?.chat.length]);
  return crew.room ? <Room /> : <Lobby />;
}

function profile() {
  const s = getState().settings;
  group.setProfile({ name: s.riderName.trim() || 'Rider', bike: s.bike || (s.vehicle === 'car' ? 'Car' : 'Motorcycle'), color: s.color });
  return s.serverUrl;
}

function Lobby() {
  const t = useTheme();
  const crew = useCrew();
  const server = useApp((s) => s.settings.serverUrl);
  const riderName = useApp((s) => s.settings.riderName);
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [code, setCode] = useState('');
  const [name, setName] = useState(riderName ? `${riderName}'s ride` : 'Sunday ride');
  const busy = crew.conn === 'connecting' || crew.conn === 'reconnecting';
  return (
    <Page keyboard>
      <Title sub="Ride together: live positions, hazards, SOS and chat.">Crew</Title>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { v: 'join', label: 'Join a crew' },
          { v: 'create', label: 'Start a crew' },
        ]}
      />
      <Card>
        {mode === 'join' ? (
          <>
            <Field
              label="Ride code"
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase())}
              placeholder="e.g. K7MPQ2"
              autoCapitalize="characters"
              maxLength={8}
              style={code ? { fontFamily: FONT.bold, fontSize: 20, letterSpacing: 4 } : { letterSpacing: 0 }}
            />
            <Btn kind="primary" title="Join ride" busy={busy} disabled={code.trim().length < 4} onPress={() => group.join(profile(), code)} />
          </>
        ) : (
          <>
            <Field label="Ride name" value={name} onChangeText={setName} placeholder="Sunday ride" />
            <Btn kind="primary" title="Start ride" busy={busy} disabled={!name.trim()} onPress={() => group.create(profile(), name.trim())} />
          </>
        )}
      </Card>
      {crew.error ? <ErrorBox text={crew.error} /> : null}
      <Card style={{ gap: 8 }}>
        <T w="bold">How crews work</T>
        <T muted size={13.5}>1. One rider starts a crew and gets a 6-letter code.</T>
        <T muted size={13.5}>2. Friends with Convoy enter the code to join. Everyone sees each other live on the map, with hazards, SOS and chat.</T>
        <T muted size={13.5}>3. Tap Call to talk: everyone in the crew can join the same call.</T>
        <T muted size={12.5}>Everyone must use the same crew server (Garage → Servers). Now: {server}</T>
      </Card>
    </Page>
  );
}

const HAZARDS = Object.keys(HAZARD_LABELS) as HazardKind[];

/** Crew call: start one, see who's on it and join, mute, hang up. */
function CallBar() {
  const t = useTheme();
  const crew = useCrew();
  const c = useCall();
  const room = crew.room!;
  const onCall = room.members.filter((m) => m.online && m.voice);
  const others = onCall.filter((m) => m.id !== crew.you);
  if (!c.active) {
    const names = others.map((m) => m.name);
    return (
      <View style={{ gap: 6 }}>
        <Pressable
          onPress={() => void call.start()}
          style={({ pressed }) => [styles.callRow, { backgroundColor: others.length ? t.ok : t.surface, opacity: pressed ? 0.85 : 1 }, others.length ? null : shadow(t, 0.5)]}
          accessibilityLabel={others.length ? 'Join the crew call' : 'Start a crew call'}
        >
          <Text style={{ fontSize: 20 }}>{others.length ? '🔊' : '📞'}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15, color: others.length ? '#fff' : t.text }}>
              {others.length ? `${names.slice(0, 2).join(' and ')}${names.length > 2 ? ` +${names.length - 2}` : ''} on a call` : 'Start a crew call'}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: others.length ? 'rgba(255,255,255,0.85)' : t.text3 }}>
              {others.length ? 'Tap to join and talk' : 'Everyone in the crew can hop in and talk'}
            </Text>
          </View>
          <View style={[styles.callBtn, { backgroundColor: others.length ? '#fff' : t.inv }]}>
            <Text style={{ fontFamily: FONT.bold, fontSize: 13.5, color: others.length ? '#0a7a43' : t.onInv }}>{others.length ? 'Join' : 'Call'}</Text>
          </View>
        </Pressable>
        {c.error ? <Text style={{ fontFamily: FONT.medium, fontSize: 12.5, color: t.bad }}>{c.error}</Text> : null}
      </View>
    );
  }
  const live = Object.values(c.peers).filter((x) => x === 'connected').length;
  return (
    <View style={[styles.callRow, { backgroundColor: t.inv }]}>
      <View style={{ flexDirection: 'row' }}>
        {onCall.slice(0, 4).map((m, i) => (
          <View key={m.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 20, borderWidth: 2, borderColor: m.talking ? t.ok : t.inv }}>
            <Avatar name={m.name} color={m.color} size={32} />
          </View>
        ))}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 14.5, color: t.onInv }}>Crew call</Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12, color: t.onInv, opacity: 0.7 }}>
          {others.length === 0 ? 'Waiting for the crew to join…' : `${live}/${others.length} connected${c.muted ? ' · you’re muted' : ''}`}
        </Text>
      </View>
      <Pressable onPress={() => call.toggleMute()} style={[styles.callIcon, { backgroundColor: c.muted ? '#fff' : 'rgba(255,255,255,0.16)' }]} accessibilityLabel={c.muted ? 'Unmute' : 'Mute'}>
        {c.muted ? <Icon.mute size={18} color="#111" /> : <Icon.volume size={18} color={t.onInv} />}
      </Pressable>
      <Pressable onPress={() => call.stop()} style={[styles.callIcon, { backgroundColor: '#ff3b30' }]} accessibilityLabel="Leave the call">
        <Icon.close size={18} color="#fff" />
      </Pressable>
    </View>
  );
}

function Room() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const crew = useCrew();
  const room = crew.room!;
  const fix = useApp((s) => s.fix);
  const units = useApp((s) => s.settings.units);
  const map = useRef<ConvoyMapHandle>(null);
  const [view, setView] = useState<'chat' | 'riders'>('chat');
  const [hz, setHz] = useState(false);
  const [text, setText] = useState('');
  const me = fix ? { lat: fix.lat, lng: fix.lng, heading: fix.heading } : null;
  const nameOf = (id: string) => room.members.find((m) => m.id === id)?.name ?? 'Rider';
  const chat = useMemo(() => [...room.chat].reverse(), [room.chat]);
  const online = room.members.filter((m) => m.online).length;

  const send = () => {
    const v = text.trim();
    if (!v) return;
    group.chat(v);
    setText('');
  };
  const sos = () =>
    Alert.alert('Send SOS?', 'Your crew gets an alert with your position.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send SOS', style: 'destructive', onPress: () => void sendSos() },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <View style={{ height: 300 + ins.top }}>
        <ConvoyMap ref={map} me={me} members={room.members} youId={crew.you} hazards={room.hazards} shared={room.route?.geometry} initial={me ? [me.lat, me.lng] : null} />
        <View style={[styles.mapTop, { top: ins.top + 8 }]}>
          <View style={[styles.roomPill, { backgroundColor: t.float }, shadow(t)]}>
            <View style={[styles.connDot, { backgroundColor: crew.conn === 'online' ? t.ok : t.warn }]} />
            <View style={{ flexShrink: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15, color: t.text }}>{room.name}</Text>
              <Text style={{ fontFamily: FONT.semibold, fontSize: 12, color: t.text3 }}>
                Code {room.code} · {online} online{crew.latencyMs !== null ? ` · ${crew.latencyMs} ms` : ''}
              </Text>
            </View>
          </View>
          <Pressable onPress={() => group.leave()} style={[styles.leave, { backgroundColor: t.float }, shadow(t)]} accessibilityLabel="Leave ride">
            <Text style={{ fontFamily: FONT.bold, color: t.bad, fontSize: 14 }}>Leave</Text>
          </Pressable>
        </View>
        <View style={styles.actions}>
          <Pressable onPress={() => setHz(!hz)} style={[styles.fab, { backgroundColor: hz ? t.inv : t.surface }, shadow(t)]} accessibilityLabel="Report a hazard">
            <Icon.alert color={hz ? t.onInv : t.text} />
            {room.hazards.length ? (
              <View style={[styles.count, { backgroundColor: t.acc }]}>
                <Text style={styles.countTxt}>{room.hazards.length}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => group.chat('Regroup at next safe stop', 'regroup')} style={[styles.fab, { backgroundColor: t.surface }, shadow(t)]} accessibilityLabel="Ask everyone to regroup">
            <Icon.regroup color={t.text} />
          </Pressable>
          <Pressable onPress={sos} style={[styles.fab, styles.sos]} accessibilityLabel="Send SOS">
            <Text style={{ fontFamily: FONT.extrabold, color: '#fff', fontSize: 13 }}>SOS</Text>
          </Pressable>
        </View>
        {hz ? (
          <View style={[styles.hzMenu, { backgroundColor: t.surface }, shadow(t, 2)]}>
            {HAZARDS.map((k) => (
              <Pressable
                key={k}
                onPress={() => {
                  setHz(false);
                  void reportHazard(k);
                }}
                style={({ pressed }) => [styles.hzItem, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}
              >
                <Text style={{ fontSize: 18 }}>{HAZARD_ICONS[k]}</Text>
                <Text style={{ fontFamily: FONT.semibold, color: t.text, fontSize: 14 }}>{HAZARD_LABELS[k]}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 10 }}>
        <CallBar />
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { v: 'chat', label: 'Chat' },
            { v: 'riders', label: `Riders · ${room.members.length}` },
          ]}
        />
      </View>

      {view === 'chat' ? (
        <>
          <FlatList
            inverted
            data={chat}
            keyExtractor={(m) => m.id}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<T muted style={{ textAlign: 'center', paddingVertical: 20, transform: [{ scaleY: -1 }] }}>No messages yet. Say hi to the crew.</T>}
            renderItem={({ item }) => <Bubble m={item} mine={item.from === crew.you} name={nameOf(item.from)} />}
          />
          <View style={[styles.inputRow, { marginBottom: navSpace(ins.bottom) - 6 }]}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Message the crew"
              placeholderTextColor={t.text3}
              onSubmitEditing={send}
              returnKeyType="send"
              style={[styles.input, { backgroundColor: t.surface, borderColor: t.line, color: t.text }]}
            />
            <Pressable onPress={send} style={[styles.send, { backgroundColor: t.inv, opacity: text.trim() ? 1 : 0.4 }]} accessibilityLabel="Send">
              <Icon.send size={20} color={t.onInv} />
            </Pressable>
          </View>
        </>
      ) : (
        <FlatList
          data={room.members}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: navSpace(ins.bottom) + 10, gap: 8 }}
          ListFooterComponent={
            room.hazards.length ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                <T w="bold">Hazards</T>
                {room.hazards.map((h) => (
                  <Card key={h.id} pad={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Text style={{ fontSize: 20 }}>{HAZARD_ICONS[h.kind]}</Text>
                    <View style={{ flex: 1 }}>
                      <T w="bold">{HAZARD_LABELS[h.kind]}</T>
                      <T muted size={12.5}>
                        {nameOf(h.by)} · {new Date(h.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {fix ? ` · ${fmtDist(haversine([fix.lat, fix.lng], [h.lat, h.lng]), units)} away` : ''}
                      </T>
                    </View>
                    <Pressable onPress={() => group.clearHazard(h.id)} hitSlop={10} accessibilityLabel="Clear hazard">
                      <Icon.close size={18} color={t.text3} />
                    </Pressable>
                  </Card>
                ))}
              </View>
            ) : undefined
          }
          renderItem={({ item: m }) => (
            <Card pad={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={m.name} color={m.color} size={42} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" numberOfLines={1}>
                  {m.name}
                  {m.id === crew.you ? ' (you)' : ''}
                </T>
                <T muted size={12.5} numberOfLines={1}>
                  {[m.bike, m.position?.speedKmh != null ? `${Math.round(m.position.speedKmh)} km/h` : null, fix && m.position && m.id !== crew.you ? `${fmtDist(haversine([fix.lat, fix.lng], [m.position.lat, m.position.lng]), units)} away` : null]
                    .filter(Boolean)
                    .join(' · ') || 'No position yet'}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                {m.role !== 'rider' ? <Badge text={m.role === 'leader' ? 'Leader' : 'Sweep'} tone="acc" /> : null}
                <Badge text={m.online ? 'Online' : 'Away'} tone={m.online ? 'ok' : 'plain'} />
              </View>
            </Card>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, mine, name }: { m: ChatMessage; mine: boolean; name: string }) {
  const t = useTheme();
  if (m.kind === 'system')
    return <Text style={{ alignSelf: 'center', fontFamily: FONT.medium, fontSize: 12.5, color: t.text3 }}>{m.text}</Text>;
  const sos = m.kind === 'sos';
  const at = sos ? sosPoint(m.text, m.from) : null;
  const bg = sos ? t.bad : mine ? t.inv : t.surface;
  const fg = sos || mine ? (sos ? '#fff' : t.onInv) : t.text;
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 3 }}>
      {!mine ? <Text style={{ fontFamily: FONT.semibold, fontSize: 12, color: t.text3, marginLeft: 12 }}>{name}</Text> : null}
      <View style={[{ backgroundColor: bg, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 }, !mine && !sos && shadow(t, 0.5)]}>
        <Text style={{ fontFamily: FONT.medium, fontSize: 15, color: fg }}>
          {sos ? '🚨 SOS: ' : m.kind === 'regroup' ? '⟲ ' : ''}
          {m.text}
        </Text>
        {at && !mine ? (
          <Pressable onPress={() => openInMaps(at, `SOS · ${name}`)} style={styles.sosBtn}>
            <Text style={{ fontFamily: FONT.bold, color: t.bad, fontSize: 13 }}>Open in Maps</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  callRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, paddingVertical: 10, paddingLeft: 14, paddingRight: 10 },
  callBtn: { height: 36, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  callIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  mapTop: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  roomPill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  connDot: { width: 9, height: 9, borderRadius: 5 },
  leave: { height: 46, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  actions: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 8 },
  fab: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  sos: { backgroundColor: '#ff3b30', shadowColor: '#ff3b30', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  count: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  countTxt: { color: '#fff', fontFamily: FONT.bold, fontSize: 11 },
  hzMenu: { position: 'absolute', right: 12, bottom: 70, borderRadius: 20, padding: 6, width: 220 },
  hzItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 6 },
  input: { flex: 1, height: 48, borderRadius: 999, borderWidth: 1, paddingHorizontal: 18, fontFamily: FONT.medium, fontSize: 15, letterSpacing: 0 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  sosBtn: { marginTop: 8, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
