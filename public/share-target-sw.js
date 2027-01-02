/* Notey Web Share Target Service Worker Handler */
const NOTEY_DB_NAME = 'notey-offline-vault';
const NOTEY_DB_VERSION = 2;
const NOTEY_MEDIA_STORE = 'mediaQueue';
const NOTEY_SHARE_STORE = 'pwaShares';
const NOTEY_DESIGN_STORE = 'designDrafts';

function openNoteyDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NOTEY_DB_NAME, NOTEY_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(NOTEY_MEDIA_STORE)) {
        const store = db.createObjectStore(NOTEY_MEDIA_STORE, { keyPath: 'id' });
        store.createIndex('ownerUid', 'ownerUid', { unique: false });
        store.createIndex('noteId', 'noteId', { unique: false });
      }
      if (!db.objectStoreNames.contains(NOTEY_SHARE_STORE)) {
        db.createObjectStore(NOTEY_SHARE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(NOTEY_DESIGN_STORE)) {
        const designStore = db.createObjectStore(NOTEY_DESIGN_STORE, { keyPath: 'id' });
        designStore.createIndex('ownerUid', 'ownerUid', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

function sanitizeShareFilename(rawName, mimeType) {
  let name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) {
    if (mimeType.startsWith('image/')) name = 'shared-image';
    else if (mimeType.startsWith('video/')) name = 'shared-video';
    else if (mimeType.startsWith('audio/')) name = 'shared-audio';
    else if (mimeType === 'application/pdf') name = 'shared-document.pdf';
    else name = 'shared-file';
  }
  name = name.replace(/[\\/]/g, '_').replace(/[\u0000-\u001f]/g, '').trim();
  if (name.startsWith('.')) name = 'shared' + name;
  if (name.length > 160) name = name.slice(-160);
  return name || 'shared-file';
}

function stageIncomingShareRecord(record) {
  return openNoteyDb().then((db) => {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(NOTEY_SHARE_STORE, 'readwrite');
      tx.objectStore(NOTEY_SHARE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not store shared item'));
    });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin || url.pathname !== '/share-target') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await req.formData();
        const rawTitle = formData.get('title');
        const rawText = formData.get('text');
        const rawUrl = formData.get('url');

        const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
        const text = typeof rawText === 'string' ? rawText.trim() : '';
        const sharedUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

        const fileEntries = formData.getAll('files');
        const files = [];
        for (const entry of fileEntries) {
          if (entry && typeof entry === 'object' && typeof entry.arrayBuffer === 'function') {
            if (entry.size === 0) continue;
            const mimeType =
              typeof entry.type === 'string' && entry.type.trim()
                ? entry.type.trim()
                : 'application/octet-stream';
            files.push({
              name: sanitizeShareFilename(entry.name, mimeType),
              type: mimeType,
              blob: entry,
            });
          }
        }

        if (title || text || sharedUrl || files.length > 0) {
          const id = `pwa_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          await stageIncomingShareRecord({
            id,
            title: title || undefined,
            text: text || undefined,
            url: sharedUrl || undefined,
            files: files.length > 0 ? files : undefined,
            createdAt: Date.now(),
          });
        }

        return Response.redirect('/?shared=1', 303);
      } catch {
        return Response.redirect('/?shareError=1', 303);
      }
    })()
  );
});
