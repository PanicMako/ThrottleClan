// Ride photos live on the device in IndexedDB (localStorage is far too small).
// Each upload is shrunk to at most 1600 px so a trip's worth fits easily.
import { useEffect, useState } from 'react';

const DB = 'convoy-photos';
const STORE = 'photos';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => {
      dbp = null;
      rej(r.error);
    };
  });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise((res, rej) => {
        const t = d.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => res(req ? req.result : undefined);
        t.onerror = () => rej(t.error);
      }),
  );
}

async function shrink(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.82));
  } catch {
    return file; // unknown format: keep the original
  }
}

/** Save picked images; returns their ids in the same order. */
export async function savePhotos(files: FileList | File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const f of Array.from(files)) {
    if (!f.type.startsWith('image/')) continue;
    const id = `ph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const blob = await shrink(f);
    await tx('readwrite', (s) => s.put(blob, id));
    ids.push(id);
  }
  return ids;
}

export async function deletePhotos(ids: string[] = []) {
  for (const id of ids) {
    urls.delete(id);
    await tx('readwrite', (s) => s.delete(id)).catch(() => {});
  }
}

export async function photoBlob(id: string): Promise<Blob | undefined> {
  return (await tx<Blob>('readonly', (s) => s.get(id)).catch(() => undefined)) ?? undefined;
}

const urls = new Map<string, Promise<string | null>>();
export function photoUrl(id: string): Promise<string | null> {
  let p = urls.get(id);
  if (!p) {
    p = photoBlob(id).then((b) => (b ? URL.createObjectURL(b) : null));
    urls.set(id, p);
  }
  return p;
}

export function usePhotoUrl(id?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (id) void photoUrl(id).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [id]);
  return url;
}
