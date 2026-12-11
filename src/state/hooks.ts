import { useSyncExternalStore } from 'react';
import { group } from '../lib/groupClient';
import { voice } from './controller';

export const useGroup = () => useSyncExternalStore(group.subscribe, group.getState);
export const useVoice = () => useSyncExternalStore(voice.subscribe, voice.getState);
import { music } from '../lib/music';
export const useMusic = () => useSyncExternalStore(music.subscribe, () => music.state);
