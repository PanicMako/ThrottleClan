import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  session,
  globalShortcut,
  systemPreferences,
  type BluetoothDevice as ElectronBluetoothDevice,
  type SerialPort as ElectronSerialPort,
} from 'electron';
import { join } from 'node:path';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { startRideServer, type RideServerHandle } from '../server/rideServer';
import { DEFAULT_SERVER_PORT } from '../shared/protocol';

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const APP_UA = `ThrottleClan/${app.getVersion()} (desktop; +https://github.com/throttle-clan)`;
let win: BrowserWindow | null = null;

// ---------------------------------------------------------------- store
// Small JSON document store in userData. Writes are atomic (tmp + rename)
// and serialised so concurrent IPC calls can't interleave.
const storePath = () => join(app.getPath('userData'), 'throttle-clan.json');
let storeCache: Record<string, unknown> | null = null;
let writeChain: Promise<void> = Promise.resolve();

async function loadStore() {
  if (storeCache) return storeCache;
  try {
    storeCache = JSON.parse(await readFile(storePath(), 'utf8'));
  } catch {
    storeCache = {};
  }
  return storeCache!;
}
function persist() {
  writeChain = writeChain.then(async () => {
    await mkdir(app.getPath('userData'), { recursive: true });
    const tmp = storePath() + '.tmp';
    await writeFile(tmp, JSON.stringify(storeCache));
    await rename(tmp, storePath());
  });
  return writeChain;
}

ipcMain.handle('store:get', async (_e, key: string) => (await loadStore())[key] ?? null);
ipcMain.handle('store:set', async (_e, key: string, value: unknown) => {
  const s = await loadStore();
  if (value === null || value === undefined) delete s[key];
  else s[key] = value;
  await persist();
  return true;
});

// ---------------------------------------------------------------- files
ipcMain.handle('file:save', async (_e, opts: { defaultName: string; content: string; filters?: Electron.FileFilter[] }) => {
  if (!win) return null;
  const res = await dialog.showSaveDialog(win, { defaultPath: opts.defaultName, filters: opts.filters });
  if (res.canceled || !res.filePath) return null;
  await writeFile(res.filePath, opts.content, 'utf8');
  return res.filePath;
});
ipcMain.handle('file:open', async (_e, opts: { filters?: Electron.FileFilter[]; binary?: boolean }) => {
  if (!win) return null;
  const res = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: opts.filters });
  if (res.canceled || !res.filePaths[0]) return null;
  const p = res.filePaths[0];
  const buf = await readFile(p);
  if (buf.length > 200 * 1024 * 1024) throw new Error('File too large');
  return { name: p.split(/[\\/]/).pop(), content: opts.binary ? buf.toString('base64') : buf.toString('utf8'), binary: !!opts.binary };
});
ipcMain.handle('shell:open', (_e, url: string) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
});
ipcMain.handle('media:ask-mic', async () => {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.askForMediaAccess('microphone');
});

// ---------------------------------------------------------------- embedded ride server
let rideServer: RideServerHandle | null = null;
const lanAddresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((i): i is NonNullable<typeof i> => !!i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);

ipcMain.handle('server:start', async (_e, port?: number) => {
  if (!rideServer) rideServer = await startRideServer({ port: port || DEFAULT_SERVER_PORT, host: '0.0.0.0', log: (m) => console.log('[ride-server]', m) });
  return { running: true, port: rideServer.port, addresses: lanAddresses(), ...rideServer.stats() };
});
ipcMain.handle('server:stop', async () => {
  await rideServer?.close();
  rideServer = null;
  return { running: false };
});
ipcMain.handle('server:status', () =>
  rideServer ? { running: true, port: rideServer.port, addresses: lanAddresses(), ...rideServer.stats() } : { running: false },
);

// ---------------------------------------------------------------- global shortcuts
// Headsets send AVRCP media keys (play/pause, next, prev) to the computer when
// you press their buttons. We can map those to push-to-talk / actions.
ipcMain.handle('shortcuts:set', (_e, accelerators: string[]) => {
  globalShortcut.unregisterAll();
  const ok: string[] = [];
  for (const acc of accelerators.slice(0, 8)) {
    try {
      if (globalShortcut.register(acc, () => win?.webContents.send('shortcut', acc))) ok.push(acc);
    } catch {
      /* invalid accelerator */
    }
  }
  return ok;
});

// ---------------------------------------------------------------- device choosers
// Web Bluetooth / Web Serial in Electron have no built-in picker: Chromium
// fires these events with the discovered devices and we forward them to the
// renderer, which shows its own picker and answers via IPC.
let btCallback: ((id: string) => void) | null = null;
let serialCallback: ((id: string) => void) | null = null;
let pairingCallback: ((r: Electron.Response) => void) | null = null;

ipcMain.on('bt:choose', (_e, id: string) => {
  btCallback?.(id || '');
  btCallback = null;
});
ipcMain.on('serial:choose', (_e, id: string) => {
  serialCallback?.(id || '');
  serialCallback = null;
});
ipcMain.on('bt:pairing-response', (_e, r: { confirmed: boolean; pin?: string }) => {
  pairingCallback?.({ confirmed: !!r.confirmed, pin: r.pin });
  pairingCallback = null;
});

function trustedOrigin(url: string) {
  if (isDev) return url.startsWith(process.env.VITE_DEV_SERVER_URL!);
  return url.startsWith('file://');
}

function setupSession() {
  const ses = session.defaultSession;
  const allowed = new Set(['media', 'geolocation', 'notifications', 'fullscreen', 'serial', 'bluetooth', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(trustedOrigin(wc.getURL()) && allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission, origin) => allowed.has(permission) && (isDev || origin === 'file://' || origin === ''));
  ses.setDevicePermissionHandler((d) => ['serial', 'bluetooth', 'usb'].includes(d.deviceType as string));

  ses.on('select-serial-port', (event, ports: ElectronSerialPort[], _wc, callback) => {
    event.preventDefault();
    serialCallback?.('');
    serialCallback = callback;
    win?.webContents.send('serial:devices', ports.map((p) => ({ id: p.portId, name: p.displayName || p.portName, vendorId: p.vendorId, productId: p.productId })));
  });

  ses.setBluetoothPairingHandler((details, callback) => {
    pairingCallback = callback;
    win?.webContents.send('bt:pairing', { kind: details.pairingKind, pin: details.pin, deviceId: details.deviceId });
  });

  // Identify ourselves to OSM tile/geocoding/routing services as their usage
  // policies require. No personal data is attached.
  ses.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.openstreetmap.org/*', 'https://*.openstreetmap.fr/*', 'https://router.project-osrm.org/*', 'https://*.opentopomap.org/*', 'https://*.tile.openstreetmap.fr/*'] },
    (details, cb) => {
      details.requestHeaders['User-Agent'] = APP_UA;
      if (!details.requestHeaders['Referer']) details.requestHeaders['Referer'] = 'https://throttleclan.app/';
      cb({ requestHeaders: details.requestHeaders });
    },
  );
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0d0f12',
    title: 'Convoy',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      experimentalFeatures: false,
    },
  });

  win.webContents.on('select-bluetooth-device', (event, devices: ElectronBluetoothDevice[], callback) => {
    event.preventDefault();
    if (btCallback !== callback) btCallback = callback;
    win?.webContents.send('bt:devices', devices.map((d) => ({ id: d.deviceId, name: d.deviceName || 'Unknown device' })));
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!trustedOrigin(url)) e.preventDefault();
  });

  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else win.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => (win = null));
}

app.whenReady().then(() => {
  setupSession();
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', async () => {
  await rideServer?.close();
  if (process.platform !== 'darwin') app.quit();
});
