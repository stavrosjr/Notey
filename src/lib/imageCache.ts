const CACHE_DB_NAME = 'notey-image-cache';
const CACHE_DB_VERSION = 1;
const CACHE_STORE = 'images';

// LRU cache limits: keep frequently viewed images offline without filling device storage.
export const MAX_CACHED_IMAGES = 120;
export const MAX_CACHED_IMAGE_BYTES = 150 * 1024 * 1024; // 150 MB

export interface CachedImageRecord {
  driveFileId: string;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  cachedAt: number;
  lastAccessedAt: number;
}

export interface ImageCacheStats {
  count: number;
  totalBytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openCacheDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        const store = db.createObjectStore(CACHE_STORE, { keyPath: 'driveFileId' });
        store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('IndexedDB unavailable'));
    };
  });
  return dbPromise;
}

export function isCacheableImageMime(mimeType?: string | null): boolean {
  if (!mimeType) return false;
  return mimeType.toLowerCase().startsWith('image/');
}

export async function getCachedImageBlob(driveFileId: string): Promise<Blob | null> {
  if (!driveFileId) return null;
  try {
    const db = await openCacheDb();
    const record = await new Promise<CachedImageRecord | null>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(driveFileId);
      req.onsuccess = () => resolve((req.result as CachedImageRecord) || null);
      req.onerror = () => reject(req.error);
    });
    if (!record || !(record.blob instanceof Blob)) return null;

    // Best-effort LRU timestamp touch so frequently viewed images stay cached.
    const now = Date.now();
    if (now - (record.lastAccessedAt || 0) > 60_000) {
      void new Promise<void>((resolve) => {
        const tx = db.transaction(CACHE_STORE, 'readwrite');
        tx.objectStore(CACHE_STORE).put({ ...record, lastAccessedAt: now });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    return record.blob;
  } catch {
    return null;
  }
}

async function evictIfOverCap(db: IDBDatabase): Promise<void> {
  try {
    const entries = await new Promise<{ driveFileId: string; sizeBytes: number; lastAccessedAt: number }[]>(
      (resolve, reject) => {
        const tx = db.transaction(CACHE_STORE, 'readonly');
        const req = tx.objectStore(CACHE_STORE).getAll();
        req.onsuccess = () => {
          const all = (req.result || []) as CachedImageRecord[];
          resolve(
            all.map((r) => ({
              driveFileId: r.driveFileId,
              sizeBytes: r.sizeBytes || r.blob?.size || 0,
              lastAccessedAt: r.lastAccessedAt || r.cachedAt || 0,
            }))
          );
        };
        req.onerror = () => reject(req.error);
      }
    );

    let totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
    let count = entries.length;
    if (count <= MAX_CACHED_IMAGES && totalBytes <= MAX_CACHED_IMAGE_BYTES) return;

    entries.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    const toDelete: string[] = [];
    for (const entry of entries) {
      if (count <= MAX_CACHED_IMAGES && totalBytes <= MAX_CACHED_IMAGE_BYTES) break;
      toDelete.push(entry.driveFileId);
      count -= 1;
      totalBytes -= entry.sizeBytes;
    }

    if (toDelete.length === 0) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      const store = tx.objectStore(CACHE_STORE);
      for (const id of toDelete) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal; eviction will retry on next write.
  }
}

export async function putCachedImageBlob(
  driveFileId: string,
  blob: Blob,
  mimeType?: string
): Promise<void> {
  if (!driveFileId || !(blob instanceof Blob)) return;
  const resolvedMime = (mimeType || blob.type || '').trim();
  if (resolvedMime && !isCacheableImageMime(resolvedMime)) return;
  // Never cache a single image that exceeds the total cache budget.
  if (blob.size <= 0 || blob.size > MAX_CACHED_IMAGE_BYTES) return;

  try {
    const db = await openCacheDb();
    const now = Date.now();
    const record: CachedImageRecord = {
      driveFileId,
      blob,
      mimeType: resolvedMime || 'image/png',
      sizeBytes: blob.size,
      cachedAt: now,
      lastAccessedAt: now,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await evictIfOverCap(db);
  } catch {
    // Ignore storage quota or private-browsing IndexedDB restrictions.
  }
}

export async function deleteCachedImageBlob(driveFileId: string): Promise<void> {
  if (!driveFileId) return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).delete(driveFileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal
  }
}

export async function getImageCacheStats(): Promise<ImageCacheStats> {
  try {
    const db = await openCacheDb();
    return await new Promise<ImageCacheStats>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).getAll();
      req.onsuccess = () => {
        const all = (req.result || []) as CachedImageRecord[];
        const totalBytes = all.reduce(
          (sum, r) => sum + (r.sizeBytes || r.blob?.size || 0),
          0
        );
        resolve({ count: all.length, totalBytes });
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function clearImageCache(): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal
  }
}
