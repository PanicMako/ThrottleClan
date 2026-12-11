// Convoy design tokens, matching the web app's design system (src/styles.css,
// "Convoy design system": photo-led, light by default, Grip nav stays dark).
import { useColorScheme } from 'react-native';
import { useApp } from './state/store';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  line: string;
  line2: string;
  text: string;
  text2: string;
  text3: string;
  /** Inverted fill: black buttons in light mode, white in dark. */
  inv: string;
  onInv: string;
  acc: string;
  accent: string;
  accent2: string;
  sun: string;
  ok: string;
  warn: string;
  bad: string;
  blue: string;
  float: string;
  cardShadow: boolean;
}

export const LIGHT: Theme = {
  dark: false,
  bg: '#f4f4f2',
  surface: '#ffffff',
  surface2: '#eeeeec',
  surface3: '#e4e4e1',
  line: '#e7e7e4',
  line2: '#d9d9d5',
  text: '#121212',
  text2: '#3d3d3d',
  text3: '#7a7a7a',
  inv: '#121212',
  onInv: '#ffffff',
  acc: '#ff3d7f',
  accent: '#e0245e',
  accent2: '#7b5cff',
  sun: '#ffb13d',
  ok: '#1f9d55',
  warn: '#e29a2d',
  bad: '#ff3b30',
  blue: '#3b82f6',
  float: 'rgba(255,255,255,0.94)',
  cardShadow: true,
};

export const DARK: Theme = {
  ...LIGHT,
  dark: true,
  bg: '#000000',
  surface: '#151517',
  surface2: '#1f1f22',
  surface3: '#2a2a2e',
  line: '#2a2a2e',
  line2: '#3a3a3f',
  text: '#ffffff',
  text2: '#d0d0d4',
  text3: '#9a9a9f',
  inv: '#ffffff',
  onInv: '#111111',
  accent: '#ff5c93',
  ok: '#34c759',
  float: 'rgba(24,24,27,0.94)',
  cardShadow: false,
};

/** The brand gradient (violet → pink → sun). */
export const GRAD = ['#7b5cff', '#ff3d7f', '#ffb13d'] as const;

/** Grip nav colours: dark in both themes. */
export const GRIP = { bar: '#1d1d1f', barDark: '#232326', pill: '#f6f5f1', icon: '#f2f1ec', iconOn: '#111111' };

export const FONT = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  boldItalic: 'PlusJakartaSans_700Bold_Italic',
  extrabold: 'PlusJakartaSans_800ExtraBold',
};

export const NAV_H = 68;
export const NAV_GAP = 14;

/** Resolve the Look setting (Match phone / Light / Dark) to a theme. */
export function useTheme(): Theme {
  const pref = useApp((s) => s.settings.theme);
  const system = useColorScheme();
  const dark = pref === 'auto' ? system === 'dark' : pref === 'dark';
  return dark ? DARK : LIGHT;
}

export const shadow = (t: Theme, strength = 1) =>
  t.cardShadow
    ? { shadowColor: '#14141e', shadowOpacity: 0.08 * strength, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 3 * strength }
    : {};
