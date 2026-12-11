// Web pages (hotel prices, booking sites, Google reviews) open in a sheet
// over Convoy instead of throwing you out to the browser. Close it and you're
// back in your trip plan.
import { useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { FONT, useTheme } from '../theme';

let setUrl: ((u: string | null) => void) | null = null;
/** Open a page in Convoy's own browser sheet. */
export function openInApp(url: string) {
  if (setUrl) setUrl(url);
  else void Linking.openURL(url);
}

export function InAppBrowser() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const [url, set] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  setUrl = (u) => {
    setTitle('');
    setLoading(true);
    set(u);
  };
  const host = url ? url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : '';
  return (
    <Modal visible={!!url} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => set(null)}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={[styles.bar, { borderBottomColor: t.line }]}>
          <Pressable hitSlop={10} onPress={() => set(null)} style={[styles.btn, { backgroundColor: t.surface2 }]} accessibilityLabel="Close and go back to Convoy">
            <Icon.close size={18} color={t.text2} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT.bold, fontSize: 15, color: t.text }}>{title || host}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT.medium, fontSize: 12, color: t.text3 }}>{host}</Text>
          </View>
          {loading ? <ActivityIndicator color={t.text3} /> : null}
          <Pressable hitSlop={10} onPress={() => url && void Linking.openURL(url)} accessibilityLabel="Open in your browser">
            <Text style={{ fontFamily: FONT.semibold, fontSize: 13.5, color: t.accent }}>Open ↗</Text>
          </Pressable>
        </View>
        {url ? (
          <WebView
            source={{ uri: url }}
            style={{ flex: 1 }}
            onLoadEnd={() => setLoading(false)}
            onNavigationStateChange={(n) => n.title && setTitle(n.title)}
            setSupportMultipleWindows={false}
            contentInset={{ bottom: ins.bottom }}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
