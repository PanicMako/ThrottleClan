// Native (iOS / Android) glue via Capacitor. Everything here is lazily imported
// so the desktop and browser builds never touch native plugins.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const nativePlatform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';

export interface BgLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  bearing: number | null;
  speed: number | null;
  time: number | null;
}
interface BgGeo {
  addWatcher(
    opts: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
    cb: (loc?: BgLocation, err?: { code?: string; message: string }) => void,
  ): Promise<string>;
  removeWatcher(opts: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
}
/** Background-capable GPS (keeps sharing your position with the group when the screen is off). */
export const BackgroundGeolocation = registerPlugin<BgGeo>('BackgroundGeolocation');

/** Keep the screen on while riding / in dash mode. */
export async function keepAwake(on: boolean) {
  if (!isNative) return false;
  const { KeepAwake } = await import('@capacitor-community/keep-awake');
  try {
    if (on) await KeepAwake.keepAwake();
    else await KeepAwake.allowSleep();
    return true;
  } catch {
    return false;
  }
}

/** One-shot position for centring the map at launch, without the web view's own "localhost wants your location" prompt on phones. */
export async function currentPosition(): Promise<[number, number] | null> {
  try {
    if (isNative) {
      const { Geolocation } = await import('@capacitor/geolocation');
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 6000 });
      return [p.coords.latitude, p.coords.longitude];
    }
    if (!navigator.geolocation) return null;
    return await new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res([p.coords.latitude, p.coords.longitude]), () => res(null), { timeout: 4000 }));
  } catch {
    return null;
  }
}
