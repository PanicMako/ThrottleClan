// Shared building blocks styled after the web app's design system:
// 24px cards, pill buttons (inverted primary), pill segmented controls.
import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, GRAD, shadow, useTheme } from '../theme';
import { navSpace } from './Grip';
import { MINI_H } from './MiniPlayer';
import { useMusic } from '../state/music';

export function T({ style, muted, children, numberOfLines, w = 'regular', size = 15 }: { style?: StyleProp<TextStyle>; muted?: boolean | 2; children: ReactNode; numberOfLines?: number; w?: keyof typeof FONT; size?: number }) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: FONT[w], fontSize: size, color: muted === 2 ? t.text2 : muted ? t.text3 : t.text, lineHeight: Math.round(size * 1.4) }, style]}>
      {children}
    </Text>
  );
}

/** Page title, like .home-head h1 / h2. */
export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontFamily: FONT.extrabold, fontSize: 28, letterSpacing: -1.1, color: t.text, lineHeight: 32 }}>{children}</Text>
      {sub ? <T muted>{sub}</T> : null}
    </View>
  );
}

/** Section heading (.h-sec). */
export function H({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 }}>
      <Text style={{ fontFamily: FONT.bold, fontSize: 20, letterSpacing: -0.6, color: t.text }}>{children}</Text>
      {right}
    </View>
  );
}

/** Small caps label (h3). */
export function Label({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={{ fontFamily: FONT.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: t.text3 }}>{children}</Text>;
}

/** Scrolling page with safe-area top and room for the Grip at the bottom. */
export function Page({ children, gap = 14, keyboard }: { children: ReactNode; gap?: number; keyboard?: boolean }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const playing = useMusic().index >= 0;
  const page = (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingTop: ins.top + 18, paddingHorizontal: 20, paddingBottom: navSpace(ins.bottom) + 16 + (playing ? MINI_H + 8 : 0), gap }}
      keyboardShouldPersistTaps={keyboard ? 'handled' : 'never'}
      keyboardDismissMode="on-drag"
      // iOS: inset for the keyboard and scroll the focused field into view.
      automaticallyAdjustKeyboardInsets={keyboard}
    >
      {children}
    </ScrollView>
  );
  // Android is edge-to-edge, so the window doesn't resize for the keyboard: pad instead.
  if (keyboard && Platform.OS === 'android') {
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
        {page}
      </KeyboardAvoidingView>
    );
  }
  return page;
}

export function Card({ children, style, pad = 16 }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.surface, borderRadius: 24, padding: pad, gap: 10 }, shadow(t), style]}>{children}</View>;
}

type BtnKind = 'primary' | 'soft' | 'ghost' | 'accent' | 'danger';
export function Btn({ title, onPress, kind = 'soft', icon, disabled, busy, style, small }: { title: string; onPress?: () => void; kind?: BtnKind; icon?: ReactNode; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>; small?: boolean }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.inv : kind === 'soft' ? t.surface2 : kind === 'danger' ? 'rgba(255,59,48,0.12)' : 'transparent';
  const fg = kind === 'primary' ? t.onInv : kind === 'accent' ? '#fff' : kind === 'danger' ? t.bad : kind === 'ghost' ? t.text2 : t.text;
  const body = (
    <>
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon}
      <Text numberOfLines={1} style={{ fontFamily: FONT.semibold, fontSize: small ? 13 : 15, color: fg }}>
        {title}
      </Text>
    </>
  );
  const inner: ViewStyle = { height: small ? 36 : 48, paddingHorizontal: small ? 14 : 18, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 };
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [{ borderRadius: 999, overflow: 'hidden', opacity: disabled ? 0.42 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}
    >
      {kind === 'accent' ? (
        <LinearGradient colors={GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={inner}>
          {body}
        </LinearGradient>
      ) : (
        <View style={[inner, { backgroundColor: bg }]}>{body}</View>
      )}
    </Pressable>
  );
}

/** Round icon button (.round). */
export function Round({ children, onPress, inv, size = 48, label, style }: { children: ReactNode; onPress?: () => void; inv?: boolean; size?: number; label: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: inv ? t.inv : t.surface, transform: [{ scale: pressed ? 0.94 : 1 }] },
        !inv && shadow(t),
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { v: V; label: string }[]; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: 999, padding: 4, gap: 4 }}>
      {options.map((o) => {
        const on = o.v === value;
        return (
          <Pressable key={o.v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(o.v)} style={{ flex: 1, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', backgroundColor: on ? t.inv : 'transparent' }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT.semibold, fontSize: 14, color: on ? t.onInv : t.text3 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T w="semibold">{label}</T>
        {hint ? <T muted size={13}>{hint}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.dark ? '#34c759' : t.inv, false: t.surface3 }} thumbColor="#fff" ios_backgroundColor={t.surface3} />
    </View>
  );
}

export function Field({ label, hint, ...p }: TextInputProps & { label?: string; hint?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T w="semibold" size={13} muted={2}>{label}</T> : null}
      <TextInput
        placeholderTextColor={t.text3}
        autoCorrect={false}
        {...p}
        style={[{ height: 48, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: 16, paddingHorizontal: 14, color: t.text, fontFamily: FONT.medium, fontSize: 15, letterSpacing: 0 }, p.style]}
      />
      {hint ? <T muted size={12}>{hint}</T> : null}
    </View>
  );
}

export function Badge({ text, tone = 'plain' }: { text: string; tone?: 'plain' | 'ok' | 'warn' | 'bad' | 'acc' }) {
  const t = useTheme();
  const c = tone === 'ok' ? t.ok : tone === 'warn' ? t.warn : tone === 'bad' ? t.bad : tone === 'acc' ? t.acc : t.text2;
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: tone === 'plain' ? t.surface3 : c + '22' }}>
      <Text style={{ fontFamily: FONT.bold, fontSize: 11, color: c }}>{text}</Text>
    </View>
  );
}

export function ErrorBox({ text }: { text: string }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: 'rgba(255,59,48,0.1)', borderRadius: 16, padding: 12 }}>
      <Text style={{ fontFamily: FONT.medium, color: t.bad, fontSize: 13.5 }}>{text}</Text>
    </View>
  );
}

export function Avatar({ name, color, size = 50, ring }: { name: string; color: string; size?: number; ring?: boolean }) {
  const t = useTheme();
  const initial = (name.trim()[0] ?? 'R').toUpperCase();
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }, ring && { borderWidth: 3, borderColor: t.bg, shadowColor: '#ff3d7f', shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 0 } }]}>
      <Text style={{ fontFamily: FONT.extrabold, fontSize: size * 0.38, color: '#fff' }}>{initial}</Text>
    </View>
  );
}

export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
export const hairline = StyleSheet.hairlineWidth;

/** A row of choice chips that wraps; the chosen one is filled. */
export function Chips<V extends string | number | null>({ value, options, onChange }: { value: V; options: { v: V; label: string }[]; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = o.v === value;
        return (
          <Pressable key={String(o.v)} onPress={() => onChange(o.v)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? t.inv : t.surface2 }}>
            <Text style={{ fontFamily: FONT.semibold, fontSize: 14, color: on ? t.onInv : t.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A vehicle's badge: a big friendly emoji on a soft disc in your colour. */
export function VehicleBadge({ type, size = 44, color, on }: { type: 'motorcycle' | 'car'; size?: number; color?: string; on?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,0.16)' : color ? `${color}22` : t.surface2 }}>
      <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.66 }}>{type === 'car' ? '🚙' : '🏍️'}</Text>
    </View>
  );
}
