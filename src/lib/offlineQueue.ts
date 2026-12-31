import type { DesignDraftLocalRecord, QueuedMediaRecord } from '../types/notey';

const DB_NAME = 'notey-offline-vault';
const DB_VERSION = 2;
const MEDIA_STORE = 'mediaQueue';
const SHARE_STORE = 'pwaShares';
const DESIGN_STORE = 'designDrafts';

interface RawPwaShareRecord {
  id: string;
  title?: string;
  text?: string;
  url?: string;
  files?: { name: string; type: string; blob: Blob }[];
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openQueueDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        const store = db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        store.createIndex('ownerUid', 'ownerUid', { unique: false });
        store.createIndex('noteId', 'noteId', { unique: false });
      }
      if (!db.objectStoreNames.contains(SHARE_STORE)) {
        db.createObjectStore(SHARE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DESIGN_STORE)) {
        const designStore = db.createObjectStore(DESIGN_STORE, { keyPath: 'id' });
        designStore.createIndex('ownerUid', 'ownerUid', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
  return dbPromise;
}

export async function saveLocalDesignDraft(record: DesignDraftLocalRecord): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DESIGN_STORE, 'readwrite');
    tx.objectStore(DESIGN_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalDesignDraft(id: string): Promise<DesignDraftLocalRecord | null> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DESIGN_STORE, 'readonly');
    const req = tx.objectStore(DESIGN_STORE).get(id);
    req.onsuccess = () => resolve((req.result as DesignDraftLocalRecord) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listLocalDesignDraftsForUser(
  ownerUid: string
): Promise<DesignDraftLocalRecord[]> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DESIGN_STORE, 'readonly');
    const index = tx.objectStore(DESIGN_STORE).index('ownerUid');
    const req = index.getAll(ownerUid);
    req.onsuccess = () => {
      const items = (req.result || []) as DesignDraftLocalRecord[];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLocalDesignDraft(id: string): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DESIGN_STORE, 'readwrite');
    tx.objectStore(DESIGN_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueMediaBlob(record: QueuedMediaRecord): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listQueuedMediaForUser(ownerUid: string): Promise<QueuedMediaRecord[]> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const index = tx.objectStore(MEDIA_STORE).index('ownerUid');
    const req = index.getAll(ownerUid);
    req.onsuccess = () => {
      const items = (req.result || []) as QueuedMediaRecord[];
      items.sort((a, b) => a.createdAt - b.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getQueuedMediaItem(id: string): Promise<QueuedMediaRecord | null> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const req = tx.objectStore(MEDIA_STORE).get(id);
    req.onsuccess = () => resolve((req.result as QueuedMediaRecord) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function updateQueuedMediaStatus(
  id: string,
  status: 'queued' | 'uploading' | 'error',
  errorMessage?: string
): Promise<void> {
  const existing = await getQueuedMediaItem(id);
  if (!existing) return;
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).put({
      ...existing,
      status,
      errorMessage,
      attempts: status === 'uploading' ? existing.attempts + 1 : existing.attempts,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeQueuedMedia(id: string): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeQueuedMediaForNote(noteId: string): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE);
    const index = store.index('noteId');
    const req = index.getAllKeys(noteId);
    req.onsuccess = () => {
      const keys = req.result || [];
      for (const key of keys) {
        store.delete(key);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function consumeStagedPwaShares(): Promise<
  { title?: string; text?: string; url?: string; files: File[] }[]
> {
  const db = await openQueueDb();
  const records = await new Promise<RawPwaShareRecord[]>((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE, 'readonly');
    const req = tx.objectStore(SHARE_STORE).getAll();
    req.onsuccess = () => resolve((req.result || []) as RawPwaShareRecord[]);
    req.onerror = () => reject(req.error);
  });

  if (records.length > 0) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE, 'readwrite');
      tx.objectStore(SHARE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  return records.map((r) => ({
    title: r.title,
    text: r.text,
    url: r.url,
    files: (r.files || []).map((f) => new File([f.blob], f.name, { type: f.type })),
  }));
}
