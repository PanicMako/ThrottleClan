import type { HazardKind } from '../../shared/protocol';

export const HAZARD_ICONS: Record<HazardKind, string> = {
  police: '🚓',
  debris: '🪨',
  gravel: '⚠️',
  accident: '💥',
  roadworks: '🚧',
  fuel: '⛽',
  stop: '☕',
  other: '❗',
};

export const HAZARD_LABELS: Record<HazardKind, string> = {
  police: 'Police',
  debris: 'Debris',
  gravel: 'Gravel / slippery',
  accident: 'Accident',
  roadworks: 'Roadworks',
  fuel: 'Fuel stop',
  stop: 'Break / café',
  other: 'Other',
};
