import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type {
  AutoLockMinutes,
  NoteAttachment,
  Notepad,
  NoteItem,
  NoteRevision,
  NoteSource,
  PrivacyMode,
  ThemePreference,
  VaultSettings,
} from '../types/notey';
import {
  generateSafeId,
  HOLDING_AREA_ID,
  MAX_ATTACHMENTS_PER_NOTE,
  MAX_LINKS_PER_NOTE,
  MAX_NOTE_TEXT_LEN,
  MAX_NOTEPAD_NAME_LEN,
  MAX_REVISIONS_PER_NOTE,
  PAGE_SIZE,
  toLocalDateKey,
  VAULT_SETTINGS_DOC_ID,
} from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapSettings(data: Record<string, unknown>, ownerUid: string): VaultSettings {
  return {
    ownerUid,
    pinHash: typeof data.pinHash === 'string' ? data.pinHash : undefined,
    pinSalt: typeof data.pinSalt === 'string' ? data.pinSalt : undefined,
    pinIterations: typeof data.pinIterations === 'number' ? data.pinIterations : undefined,
    autoLockMinutes:
      data.autoLockMinutes === 1 || data.autoLockMinutes === 5 || data.autoLockMinutes === 15
        ? data.autoLockMinutes
        : 5,
    lockOnHide: typeof data.lockOnHide === 'boolean' ? data.lockOnHide : true,
    driveFolderId: typeof data.driveFolderId === 'string' ? data.driveFolderId : undefined,
    themePreference:
      data.themePreference === 'light' ||
      data.themePreference === 'dark' ||
      data.themePreference === 'system'
        ? data.themePreference
        : 'system',
    createdAt: tsToMs(data.createdAt),
    updatedAt: tsToMs(data.updatedAt),
  };
}

function mapNotepad(snap: QueryDocumentSnapshot | { id: string; data: () => Record<string, unknown> }): {
  notepad: Notepad;
  wasLegacyDisguised: boolean;
} {
  const data = snap.data();
  const rawPrivacy = data.privacyMode;
  const wasLegacyDisguised = rawPrivacy === 'disguised';
  const privacyMode: PrivacyMode =
    rawPrivacy === 'locked' || rawPrivacy === 'hidden' || wasLegacyDisguised
      ? rawPrivacy === 'locked'
        ? 'locked'
        : 'hidden'
      : 'standard';

  return {
    notepad: {
      id: snap.id,
      ownerUid: String(data.ownerUid || ''),
      name: String(data.name || 'Untitled'),
      color: String(data.color || '#203151'),
      privacyMode,
      keepRevisionHistory: Boolean(data.keepRevisionHistory),
      isPinned: Boolean(data.isPinned),
      isSystemHolding: Boolean(data.isSystemHolding),
      sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 1,
      createdAt: tsToMs(data.createdAt),
      updatedAt: tsToMs(data.updatedAt),
    },
    wasLegacyDisguised,
  };
}

function mapNote(snap: QueryDocumentSnapshot | { id: string; data: () => Record<string, unknown> }): NoteItem {
  const data = snap.data();
  const createdAt = tsToMs(data.createdAt);
  const rawLinks = Array.isArray(data.links) ? data.links : [];
  const rawDeadLinks = Array.isArray(data.deadLinks) ? data.deadLinks : [];
  const rawAttachments = Array.isArray(data.attachments) ? data.attachments : [];
  const rawRevisions = Array.isArray(data.revisions) ? data.revisions : [];
  const revisions: NoteRevision[] = rawRevisions
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry): NoteRevision => ({
      text: typeof entry.text === 'string' ? entry.text.slice(0, MAX_NOTE_TEXT_LEN) : '',
      savedAt: typeof entry.savedAt === 'number' && Number.isFinite(entry.savedAt) ? entry.savedAt : createdAt,
      kind: entry.kind === 'restore' ? 'restore' : 'edit',
    }))
    .slice(-MAX_REVISIONS_PER_NOTE);
  return {
    id: snap.id,
    ownerUid: String(data.ownerUid || ''),
    notepadId: String(data.notepadId || HOLDING_AREA_ID),
    text: String(data.text || ''),
    links: rawLinks.filter((l): l is string => typeof l === 'string').slice(0, MAX_LINKS_PER_NOTE),
    deadLinks: rawDeadLinks
      .filter((l): l is string => typeof l === 'string')
      .slice(0, MAX_LINKS_PER_NOTE),
    revisions: revisions.length > 0 ? revisions : undefined,
    attachments: rawAttachments.slice(0, MAX_ATTACHMENTS_PER_NOTE) as NoteAttachment[],
    dateKey:
      typeof data.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dateKey)
        ? data.dateKey
        : toLocalDateKey(createdAt),
    source:
      data.source === 'share_intent' || data.source === 'pwa_share' ? data.source : 'composer',
    createdAt,
    updatedAt: tsToMs(data.updatedAt),
  };
}

export async function ensureVaultBootstrap(uid: string): Promise<{
  settings: VaultSettings;
  notepads: Notepad[];
}> {
  const settingsPath = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  const holdingPath = `users/${uid}/privateNotepads/${HOLDING_AREA_ID}`;
  const padsColPath = `users/${uid}/privateNotepads`;

  let settings: VaultSettings;
  const sRef = doc(db, settingsPath);
  let sExists = false;
  let sData: Record<string, unknown> | null = null;
  try {
    const sSnap = await getDoc(sRef);
    sExists = sSnap.exists();
    if (sExists) {
      sData = sSnap.data() as Record<string, unknown>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  if (sExists && sData) {
    settings = mapSettings(sData, uid);
  } else {
    try {
      await setDoc(sRef, {
        ownerUid: uid,
        autoLockMinutes: 5,
        lockOnHide: true,
        themePreference: 'system',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      settings = {
        ownerUid: uid,
        autoLockMinutes: 5,
        lockOnHide: true,
        themePreference: 'system',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, settingsPath);
    }
  }

  const hRef = doc(db, holdingPath);
  let hExists = false;
  try {
    const hSnap = await getDoc(hRef);
    hExists = hSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, holdingPath);
  }

  if (!hExists) {
    try {
      await setDoc(hRef, {
        ownerUid: uid,
        name: 'Holding Area',
        color: '#203151',
        privacyMode: 'standard',
        isSystemHolding: true,
        sortOrder: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, holdingPath);
    }
  }

  const notepads = await listNotepads(uid);
  if (notepads.length === 0) {
    handleFirestoreError(new Error('Holding Area bootstrap failed'), OperationType.LIST, padsColPath);
  }
  return { settings, notepads };
}

export async function listNotepads(uid: string): Promise<Notepad[]> {
  const path = `users/${uid}/privateNotepads`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      orderBy('sortOrder', 'asc'),
      orderBy(documentId(), 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    const mapped = snap.docs.map((d) => mapNotepad(d));
    const legacyIds = mapped.filter((m) => m.wasLegacyDisguised).map((m) => m.notepad.id);

    // Silently persist migration from legacy disguised -> hidden so stored docs stay clean.
    if (legacyIds.length > 0) {
      void Promise.allSettled(
        legacyIds.map((padId) =>
          updateDoc(doc(db, `${path}/${padId}`), {
            privacyMode: 'hidden',
            updatedAt: serverTimestamp(),
          })
        )
      );
    }

    return mapped.map((m) => m.notepad);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateVaultPreferences(
  uid: string,
  updates: {
    autoLockMinutes?: AutoLockMinutes;
    lockOnHide?: boolean;
    themePreference?: ThemePreference;
  },
  current: VaultSettings
): Promise<VaultSettings> {
  const path = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  const nextAuto = updates.autoLockMinutes ?? current.autoLockMinutes;
  const nextLockOnHide = updates.lockOnHide ?? current.lockOnHide;
  const nextTheme = updates.themePreference ?? current.themePreference;
  try {
    await updateDoc(doc(db, path), {
      autoLockMinutes: nextAuto,
      lockOnHide: nextLockOnHide,
      themePreference: nextTheme,
      updatedAt: serverTimestamp(),
    });
    return {
      ...current,
      autoLockMinutes: nextAuto,
      lockOnHide: nextLockOnHide,
      themePreference: nextTheme,
      updatedAt: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateVaultPin(
  uid: string,
  pin: { pinHash: string; pinSalt: string; pinIterations: number }
): Promise<void> {
  const path = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  try {
    await updateDoc(doc(db, path), {
      pinHash: pin.pinHash,
      pinSalt: pin.pinSalt,
      pinIterations: pin.pinIterations,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateVaultDriveFolderId(uid: string, driveFolderId: string): Promise<void> {
  const path = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  try {
    await updateDoc(doc(db, path), {
      driveFolderId: driveFolderId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createNotepad(
  uid: string,
  input: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
    keepRevisionHistory?: boolean;
    isPinned?: boolean;
    sortOrder: number;
  }
): Promise<Notepad> {
  const id = generateSafeId('pad');
  const path = `users/${uid}/privateNotepads/${id}`;
  const cleanName = input.name.trim().slice(0, MAX_NOTEPAD_NAME_LEN) || 'Untitled';
  const keepRevisionHistory = Boolean(input.keepRevisionHistory);
  const payload: Record<string, unknown> = {
    ownerUid: uid,
    name: cleanName,
    color: /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#203151',
    privacyMode: input.privacyMode,
    keepRevisionHistory,
    isPinned: Boolean(input.isPinned),
    isSystemHolding: false,
    sortOrder: Math.max(1, Math.min(10000, Math.round(input.sortOrder))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, path), payload);
    const now = Date.now();
    return {
      id,
      ownerUid: uid,
      name: cleanName,
      color: payload.color as string,
      privacyMode: input.privacyMode,
      keepRevisionHistory,
      isPinned: Boolean(input.isPinned),
      isSystemHolding: false,
      sortOrder: payload.sortOrder as number,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateNotepad(
  uid: string,
  padId: string,
  updates: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
    keepRevisionHistory?: boolean;
    sortOrder: number;
  }
): Promise<void> {
  const path = `users/${uid}/privateNotepads/${padId}`;
  const payload: Record<string, unknown> = {
    name: updates.name.trim().slice(0, MAX_NOTEPAD_NAME_LEN) || 'Untitled',
    color: /^#[0-9a-fA-F]{6}$/.test(updates.color) ? updates.color : '#203151',
    privacyMode: updates.privacyMode,
    sortOrder: Math.max(0, Math.min(10000, Math.round(updates.sortOrder))),
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.keepRevisionHistory === 'boolean') {
    payload.keepRevisionHistory = updates.keepRevisionHistory;
  }

  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNotepadPinned(
  uid: string,
  padId: string,
  isPinned: boolean
): Promise<void> {
  const path = `users/${uid}/privateNotepads/${padId}`;
  try {
    await updateDoc(doc(db, path), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNotepadPrivacyMode(
  uid: string,
  padId: string,
  privacyMode: PrivacyMode
): Promise<void> {
  const path = `users/${uid}/privateNotepads/${padId}`;
  try {
    await updateDoc(doc(db, path), {
      privacyMode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listNotesForNotepad(
  uid: string,
  notepadId: string,
  cursor?: QueryDocumentSnapshot | null,
  pageSize = PAGE_SIZE
): Promise<{
  notes: NoteItem[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const path = `users/${uid}/privateNotes`;
  try {
    const constraints = [
      where('ownerUid', '==', uid),
      where('notepadId', '==', notepadId),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const notes = docs.map((d) => mapNote(d)).reverse();
    return {
      notes,
      lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllNotesInNotepad(uid: string, notepadId: string): Promise<NoteItem[]> {
  const collected: NoteItem[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  let hasMore = true;
  let guard = 0;
  while (hasMore && guard < 20) {
    guard += 1;
    const res = await listNotesForNotepad(uid, notepadId, cursor, 100);
    collected.unshift(...res.notes);
    cursor = res.lastDoc;
    hasMore = res.hasMore;
  }
  return collected;
}

export async function fetchUnlockedNotesForSearchAndGallery(
  uid: string,
  allowedNotepadIds: string[],
  maxPerPad = 80
): Promise<NoteItem[]> {
  if (allowedNotepadIds.length === 0) return [];
  const path = `users/${uid}/privateNotes`;
  try {
    // Strictly query ONLY Holding Area + unlocked Standard notepad IDs so
    // Locked, Disguised, and Hidden contents never enter memory or results.
    const results: NoteItem[] = [];
    for (let i = 0; i < allowedNotepadIds.length; i += 10) {
      const chunk = allowedNotepadIds.slice(i, i + 10);
      const q = query(
        collection(db, path),
        where('ownerUid', '==', uid),
        where('notepadId', 'in', chunk),
        orderBy('createdAt', 'desc'),
        orderBy(documentId(), 'desc'),
        limit(maxPerPad)
      );
      const snap = await getDocs(q);
      results.push(...snap.docs.map((d) => mapNote(d)));
    }
    results.sort((a, b) => b.createdAt - a.createdAt);
    return results;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface BatchNoteInput {
  id?: string;
  notepadId: string;
  text: string;
  links: string[];
  deadLinks?: string[];
  attachments: NoteAttachment[];
  dateKey?: string;
  source: NoteSource;
}

export async function createNote(uid: string, input: BatchNoteInput): Promise<NoteItem> {
  const id = input.id || generateSafeId('nt');
  const path = `users/${uid}/privateNotes/${id}`;
  const now = Date.now();
  const dateKey =
    input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
      ? input.dateKey
      : toLocalDateKey(now);
  const cleanText = input.text.slice(0, MAX_NOTE_TEXT_LEN);
  const cleanLinks = input.links.slice(0, MAX_LINKS_PER_NOTE);
  const cleanDeadLinks = (input.deadLinks || []).slice(0, MAX_LINKS_PER_NOTE);
  const cleanAttachments = input.attachments.slice(0, MAX_ATTACHMENTS_PER_NOTE);

  const payload: Record<string, unknown> = {
    ownerUid: uid,
    notepadId: input.notepadId,
    text: cleanText,
    links: cleanLinks,
    attachments: cleanAttachments,
    dateKey,
    source: input.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDeadLinks.length > 0) {
    payload.deadLinks = cleanDeadLinks;
  }

  try {
    await setDoc(doc(db, path), payload);
    return {
      id,
      ownerUid: uid,
      notepadId: input.notepadId,
      text: cleanText,
      links: cleanLinks,
      deadLinks: cleanDeadLinks,
      attachments: cleanAttachments,
      dateKey,
      source: input.source,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createNotesBatch(uid: string, inputs: BatchNoteInput[]): Promise<NoteItem[]> {
  if (inputs.length === 0) return [];
  const colPath = `users/${uid}/privateNotes`;
  const created: NoteItem[] = [];
  const baseNow = Date.now();

  try {
    for (let i = 0; i < inputs.length; i += 400) {
      const slice = inputs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j += 1) {
        const input = slice[j];
        const seq = String(i + j).padStart(4, '0');
        const id = input.id || generateSafeId(`nt_${seq}`);
        const dateKey =
          input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
            ? input.dateKey
            : toLocalDateKey(baseNow);
        const cleanText = input.text.slice(0, MAX_NOTE_TEXT_LEN);
        const cleanLinks = input.links.slice(0, MAX_LINKS_PER_NOTE);
        const cleanDeadLinks = (input.deadLinks || []).slice(0, MAX_LINKS_PER_NOTE);
        const cleanAttachments = input.attachments.slice(0, MAX_ATTACHMENTS_PER_NOTE);

        const payload: Record<string, unknown> = {
          ownerUid: uid,
          notepadId: input.notepadId,
          text: cleanText,
          links: cleanLinks,
          attachments: cleanAttachments,
          dateKey,
          source: input.source,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanDeadLinks.length > 0) {
          payload.deadLinks = cleanDeadLinks;
        }
        batch.set(doc(db, `${colPath}/${id}`), payload);
        created.push({
          id,
          ownerUid: uid,
          notepadId: input.notepadId,
          text: cleanText,
          links: cleanLinks,
          deadLinks: cleanDeadLinks,
          attachments: cleanAttachments,
          dateKey,
          source: input.source,
          createdAt: baseNow + i + j,
          updatedAt: baseNow + i + j,
        });
      }
      await batch.commit();
    }
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, colPath);
  }
}

export async function replaceNoteWithSplitLinks(
  uid: string,
  oldNoteId: string,
  replacements: BatchNoteInput[],
  baseCreatedAtMs: number
): Promise<NoteItem[]> {
  const colPath = `users/${uid}/privateNotes`;
  const created: NoteItem[] = [];
  if (replacements.length === 0) return created;

  try {
    // Stay safely under Firestore's 500-op batch cap; delete old note inside the final batch.
    const chunkSize = 399;
    for (let i = 0; i < replacements.length; i += chunkSize) {
      const slice = replacements.slice(i, i + chunkSize);
      const isLast = i + chunkSize >= replacements.length;
      const batch = writeBatch(db);

      for (let j = 0; j < slice.length; j += 1) {
        const input = slice[j];
        const seq = String(i + j).padStart(4, '0');
        const id = input.id || generateSafeId(`nt_${seq}`);
        const dateKey =
          input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
            ? input.dateKey
            : toLocalDateKey(baseCreatedAtMs);
        const cleanText = input.text.slice(0, MAX_NOTE_TEXT_LEN);
        const cleanLinks = input.links.slice(0, MAX_LINKS_PER_NOTE);
        const cleanDeadLinks = (input.deadLinks || []).slice(0, MAX_LINKS_PER_NOTE);
        const cleanAttachments = input.attachments.slice(0, MAX_ATTACHMENTS_PER_NOTE);

        const payload: Record<string, unknown> = {
          ownerUid: uid,
          notepadId: input.notepadId,
          text: cleanText,
          links: cleanLinks,
          attachments: cleanAttachments,
          dateKey,
          source: input.source,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanDeadLinks.length > 0) {
          payload.deadLinks = cleanDeadLinks;
        }
        batch.set(doc(db, `${colPath}/${id}`), payload);
        created.push({
          id,
          ownerUid: uid,
          notepadId: input.notepadId,
          text: cleanText,
          links: cleanLinks,
          deadLinks: cleanDeadLinks,
          attachments: cleanAttachments,
          dateKey,
          source: input.source,
          createdAt: baseCreatedAtMs + i + j,
          updatedAt: Date.now(),
        });
      }

      if (isLast) {
        batch.delete(doc(db, `${colPath}/${oldNoteId}`));
      }
      await batch.commit();
    }
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${colPath}/${oldNoteId}`);
  }
}

export async function updateNoteDeadLinks(
  uid: string,
  noteId: string,
  deadLinks: string[]
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      deadLinks: deadLinks.slice(0, MAX_LINKS_PER_NOTE),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteNotesBatch(uid: string, noteIds: string[]): Promise<void> {
  if (noteIds.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  try {
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      const slice = noteIds.slice(i, i + 400);
      for (const noteId of slice) {
        batch.delete(doc(db, `${colPath}/${noteId}`));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, colPath);
  }
}

export async function updateNoteText(
  uid: string,
  noteId: string,
  text: string,
  links: string[],
  revisions?: NoteRevision[]
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  const payload: Record<string, unknown> = {
    text: text.slice(0, MAX_NOTE_TEXT_LEN),
    links: links.slice(0, MAX_LINKS_PER_NOTE),
    updatedAt: serverTimestamp(),
  };
  if (revisions !== undefined) {
    payload.revisions = revisions
      .slice(-MAX_REVISIONS_PER_NOTE)
      .map((entry) => ({
        text: entry.text.slice(0, MAX_NOTE_TEXT_LEN),
        savedAt: entry.savedAt,
        kind: entry.kind === 'restore' ? 'restore' : 'edit',
      }));
  }
  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function moveNoteToNotepad(
  uid: string,
  noteId: string,
  targetNotepadId: string
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      notepadId: targetNotepadId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNoteAttachments(
  uid: string,
  noteId: string,
  attachments: NoteAttachment[]
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      attachments: attachments.slice(0, MAX_ATTACHMENTS_PER_NOTE),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteNoteDoc(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteNotepadAndNotes(
  uid: string,
  padId: string,
  noteIds: string[]
): Promise<void> {
  const padPath = `users/${uid}/privateNotepads/${padId}`;
  try {
    // Delete notes in batches of 400 so we stay safely under Firestore's 500-op batch cap.
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      const slice = noteIds.slice(i, i + 400);
      for (const noteId of slice) {
        batch.delete(doc(db, `users/${uid}/privateNotes/${noteId}`));
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, padPath));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, padPath);
  }
}
