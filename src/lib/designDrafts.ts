import {
  MAX_DESIGN_LAYERS_META,
  MAX_DESIGN_NOTES_LEN,
  MAX_DESIGN_TITLE_LEN,
  generateSafeId,
} from './constants';
import {
  deleteDriveFile,
  fetchDriveJson,
  findOrCreateVaultFolder,
  upsertDriveFileBlob,
} from './drive';
import {
  createDesignDraftMeta,
  deleteDesignDraftMeta,
  updateDesignDraftMeta,
} from './firestore';
import {
  deleteLocalDesignDraft,
  getLocalDesignDraft,
  saveLocalDesignDraft,
} from './offlineQueue';
import type {
  DesignDraftMeta,
  DesignDraftPayload,
  DesignLayer,
} from '../types/notey';

export type DesignStarterPreset = 'blank' | 'build';

export function buildStarterLayers(preset: DesignStarterPreset): DesignLayer[] {
  if (preset === 'build') {
    return [
      { id: 'layer-1', name: 'Structure / Studs', visible: true, locked: false, opacity: 1 },
      { id: 'layer-2', name: 'Cabling / AV', visible: true, locked: false, opacity: 1 },
      { id: 'layer-3', name: 'Trim / Cabinetry', visible: true, locked: false, opacity: 1 },
      { id: 'layer-4', name: 'Dimensions & Notes', visible: true, locked: false, opacity: 1 },
    ];
  }
  return [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, opacity: 1 }];
}

export function createEmptyDesignPayload(params: {
  id?: string;
  ownerUid: string;
  title: string;
  artboardWidth: 1920 | 1280;
  artboardHeight: 1280 | 1600;
  preset: DesignStarterPreset;
  paperTone?: 'light' | 'dark';
}): DesignDraftPayload {
  const layers = buildStarterLayers(params.preset);
  return {
    id: params.id || generateSafeId('dsg'),
    ownerUid: params.ownerUid,
    title: params.title.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design',
    artboardWidth: params.artboardWidth,
    artboardHeight: params.artboardHeight,
    background: params.preset === 'build' ? 'grid' : 'plain',
    paperTone: params.paperTone || 'light',
    gridSize: 40,
    snapToGrid: params.preset === 'build',
    angleSnap: params.preset === 'build',
    buildNotes: '',
    layers,
    activeLayerId: layers[layers.length - 1]?.id || 'layer-1',
    ops: [],
    redoOps: [],
    assets: {},
    updatedAt: Date.now(),
  };
}

export function buildPublishedDesignSummary(params: {
  title: string;
  buildNotes: string;
  artboardWidth: number;
  artboardHeight: number;
  layerNames: string[];
}): string {
  const cleanTitle = params.title.trim() || 'Untitled Design';
  const cleanNotes = params.buildNotes.trim();
  const lines: string[] = [`**${cleanTitle}**`];
  const metaParts = [`${params.artboardWidth} × ${params.artboardHeight}px`];
  if (params.layerNames.length > 0) {
    metaParts.push(`${params.layerNames.length} layer${params.layerNames.length === 1 ? '' : 's'} (${params.layerNames.slice(0, 6).join(', ')})`);
  }
  lines.push(metaParts.join(' · '));
  if (cleanNotes) {
    lines.push('');
    lines.push(cleanNotes);
  }
  return lines.join('\n').slice(0, 7500);
}

export async function hydrateDesignDraftPayload(params: {
  meta: DesignDraftMeta;
  driveConnected: boolean;
  isOnline: boolean;
}): Promise<DesignDraftPayload | null> {
  const { meta, driveConnected, isOnline } = params;
  const local = await getLocalDesignDraft(meta.id);
  if (local?.payload) {
    // Prefer local payload if it is at least as recent as Firestore metadata, or if Drive is unavailable.
    if (!driveConnected || !isOnline || !meta.driveSidecarFileId || local.updatedAt >= meta.updatedAt - 2000) {
      return local.payload;
    }
  }

  if (driveConnected && isOnline && meta.driveSidecarFileId) {
    try {
      const remotePayload = await fetchDriveJson<DesignDraftPayload>(meta.driveSidecarFileId);
      if (remotePayload && Array.isArray(remotePayload.layers) && Array.isArray(remotePayload.ops)) {
        await saveLocalDesignDraft({
          id: meta.id,
          ownerUid: meta.ownerUid,
          payload: remotePayload,
          previewBlob: local?.previewBlob,
          updatedAt: remotePayload.updatedAt || meta.updatedAt,
        });
        return remotePayload;
      }
    } catch {
      if (local?.payload) return local.payload;
    }
  }

  return local?.payload || null;
}

export async function saveDesignDraftAll(params: {
  uid: string;
  payload: DesignDraftPayload;
  previewBlob: Blob;
  existingMeta?: DesignDraftMeta | null;
  driveConnected: boolean;
  isOnline: boolean;
  driveFolderId?: string;
  onDriveFolderResolved?: (folderId: string) => void;
}): Promise<{
  meta: DesignDraftMeta;
  syncedToDrive: boolean;
}> {
  const {
    uid,
    payload,
    previewBlob,
    existingMeta,
    driveConnected,
    isOnline,
    driveFolderId,
    onDriveFolderResolved,
  } = params;

  const now = Date.now();
  const cleanTitle = payload.title.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design';
  const cleanNotes = payload.buildNotes.slice(0, MAX_DESIGN_NOTES_LEN);
  const cleanPayload: DesignDraftPayload = {
    ...payload,
    ownerUid: uid,
    title: cleanTitle,
    buildNotes: cleanNotes,
    updatedAt: now,
  };

  await saveLocalDesignDraft({
    id: cleanPayload.id,
    ownerUid: uid,
    payload: cleanPayload,
    previewBlob,
    updatedAt: now,
  });

  let sidecarId = existingMeta?.driveSidecarFileId;
  let previewId = existingMeta?.drivePreviewFileId;
  let syncedToDrive = false;

  if (driveConnected && isOnline) {
    try {
      const folderId = await findOrCreateVaultFolder(driveFolderId);
      if (folderId && folderId !== driveFolderId && onDriveFolderResolved) {
        onDriveFolderResolved(folderId);
      }
      const sidecarBlob = new Blob([JSON.stringify(cleanPayload)], {
        type: 'application/json',
      });
      const [sidecarRes, previewRes] = await Promise.all([
        upsertDriveFileBlob(
          sidecarId,
          sidecarBlob,
          `notey-design-${cleanPayload.id}.json`,
          'application/json',
          folderId
        ),
        upsertDriveFileBlob(
          previewId,
          previewBlob,
          `notey-design-${cleanPayload.id}-preview.png`,
          'image/png',
          folderId
        ),
      ]);
      sidecarId = sidecarRes.id;
      previewId = previewRes.id;
      syncedToDrive = true;
    } catch {
      // Keep local IndexedDB copy & Firestore metadata intact even if Drive upload fails.
    }
  }

  const layerNames = cleanPayload.layers
    .map((l) => l.name.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, MAX_DESIGN_LAYERS_META);

  if (existingMeta) {
    await updateDesignDraftMeta(uid, cleanPayload.id, {
      title: cleanTitle,
      layerCount: cleanPayload.layers.length,
      layerNames,
      buildNotes: cleanNotes,
      ...(sidecarId ? { driveSidecarFileId: sidecarId } : {}),
      ...(previewId ? { drivePreviewFileId: previewId } : {}),
    });
    return {
      meta: {
        ...existingMeta,
        title: cleanTitle,
        layerCount: cleanPayload.layers.length,
        layerNames,
        buildNotes: cleanNotes,
        driveSidecarFileId: sidecarId,
        drivePreviewFileId: previewId,
        updatedAt: now,
      },
      syncedToDrive,
    };
  }

  const created = await createDesignDraftMeta(uid, {
    id: cleanPayload.id,
    title: cleanTitle,
    status: 'draft',
    artboardWidth: cleanPayload.artboardWidth,
    artboardHeight: cleanPayload.artboardHeight,
    layerCount: cleanPayload.layers.length,
    layerNames,
    buildNotes: cleanNotes,
    driveSidecarFileId: sidecarId,
    drivePreviewFileId: previewId,
  });

  return {
    meta: created,
    syncedToDrive,
  };
}

export async function duplicateDesignDraftAll(params: {
  uid: string;
  sourceMeta: DesignDraftMeta;
  driveConnected: boolean;
  isOnline: boolean;
  driveFolderId?: string;
  onDriveFolderResolved?: (folderId: string) => void;
}): Promise<DesignDraftMeta> {
  const { uid, sourceMeta, driveConnected, isOnline, driveFolderId, onDriveFolderResolved } = params;
  const sourcePayload = await hydrateDesignDraftPayload({
    meta: sourceMeta,
    driveConnected,
    isOnline,
  });
  const localRecord = await getLocalDesignDraft(sourceMeta.id);

  const newId = generateSafeId('dsg');
  const newTitle = `${sourceMeta.title} (Copy)`.slice(0, MAX_DESIGN_TITLE_LEN);
  const now = Date.now();

  const clonedPayload: DesignDraftPayload = sourcePayload
    ? {
        ...sourcePayload,
        id: newId,
        ownerUid: uid,
        title: newTitle,
        updatedAt: now,
      }
    : createEmptyDesignPayload({
        id: newId,
        ownerUid: uid,
        title: newTitle,
        artboardWidth: sourceMeta.artboardWidth,
        artboardHeight: sourceMeta.artboardHeight,
        preset: 'blank',
      });

  await saveLocalDesignDraft({
    id: newId,
    ownerUid: uid,
    payload: clonedPayload,
    previewBlob: localRecord?.previewBlob,
    updatedAt: now,
  });

  let sidecarId: string | undefined;
  let previewId: string | undefined;

  if (driveConnected && isOnline) {
    try {
      const folderId = await findOrCreateVaultFolder(driveFolderId);
      if (folderId && folderId !== driveFolderId && onDriveFolderResolved) {
        onDriveFolderResolved(folderId);
      }
      const sidecarRes = await upsertDriveFileBlob(
        undefined,
        new Blob([JSON.stringify(clonedPayload)], { type: 'application/json' }),
        `notey-design-${newId}.json`,
        'application/json',
        folderId
      );
      sidecarId = sidecarRes.id;
      if (localRecord?.previewBlob) {
        const previewRes = await upsertDriveFileBlob(
          undefined,
          localRecord.previewBlob,
          `notey-design-${newId}-preview.png`,
          'image/png',
          folderId
        );
        previewId = previewRes.id;
      }
    } catch {
      // Local clone still succeeds.
    }
  }

  return createDesignDraftMeta(uid, {
    id: newId,
    title: newTitle,
    status: 'draft',
    artboardWidth: clonedPayload.artboardWidth,
    artboardHeight: clonedPayload.artboardHeight,
    layerCount: clonedPayload.layers.length,
    layerNames: clonedPayload.layers
      .map((l) => l.name.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, MAX_DESIGN_LAYERS_META),
    buildNotes: clonedPayload.buildNotes,
    driveSidecarFileId: sidecarId,
    drivePreviewFileId: previewId,
  });
}

export async function deleteDesignDraftAll(params: {
  uid: string;
  meta: DesignDraftMeta;
  driveConnected: boolean;
}): Promise<void> {
  const { uid, meta, driveConnected } = params;
  if (driveConnected) {
    if (meta.driveSidecarFileId) {
      await deleteDriveFile(meta.driveSidecarFileId).catch(() => {});
    }
    if (meta.drivePreviewFileId) {
      await deleteDriveFile(meta.drivePreviewFileId).catch(() => {});
    }
  }
  await deleteLocalDesignDraft(meta.id).catch(() => {});
  await deleteDesignDraftMeta(uid, meta.id);
}
