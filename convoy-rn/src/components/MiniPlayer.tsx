// Now-playing bar above the Grip. It holds the YouTube player itself (a small
// visible video), so playback survives switching tabs.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Icon } from './Icon';
import { YouTubePlayer } from './YouTubePlayer';
import { navBottom } from './Grip';
import { FONT, NAV_GAP, NAV_H, useTheme } from '../theme';
import { current, music, useMusic } from '../state/music';

export const MINI_H = 64;

export function MiniPlayer({ hidden }: { hidden: boolean }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const m = useMusic();
  const track = current();
  const show = !!track && !hidden;
  const pct = m.dur > 0 ? Math.min(1, m.pos / m.dur) : 0;

  return (
    <View
      pointerEvents={show ? 'box-none' : 'none'}
      style={[styles.wrap, { bottom: navBottom(ins.bottom) + NAV_H + 8, opacity: show ? 1 : 0, transform: [{ translateY: show ? 0 : 400 }] }]}
    >
      <View style={[styles.bar, { backgroundColor: t.surface, borderColor: t.line }]}>
        <YouTubePlayer style={styles.video} />
        <Pressable style={styles.info} onPress={() => router.navigate('/music')} accessibilityLabel="Open music">
          <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 14, color: t.text }}>
            {track?.title ?? ''}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12.5, color: m.error ? t.bad : t.text3 }}>
            {m.error ?? (m.buffering ? 'Loading…' : track?.artist ?? 'YouTube Music')}
          </Text>
        </Pressable>
        <Pressable hitSlop={8} onPress={() => music.toggle()} style={[styles.btn, { backgroundColor: t.inv }]} accessibilityLabel={m.playing ? 'Pause' : 'Play'}>
          {m.playing ? <Icon.pause size={18} color={t.onInv} /> : <Icon.play size={18} color={t.onInv} />}
        </Pressable>
        <Pressable hitSlop={8} onPress={() => music.next()} style={styles.btnGhost} accessibilityLabel="Next">
          <Icon.next size={20} color={t.text} />
        </Pressable>
        <View style={[styles.progress, { backgroundColor: t.line }]}>
          <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: t.acc }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: NAV_GAP },
  bar: {
    width: '100%',
    maxWidth: 420,
    height: MINI_H,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 10,
    gap: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  video: { width: 80, height: 45, borderRadius: 10 },
  info: { flex: 1, minWidth: 0 },
  btn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  progress: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2.5 },
});
