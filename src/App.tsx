import { Capacitor } from '@capacitor/core';
import type { User } from 'firebase/auth';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  BookOpen,
  Calendar,
  EyeOff,
  FolderKanban,
  Images,
  Inbox,
  ListChecks,
  Lock,
  Plus,
  Search,
  Settings,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MediaViewerModal } from './components/MediaViewerModal';
import { MoveSheet } from './components/MoveSheet';
import { NotepadEditorModal } from './components/NotepadEditorModal';
import { NotepadStream } from './components/NotepadStream';
import { OverallSearchView } from './components/OverallSearchView';
import { PinModal } from './components/PinModal';
import { SettingsModal } from './components/SettingsModal';
import { SignedOutScreen } from './components/SignedOutScreen';
import { UnlockedGallery } from './components/UnlockedGallery';
import { useBackNavigation } from './hooks/useBackNavigation';
import { useLongPress } from './hooks/useLongPress';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  extractLinks,
  generateSafeId,
  HOLDING_AREA_ID,
  inferAttachmentKind,
  MAX_ATTACHMENTS_PER_NOTE,
} from './lib/constants';
import { derivePinHash, verifyPin } from './lib/crypto';
import {
  clearDrivePreviewCache,
  deleteDriveFile,
  DriveNotConnectedError,
  DriveUnauthorizedError,
  findOrCreateVaultFolder,
  uploadBlobToDrive,
} from './lib/drive';
import {
  clearInMemoryDriveToken,
  connectGoogleDriveAccess,
  signInWithGoogleIdentity,
  signOutNotey,
  subscribeAuthState,
  subscribeDriveConnection,
} from './lib/firebase';
import {
  createNote,
  createNotepad,
  deleteNoteDoc,
  deleteNotepadAndNotes,
  ensureVaultBootstrap,
  fetchAllNotesInNotepad,
  fetchUnlockedNotesForSearchAndGallery,
  listNotepads,
  listNotesForNotepad,
  moveNoteToNotepad,
  updateNoteAttachments,
  updateNotepad,
  updateNoteText,
  updateVaultDriveFolderId,
  updateVaultPin,
  updateVaultPreferences,
} from './lib/firestore';
import { measureMediaDimensions } from './lib/mediaUtils';
import {
  consumeStagedPwaShares,
  enqueueMediaBlob,
  listQueuedMediaForUser,
  removeQueuedMedia,
  removeQueuedMediaForNote,
  updateQueuedMediaStatus,
} from './lib/offlineQueue';
import type {
  ActiveTab,
  AutoLockMinutes,
  NoteAttachment,
  Notepad,
  NoteItem,
  NoteSource,
  PrivacyMode,
  ThemePreference,
  VaultSettings,
} from './types/notey';

type PendingDeleteTarget =
  | { type: 'note'; note: NoteItem }
  | { type: 'attachment'; note: NoteItem; attachment: NoteAttachment }
  | { type: 'notepad'; notepad: Notepad }
  | null;

type PendingPinIntent =
  | { kind: 'reveal_private' }
  | { kind: 'unlock_notepad'; padId: string }
  | { kind: 'setup_pin'; thenSaveNotepad?: boolean };

function DecoyRailIcon({ icon }: { icon?: string }) {
  if (icon === 'book') return <BookOpen className="w-4 h-4 text-white" />;
  if (icon === 'utensils') return <Utensils className="w-4 h-4 text-white" />;
  if (icon === 'calendar') return <Calendar className="w-4 h-4 text-white" />;
  return <ListChecks className="w-4 h-4 text-white" />;
}

function NoteyShell() {
  // All React hooks strictly at the top level before any early returns.
  const isOnline = useOnlineStatus();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [settings, setSettings] = useState<VaultSettings | null>(null);
  const [notepads, setNotepads] = useState<Notepad[]>([]);
  const [bootstrapping, setBootstrapping] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('holding');
  const [activeNotepadId, setActiveNotepadId] = useState<string>(HOLDING_AREA_ID);
  const [mobileShowStream, setMobileShowStream] = useState(false);

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesCursor, setNotesCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [notesHasMore, setNotesHasMore] = useState(false);
  const [loadingMoreNotes, setLoadingMoreNotes] = useState(false);

  const [unlockedNotesCache, setUnlockedNotesCache] = useState<NoteItem[]>([]);
  const [unlockedCacheLoading, setUnlockedCacheLoading] = useState(false);

  const [inPadSearchOpen, setInPadSearchOpen] = useState(false);
  const [inPadSearchQuery, setInPadSearchQuery] = useState('');
  const [overallSearchQuery, setOverallSearchQuery] = useState('');

  const [driveConnected, setDriveConnected] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});

  // Privacy session state (in-memory only)
  const [isPrivateRevealed, setIsPrivateRevealed] = useState(false);
  const [unlockedNotepadIds, setUnlockedNotepadIds] = useState<Set<string>>(() => new Set());
  const idleTimerRef = useRef<number | null>(null);

  // Modals & sheets
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'unlock' | 'setup'>('unlock');
  const [pinModalBusy, setPinModalBusy] = useState(false);
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [pendingPinIntent, setPendingPinIntent] = useState<PendingPinIntent>({
    kind: 'reveal_private',
  });

  const [notepadEditorOpen, setNotepadEditorOpen] = useState(false);
  const [editingNotepad, setEditingNotepad] = useState<Notepad | null>(null);
  const [savingNotepad, setSavingNotepad] = useState(false);

  const [moveTargetNote, setMoveTargetNote] = useState<NoteItem | null>(null);
  const [movingNote, setMovingNote] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<{
    note: NoteItem;
    attachment: NoteAttachment;
  } | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<PendingDeleteTarget>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const hasPinConfigured = Boolean(settings?.pinHash && settings?.pinSalt);

  const notepadsById = useMemo(() => {
    const map: Record<string, Notepad> = {};
    for (const p of notepads) map[p.id] = p;
    return map;
  }, [notepads]);

  const unlockedStandardPadIds = useMemo(
    () =>
      notepads
        .filter((p) => p.isSystemHolding || p.privacyMode === 'standard')
        .map((p) => p.id),
    [notepads]
  );

  const visibleNotepads = useMemo(
    () =>
      notepads.filter((p) => {
        if (p.privacyMode === 'hidden' && !isPrivateRevealed) return false;
        return true;
      }),
    [notepads, isPrivateRevealed]
  );

  const activeNotepad = useMemo(() => {
    return (
      notepadsById[activeNotepadId] ||
      notepads.find((p) => p.isSystemHolding) ||
      null
    );
  }, [notepadsById, activeNotepadId, notepads]);

  const isNotepadUnlocked = useCallback(
    (pad: Notepad | null): boolean => {
      if (!pad) return false;
      if (pad.isSystemHolding || pad.privacyMode === 'standard') return true;
      if (isPrivateRevealed) return true;
      return unlockedNotepadIds.has(pad.id);
    },
    [isPrivateRevealed, unlockedNotepadIds]
  );

  const lockNow = useCallback(() => {
    setIsPrivateRevealed(false);
    setUnlockedNotepadIds(new Set());
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    setActiveNotepadId((curr) => {
      const pad = notepadsById[curr];
      if (pad && pad.privacyMode === 'hidden') {
        return HOLDING_AREA_ID;
      }
      return curr;
    });
    showToast('Private notepads locked');
  }, [notepadsById, showToast]);

  const resetIdleLockTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const anyUnlocked = isPrivateRevealed || unlockedNotepadIds.size > 0;
    if (!anyUnlocked) return;
    const minutes = settings?.autoLockMinutes ?? 5;
    idleTimerRef.current = window.setTimeout(() => {
      lockNow();
    }, minutes * 60 * 1000);
  }, [isPrivateRevealed, unlockedNotepadIds.size, settings?.autoLockMinutes, lockNow]);

  const openRevealPinPrompt = useCallback(() => {
    if (!hasPinConfigured) {
      setPendingPinIntent({ kind: 'setup_pin' });
      setPinModalMode('setup');
      setPinModalError(null);
      setPinModalOpen(true);
      return;
    }
    setPendingPinIntent({ kind: 'reveal_private' });
    setPinModalMode('unlock');
    setPinModalError(null);
    setPinModalOpen(true);
  }, [hasPinConfigured]);

  const titleLongPress = useLongPress({
    delayMs: 600,
    onLongPress: openRevealPinPrompt,
  });

  // Theme sync (light / dark / system)
  useEffect(() => {
    const pref: ThemePreference = settings?.themePreference || 'system';
    const root = document.documentElement;
    const apply = () => {
      const dark =
        pref === 'dark' ||
        (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', dark);
    };
    apply();
    if (pref === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings?.themePreference]);

  // Auth & in-memory Drive token listeners
  useEffect(() => {
    const unsubAuth = subscribeAuthState((u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setSettings(null);
        setNotepads([]);
        setNotes([]);
        setUnlockedNotesCache([]);
        setIsPrivateRevealed(false);
        setUnlockedNotepadIds(new Set());
        clearDrivePreviewCache();
      }
    });
    const unsubDrive = subscribeDriveConnection(setDriveConnected);
    return () => {
      unsubAuth();
      unsubDrive();
    };
  }, []);

  // Auto-lock timer & tab-hide lock
  useEffect(() => {
    resetIdleLockTimer();
    const bump = () => resetIdleLockTimer();
    window.addEventListener('pointerdown', bump, { passive: true });
    window.addEventListener('keydown', bump, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleLockTimer]);

  useEffect(() => {
    const onVisibility = () => {
      if (
        document.hidden &&
        (settings?.lockOnHide ?? true) &&
        (isPrivateRevealed || unlockedNotepadIds.size > 0)
      ) {
        lockNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [settings?.lockOnHide, isPrivateRevealed, unlockedNotepadIds.size, lockNow]);

  // Android back-button modal handling
  useBackNavigation(() => {
    if (confirmDelete) {
      setConfirmDelete(null);
      return true;
    }
    if (viewerTarget) {
      setViewerTarget(null);
      return true;
    }
    if (pinModalOpen) {
      setPinModalOpen(false);
      return true;
    }
    if (moveTargetNote) {
      setMoveTargetNote(null);
      return true;
    }
    if (notepadEditorOpen) {
      setNotepadEditorOpen(false);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (inPadSearchOpen) {
      setInPadSearchOpen(false);
      setInPadSearchQuery('');
      return true;
    }
    if (mobileShowStream && activeTab === 'notepads') {
      setMobileShowStream(false);
      return true;
    }
    if (activeTab !== 'holding') {
      setActiveTab('holding');
      setActiveNotepadId(HOLDING_AREA_ID);
      return true;
    }
    return false;
  });

  const refreshQueuedCount = useCallback(async (uid: string) => {
    try {
      const items = await listQueuedMediaForUser(uid);
      setQueuedCount(items.length);
    } catch {
      // IndexedDB unavailable in restricted environments
    }
  }, []);

  // Bootstrap user vault on sign-in
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setBootstrapping(true);
    ensureVaultBootstrap(user.uid)
      .then(async ({ settings: s, notepads: pads }) => {
        if (cancelled) return;
        setSettings(s);
        setNotepads(pads);
        setActiveNotepadId((curr) =>
          pads.some((p) => p.id === curr) ? curr : HOLDING_AREA_ID
        );
        await refreshQueuedCount(user.uid);
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(err instanceof Error ? err.message : 'Could not load vault.');
        }
      })
      .finally(() => {
        if (!cancelled) setBootstrapping(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, refreshQueuedCount, showToast]);

  // Load notes for active notepad when open and unlocked
  const loadActiveNotes = useCallback(
    async (uid: string, pad: Notepad | null) => {
      if (!pad || !isNotepadUnlocked(pad)) {
        setNotes([]);
        setNotesCursor(null);
        setNotesHasMore(false);
        return;
      }
      setNotesLoading(true);
      try {
        const res = await listNotesForNotepad(uid, pad.id, null);
        setNotes(res.notes);
        setNotesCursor(res.lastDoc);
        setNotesHasMore(res.hasMore);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load notes.');
      } finally {
        setNotesLoading(false);
      }
    },
    [isNotepadUnlocked, showToast]
  );

  useEffect(() => {
    if (!user || !activeNotepad) return;
    void loadActiveNotes(user.uid, activeNotepad);
  }, [user, activeNotepad?.id, isPrivateRevealed, unlockedNotepadIds.size]);

  const loadUnlockedCache = useCallback(async () => {
    if (!user || unlockedStandardPadIds.length === 0) return;
    setUnlockedCacheLoading(true);
    try {
      const items = await fetchUnlockedNotesForSearchAndGallery(user.uid, unlockedStandardPadIds);
      setUnlockedNotesCache(items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load unlocked items.');
    } finally {
      setUnlockedCacheLoading(false);
    }
  }, [user, unlockedStandardPadIds, showToast]);

  useEffect(() => {
    if (user && (activeTab === 'gallery' || activeTab === 'search')) {
      void loadUnlockedCache();
    }
  }, [user, activeTab, loadUnlockedCache]);

  const flushMediaQueue = useCallback(async () => {
    if (!user || !settings || !driveConnected || !isOnline || flushingQueue) return;
    setFlushingQueue(true);
    try {
      const queued = await listQueuedMediaForUser(user.uid);
      if (queued.length === 0) return;

      let folderId = settings.driveFolderId;
      folderId = await findOrCreateVaultFolder(folderId);
      if (folderId !== settings.driveFolderId) {
        await updateVaultDriveFolderId(user.uid, folderId);
        setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
      }

      let syncedCount = 0;
      for (const item of queued) {
        await updateQueuedMediaStatus(item.id, 'uploading');
        try {
          const uploaded = await uploadBlobToDrive(
            item.blob,
            item.name,
            item.mimeType,
            folderId,
            (pct) => {
              setUploadProgress((prev) => ({ ...prev, [item.id]: pct }));
            }
          );

          // Update note attachment metadata in Firestore cleanly
          const noteSnap = notes.find((n) => n.id === item.noteId);
          if (noteSnap) {
            const nextAtts = noteSnap.attachments.map((att) =>
              att.id === item.attachmentId
                ? {
                    ...att,
                    driveFileId: uploaded.id,
                    localQueueId: undefined,
                    syncStatus: 'synced' as const,
                    sizeBytes: uploaded.sizeBytes,
                  }
                : att
            );
            await updateNoteAttachments(user.uid, item.noteId, nextAtts);
            setNotes((prev) =>
              prev.map((n) => (n.id === item.noteId ? { ...n, attachments: nextAtts } : n))
            );
          }

          await removeQueuedMedia(item.id);
          syncedCount += 1;
        } catch (err) {
          if (err instanceof DriveUnauthorizedError || err instanceof DriveNotConnectedError) {
            await updateQueuedMediaStatus(item.id, 'queued');
            showToast(err.message);
            break;
          }
          await updateQueuedMediaStatus(
            item.id,
            'error',
            err instanceof Error ? err.message : 'Upload failed'
          );
        }
      }
      await refreshQueuedCount(user.uid);
      if (syncedCount > 0) {
        showToast(`Synced ${syncedCount} queued file${syncedCount === 1 ? '' : 's'} to Drive`);
      }
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : 'Queue upload failed.');
      }
    } finally {
      setFlushingQueue(false);
    }
  }, [user, settings, driveConnected, isOnline, flushingQueue, notes, refreshQueuedCount, showToast]);

  // Automatically drain IndexedDB queue when Drive connects and app is online
  useEffect(() => {
    if (driveConnected && isOnline && queuedCount > 0 && !flushingQueue) {
      void flushMediaQueue();
    }
  }, [driveConnected, isOnline, queuedCount]);

  const sendNoteToPad = useCallback(
    async (
      targetNotepadId: string,
      text: string,
      files: File[],
      source: NoteSource = 'composer'
    ) => {
      if (!user || !settings) return;
      const noteId = generateSafeId('nt');
      const links = extractLinks(text);
      const attachments: NoteAttachment[] = [];

      const limitedFiles = files.slice(0, MAX_ATTACHMENTS_PER_NOTE);
      let folderId = settings.driveFolderId;

      if (limitedFiles.length > 0 && driveConnected && isOnline) {
        try {
          folderId = await findOrCreateVaultFolder(folderId);
          if (folderId !== settings.driveFolderId) {
            await updateVaultDriveFolderId(user.uid, folderId);
            setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          }
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) {
            showToast(err.message);
          }
          folderId = undefined;
        }
      }

      for (const file of limitedFiles) {
        const attId = generateSafeId('att');
        const kind = inferAttachmentKind(file.type || '', file.name);
        const dims = await measureMediaDimensions(file, kind);

        if (driveConnected && isOnline && folderId) {
          const tempQueueId = generateSafeId('q');
          try {
            const uploaded = await uploadBlobToDrive(
              file,
              file.name,
              file.type || 'application/octet-stream',
              folderId,
              (pct) => {
                setUploadProgress((prev) => ({ ...prev, [tempQueueId]: pct }));
              }
            );
            attachments.push({
              id: attId,
              name: uploaded.name,
              mimeType: uploaded.mimeType,
              sizeBytes: uploaded.sizeBytes,
              kind,
              driveFileId: uploaded.id,
              width: dims.width,
              height: dims.height,
              syncStatus: 'synced',
            });
            continue;
          } catch (err) {
            if (err instanceof DriveUnauthorizedError) {
              clearInMemoryDriveToken();
              showToast('Drive session expired — file staged locally.');
            }
          }
        }

        // Fallback: stage full-resolution blob in IndexedDB offline queue.
        const queueId = generateSafeId('q');
        await enqueueMediaBlob({
          id: queueId,
          ownerUid: user.uid,
          noteId,
          attachmentId: attId,
          notepadId: targetNotepadId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          kind,
          width: dims.width,
          height: dims.height,
          blob: file,
          status: 'queued',
          attempts: 0,
          createdAt: Date.now(),
        });
        attachments.push({
          id: attId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          kind,
          localQueueId: queueId,
          width: dims.width,
          height: dims.height,
          syncStatus: 'queued',
        });
      }

      const created = await createNote(user.uid, {
        id: noteId,
        notepadId: targetNotepadId,
        text,
        links,
        attachments,
        source,
      });

      if (activeNotepadId === targetNotepadId) {
        setNotes((prev) => [...prev, created]);
      }
      await refreshQueuedCount(user.uid);
      if (attachments.some((a) => a.syncStatus === 'queued')) {
        showToast(
          driveConnected
            ? 'Saved offline — queued for Drive upload'
            : 'Saved locally — connect Drive to sync media'
        );
      }
    },
    [user, settings, driveConnected, isOnline, activeNotepadId, refreshQueuedCount, showToast]
  );

  // Consume incoming PWA share_target payloads into Holding Area
  useEffect(() => {
    if (!user || !settings) return;
    let cancelled = false;

    async function ingestShares() {
      try {
        const shares = await consumeStagedPwaShares();
        if (cancelled || shares.length === 0) return;
        for (const s of shares) {
          const textParts = [s.title, s.text, s.url].filter(Boolean).join('\n');
          await sendNoteToPad(HOLDING_AREA_ID, textParts, s.files, 'pwa_share');
        }
        showToast(`Added ${shares.length} shared item${shares.length === 1 ? '' : 's'} to Holding Area`);
      } catch {
        // Ignore if IndexedDB share store empty/unavailable
      }
    }

    void ingestShares();

    // Native share intent bridge listener (if Android MainActivity dispatches custom event)
    const onNativeShare = (evt: Event) => {
      const detail = (evt as CustomEvent<{ text?: string; url?: string; files?: File[] }>).detail;
      if (!detail) return;
      const text = [detail.text, detail.url].filter(Boolean).join('\n');
      void sendNoteToPad(HOLDING_AREA_ID, text, detail.files || [], 'share_intent').then(() => {
        showToast('Saved incoming share to Holding Area');
      });
    };
    window.addEventListener('notey:share-intent', onNativeShare);

    // Handle URL query share parameters (Web Share Target GET fallback)
    const params = new URLSearchParams(window.location.search);
    const sharedText = [params.get('title'), params.get('text'), params.get('url')]
      .filter(Boolean)
      .join('\n')
      .trim();
    if (sharedText && params.get('shared') === '1') {
      void sendNoteToPad(HOLDING_AREA_ID, sharedText, [], 'pwa_share').then(() => {
        showToast('Saved shared link to Holding Area');
        window.history.replaceState({}, '', window.location.pathname);
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('notey:share-intent', onNativeShare);
    };
  }, [user, settings, sendNoteToPad, showToast]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthNotice(null);
    try {
      await signInWithGoogleIdentity();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setAuthNotice(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleConnectDrive = async () => {
    setDriveBusy(true);
    try {
      await connectGoogleDriveAccess();
      showToast('Google Drive connected');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not connect Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handlePinSubmit = async (pin: string) => {
    if (!user || !settings) return;
    setPinModalBusy(true);
    setPinModalError(null);
    try {
      if (pinModalMode === 'setup') {
        const derived = await derivePinHash(pin);
        await updateVaultPin(user.uid, {
          pinHash: derived.hash,
          pinSalt: derived.salt,
          pinIterations: derived.iterations,
        });
        setSettings({
          ...settings,
          pinHash: derived.hash,
          pinSalt: derived.salt,
          pinIterations: derived.iterations,
        });
        setPinModalOpen(false);
        showToast('Vault PIN saved');
        return;
      }

      if (!settings.pinHash || !settings.pinSalt) {
        setPinModalError('No PIN configured yet.');
        return;
      }
      const ok = await verifyPin(pin, settings.pinHash, settings.pinSalt, settings.pinIterations);
      if (!ok) {
        setPinModalError('Incorrect PIN.');
        return;
      }

      setPinModalOpen(false);
      if (pendingPinIntent.kind === 'unlock_notepad') {
        setUnlockedNotepadIds((prev) => {
          const next = new Set(prev);
          next.add(pendingPinIntent.padId);
          return next;
        });
      } else {
        setIsPrivateRevealed(true);
        showToast('Private notepads unlocked');
      }
      resetIdleLockTimer();
    } catch (err) {
      setPinModalError(err instanceof Error ? err.message : 'PIN check failed.');
    } finally {
      setPinModalBusy(false);
    }
  };

  const handleSaveNotepad = async (data: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
    decoyName?: string;
    decoyIcon?: string;
    decoyBody?: string;
  }) => {
    if (!user) return;
    setSavingNotepad(true);
    try {
      if (editingNotepad) {
        await updateNotepad(user.uid, editingNotepad.id, {
          ...data,
          sortOrder: editingNotepad.sortOrder,
        });
      } else {
        const maxOrder = notepads.reduce((m, p) => Math.max(m, p.sortOrder), 0);
        const created = await createNotepad(user.uid, {
          ...data,
          sortOrder: maxOrder + 1,
        });
        setActiveNotepadId(created.id);
        setActiveTab('notepads');
        setMobileShowStream(true);
      }
      const refreshed = await listNotepads(user.uid);
      setNotepads(refreshed);
      setNotepadEditorOpen(false);
      setEditingNotepad(null);
      showToast(editingNotepad ? 'Notepad updated' : 'Notepad created');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save notepad.');
    } finally {
      setSavingNotepad(false);
    }
  };

  const handleMoveNote = async (targetNotepadId: string) => {
    if (!user || !moveTargetNote) return;
    setMovingNote(true);
    try {
      await moveNoteToNotepad(user.uid, moveTargetNote.id, targetNotepadId);
      setNotes((prev) => prev.filter((n) => n.id !== moveTargetNote.id));
      setUnlockedNotesCache((prev) =>
        prev.map((n) =>
          n.id === moveTargetNote.id ? { ...n, notepadId: targetNotepadId } : n
        )
      );
      if (viewerTarget?.note.id === moveTargetNote.id) {
        setViewerTarget(null);
      }
      const targetPad = notepadsById[targetNotepadId];
      const displayLabel =
        targetPad?.privacyMode === 'disguised' && !isPrivateRevealed
          ? targetPad.decoyName || 'Grocery List'
          : targetPad?.name || 'notepad';
      setMoveTargetNote(null);
      showToast(`Moved to ${displayLabel}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not move note.');
    } finally {
      setMovingNote(false);
    }
  };

  const handleExecuteConfirmedDelete = async () => {
    if (!user || !confirmDelete) return;
    setDeletingBusy(true);
    try {
      if (confirmDelete.type === 'note') {
        const target = confirmDelete.note;
        for (const att of target.attachments) {
          if (att.driveFileId && driveConnected) {
            await deleteDriveFile(att.driveFileId);
          }
        }
        await removeQueuedMediaForNote(target.id);
        await deleteNoteDoc(user.uid, target.id);
        setNotes((prev) => prev.filter((n) => n.id !== target.id));
        setUnlockedNotesCache((prev) => prev.filter((n) => n.id !== target.id));
        if (viewerTarget?.note.id === target.id) setViewerTarget(null);
        await refreshQueuedCount(user.uid);
        showToast('Note deleted');
      } else if (confirmDelete.type === 'attachment') {
        const { note, attachment } = confirmDelete;
        if (attachment.driveFileId && driveConnected) {
          await deleteDriveFile(attachment.driveFileId);
        }
        if (attachment.localQueueId) {
          await removeQueuedMedia(attachment.localQueueId);
        }
        const nextAtts = note.attachments.filter((a) => a.id !== attachment.id);
        await updateNoteAttachments(user.uid, note.id, nextAtts);
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, attachments: nextAtts } : n))
        );
        setUnlockedNotesCache((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, attachments: nextAtts } : n))
        );
        setViewerTarget(null);
        await refreshQueuedCount(user.uid);
        showToast('File deleted');
      } else if (confirmDelete.type === 'notepad') {
        const pad = confirmDelete.notepad;
        const padNotes = await fetchAllNotesInNotepad(user.uid, pad.id);
        for (const n of padNotes) {
          for (const att of n.attachments) {
            if (att.driveFileId && driveConnected) {
              await deleteDriveFile(att.driveFileId);
            }
          }
          await removeQueuedMediaForNote(n.id);
        }
        await deleteNotepadAndNotes(
          user.uid,
          pad.id,
          padNotes.map((n) => n.id)
        );
        const refreshed = await listNotepads(user.uid);
        setNotepads(refreshed);
        setActiveNotepadId(HOLDING_AREA_ID);
        setActiveTab('holding');
        await refreshQueuedCount(user.uid);
        showToast(`Deleted "${pad.name}"`);
      }
      setConfirmDelete(null);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : 'Delete failed.');
      }
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleLoadMoreNotes = async () => {
    if (!user || !activeNotepad || !notesCursor || loadingMoreNotes) return;
    setLoadingMoreNotes(true);
    try {
      const res = await listNotesForNotepad(user.uid, activeNotepad.id, notesCursor);
      setNotes((prev) => [...res.notes, ...prev]);
      setNotesCursor(res.lastDoc);
      setNotesHasMore(res.hasMore);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load older notes.');
    } finally {
      setLoadingMoreNotes(false);
    }
  };

  const selectNotepad = (pad: Notepad) => {
    setActiveNotepadId(pad.id);
    setActiveTab(pad.isSystemHolding ? 'holding' : 'notepads');
    setInPadSearchOpen(false);
    setInPadSearchQuery('');
    setMobileShowStream(true);
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'holding') {
      setActiveNotepadId(HOLDING_AREA_ID);
      setMobileShowStream(true);
    } else if (tab === 'notepads') {
      setMobileShowStream(false);
    }
  };

  const confirmCopy = useMemo(() => {
    if (!confirmDelete) return null;
    if (confirmDelete.type === 'note') {
      const driveCount = confirmDelete.note.attachments.filter((a) => a.driveFileId).length;
      return {
        title: 'Delete this note?',
        description:
          driveCount > 0
            ? `This permanently deletes the note and removes ${driveCount} linked file${driveCount === 1 ? '' : 's'} from Google Drive.`
            : 'This permanently deletes the note from your vault.',
        label: 'Delete note',
      };
    }
    if (confirmDelete.type === 'attachment') {
      return {
        title: 'Delete attached file?',
        description: confirmDelete.attachment.driveFileId
          ? `Permanently delete "${confirmDelete.attachment.name}" from Google Drive and this note?`
          : `Remove staged file "${confirmDelete.attachment.name}" from local storage and this note?`,
        label: 'Delete file',
      };
    }
    return {
      title: `Delete "${confirmDelete.notepad.name}"?`,
      description:
        'All notes inside this notepad and any synced Google Drive attachments (when connected) will be permanently deleted.',
      label: 'Delete notepad',
    };
  }, [confirmDelete]);

  // Early returns AFTER all hooks.
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F3EB] dark:bg-[#101828] text-[#203151] dark:text-[#F4F0E8]">
        <div className="text-sm font-medium opacity-70">Loading Notey…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignedOutScreen
        onSignIn={() => void handleSignIn()}
        isSigningIn={signingIn}
        notice={authNotice}
      />
    );
  }

  if (bootstrapping || !settings || !activeNotepad) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F3EB] dark:bg-[#101828] text-[#203151] dark:text-[#F4F0E8]">
        <div className="text-sm font-medium opacity-70">Opening your vault…</div>
      </div>
    );
  }

  const showMobileList = activeTab === 'notepads' && !mobileShowStream;

  return (
    <div className="h-[100dvh] w-full flex flex-col lg:flex-row bg-[#F7F3EB] dark:bg-[#101828] text-[#203151] dark:text-[#F4F0E8] pt-safe pl-safe pr-safe overflow-hidden">
      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 xl:w-80 shrink-0 bg-[#FFFDF9] dark:bg-[#172236] border-r border-[#203151]/10 dark:border-white/10">
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#203151]/10 dark:border-white/10 shrink-0">
          <div
            {...titleLongPress.handlers}
            className="flex items-center gap-2.5 cursor-pointer long-press-target"
            title="Long-press to reveal private notepads"
          >
            <div className="w-8 h-8 rounded-lg bg-[#203151] flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="#FFFDF9" strokeWidth="2" />
                <path d="M8 8h8M8 12h6" stroke="#FFFDF9" strokeWidth="2" strokeLinecap="round" />
                <circle cx="15.5" cy="16.5" r="2.5" fill="#FFCB15" />
              </svg>
            </div>
            <span className="text-lg font-semibold tracking-tight">Notey</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setEditingNotepad(null);
                setNotepadEditorOpen(true);
              }}
              aria-label="New notepad"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <Plus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Vault settings"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Utility Nav */}
        <nav className="p-2.5 space-y-1 border-b border-[#203151]/8 dark:border-white/8">
          <button
            type="button"
            onClick={() => handleSelectTab('holding')}
            className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
              activeTab === 'holding'
                ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#101828]'
                : 'hover:bg-[#EFE9DC]/70 dark:hover:bg-white/8'
            }`}
          >
            <Inbox className="w-4 h-4 shrink-0" />
            <span className="truncate">Holding Area</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('gallery')}
            className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
              activeTab === 'gallery'
                ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#101828]'
                : 'hover:bg-[#EFE9DC]/70 dark:hover:bg-white/8'
            }`}
          >
            <Images className="w-4 h-4 shrink-0" />
            <span className="truncate">Unlocked Media</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('search')}
            className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
              activeTab === 'search'
                ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#101828]'
                : 'hover:bg-[#EFE9DC]/70 dark:hover:bg-white/8'
            }`}
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="truncate">Overall Search</span>
          </button>
        </nav>

        {/* Notepad List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          <div className="px-3 pt-1 pb-1.5 text-xs font-medium text-[#203151]/55 dark:text-[#F4F0E8]/55">
            Notepads
          </div>
          {visibleNotepads
            .filter((p) => !p.isSystemHolding)
            .map((pad) => {
              const isSelected =
                activeTab === 'notepads' && activeNotepadId === pad.id;
              const isDecoyShown = pad.privacyMode === 'disguised' && !isNotepadUnlocked(pad);
              const label = isDecoyShown ? pad.decoyName || 'Grocery List' : pad.name;
              return (
                <button
                  key={pad.id}
                  type="button"
                  onClick={() => selectNotepad(pad)}
                  className={`w-full min-h-[48px] px-3 rounded-xl flex items-center gap-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#EFE9DC] dark:bg-[#1E2C44] font-semibold'
                      : 'hover:bg-[#EFE9DC]/55 dark:hover:bg-white/5'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
                    style={{ backgroundColor: isDecoyShown ? '#4A5568' : pad.color }}
                  >
                    {isDecoyShown ? (
                      <DecoyRailIcon icon={pad.decoyIcon} />
                    ) : pad.privacyMode === 'hidden' ? (
                      <EyeOff className="w-4 h-4" />
                    ) : pad.privacyMode === 'locked' ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <span className="text-xs font-semibold">
                        {label.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="text-sm truncate flex-1">{label}</span>
                </button>
              );
            })}
        </div>

        {/* Footer actions */}
        <div className="p-3 border-t border-[#203151]/10 dark:border-white/10 space-y-2 shrink-0">
          {isPrivateRevealed && (
            <button
              type="button"
              onClick={lockNow}
              className="w-full min-h-[40px] rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock now
            </button>
          )}
          {!driveConnected && (
            <button
              type="button"
              disabled={driveBusy}
              onClick={() => void handleConnectDrive()}
              className="w-full min-h-[40px] rounded-xl bg-[#EFE9DC] dark:bg-[#1E2C44] text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              {driveBusy
                ? 'Connecting Drive…'
                : queuedCount > 0
                  ? `Connect Drive (${queuedCount} queued)`
                  : 'Connect Google Drive'}
            </button>
          )}
          {!isOnline && (
            <div className="text-xs text-center text-[#9E473E] dark:text-[#FFCB15]">
              Offline — changes cached locally
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        {!isOnline && (
          <div className="lg:hidden shrink-0 px-4 py-1.5 bg-[#FFCB15]/20 text-center text-xs font-medium">
            Offline — cached notes & local upload queue active
          </div>
        )}

        {activeTab === 'gallery' && (
          <UnlockedGallery
            notes={unlockedNotesCache}
            notepadsById={notepadsById}
            loading={unlockedCacheLoading}
            driveConnected={driveConnected}
            onRefresh={() => void loadUnlockedCache()}
            onConnectDrive={() => void handleConnectDrive()}
            onOpenAttachment={(note, attachment) => setViewerTarget({ note, attachment })}
          />
        )}

        {activeTab === 'search' && (
          <OverallSearchView
            query={overallSearchQuery}
            onQueryChange={setOverallSearchQuery}
            notes={unlockedNotesCache}
            notepadsById={notepadsById}
            loading={unlockedCacheLoading}
            onSelectResult={(note) => {
              const pad = notepadsById[note.notepadId];
              if (pad) selectNotepad(pad);
            }}
          />
        )}

        {showMobileList && (
          <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#101828]">
            <header className="shrink-0 h-14 px-4 flex items-center justify-between bg-[#FFFDF9]/90 dark:bg-[#172236]/90 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
              <div
                {...titleLongPress.handlers}
                className="text-lg font-semibold long-press-target"
              >
                Notepads
              </div>
              <div className="flex items-center gap-1">
                {isPrivateRevealed && (
                  <button
                    type="button"
                    onClick={lockNow}
                    className="min-h-[38px] px-3 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-xs font-semibold mr-1"
                  >
                    Lock now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingNotepad(null);
                    setNotepadEditorOpen(true);
                  }}
                  aria-label="New notepad"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                >
                  <Plus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Vault settings"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </header>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {visibleNotepads.map((pad) => {
                const isDecoyShown = pad.privacyMode === 'disguised' && !isNotepadUnlocked(pad);
                const label = isDecoyShown ? pad.decoyName || 'Grocery List' : pad.name;
                return (
                  <button
                    key={pad.id}
                    type="button"
                    onClick={() => selectNotepad(pad)}
                    className="w-full min-h-[60px] px-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 flex items-center gap-3.5 text-left"
                  >
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: isDecoyShown ? '#4A5568' : pad.color }}
                    >
                      {pad.isSystemHolding ? (
                        <Inbox className="w-5 h-5" />
                      ) : isDecoyShown ? (
                        <DecoyRailIcon icon={pad.decoyIcon} />
                      ) : pad.privacyMode === 'hidden' ? (
                        <EyeOff className="w-4 h-4" />
                      ) : pad.privacyMode === 'locked' ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <span className="font-semibold text-sm">
                          {label.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold truncate">{label}</div>
                      <div className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
                        {pad.isSystemHolding
                          ? 'Incoming shares inbox'
                          : isDecoyShown
                            ? 'List'
                            : pad.privacyMode === 'standard'
                              ? 'Standard'
                              : pad.privacyMode === 'locked'
                                ? 'Locked'
                                : pad.privacyMode === 'disguised'
                                  ? 'Disguised · Revealed'
                                  : 'Hidden · Revealed'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(activeTab === 'holding' || (activeTab === 'notepads' && !showMobileList)) && (
          <NotepadStream
            notepad={activeNotepad}
            notes={notes}
            loading={notesLoading}
            hasMore={notesHasMore}
            loadingMore={loadingMoreNotes}
            isUnlocked={isNotepadUnlocked(activeNotepad)}
            isPrivateRevealed={isPrivateRevealed}
            driveConnected={driveConnected}
            uploadProgress={uploadProgress}
            searchOpen={inPadSearchOpen}
            searchQuery={inPadSearchQuery}
            onToggleSearch={setInPadSearchOpen}
            onSearchQueryChange={setInPadSearchQuery}
            onBackMobile={activeTab === 'notepads' ? () => setMobileShowStream(false) : undefined}
            onLongPressHeader={openRevealPinPrompt}
            onRequestUnlock={() => {
              if (!hasPinConfigured) {
                setPendingPinIntent({ kind: 'setup_pin' });
                setPinModalMode('setup');
              } else {
                setPendingPinIntent({ kind: 'unlock_notepad', padId: activeNotepad.id });
                setPinModalMode('unlock');
              }
              setPinModalError(null);
              setPinModalOpen(true);
            }}
            onLockNow={lockNow}
            onOpenSettings={() => setSettingsOpen(true)}
            onEditNotepad={() => {
              setEditingNotepad(activeNotepad);
              setNotepadEditorOpen(true);
            }}
            onRequestDeleteNotepad={() =>
              setConfirmDelete({ type: 'notepad', notepad: activeNotepad })
            }
            onLoadMore={() => void handleLoadMoreNotes()}
            onSendNote={(text, files) => sendNoteToPad(activeNotepad.id, text, files, 'composer')}
            onSaveEditNote={async (noteId, text) => {
              const links = extractLinks(text);
              await updateNoteText(user.uid, noteId, text, links);
              setNotes((prev) =>
                prev.map((n) => (n.id === noteId ? { ...n, text, links } : n))
              );
            }}
            onRequestMoveNote={(note) => setMoveTargetNote(note)}
            onRequestDeleteNote={(note) => setConfirmDelete({ type: 'note', note })}
            onOpenAttachment={(note, attachment) => setViewerTarget({ note, attachment })}
            onRetryQueue={() => void flushMediaQueue()}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden shrink-0 grid grid-cols-4 h-16 pb-safe bg-[#FFFDF9]/95 dark:bg-[#172236]/95 backdrop-blur-md border-t border-[#203151]/10 dark:border-white/10"
      >
        {(
          [
            { id: 'holding', label: 'Holding', Icon: Inbox },
            { id: 'notepads', label: 'Notepads', Icon: FolderKanban },
            { id: 'gallery', label: 'Media', Icon: Images },
            { id: 'search', label: 'Search', Icon: Search },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectTab(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-[#203151] dark:text-[#FFCB15]'
                  : 'text-[#203151]/55 dark:text-[#F4F0E8]/55'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] px-4 py-2.5 text-sm font-medium shadow-lg whitespace-nowrap max-w-[92vw] truncate animate-sheet-up"
        >
          {toast}
        </div>
      )}

      {/* Modals & Sheets */}
      <PinModal
        open={pinModalOpen}
        mode={pinModalMode}
        busy={pinModalBusy}
        error={pinModalError}
        onSubmitPin={(pin) => void handlePinSubmit(pin)}
        onClose={() => setPinModalOpen(false)}
      />

      <NotepadEditorModal
        open={notepadEditorOpen}
        editingNotepad={editingNotepad}
        hasPinConfigured={hasPinConfigured}
        busy={savingNotepad}
        onSave={(data) => void handleSaveNotepad(data)}
        onRequirePinSetup={() => {
          setPendingPinIntent({ kind: 'setup_pin', thenSaveNotepad: true });
          setPinModalMode('setup');
          setPinModalError(null);
          setPinModalOpen(true);
        }}
        onClose={() => {
          setNotepadEditorOpen(false);
          setEditingNotepad(null);
        }}
      />

      <MoveSheet
        open={Boolean(moveTargetNote)}
        noteLabel={
          moveTargetNote?.text.slice(0, 60) ||
          moveTargetNote?.attachments[0]?.name ||
          'Note'
        }
        currentNotepadId={moveTargetNote?.notepadId || activeNotepadId}
        notepads={notepads}
        isPrivateRevealed={isPrivateRevealed}
        hasPinConfigured={hasPinConfigured}
        busy={movingNote}
        onMove={(padId) => void handleMoveNote(padId)}
        onRequestRevealPin={openRevealPinPrompt}
        onClose={() => setMoveTargetNote(null)}
      />

      <SettingsModal
        open={settingsOpen}
        userEmail={user.email || ''}
        settings={settings}
        driveConnected={driveConnected}
        driveBusy={driveBusy}
        queuedCount={queuedCount}
        flushingQueue={flushingQueue}
        isPrivateRevealed={isPrivateRevealed}
        onChangeTheme={(themePreference) => {
          void updateVaultPreferences(user.uid, { themePreference }, settings).then(setSettings);
        }}
        onChangeAutoLock={(autoLockMinutes: AutoLockMinutes) => {
          void updateVaultPreferences(user.uid, { autoLockMinutes }, settings).then(setSettings);
        }}
        onToggleLockOnHide={(lockOnHide) => {
          void updateVaultPreferences(user.uid, { lockOnHide }, settings).then(setSettings);
        }}
        onConnectDrive={() => void handleConnectDrive()}
        onDisconnectDrive={() => {
          clearInMemoryDriveToken();
          clearDrivePreviewCache();
          showToast('Google Drive disconnected');
        }}
        onFlushQueue={() => void flushMediaQueue()}
        onSetupOrChangePin={() => {
          setPendingPinIntent({ kind: 'setup_pin' });
          setPinModalMode('setup');
          setPinModalError(null);
          setPinModalOpen(true);
        }}
        onLockNow={lockNow}
        onSignOut={() => {
          void signOutNotey().then(() => {
            if (Capacitor.isNativePlatform()) {
              setMobileShowStream(false);
            }
          });
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <MediaViewerModal
        open={Boolean(viewerTarget)}
        attachment={viewerTarget?.attachment || null}
        driveConnected={driveConnected}
        onConnectDrive={() => void handleConnectDrive()}
        onMoveNote={
          viewerTarget
            ? () => {
                setMoveTargetNote(viewerTarget.note);
              }
            : undefined
        }
        onRequestDelete={
          viewerTarget
            ? () =>
                setConfirmDelete({
                  type: 'attachment',
                  note: viewerTarget.note,
                  attachment: viewerTarget.attachment,
                })
            : undefined
        }
        onClose={() => setViewerTarget(null)}
      />

      <ConfirmModal
        open={Boolean(confirmDelete && confirmCopy)}
        title={confirmCopy?.title || ''}
        description={confirmCopy?.description || ''}
        confirmLabel={confirmCopy?.label || 'Delete'}
        busy={deletingBusy}
        onConfirm={() => void handleExecuteConfirmedDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NoteyShell />
    </ErrorBoundary>
  );
}
