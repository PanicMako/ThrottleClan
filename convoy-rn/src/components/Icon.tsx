// Icon set ported from the web app (src/components/Icon.tsx and the Grip
// glyphs in src/App.tsx): 24px grid, stroke icons plus filled nav glyphs.
import Svg, { Path, Circle, Rect, G } from 'react-native-svg';
import type { ReactNode } from 'react';

type P = { size?: number; color: string; strokeWidth?: number };

const S = ({ size = 22, color, strokeWidth = 2, children }: P & { children: ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </Svg>
);
const F = ({ size = 22, color, children }: P & { children: ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    {children}
  </Svg>
);

export const Icon = {
  search: (p: P) => <S {...p}><Circle cx="11" cy="11" r="7" /><Path d="M20 20l-4-4" /></S>,
  locate: (p: P) => <S {...p}><Circle cx="12" cy="12" r="4" /><Path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></S>,
  plus: (p: P) => <S {...p}><Path d="M12 5v14M5 12h14" /></S>,
  close: (p: P) => <S {...p}><Path d="M6 6l12 12M18 6L6 18" /></S>,
  arrow: (p: P) => <S {...p}><Path d="M5 12h14M13 6l6 6-6 6" /></S>,
  back: (p: P) => <S {...p}><Path d="M15 5l-7 7 7 7" /></S>,
  pin: (p: P) => <S {...p}><Path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><Circle cx="12" cy="10" r="2.5" /></S>,
  check: (p: P) => <S {...p}><Path d="M5 12l5 5L20 7" /></S>,
  bike: (p: P) => <S {...p}><Circle cx="5" cy="16" r="3.5" /><Circle cx="19" cy="16" r="3.5" /><Path d="M5 16l5-7h4l5 7M12 9l-2-3h3" /></S>,
  car: (p: P) => <S {...p}><Path d="M5 11l2-5h10l2 5" /><Rect x="3" y="11" width="18" height="6" rx="2" /><Circle cx="7.5" cy="17.5" r="1.5" /><Circle cx="16.5" cy="17.5" r="1.5" /></S>,
  play: (p: P) => <F {...p}><Path d="M8 5.5v13l10.5-6.5z" /></F>,
  pause: (p: P) => <S {...p} strokeWidth={3}><Path d="M9 5v14M15 5v14" /></S>,
  next: (p: P) => <F {...p}><Path d="M6 5.5v13l9-6.5zM16.5 5h2.5v14h-2.5z" /></F>,
  prev: (p: P) => <F {...p}><Path d="M18 5.5v13l-9-6.5zM5 5h2.5v14H5z" /></F>,
  heart: (p: P & { filled?: boolean }) => (
    <Svg width={p.size ?? 22} height={p.size ?? 22} viewBox="0 0 24 24" fill={p.filled ? p.color : 'none'} stroke={p.color} strokeWidth={2} strokeLinejoin="round">
      <Path d="M12 20.5s-8-4.9-8-11a4.6 4.6 0 0 1 8-3.1 4.6 4.6 0 0 1 8 3.1c0 6.1-8 11-8 11z" />
    </Svg>
  ),
  sun: (p: P) => <S {...p}><Circle cx="12" cy="12" r="4" /><Path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></S>,
  moon: (p: P) => <S {...p}><Path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z" /></S>,
  regroup: (p: P) => <S {...p}><Circle cx="8" cy="8" r="3" /><Path d="M2.5 20a5.5 5.5 0 0 1 11 0M15.5 14h5M18 11.5v5" /></S>,
  send: (p: P) => <S {...p}><Path d="M4 12l16-8-6 16-2.5-6.5z" /></S>,
  alert: (p: P) => <S {...p}><Path d="M12 3l9.5 17h-19z" /><Path d="M12 10v4.5M12 17.5v.5" /></S>,
  list: (p: P) => <S {...p}><Path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></S>,
  swap: (p: P) => <S {...p}><Path d="M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5" /></S>,
  volume: (p: P) => <S {...p}><Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><Path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></S>,
  mute: (p: P) => <S {...p}><Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><Path d="M16 9.5l5 5M21 9.5l-5 5" /></S>,
};

/** Filled glyphs for the Grip nav (the bar reads best with solid shapes). */
export const Glyph = {
  home: (p: P) => <F {...p}><Path d="M3 11.2 12 3.5l9 7.7V20a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H4.5A1.5 1.5 0 0 1 3 20z" /></F>,
  ride: (p: P) => <F {...p}><Path d="M20.6 3.4 3.8 10.2c-.9.4-.8 1.6.1 1.9l6.6 1.5 1.5 6.6c.2.9 1.5 1 1.9.1l6.8-16.8c.3-.7-.4-1.4-1.1-1.1z" /></F>,
  crew: (p: P) => (
    <F {...p}>
      <Path d="M8.5 4.5a6 6 0 0 1 6 6v2.5H4.6a1.6 1.6 0 0 1-1.6-1.6V10a5.5 5.5 0 0 1 5.5-5.5zM3 14.5h11.5v2.2A2.3 2.3 0 0 1 12.2 19H5.3A2.3 2.3 0 0 1 3 16.7z" />
      <G opacity={0.55}>
        <Path d="M16 6.2a5.5 5.5 0 0 1 5 5.5v1.3h-4.9v-2.5c0-1.6-.4-3.1-1.2-4.3zM16.1 14.5H21v1.8a2.2 2.2 0 0 1-2.2 2.2h-3z" />
      </G>
    </F>
  ),
  music: (p: P) => <F {...p}><Path d="M9 17.2V5.6c0-.7.5-1.3 1.2-1.5l8.5-2c.9-.2 1.8.5 1.8 1.5v12.2a3.3 3.3 0 1 1-2-3V7.4L11 9v8.4A3.3 3.3 0 1 1 9 17.2z" /></F>,
  garage: (p: P) => (
    <F {...p}>
      <Path
        fillRule="evenodd"
        d="M13.6 2.2l.5 2.4c.7.2 1.3.5 1.9.9l2.2-1.1 2.2 2.2-1.1 2.2c.4.6.7 1.2.9 1.9l2.4.5v3.2l-2.4.5c-.2.7-.5 1.3-.9 1.9l1.1 2.2-2.2 2.2-2.2-1.1c-.6.4-1.2.7-1.9.9l-.5 2.4h-3.2l-.5-2.4c-.7-.2-1.3-.5-1.9-.9l-2.2 1.1-2.2-2.2 1.1-2.2c-.4-.6-.7-1.2-.9-1.9l-2.4-.5v-3.2l2.4-.5c.2-.7.5-1.3.9-1.9L3.6 6.6l2.2-2.2L8 5.5c.6-.4 1.2-.7 1.9-.9l.5-2.4zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"
      />
    </F>
  ),
};

/** Convoy mark: three riders in staggered formation. */
export function Logo({ size = 36, color, acc }: { size?: number; color: string; acc: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Path d="M22 22l10-10 10 10" stroke={color} strokeWidth={5.5} />
      <Path d="M10 38l10-10 10 10" stroke={color} strokeWidth={5.5} />
      <Path d="M34 38l10-10 10 10" stroke={acc} strokeWidth={5.5} />
      <Path d="M14 54h36" stroke={color} strokeOpacity={0.35} strokeWidth={3} />
    </Svg>
  );
}
