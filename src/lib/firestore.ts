import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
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
  DesignDraftMeta,
  DesignStatus,
  NoteAttachment,
  Notepad,
  NotepadSection,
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
  MAX_DESIGN_LAYERS_META,
  MAX_DESIGN_NOTES_LEN,
  MAX_DESIGN_TITLE_LEN,
  MAX_LINKS_PER_NOTE,
  MAX_NOTE_TEXT_LEN,
  MAX_NOTEPAD_NAME_LEN,
  MAX_REVISIONS_PER_NOTE,
  MAX_SECTION_NAME_LEN,
  MAX_SECTIONS_PER_NOTEPAD,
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

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeSections(raw: unknown): NotepadSection[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: NotepadSection[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_SECTIONS_PER_NOTEPAD; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, MAX_SECTION_NAME_LEN) : '';
    if (!rawId || !SAFE_ID_RE.test(rawId) || !rawName || seen.has(rawId)) continue;
    seen.add(rawId);
    const sortOrder =
      typeof obj.sortOrder === 'number' && Number.isFinite(obj.sortOrder)
        ? Math.max(0, Math.min(1000, Math.round(obj.sortOrder)))
        : out.length;
    const section: NotepadSection = {
      id: rawId,
      name: rawName,
      sortOrder,
    };
    if (typeof obj.color === 'string' && HEX_COLOR_RE.test(obj.color)) {
      section.color = obj.color.toUpperCase();
    }
    out.push(section);
  }
  return out.sort((a, b) => a.sortOrder - b.sortOrder);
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
  const sections = sanitizeSections(data.sections);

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
      ...(sections.length > 0 ? { sections } : {}),
      sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 1,
      createdAt: tsToMs(data.createdAt),
      updatedAt: tsToMs(data.updatedAt),
    },
    wasLegacyDisguised,
  };
}

function sanitizeAttachments(attachments: NoteAttachment[]): NoteAttachment[] {
  return attachments.slice(0, MAX_ATTACHMENTS_PER_NOTE).map((att) => {
    const clean: NoteAttachment = {
      id: att.id,
      name: att.name,
      mimeType: att.mimeType || 'application/octet-stream',
      sizeBytes: typeof att.sizeBytes === 'number' && Number.isFinite(att.sizeBytes) ? att.sizeBytes : 0,
      kind: att.kind,
      syncStatus: att.syncStatus,
    };
    if (typeof att.driveFileId === 'string' && att.driveFileId.length > 0) {
      clean.driveFileId = att.driveFileId;
    }
    if (typeof att.localQueueId === 'string' && att.localQueueId.length > 0) {
      clean.localQueueId = att.localQueueId;
    }
    if (typeof att.width === 'number' && Number.isFinite(att.width) && att.width > 0) {
      clean.width = att.width;
    }
    if (typeof att.height === 'number' && Number.isFinite(att.height) && att.height > 0) {
      clean.height = att.height;
    }
    return clean;
  });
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
  const sectionId =
    typeof data.sectionId === 'string' && SAFE_ID_RE.test(data.sectionId)
      ? data.sectionId
      : undefined;
  return {
    id: snap.id,
    ownerUid: String(data.ownerUid || ''),
    notepadId: String(data.notepadId || HOLDING_AREA_ID),
    ...(sectionId ? { sectionId } : {}),
    text: String(data.text || ''),
    links: rawLinks.filter((l): l is string => typeof l === 'string').slice(0, MAX_LINKS_PER_NOTE),
    deadLinks: rawDeadLinks
      .filter((l): l is string => typeof l === 'string')
      .slice(0, MAX_LINKS_PER_NOTE),
    revisions: revisions.length > 0 ? revisions : undefined,
    attachments: rawAttachments.slice(0, MAX_ATTACHMENTS_PER_NOTE) as NoteAttachment[],
    isPinned: Boolean(data.isPinned),
    isImportant: Boolean(data.isImportant),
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

export interface CachedVaultSnapshot {
  settings: VaultSettings;
  notepads: Notepad[];
  holdingNotes: NoteItem[];
  holdingLastDoc: QueryDocumentSnapshot | null;
  holdingHasMore: boolean;
}

/**
 * Reads vault settings, notepads, and Holding Area notes strictly from Firestore's
 * local persistent cache in parallel so returning launches render immediately without
 * waiting for network round-trips. Returns null on cold/incomplete cache.
 */
export async function readCachedVaultAndHolding(
  uid: string
): Promise<CachedVaultSnapshot | null> {
  const settingsPath = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  const padsPath = `users/${uid}/privateNotepads`;
  const notesPath = `users/${uid}/privateNotes`;

  try {
    const sRef = doc(db, settingsPath);
    const padsQuery = query(
      collection(db, padsPath),
      where('ownerUid', '==', uid),
      orderBy('sortOrder', 'asc'),
      orderBy(documentId(), 'asc'),
      limit(100)
    );
    const holdingNotesQuery = query(
      collection(db, notesPath),
      where('ownerUid', '==', uid),
      where('notepadId', '==', HOLDING_AREA_ID),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(PAGE_SIZE + 1)
    );

    const [sSnap, padsSnap, notesSnap] = await Promise.all([
      getDocFromCache(sRef),
      getDocsFromCache(padsQuery),
      getDocsFromCache(holdingNotesQuery),
    ]);

    if (!sSnap.exists() || padsSnap.docs.length === 0) {
      return null;
    }

    const settings = mapSettings(sSnap.data() as Record<string, unknown>, uid);
    const notepads = padsSnap.docs.map((d) => mapNotepad(d).notepad);
    const hasHolding = notepads.some((p) => p.id === HOLDING_AREA_ID || p.isSystemHolding);
    if (!hasHolding) {
      return null;
    }

    const hasMore = notesSnap.docs.length > PAGE_SIZE;
    const docs = hasMore ? notesSnap.docs.slice(0, PAGE_SIZE) : notesSnap.docs;
    const holdingNotes = docs.map((d) => mapNote(d)).reverse();

    return {
      settings,
      notepads,
      holdingNotes,
      holdingLastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
      holdingHasMore: hasMore,
    };
  } catch {
    return null;
  }
}

export async function ensureVaultBootstrap(uid: string): Promise<{
  settings: VaultSettings;
  notepads: Notepad[];
}> {
  const settingsPath = `users/${uid}/vaultSettings/${VAULT_SETTINGS_DOC_ID}`;
  const holdingPath = `users/${uid}/privateNotepads/${HOLDING_AREA_ID}`;
  const padsColPath = `users/${uid}/privateNotepads`;

  const sRef = doc(db, settingsPath);
  let sExists = false;
  let sData: Record<string, unknown> | null = null;
  let notepads: Notepad[] = [];

  try {
    const [sSnap, loadedPads] = await Promise.all([getDoc(sRef), listNotepads(uid)]);
    sExists = sSnap.exists();
    if (sExists) {
      sData = sSnap.data() as Record<string, unknown>;
    }
    notepads = loadedPads;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  let settings: VaultSettings;
  const ensureSettingsPromise: Promise<void> = (async () => {
    if (sExists && sData) {
      settings = mapSettings(sData, uid);
      return;
    }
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
  })();

  const hasHolding = notepads.some((p) => p.id === HOLDING_AREA_ID || p.isSystemHolding);
  const ensureHoldingPromise: Promise<void> = (async () => {
    if (hasHolding) return;
    const hRef = doc(db, holdingPath);
    try {
      const hSnap = await getDoc(hRef);
      if (!hSnap.exists()) {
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
      }
      notepads = await listNotepads(uid);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, holdingPath);
    }
  })();

  await Promise.all([ensureSettingsPromise, ensureHoldingPromise]);

  if (notepads.length === 0) {
    handleFirestoreError(new Error('Holding Area bootstrap failed'), OperationType.LIST, padsColPath);
  }
  return { settings: settings!, notepads };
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

export async function updateNotepadSections(
  uid: string,
  padId: string,
  sections: NotepadSection[]
): Promise<NotepadSection[]> {
  const path = `users/${uid}/privateNotepads/${padId}`;
  const cleanSections = sanitizeSections(sections).map((s, idx) => ({
    id: s.id,
    name: s.name,
    sortOrder: idx,
    ...(s.color ? { color: s.color } : {}),
  }));
  try {
    await updateDoc(doc(db, path), {
      sections: cleanSections,
      updatedAt: serverTimestamp(),
    });
    return cleanSections;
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

export async function countNotesForNotepad(uid: string, notepadId: string): Promise<number> {
  const path = `users/${uid}/privateNotes`;
  const q = query(
    collection(db, path),
    where('ownerUid', '==', uid),
    where('notepadId', '==', notepadId)
  );
  const snap = await getCountFromServer(q);
  return snap.data().count;
}

export async function fetchNoteCountsForNotepads(
  uid: string,
  notepadIds: string[],
  concurrency = 6
): Promise<Record<string, number>> {
  const uniqueIds = Array.from(new Set(notepadIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const counts: Record<string, number> = {};
  for (let i = 0; i < uniqueIds.length; i += concurrency) {
    const chunk = uniqueIds.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      chunk.map(async (notepadId) => ({
        notepadId,
        count: await countNotesForNotepad(uid, notepadId),
      }))
    );
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        counts[item.value.notepadId] = item.value.count;
      }
    }
  }
  return counts;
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
  sectionId?: string;
  text: string;
  links: string[];
  deadLinks?: string[];
  attachments: NoteAttachment[];
  isPinned?: boolean;
  isImportant?: boolean;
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
  const cleanAttachments = sanitizeAttachments(input.attachments);
  const cleanSectionId =
    input.sectionId && SAFE_ID_RE.test(input.sectionId) ? input.sectionId : undefined;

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
  if (cleanSectionId) {
    payload.sectionId = cleanSectionId;
  }
  if (cleanDeadLinks.length > 0) {
    payload.deadLinks = cleanDeadLinks;
  }
  if (input.isPinned) {
    payload.isPinned = true;
  }
  if (input.isImportant) {
    payload.isImportant = true;
  }

  try {
    await setDoc(doc(db, path), payload);
    return {
      id,
      ownerUid: uid,
      notepadId: input.notepadId,
      ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
      text: cleanText,
      links: cleanLinks,
      deadLinks: cleanDeadLinks,
      attachments: cleanAttachments,
      isPinned: Boolean(input.isPinned),
      isImportant: Boolean(input.isImportant),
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
        const cleanAttachments = sanitizeAttachments(input.attachments);
        const cleanSectionId =
          input.sectionId && SAFE_ID_RE.test(input.sectionId) ? input.sectionId : undefined;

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
        if (cleanSectionId) {
          payload.sectionId = cleanSectionId;
        }
        if (cleanDeadLinks.length > 0) {
          payload.deadLinks = cleanDeadLinks;
        }
        batch.set(doc(db, `${colPath}/${id}`), payload);
        created.push({
          id,
          ownerUid: uid,
          notepadId: input.notepadId,
          ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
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
        const cleanAttachments = sanitizeAttachments(input.attachments);
        const cleanSectionId =
          input.sectionId && SAFE_ID_RE.test(input.sectionId) ? input.sectionId : undefined;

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
        if (cleanSectionId) {
          payload.sectionId = cleanSectionId;
        }
        if (cleanDeadLinks.length > 0) {
          payload.deadLinks = cleanDeadLinks;
        }
        batch.set(doc(db, `${colPath}/${id}`), payload);
        created.push({
          id,
          ownerUid: uid,
          notepadId: input.notepadId,
          ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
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
  targetNotepadId: string,
  targetSectionId?: string | null
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  const payload: Record<string, unknown> = {
    notepadId: targetNotepadId,
    updatedAt: serverTimestamp(),
  };
  if (targetSectionId === null) {
    payload.sectionId = deleteField();
  } else if (typeof targetSectionId === 'string' && SAFE_ID_RE.test(targetSectionId)) {
    payload.sectionId = targetSectionId;
  }
  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function moveNotesBatch(
  uid: string,
  noteIds: string[],
  targetNotepadId: string,
  targetSectionId?: string | null
): Promise<void> {
  if (noteIds.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  const hasValidSection = typeof targetSectionId === 'string' && SAFE_ID_RE.test(targetSectionId);
  try {
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const noteId of noteIds.slice(i, i + 400)) {
        const payload: Record<string, unknown> = {
          notepadId: targetNotepadId,
          updatedAt: serverTimestamp(),
        };
        if (targetSectionId === null) {
          payload.sectionId = deleteField();
        } else if (hasValidSection) {
          payload.sectionId = targetSectionId;
        }
        batch.update(doc(db, `${colPath}/${noteId}`), payload);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, colPath);
  }
}

export async function updateNotesSectionBatch(
  uid: string,
  noteIds: string[],
  targetSectionId: string | null
): Promise<void> {
  if (noteIds.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  const hasValidSection = typeof targetSectionId === 'string' && SAFE_ID_RE.test(targetSectionId);
  try {
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const noteId of noteIds.slice(i, i + 400)) {
        batch.update(doc(db, `${colPath}/${noteId}`), {
          sectionId: hasValidSection ? targetSectionId : deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, colPath);
  }
}

export async function updateNotePinned(
  uid: string,
  noteId: string,
  isPinned: boolean
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNotesPinnedBatch(
  uid: string,
  noteIds: string[],
  isPinned: boolean
): Promise<void> {
  if (noteIds.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  try {
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const noteId of noteIds.slice(i, i + 400)) {
        batch.update(doc(db, `${colPath}/${noteId}`), {
          isPinned,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, colPath);
  }
}

export async function updateNoteImportant(
  uid: string,
  noteId: string,
  isImportant: boolean
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      isImportant,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNotesImportantBatch(
  uid: string,
  noteIds: string[],
  isImportant: boolean
): Promise<void> {
  if (noteIds.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  try {
    for (let i = 0; i < noteIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const noteId of noteIds.slice(i, i + 400)) {
        batch.update(doc(db, `${colPath}/${noteId}`), {
          isImportant,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, colPath);
  }
}

export async function updateNotesDeadLinksBatch(
  uid: string,
  updates: { noteId: string; deadLinks: string[] }[]
): Promise<void> {
  if (updates.length === 0) return;
  const colPath = `users/${uid}/privateNotes`;
  try {
    for (let i = 0; i < updates.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + 400)) {
        batch.update(doc(db, `${colPath}/${item.noteId}`), {
          deadLinks: item.deadLinks.slice(0, MAX_LINKS_PER_NOTE),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, colPath);
  }
}

export async function getNoteById(uid: string, noteId: string): Promise<NoteItem | null> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    const snap = await getDoc(doc(db, path));
    return snap.exists() ? mapNote(snap) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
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
      attachments: sanitizeAttachments(attachments),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateNoteRevisions(
  uid: string,
  noteId: string,
  revisions: NoteRevision[]
): Promise<void> {
  const path = `users/${uid}/privateNotes/${noteId}`;
  try {
    await updateDoc(doc(db, path), {
      revisions: revisions.slice(-MAX_REVISIONS_PER_NOTE).map((entry) => ({
        text: entry.text.slice(0, MAX_NOTE_TEXT_LEN),
        savedAt: entry.savedAt,
        kind: entry.kind === 'restore' ? 'restore' : 'edit',
      })),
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

function mapDesignDraft(
  snap: QueryDocumentSnapshot | { id: string; data: () => Record<string, unknown> }
): DesignDraftMeta {
  const data = snap.data();
  const createdAt = tsToMs(data.createdAt);
  const updatedAt = tsToMs(data.updatedAt);
  const status: DesignStatus = data.status === 'published' ? 'published' : 'draft';
  const artboardWidth: 1920 | 1280 = data.artboardWidth === 1280 ? 1280 : 1920;
  const artboardHeight: 1280 | 1600 = data.artboardHeight === 1600 ? 1600 : 1280;
  const rawNames = Array.isArray(data.layerNames) ? data.layerNames : [];
  return {
    id: snap.id,
    ownerUid: String(data.ownerUid || ''),
    title: String(data.title || 'Untitled Design'),
    status,
    artboardWidth,
    artboardHeight,
    layerCount:
      typeof data.layerCount === 'number' && Number.isFinite(data.layerCount)
        ? Math.max(1, Math.min(30, Math.round(data.layerCount)))
        : 1,
    layerNames: rawNames
      .filter((n): n is string => typeof n === 'string')
      .map((n) => n.slice(0, 40))
      .slice(0, MAX_DESIGN_LAYERS_META),
    buildNotes: typeof data.buildNotes === 'string' ? data.buildNotes : '',
    driveSidecarFileId:
      typeof data.driveSidecarFileId === 'string' ? data.driveSidecarFileId : undefined,
    drivePreviewFileId:
      typeof data.drivePreviewFileId === 'string' ? data.drivePreviewFileId : undefined,
    publishedNotepadId:
      typeof data.publishedNotepadId === 'string' ? data.publishedNotepadId : undefined,
    publishedNotepadName:
      typeof data.publishedNotepadName === 'string' ? data.publishedNotepadName : undefined,
    publishedNoteId:
      typeof data.publishedNoteId === 'string' ? data.publishedNoteId : undefined,
    publishedAt: typeof data.publishedAt === 'number' ? data.publishedAt : undefined,
    createdAt,
    updatedAt,
  };
}

export async function listDesignDrafts(uid: string): Promise<DesignDraftMeta[]> {
  const path = `users/${uid}/designDrafts`;
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDesignDraft(d)).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDesignDraftMeta(
  uid: string,
  input: {
    id?: string;
    title: string;
    status?: DesignStatus;
    artboardWidth: 1920 | 1280;
    artboardHeight: 1280 | 1600;
    layerCount: number;
    layerNames: string[];
    buildNotes: string;
    driveSidecarFileId?: string;
    drivePreviewFileId?: string;
  }
): Promise<DesignDraftMeta> {
  const id = input.id || generateSafeId('dsg');
  const path = `users/${uid}/designDrafts/${id}`;
  const cleanTitle = input.title.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design';
  const cleanNotes = input.buildNotes.slice(0, MAX_DESIGN_NOTES_LEN);
  const cleanLayerCount = Math.max(1, Math.min(30, Math.round(input.layerCount)));
  const cleanLayerNames = input.layerNames
    .map((n) => n.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, MAX_DESIGN_LAYERS_META);
  const status: DesignStatus = input.status === 'published' ? 'published' : 'draft';

  const payload: Record<string, unknown> = {
    ownerUid: uid,
    title: cleanTitle,
    status,
    artboardWidth: input.artboardWidth,
    artboardHeight: input.artboardHeight,
    layerCount: cleanLayerCount,
    layerNames: cleanLayerNames,
    buildNotes: cleanNotes,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.driveSidecarFileId) {
    payload.driveSidecarFileId = input.driveSidecarFileId.slice(0, 128);
  }
  if (input.drivePreviewFileId) {
    payload.drivePreviewFileId = input.drivePreviewFileId.slice(0, 128);
  }

  try {
    await setDoc(doc(db, path), payload);
    const now = Date.now();
    return {
      id,
      ownerUid: uid,
      title: cleanTitle,
      status,
      artboardWidth: input.artboardWidth,
      artboardHeight: input.artboardHeight,
      layerCount: cleanLayerCount,
      layerNames: cleanLayerNames,
      buildNotes: cleanNotes,
      driveSidecarFileId: input.driveSidecarFileId,
      drivePreviewFileId: input.drivePreviewFileId,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameDesignDraftMeta(
  uid: string,
  designId: string,
  title: string
): Promise<void> {
  const path = `users/${uid}/designDrafts/${designId}`;
  const cleanTitle = title.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design';
  try {
    await updateDoc(doc(db, path), {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateDesignDraftMeta(
  uid: string,
  designId: string,
  updates: {
    title?: string;
    status?: DesignStatus;
    layerCount?: number;
    layerNames?: string[];
    buildNotes?: string;
    driveSidecarFileId?: string;
    drivePreviewFileId?: string;
    publishedNotepadId?: string;
    publishedNotepadName?: string;
    publishedNoteId?: string;
    publishedAt?: number;
  }
): Promise<void> {
  const path = `users/${uid}/designDrafts/${designId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design';
  }
  if (updates.status !== undefined) {
    payload.status = updates.status;
  }
  if (updates.layerCount !== undefined) {
    payload.layerCount = Math.max(1, Math.min(30, Math.round(updates.layerCount)));
  }
  if (updates.layerNames !== undefined) {
    payload.layerNames = updates.layerNames
      .map((n) => n.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, MAX_DESIGN_LAYERS_META);
  }
  if (updates.buildNotes !== undefined) {
    payload.buildNotes = updates.buildNotes.slice(0, MAX_DESIGN_NOTES_LEN);
  }
  if (updates.driveSidecarFileId !== undefined) {
    payload.driveSidecarFileId = updates.driveSidecarFileId.slice(0, 128);
  }
  if (updates.drivePreviewFileId !== undefined) {
    payload.drivePreviewFileId = updates.drivePreviewFileId.slice(0, 128);
  }
  if (updates.publishedNotepadId !== undefined) {
    payload.publishedNotepadId = updates.publishedNotepadId;
  }
  if (updates.publishedNotepadName !== undefined) {
    payload.publishedNotepadName = updates.publishedNotepadName.slice(0, MAX_NOTEPAD_NAME_LEN);
  }
  if (updates.publishedNoteId !== undefined) {
    payload.publishedNoteId = updates.publishedNoteId;
  }
  if (updates.publishedAt !== undefined) {
    payload.publishedAt = updates.publishedAt;
  }

  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDesignDraftMeta(uid: string, designId: string): Promise<void> {
  const path = `users/${uid}/designDrafts/${designId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
