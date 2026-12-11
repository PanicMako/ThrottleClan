// Slide to go: drag the knob to the end to act. A tap only nudges the knob
// (so a bump in a pocket or tank bag can't start a ride); Enter/Space works
// for keyboards and screen readers.
import { useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Icon } from './Icon';

export function SlideButton({ label, onDone, icon, variant = 'dark', disabled }: { label: ReactNode; onDone: () => void; icon?: ReactNode; variant?: 'dark' | 'glass' | 'light'; disabled?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ x0: number; max: number; moved: boolean } | null>(null);
  const [x, setX] = useState(0);
  const [done, setDone] = useState(false);
  const [nudge, setNudge] = useState(0);

  const finish = () => {
    const max = (track.current?.clientWidth ?? 0) - (knob.current?.offsetWidth ?? 0) - 12;
    setX(max);
    setDone(true);
    navigator.vibrate?.(18);
    setTimeout(onDone, 160);
    setTimeout(() => (setDone(false), setX(0)), 900);
  };
  const down = (e: PointerEvent) => {
    if (disabled || done || !track.current || !knob.current) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x0: e.clientX - x, max: track.current.clientWidth - knob.current.offsetWidth - 12, moved: false };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const nx = Math.max(0, Math.min(d.max, e.clientX - d.x0));
    if (Math.abs(nx) > 4) d.moved = true;
    setX(nx);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (x >= d.max * 0.82) return finish();
    setX(0);
    if (!d.moved) setNudge((n) => n + 1);
  };
  const pct = track.current && x > 0 ? x / Math.max(1, track.current.clientWidth - (knob.current?.offsetWidth ?? 0) - 12) : 0;

  return (
    <div
      ref={track}
      className={`slide ${variant} ${done ? 'done' : ''} ${disabled ? 'off' : ''}`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={typeof label === 'string' ? `${label} (slide to confirm)` : undefined}
      onKeyDown={(e) => !disabled && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), finish())}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <i className="slide-fill" style={{ width: `calc(${x}px + 56px)` }} />
      <span className="slide-label" style={{ opacity: Math.max(0, 1 - pct * 1.6) }}>
        {label}
        <em aria-hidden>›››</em>
      </span>
      <span ref={knob} key={nudge} className={`slide-knob ${nudge ? 'nudge' : ''}`} style={{ transform: `translateX(${x}px)`, transition: drag.current ? 'none' : undefined }}>
        {done ? <Icon.check /> : icon ?? <Icon.arrow />}
      </span>
    </div>
  );
}
