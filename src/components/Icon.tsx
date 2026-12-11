// Stroke icon set (24px grid, currentColor) shared by the nav and screens.
import type { SVGProps } from 'react';

const S = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p} />
);

export const Icon = {
  home: () => <S><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" /></S>,
  map: () => <S><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></S>,
  crew: () => <S><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.2c2.9.3 5 2.7 5 5.8" /></S>,
  music: () => <S><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></S>,
  garage: () => <S><path d="M3 21V9l9-5 9 5v12" /><path d="M7 21v-8h10v8M7 17h10" /></S>,
  mic: () => <S><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></S>,
  food: () => <S><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" /><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17" /></S>,
  search: () => <S><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></S>,
  locate: () => <S><circle cx="12" cy="12" r="4" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></S>,
  plus: () => <S><path d="M12 5v14M5 12h14" /></S>,
  loop: () => <S><path d="M17 3l4 4-4 4" /><path d="M3 11V9a2 2 0 0 1 2-2h16M7 21l-4-4 4-4" /><path d="M21 13v2a2 2 0 0 1-2 2H3" /></S>,
  fuel: () => <S><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10" /><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></S>,
  headset: () => <S><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="2.5" y="13" width="4.5" height="7" rx="2" /><rect x="17" y="13" width="4.5" height="7" rx="2" /></S>,
  dash: () => <S><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6M3 18h18" /></S>,
  bike: () => <S><circle cx="5" cy="16" r="3.5" /><circle cx="19" cy="16" r="3.5" /><path d="M5 16l5-7h4l5 7M12 9l-2-3h3" /></S>,
  car: () => <S><path d="M5 11l2-5h10l2 5" /><rect x="3" y="11" width="18" height="6" rx="2" /><circle cx="7.5" cy="17.5" r="1.5" /><circle cx="16.5" cy="17.5" r="1.5" /></S>,
  arrow: () => <S><path d="M5 12h14M13 6l6 6-6 6" /></S>,
  pin: () => <S><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></S>,
  bluetooth: () => <S><path d="M7 7l10 10-5 4V3l5 4L7 17" /></S>,
  check: () => <S><path d="M5 12l5 5L20 7" /></S>,
  history: () => <S><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></S>,
  gear: () => <S><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></S>,
  sliders: () => <S><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></S>,
  play: () => <S fill="currentColor" stroke="none"><path d="M8 5.5v13l10.5-6.5z" /></S>,
  pause: () => <S strokeWidth="3"><path d="M9 5v14M15 5v14" /></S>,
  sun: () => <S><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></S>,
  moon: () => <S><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z" /></S>,
  back: () => <S><path d="M15 5l-7 7 7 7" /></S>,
  chevron: () => <S><path d="M9 5l7 7-7 7" /></S>,
  share: () => <S><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" /></S>,
  bolt: () => <S><path d="M13 2.5 4.5 14H11l-1 7.5L18.5 10H12z" /></S>,
  regroup: () => <S><circle cx="8" cy="8" r="3" /><path d="M2.5 20a5.5 5.5 0 0 1 11 0M15.5 14h5M18 11.5v5" /></S>,
};
