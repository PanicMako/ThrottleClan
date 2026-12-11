import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

type Listener<T> = (data: T) => void;
const on = <T>(channel: string) => (fn: Listener<T>) => {
  const h = (_e: IpcRendererEvent, data: T) => fn(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

const api = {
  platform: process.platform,
  store: {
    get: (key: string) => ipcRenderer.invoke('store:get', key),
    set: (key: string, value: unknown) => ipcRenderer.invoke('store:set', key, value),
  },
  file: {
    save: (opts: { defaultName: string; content: string; filters?: { name: string; extensions: string[] }[] }) => ipcRenderer.invoke('file:save', opts),
    open: (opts: { filters?: { name: string; extensions: string[] }[]; binary?: boolean }) => ipcRenderer.invoke('file:open', opts),
  },
  openExternal: (url: string) => ipcRenderer.invoke('shell:open', url),
  askMic: () => ipcRenderer.invoke('media:ask-mic'),
  server: {
    start: (port?: number) => ipcRenderer.invoke('server:start', port),
    stop: () => ipcRenderer.invoke('server:stop'),
    status: () => ipcRenderer.invoke('server:status'),
  },
  shortcuts: {
    set: (accelerators: string[]) => ipcRenderer.invoke('shortcuts:set', accelerators),
    onTrigger: on<string>('shortcut'),
  },
  bluetooth: {
    onDevices: on<{ id: string; name: string }[]>('bt:devices'),
    choose: (id: string) => ipcRenderer.send('bt:choose', id),
    onPairing: on<{ kind: string; pin?: string; deviceId: string }>('bt:pairing'),
    respondPairing: (r: { confirmed: boolean; pin?: string }) => ipcRenderer.send('bt:pairing-response', r),
  },
  serial: {
    onDevices: on<{ id: string; name: string; vendorId?: string; productId?: string }[]>('serial:devices'),
    choose: (id: string) => ipcRenderer.send('serial:choose', id),
  },
};

export type DesktopApi = typeof api;
contextBridge.exposeInMainWorld('tc', api);
