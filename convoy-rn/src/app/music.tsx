// Music: YouTube Music search (InnerTube, as the web app's ytmusic.ts),
// liked songs, your playlists and recents. Plays through YouTube's embed.
import { useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Btn, Card, Field, Page, Segmented, T, Title } from '../components/ui';
import { Icon } from '../components/Icon';
import { FONT, shadow, useTheme } from '../theme';
import { searchYtMusic, YT_PICKS } from '../lib/ytmusic';
import { library, useLibrary, type Playlist } from '../state/library';
import { current, music, useMusic, type Track } from '../state/music';
import { toast } from '../state/store';

type Tab = 'search' | 'liked' | 'playlists' | 'recent';

export default function Music() {
  const t = useTheme();
  const lib = useLibrary();
  const [tab, setTab] = useState<Tab>('search');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState<Track | null>(null);
  const [open, setOpen] = useState<Playlist | null>(null);
  const abort = useRef<AbortController | null>(null);
  /** What the list under the search box is showing. */
  const [shelf, setShelf] = useState('');

  const run = async (query: string, label?: string) => {
    const v = query.trim();
    if (!v) return;
    setShelf(label ?? `Results for “${v}”`);
    abort.current?.abort();
    const ac = (abort.current = new AbortController());
    setBusy(true);
    setErr(null);
    try {
      const res = await searchYtMusic(v, ac.signal);
      if (!ac.signal.aborted) setHits(res);
      if (!ac.signal.aborted && !res.length) setErr('No songs found');
    } catch (e) {
      if (!ac.signal.aborted) setErr((e as Error).message);
    } finally {
      if (!ac.signal.aborted) setBusy(false);
    }
  };

  // Never open on a blank page: start with road-trip songs until you search.
  useEffect(() => {
    if (!hits.length && !busy) void run(YT_PICKS[0], 'Road trip picks');
    return () => abort.current?.abort();
  }, []);

  const playlist = open ? lib.playlists.find((p) => p.id === open.id) ?? null : null;
  const list = tab === 'liked' ? lib.liked : tab === 'recent' ? lib.recent : playlist ? playlist.tracks : hits;

  return (
    <Page keyboard gap={14}>
      <Title sub="YouTube Music, played through YouTube's player.">Music</Title>
      <Segmented
        value={tab}
        onChange={(v) => {
          setTab(v);
          setOpen(null);
        }}
        options={[
          { v: 'search', label: 'Search' },
          { v: 'liked', label: 'Liked' },
          { v: 'playlists', label: 'Playlists' },
          { v: 'recent', label: 'Recent' },
        ]}
      />

      {tab === 'search' && (
        <>
          <View style={[styles.search, { backgroundColor: t.surface, borderColor: t.line }]}>
            <Icon.search size={19} color={t.text3} />
            <TextInput
              value={q}
              onChangeText={setQ}
              onSubmitEditing={() => void run(q)}
              returnKeyType="search"
              placeholder="Songs, artists…"
              placeholderTextColor={t.text3}
              autoCorrect={false}
              style={{ flex: 1, height: '100%', fontFamily: FONT.medium, fontSize: 16, color: t.text, letterSpacing: 0 }}
            />
            {busy ? <ActivityIndicator size="small" color={t.text3} /> : null}
          </View>
          {err ? <T muted>{err}</T> : null}
          {!q.trim() ? <MoodGrid onPick={(m) => (setQ(''), void run(m.q, m.label))} /> : null}
          {!q.trim() && lib.recent.length > 0 ? (
            <View style={{ gap: 4 }}>
              <T w="bold" size={17}>Jump back in</T>
              {lib.recent.slice(0, 3).map((tr, i) => (
                <Row key={`r-${tr.id}`} tr={tr} onPlay={() => music.playList(lib.recent, i)} onAdd={() => setAdding(tr)} />
              ))}
            </View>
          ) : null}
          {shelf ? <T w="bold" size={17}>{shelf}</T> : null}
          {busy && !hits.length ? <T muted>Loading songs…</T> : null}
        </>
      )}

      {tab === 'playlists' && !playlist && (
        <View style={{ gap: 8 }}>
          <NewPlaylist />
          {lib.playlists.length === 0 ? <T muted>No playlists yet. Make one here, or tap + on any song.</T> : null}
          {lib.playlists.map((p) => (
            <Pressable key={p.id} onPress={() => setOpen(p)}>
              <Card pad={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Art uri={p.tracks[0]?.art} size={52} />
                <View style={{ flex: 1 }}>
                  <T w="bold">{p.name}</T>
                  <T muted size={13}>{p.tracks.length} song{p.tracks.length === 1 ? '' : 's'}</T>
                </View>
                <Icon.arrow size={18} color={t.text3} />
              </Card>
            </Pressable>
          ))}
        </View>
      )}

      {playlist && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => setOpen(null)} hitSlop={10} accessibilityLabel="Back to playlists">
            <Icon.back color={t.text} />
          </Pressable>
          <T w="bold" size={18} style={{ flex: 1 }} numberOfLines={1}>{playlist.name}</T>
          <Btn small title="Delete" kind="danger" onPress={() => (library.deletePlaylist(playlist.id), setOpen(null))} />
        </View>
      )}

      {(tab !== 'playlists' || playlist) && list.length > 0 ? (
        <View style={{ gap: 4 }}>
          {list.length > 1 && tab !== 'search' ? <Btn kind="primary" title="Play all" icon={<Icon.play size={16} color={t.onInv} />} onPress={() => music.playList(list, 0)} style={{ marginBottom: 6 }} /> : null}
          {list.map((tr, i) => (
            <Row key={`${tr.id}-${i}`} tr={tr} onPlay={() => music.playList(list, i)} onAdd={() => setAdding(tr)} onRemove={playlist ? () => library.removeFrom(playlist.id, tr.id) : undefined} />
          ))}
        </View>
      ) : tab === 'liked' ? (
        <T muted>Tap ♡ on a song to keep it here.</T>
      ) : tab === 'recent' ? (
        <T muted>Songs you play show up here.</T>
      ) : null}

      <AddToPlaylist track={adding} onClose={() => setAdding(null)} />
    </Page>
  );
}

const MOODS: { label: string; q: string; c: [string, string] }[] = [
  { label: 'Highway hits', q: 'Bollywood road trip', c: ['#ff3d7f', '#ffb13d'] },
  { label: 'Lo-fi cruise', q: 'Lo-fi drive', c: ['#7b5cff', '#3db8ff'] },
  { label: 'Punjabi power', q: 'Punjabi hits', c: ['#ff6f3d', '#ff3d7f'] },
  { label: 'Classic rock', q: 'Classic rock', c: ['#232326', '#6b6b70'] },
  { label: 'Telugu hits', q: 'Telugu hits', c: ['#14a37f', '#7bd88f'] },
  { label: 'AR Rahman', q: 'AR Rahman', c: ['#b86bff', '#ff5c93'] },
];

/** Big tappable moods: one tap fills the list below. */
function MoodGrid({ onPick }: { onPick: (m: { q: string; label: string }) => void }) {
  return (
    <View style={styles.moods}>
      {MOODS.map((m) => (
        <Pressable key={m.label} onPress={() => onPick(m)} style={({ pressed }) => [styles.mood, { transform: [{ scale: pressed ? 0.97 : 1 }] }]} accessibilityLabel={`Play ${m.label}`}>
          <LinearGradient colors={m.c} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Text numberOfLines={2} style={{ fontFamily: FONT.extrabold, fontSize: 16, color: '#fff', letterSpacing: -0.4 }}>{m.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Art({ uri, size }: { uri?: string; size: number }) {
  const t = useTheme();
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 12, backgroundColor: t.surface2 }} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <Icon.play size={18} color={t.text3} />
    </View>
  );
}

function Row({ tr, onPlay, onAdd, onRemove }: { tr: Track; onPlay: () => void; onAdd: () => void; onRemove?: () => void }) {
  const t = useTheme();
  const m = useMusic();
  useLibrary();
  const playing = current()?.id === tr.id;
  const liked = library.isLiked(tr.id);
  return (
    <Pressable onPress={onPlay} style={({ pressed }) => [styles.row, { backgroundColor: playing ? t.surface : 'transparent', opacity: pressed ? 0.7 : 1 }]}>
      <Art uri={tr.art} size={50} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15, color: playing ? t.accent : t.text }}>{tr.title}</Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 13, color: t.text3 }}>
          {playing && m.buffering ? 'Loading…' : [tr.artist, tr.meta].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Pressable hitSlop={8} onPress={() => library.toggleLike(tr)} accessibilityLabel={liked ? 'Unlike' : 'Like'} style={styles.iconBtn}>
        <Icon.heart size={21} color={liked ? t.acc : t.text3} filled={liked} />
      </Pressable>
      {onRemove ? (
        <Pressable hitSlop={8} onPress={onRemove} accessibilityLabel="Remove from playlist" style={styles.iconBtn}>
          <Icon.close size={19} color={t.text3} />
        </Pressable>
      ) : (
        <Pressable hitSlop={8} onPress={onAdd} accessibilityLabel="Add to playlist" style={styles.iconBtn}>
          <Icon.plus size={21} color={t.text3} />
        </Pressable>
      )}
    </Pressable>
  );
}

function NewPlaylist({ first, onMade }: { first?: Track; onMade?: () => void }) {
  const [name, setName] = useState('');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Field value={name} onChangeText={setName} placeholder="New playlist name" />
      </View>
      <Btn
        kind="primary"
        title="Create"
        disabled={!name.trim()}
        onPress={() => {
          library.createPlaylist(name, first);
          setName('');
          toast(first ? 'Added to a new playlist' : 'Playlist created', 'ok');
          onMade?.();
        }}
      />
    </View>
  );
}

function AddToPlaylist({ track, onClose }: { track: Track | null; onClose: () => void }) {
  const t = useTheme();
  const lib = useLibrary();
  return (
    <Modal visible={!!track} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <KeyboardAvoidingView behavior="padding">
      <View style={[styles.sheet, { backgroundColor: t.bg }]}>
        <View style={[styles.grab, { backgroundColor: t.line2 }]} />
        <T w="bold" size={18}>Add to playlist</T>
        <T muted numberOfLines={1}>{track?.title}</T>
        <NewPlaylist first={track ?? undefined} onMade={onClose} />
        <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 6 }}>
          {lib.playlists.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => {
                if (track) toast(library.addTo(p.id, track) ? `Added to ${p.name}` : `Already in ${p.name}`, 'ok');
                onClose();
              }}
              style={[styles.plRow, { backgroundColor: t.surface }]}
            >
              <T w="semibold" style={{ flex: 1 }} numberOfLines={1}>{p.name}</T>
              <T muted size={13}>{p.tracks.length}</T>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  search: { height: 52, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  moods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mood: { width: '48.5%', height: 76, borderRadius: 20, overflow: 'hidden', padding: 14, justifyContent: 'flex-end' },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 18 },
  iconBtn: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 20, paddingBottom: 40, gap: 12 },
  grab: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, marginBottom: 4 },
  plRow: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16 },
});
