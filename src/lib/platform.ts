// Thin wrapper over the Electron preload API with browser fallbacks, so the UI
// also runs in a plain browser tab (handy for development and demos).
import type { DesktopApi } from '../../electron/preload';

declare global {
  interface Window {
    tc?: DesktopApi;
  }
}

export const desktop = typeof window !== 'undefined' ? window.tc : undefined;
export const isDesktop = !!desktop;

const LS_PREFIX = 'tc:';

/** Sign out (back to the welcome screen) or erase everything on this device. */
export async function resetApp(eraseAll: boolean) {
  if (eraseAll) {
    if (desktop) for (const k of ['settings', 'savedRoutes', 'rides', 'plan']) await desktop.store.set(k, null);
    for (const k of Object.keys(localStorage)) if (k.startsWith(LS_PREFIX)) localStorage.removeItem(k);
    await new Promise((res) => {
      const r = indexedDB.deleteDatabase('convoy-photos');
      r.onsuccess = r.onerror = r.onblocked = () => res(null);
    });
  } else {
    const settings = await store.get<Record<string, unknown>>('settings', {});
    await store.set('settings', { ...settings, onboarded: false, riderName: '', bio: '' });
  }
  location.reload();
}

export const store = {
  async get<T>(key: string, fallback: T): Promise<T> {
    if (desktop) return ((await desktop.store.get(key)) as T) ?? fallback;
    try {
      const raw = localStorage.getItem(LS_PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    if (desktop) {
      await desktop.store.set(key, value);
      return;
    }
    try {
      localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    } catch {
      /* storage unavailable */
    }
  },
};

export async function saveTextFile(defaultName: string, content: string, ext: string, label: string): Promise<string | null> {
  if (desktop) return desktop.file.save({ defaultName, content, filters: [{ name: label, extensions: [ext] }] });
  const blob = new Blob([content], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return defaultName;
}

export interface OpenedFile {
  name: string;
  text?: string;
  bytes?: Uint8Array;
}

export async function openFile(exts: string[], label: string, binary = false): Promise<OpenedFile | null> {
  if (desktop) {
    const res = await desktop.file.open({ filters: [{ name: label, extensions: exts }], binary });
    if (!res) return null;
    if (binary) {
      const bin = atob(res.content);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { name: res.name, bytes };
    }
    return { name: res.name, text: res.content };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = exts.map((e) => '.' + e).join(',');
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      if (binary) resolve({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      else resolve({ name: f.name, text: await f.text() });
    };
    input.click();
  });
}

/**
 * Open a web page. In the phone apps it opens in a sheet over Convoy (Safari /
 * Chrome custom tab), so checking a hotel's price doesn't throw you out of
 * your trip; close it and you're back where you were.
 */
export function openExternal(url: string) {
  if (desktop) return desktop.openExternal(url);
  if ((globalThis as any).Capacitor?.isNativePlatform?.()) {
    void import('@capacitor/browser').then(({ Browser }) => Browser.open({ url, presentationStyle: 'popover' })).catch(() => window.open(url, '_blank', 'noopener'));
    return;
  }
  window.open(url, '_blank', 'noopener');
}
