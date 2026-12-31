import { DRIVE_VAULT_FOLDER_NAME } from './constants';
import {
  clearInMemoryDriveToken,
  getInMemoryDriveToken,
  refreshGoogleDriveAccessSilently,
} from './firebase';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size';

export class DriveUnauthorizedError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect Google Drive.') {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

export class DriveNotConnectedError extends Error {
  constructor(message = 'Google Drive is not connected.') {
    super(message);
    this.name = 'DriveNotConnectedError';
  }
}

function requireToken(): string {
  const token = getInMemoryDriveToken();
  if (!token) {
    throw new DriveNotConnectedError();
  }
  return token;
}

function handleAuthStatus(status: number): void {
  if (status === 401) {
    clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
    throw new DriveUnauthorizedError();
  }
}

async function fetchWithDriveRetry(
  url: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {}
): Promise<Response> {
  let token = requireToken();
  const buildHeaders = (t: string): Record<string, string> => ({
    ...(init.headers || {}),
    Authorization: `Bearer ${t}`,
  });

  let res = await fetch(url, { ...init, headers: buildHeaders(token) });
  if (res.status === 401) {
    const refreshed = await refreshGoogleDriveAccessSilently({
      force: true,
      keepConnectedOnFailure: false,
    });
    if (!refreshed) {
      throw new DriveUnauthorizedError();
    }
    token = refreshed;
    res = await fetch(url, { ...init, headers: buildHeaders(token) });
    if (res.status === 401) {
      handleAuthStatus(401);
    }
  }
  return res;
}

export async function findOrCreateVaultFolder(cachedFolderId?: string): Promise<string> {
  if (cachedFolderId) {
    const checkRes = await fetchWithDriveRetry(
      `${DRIVE_FILES_URL}/${encodeURIComponent(cachedFolderId)}?fields=id,name,trashed,mimeType`
    );
    if (checkRes.ok) {
      const meta = (await checkRes.json()) as { id?: string; trashed?: boolean; mimeType?: string };
      if (meta.id && !meta.trashed && meta.mimeType === 'application/vnd.google-apps.folder') {
        return meta.id;
      }
    }
  }

  const query = encodeURIComponent(
    `name = '${DRIVE_VAULT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetchWithDriveRetry(
    `${DRIVE_FILES_URL}?q=${query}&fields=files(id,name)&pageSize=5`
  );
  if (!searchRes.ok) {
    throw new Error(`Could not query Google Drive folders (${searchRes.status}).`);
  }
  const searchData = (await searchRes.json()) as { files?: { id: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetchWithDriveRetry(`${DRIVE_FILES_URL}?fields=id,name`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_VAULT_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Could not create Notey Vault folder (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export interface DriveUploadResult {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

function sendUploadOnce(
  token: string,
  blob: Blob,
  name: string,
  mimeType: string,
  folderId: string,
  onProgress?: (percent: number) => void
): Promise<DriveUploadResult> {
  return new Promise((resolve, reject) => {
    const metadata = {
      name,
      parents: [folderId],
    };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', blob, name);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', DRIVE_UPLOAD_URL, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveUnauthorizedError());
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Drive upload failed (${xhr.status}).`));
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          id: string;
          name: string;
          mimeType?: string;
          size?: string;
        };
        if (onProgress) onProgress(100);
        resolve({
          id: parsed.id,
          name: parsed.name || name,
          mimeType: parsed.mimeType || mimeType || 'application/octet-stream',
          sizeBytes: parsed.size ? Number(parsed.size) : blob.size,
        });
      } catch {
        reject(new Error('Invalid response received from Google Drive.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
    xhr.send(form);
  });
}

export async function uploadBlobToDrive(
  blob: Blob,
  name: string,
  mimeType: string,
  folderId: string,
  onProgress?: (percent: number) => void
): Promise<DriveUploadResult> {
  const token = requireToken();
  try {
    return await sendUploadOnce(token, blob, name, mimeType, folderId, onProgress);
  } catch (err) {
    if (err instanceof DriveUnauthorizedError) {
      const refreshed = await refreshGoogleDriveAccessSilently({
        force: true,
        keepConnectedOnFailure: false,
      });
      if (!refreshed) {
        clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
        throw err;
      }
      try {
        return await sendUploadOnce(refreshed, blob, name, mimeType, folderId, onProgress);
      } catch (retryErr) {
        if (retryErr instanceof DriveUnauthorizedError) {
          clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

// In-memory object URL cache for Drive media previews during the current session.
const previewObjectUrlCache = new Map<string, string>();
const MAX_CACHED_PREVIEWS = 60;

export function clearDrivePreviewCache(): void {
  previewObjectUrlCache.forEach((url) => URL.revokeObjectURL(url));
  previewObjectUrlCache.clear();
}

export async function upsertDriveFileBlob(
  existingFileId: string | undefined,
  blob: Blob,
  name: string,
  mimeType: string,
  folderId: string,
  onProgress?: (percent: number) => void
): Promise<DriveUploadResult> {
  if (!existingFileId) {
    return uploadBlobToDrive(blob, name, mimeType, folderId, onProgress);
  }
  const patchUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size`;
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({ name })], { type: 'application/json' }));
  form.append('file', blob, name);

  const res = await fetchWithDriveRetry(patchUrl, {
    method: 'PATCH',
    body: form,
  });
  if (res.status === 404) {
    return uploadBlobToDrive(blob, name, mimeType, folderId, onProgress);
  }
  if (!res.ok) {
    throw new Error(`Drive file update failed (${res.status}).`);
  }
  const parsed = (await res.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    size?: string;
  };
  if (onProgress) onProgress(100);
  const cached = previewObjectUrlCache.get(existingFileId);
  if (cached) {
    URL.revokeObjectURL(cached);
    previewObjectUrlCache.delete(existingFileId);
  }
  return {
    id: parsed.id,
    name: parsed.name || name,
    mimeType: parsed.mimeType || mimeType || 'application/octet-stream',
    sizeBytes: parsed.size ? Number(parsed.size) : blob.size,
  };
}

export async function fetchDriveFileBlob(driveFileId: string): Promise<Blob> {
  const res = await fetchWithDriveRetry(
    `${DRIVE_FILES_URL}/${encodeURIComponent(driveFileId)}?alt=media`
  );
  if (!res.ok) {
    throw new Error(`Could not load file from Google Drive (${res.status}).`);
  }
  return res.blob();
}

export async function fetchDriveJson<T>(driveFileId: string): Promise<T> {
  const blob = await fetchDriveFileBlob(driveFileId);
  const text = await blob.text();
  return JSON.parse(text) as T;
}

export async function getDrivePreviewObjectUrl(driveFileId: string): Promise<string> {
  const cached = previewObjectUrlCache.get(driveFileId);
  if (cached) return cached;

  const blob = await fetchDriveFileBlob(driveFileId);
  const url = URL.createObjectURL(blob);

  if (previewObjectUrlCache.size >= MAX_CACHED_PREVIEWS) {
    const oldestKey = previewObjectUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = previewObjectUrlCache.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      previewObjectUrlCache.delete(oldestKey);
    }
  }
  previewObjectUrlCache.set(driveFileId, url);
  return url;
}

export async function downloadDriveFile(driveFileId: string, fileName: string): Promise<void> {
  const blob = await fetchDriveFileBlob(driveFileId);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'notey-file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function deleteDriveFile(driveFileId: string): Promise<void> {
  const res = await fetchWithDriveRetry(
    `${DRIVE_FILES_URL}/${encodeURIComponent(driveFileId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Could not delete Google Drive file (${res.status}).`);
  }
  const cached = previewObjectUrlCache.get(driveFileId);
  if (cached) {
    URL.revokeObjectURL(cached);
    previewObjectUrlCache.delete(driveFileId);
  }
}
