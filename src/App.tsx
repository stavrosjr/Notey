import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BiometryType } from '@capgo/capacitor-native-biometric';
import type { User } from 'firebase/auth';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Cloud,
  EyeOff,
  FolderKanban,
  Images,
  Inbox,
  LayoutGrid,
  List,
  Lock,
  Pin,
  Plus,
  Search,
  Settings,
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
  checkBiometricAvailability,
  isAndroidNative,
  readBiometricEnabledPreference,
  subscribeBiometricChanges,
  verifyWithBiometrics,
  writeBiometricEnabledPreference,
  type BiometricStatus,
} from './lib/biometrics';
import {
  AUTO_SPLIT_LINKS_STORAGE_KEY,
  DEFAULT_LINK_VIEW_MODE_STORAGE_KEY,
  extractLinks,
  generateSafeId,
  HOLDING_AREA_ID,
  inferAttachmentKind,
  MAX_ATTACHMENTS_PER_NOTE,
  MAX_REVISIONS_PER_NOTE,
  OPEN_HOLDING_ON_SHARE_STORAGE_KEY,
  PADS_VIEW_MODE_STORAGE_KEY,
} from './lib/constants';
import {
  chunkFilesForNotes,
  combineSharedText,
  readPendingNativeShares,
  subscribeNativeShareReceived,
} from './lib/shareIntent';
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
  isDriveTokenExpiringSoon,
  refreshGoogleDriveAccessSilently,
  shouldAutoReconnectDrive,
  signInWithGoogleIdentity,
  signOutNotey,
  subscribeAuthState,
  subscribeDriveState,
  type DriveConnectionState,
} from './lib/firebase';
import type { CleanupMode } from './components/LinkCleanupModal';
import {
  createNote,
  createNotesBatch,
  createNotepad,
  deleteNoteDoc,
  deleteNotesBatch,
  deleteNotepadAndNotes,
  ensureVaultBootstrap,
  fetchAllNotesInNotepad,
  fetchUnlockedNotesForSearchAndGallery,
  listNotepads,
  listNotesForNotepad,
  moveNoteToNotepad,
  replaceNoteWithSplitLinks,
  updateNoteAttachments,
  updateNoteDeadLinks,
  updateNotepad,
  updateNotepadPinned,
  updateNotepadPrivacyMode,
  updateNoteText,
  updateVaultDriveFolderId,
  updateVaultPin,
  updateVaultPreferences,
  type BatchNoteInput,
} from './lib/firestore';
import {
  analyzeNotepadLinks,
  canonicalizeUrlKey,
  extractAllLinks,
  stripLinksFromText,
} from './lib/links';
import { hasCodeBlock } from './lib/markdown';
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
  NotepadsViewMode,
  NoteItem,
  NoteRevision,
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
  | {
      kind: 'setup_pin';
      thenSaveNotepad?: boolean;
      thenSetPrivacy?: { padId: string; mode: PrivacyMode };
    };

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
  const [galleryIncludePrivate, setGalleryIncludePrivate] = useState(false);
  const [galleryPrivateNotes, setGalleryPrivateNotes] = useState<NoteItem[]>([]);
  const [galleryPrivateLoading, setGalleryPrivateLoading] = useState(false);

  const [padsViewMode, setPadsViewMode] = useState<NotepadsViewMode>(() => {
    try {
      return window.localStorage.getItem(PADS_VIEW_MODE_STORAGE_KEY) === 'tile' ? 'tile' : 'list';
    } catch {
      return 'list';
    }
  });
  const [defaultDailyView, setDefaultDailyView] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DEFAULT_LINK_VIEW_MODE_STORAGE_KEY) !== 'split';
    } catch {
      return true;
    }
  });
  const [autoSplitLinks, setAutoSplitLinks] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AUTO_SPLIT_LINKS_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [openHoldingOnShare, setOpenHoldingOnShare] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(OPEN_HOLDING_ON_SHARE_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [shareSignal, setShareSignal] = useState(0);
  const ingestingShareRef = useRef(false);

  const [inPadSearchOpen, setInPadSearchOpen] = useState(false);
  const [inPadSearchQuery, setInPadSearchQuery] = useState('');
  const [overallSearchQuery, setOverallSearchQuery] = useState('');

  const [driveState, setDriveState] = useState<DriveConnectionState>('disconnected');
  const driveConnected = driveState === 'connected';
  const showDriveReconnectBanner = !driveConnected && driveState !== 'reconnecting';
  const [driveBusy, setDriveBusy] = useState(false);
  const autoReconnectAttemptedUidRef = useRef<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});

  // Privacy session state (in-memory only)
  const [isPrivateRevealed, setIsPrivateRevealed] = useState(false);
  const [unlockedNotepadIds, setUnlockedNotepadIds] = useState<Set<string>>(() => new Set());
  const idleTimerRef = useRef<number | null>(null);
  const streamBackHandlerRef = useRef<(() => boolean) | null>(null);
  const navHistoryRef = useRef<
    { tab: ActiveTab; notepadId: string; mobileShowStream: boolean }[]
  >([]);
  const [migratingLinks, setMigratingLinks] = useState(false);
  const migratedPadsRef = useRef<Set<string>>(new Set());

  // Modals & sheets
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'unlock' | 'setup'>('unlock');
  const [pinModalBusy, setPinModalBusy] = useState(false);
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [pendingPinIntent, setPendingPinIntent] = useState<PendingPinIntent>({
    kind: 'reveal_private',
  });

  // Native Android biometric unlock state
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus>(() => ({
    isNativeAndroid: isAndroidNative(),
    isAvailable: false,
    biometryType: BiometryType.NONE,
    label: 'Fingerprint',
  }));
  const [biometricEnabled, setBiometricEnabled] = useState<boolean>(() =>
    readBiometricEnabledPreference()
  );
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricToggleBusy, setBiometricToggleBusy] = useState(false);
  const biometricBusyRef = useRef(false);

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

  const privatePadIds = useMemo(
    () =>
      notepads
        .filter((p) => !p.isSystemHolding && (p.privacyMode === 'locked' || p.privacyMode === 'hidden'))
        .map((p) => p.id),
    [notepads]
  );

  const visibleNotepads = useMemo(
    () =>
      notepads
        .filter((p) => {
          if (p.isSystemHolding) return false;
          if (p.privacyMode === 'hidden' && !isPrivateRevealed) return false;
          return true;
        })
        .sort((a, b) => {
          const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
          return a.sortOrder - b.sortOrder;
        }),
    [notepads, isPrivateRevealed]
  );

  const pinnedNotepads = useMemo(
    () => visibleNotepads.filter((p) => p.isPinned),
    [visibleNotepads]
  );
  const unpinnedNotepads = useMemo(
    () => visibleNotepads.filter((p) => !p.isPinned),
    [visibleNotepads]
  );

  const galleryNotes = useMemo(() => {
    if (!isPrivateRevealed || !galleryIncludePrivate) return unlockedNotesCache;
    const seen = new Set<string>();
    const merged: NoteItem[] = [];
    for (const item of [...unlockedNotesCache, ...galleryPrivateNotes]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    merged.sort((a, b) => b.createdAt - a.createdAt);
    return merged;
  }, [isPrivateRevealed, galleryIncludePrivate, unlockedNotesCache, galleryPrivateNotes]);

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
    setGalleryIncludePrivate(false);
    setGalleryPrivateNotes([]);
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
    showToast('Locked');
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
        autoReconnectAttemptedUidRef.current = null;
        setSettings(null);
        setNotepads([]);
        setNotes([]);
        setUnlockedNotesCache([]);
        setGalleryIncludePrivate(false);
        setGalleryPrivateNotes([]);
        setIsPrivateRevealed(false);
        setUnlockedNotepadIds(new Set());
        clearDrivePreviewCache();
      }
    });
    const unsubDrive = subscribeDriveState(setDriveState);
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

  // Check native Android biometric availability and listen for enrollment changes
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    void checkBiometricAvailability().then((status) => {
      if (active) setBiometricStatus(status);
    });
    void subscribeBiometricChanges((status) => {
      if (active) setBiometricStatus(status);
    }).then((fn) => {
      if (active) {
        unsubscribe = fn;
      } else {
        fn();
      }
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (biometricBusyRef.current) return;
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

  // Silently restore or renew Google Drive on app launch (once per user) & foreground resume.
  // Never interferes with biometric unlock prompts.
  useEffect(() => {
    if (!user || !settings || !isOnline) return;
    if (autoReconnectAttemptedUidRef.current === user.uid) return;
    autoReconnectAttemptedUidRef.current = user.uid;

    if (!driveConnected && shouldAutoReconnectDrive(user.uid, Boolean(settings.driveFolderId))) {
      void refreshGoogleDriveAccessSilently({ keepConnectedOnFailure: false });
    }
  }, [user, settings, isOnline, driveConnected]);

  useEffect(() => {
    if (!user || !settings) return;
    const maybeRenewOnResume = () => {
      if (biometricBusyRef.current || !navigator.onLine) return;
      if (!shouldAutoReconnectDrive(user.uid, Boolean(settings.driveFolderId))) return;
      if (isDriveTokenExpiringSoon()) {
        void refreshGoogleDriveAccessSilently({ keepConnectedOnFailure: true });
      }
    };

    const onVisibilityResume = () => {
      if (!document.hidden) maybeRenewOnResume();
    };
    document.addEventListener('visibilitychange', onVisibilityResume);

    let removeAppState: (() => void) | null = null;
    let active = true;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) maybeRenewOnResume();
      }).then((handle) => {
        if (active) {
          removeAppState = () => {
            void handle.remove();
          };
        } else {
          void handle.remove();
        }
      });
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityResume);
      removeAppState?.();
    };
  }, [user, settings]);

  // Android & browser system back-button control
  useBackNavigation(
    () => {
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
      if (streamBackHandlerRef.current?.()) {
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
      const prev = navHistoryRef.current.pop();
      if (prev) {
        setActiveTab(prev.tab);
        setActiveNotepadId(prev.notepadId);
        setMobileShowStream(prev.mobileShowStream);
        return true;
      }
      if (activeTab !== 'holding') {
        setActiveTab('holding');
        setActiveNotepadId(HOLDING_AREA_ID);
        return true;
      }
      return false;
    },
    {
      onExitPrompt: () => showToast('Press back again to exit'),
    }
  );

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
          showToast(err instanceof Error ? err.message : 'Could not load Notey.');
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
        let currentNotes = res.notes;
        setNotes(currentNotes);
        setNotesCursor(res.lastDoc);
        setNotesHasMore(res.hasMore);

        // One-time per session auto-split of legacy multi-link notes in this notepad
        if (autoSplitLinks && !migratedPadsRef.current.has(pad.id)) {
          migratedPadsRef.current.add(pad.id);
          const bulkNotes = currentNotes.filter(
            (n) =>
              n.attachments.length === 0 &&
              !hasCodeBlock(n.text) &&
              extractAllLinks(n.text).length >= 2
          );
          if (bulkNotes.length > 0) {
            setMigratingLinks(true);
            try {
              let totalLinksSplit = 0;
              const replacementsByOldId = new Map<string, NoteItem[]>();

              for (const oldNote of bulkNotes) {
                const linksFound = extractAllLinks(oldNote.text);
                const remainder = stripLinksFromText(oldNote.text);
                const oldDeadKeys = new Set(
                  (oldNote.deadLinks || []).map((d) => canonicalizeUrlKey(d))
                );
                const batchInputs: BatchNoteInput[] = [];
                if (remainder.length > 0) {
                  batchInputs.push({
                    notepadId: oldNote.notepadId,
                    text: remainder,
                    links: [],
                    attachments: [],
                    dateKey: oldNote.dateKey,
                    source: oldNote.source,
                  });
                }
                for (const url of linksFound) {
                  const isDead = oldDeadKeys.has(canonicalizeUrlKey(url));
                  batchInputs.push({
                    notepadId: oldNote.notepadId,
                    text: url,
                    links: [url],
                    deadLinks: isDead ? [url] : [],
                    attachments: [],
                    dateKey: oldNote.dateKey,
                    source: oldNote.source,
                  });
                }
                const createdItems = await replaceNoteWithSplitLinks(
                  uid,
                  oldNote.id,
                  batchInputs,
                  oldNote.createdAt
                );
                replacementsByOldId.set(oldNote.id, createdItems);
                totalLinksSplit += linksFound.length;
              }

              const nextNotes: NoteItem[] = [];
              for (const n of currentNotes) {
                const rep = replacementsByOldId.get(n.id);
                if (rep) {
                  nextNotes.push(...rep);
                } else {
                  nextNotes.push(n);
                }
              }
              currentNotes = nextNotes;
              setNotes(nextNotes);
              if (totalLinksSplit > 0) {
                showToast(`Split ${totalLinksSplit} links into individual messages`);
              }
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not split older links.');
            } finally {
              setMigratingLinks(false);
            }
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load notes.');
      } finally {
        setNotesLoading(false);
      }
    },
    [isNotepadUnlocked, autoSplitLinks, showToast]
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
      showToast(err instanceof Error ? err.message : 'Could not load items.');
    } finally {
      setUnlockedCacheLoading(false);
    }
  }, [user, unlockedStandardPadIds, showToast]);

  const loadGalleryPrivateNotes = useCallback(async () => {
    if (!user || !isPrivateRevealed || privatePadIds.length === 0) {
      setGalleryPrivateNotes([]);
      return;
    }
    setGalleryPrivateLoading(true);
    try {
      const items = await fetchUnlockedNotesForSearchAndGallery(user.uid, privatePadIds);
      setGalleryPrivateNotes(items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load private media.');
    } finally {
      setGalleryPrivateLoading(false);
    }
  }, [user, isPrivateRevealed, privatePadIds, showToast]);

  useEffect(() => {
    if (user && (activeTab === 'gallery' || activeTab === 'search')) {
      void loadUnlockedCache();
    }
  }, [user, activeTab, loadUnlockedCache]);

  useEffect(() => {
    if (user && activeTab === 'gallery' && isPrivateRevealed && galleryIncludePrivate) {
      void loadGalleryPrivateNotes();
    }
  }, [user, activeTab, isPrivateRevealed, galleryIncludePrivate, loadGalleryPrivateNotes]);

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

      // Mass link paste (2+ URLs, no attachments, no code block): split into standalone single-link messages
      if (autoSplitLinks && limitedFiles.length === 0 && !hasCodeBlock(text)) {
        const allLinks = extractAllLinks(text);
        if (allLinks.length >= 2) {
          const remainder = stripLinksFromText(text);
          const batchInputs: BatchNoteInput[] = [];
          if (remainder.length > 0) {
            batchInputs.push({
              notepadId: targetNotepadId,
              text: remainder,
              links: [],
              attachments: [],
              source,
            });
          }
          const existingKeys =
            activeNotepadId === targetNotepadId
              ? new Set(analyzeNotepadLinks(notes).seenCanonicalKeys)
              : new Set<string>();
          let duplicateCount = 0;

          for (const url of allLinks) {
            const key = canonicalizeUrlKey(url);
            if (existingKeys.has(key)) {
              duplicateCount += 1;
            } else {
              existingKeys.add(key);
            }
            batchInputs.push({
              notepadId: targetNotepadId,
              text: url,
              links: [url],
              attachments: [],
              source,
            });
          }

          const createdItems = await createNotesBatch(user.uid, batchInputs);
          if (activeNotepadId === targetNotepadId) {
            setNotes((prev) => [...prev, ...createdItems]);
          }
          showToast(
            duplicateCount > 0
              ? `Split ${allLinks.length} links (${duplicateCount} flagged as duplicate${duplicateCount === 1 ? '' : 's'})`
              : `Split ${allLinks.length} links into individual messages`
          );
          return;
        }
      }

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
              clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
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

      const isSingleDup =
        limitedFiles.length === 0 &&
        links.length === 1 &&
        activeNotepadId === targetNotepadId &&
        analyzeNotepadLinks(notes).seenCanonicalKeys.has(canonicalizeUrlKey(links[0]));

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
      } else if (isSingleDup) {
        showToast('Saved — flagged as duplicate');
      }
    },
    [
      user,
      settings,
      driveConnected,
      isOnline,
      activeNotepadId,
      notes,
      autoSplitLinks,
      refreshQueuedCount,
      showToast,
    ]
  );

  const handleToggleDeadLink = useCallback(
    async (note: NoteItem, url: string) => {
      if (!user) return;
      const targetKey = canonicalizeUrlKey(url);
      const prevDead = note.deadLinks || [];
      const alreadyDead = prevDead.some((d) => d === url || canonicalizeUrlKey(d) === targetKey);
      const nextDead = alreadyDead
        ? prevDead.filter((d) => d !== url && canonicalizeUrlKey(d) !== targetKey)
        : [...prevDead, url];

      setNotes((prev) =>
        prev.map((n) => (n.id === note.id ? { ...n, deadLinks: nextDead } : n))
      );
      try {
        await updateNoteDeadLinks(user.uid, note.id, nextDead);
      } catch (err) {
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, deadLinks: prevDead } : n))
        );
        showToast(err instanceof Error ? err.message : 'Could not update link flag.');
      }
    },
    [user, showToast]
  );

  const handleBulkCleanupLinks = useCallback(
    async (noteIds: string[], mode: CleanupMode) => {
      if (!user || noteIds.length === 0) return;
      try {
        await deleteNotesBatch(user.uid, noteIds);
        const removedSet = new Set(noteIds);
        setNotes((prev) => prev.filter((n) => !removedSet.has(n.id)));
        setUnlockedNotesCache((prev) => prev.filter((n) => !removedSet.has(n.id)));
        if (viewerTarget && removedSet.has(viewerTarget.note.id)) {
          setViewerTarget(null);
        }
        const label =
          mode === 'dead'
            ? `dead link${noteIds.length === 1 ? '' : 's'}`
            : mode === 'duplicates'
              ? `duplicate${noteIds.length === 1 ? '' : 's'}`
              : `link${noteIds.length === 1 ? '' : 's'}`;
        showToast(`Deleted ${noteIds.length} ${label}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Cleanup failed.');
      }
    },
    [user, viewerTarget, showToast]
  );

  // Listen for live warm-resume native Android share events
  useEffect(() => {
    let unsub: (() => void) | null = null;
    void subscribeNativeShareReceived(() => {
      setShareSignal((n) => n + 1);
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      if (unsub) unsub();
    };
  }, []);

  // Consume incoming Android native shares, PWA POST shares, and GET fallback shares into Holding Area
  useEffect(() => {
    if (!user || !settings || bootstrapping) return;
    let cancelled = false;

    const saveSharedPayload = async (
      text: string,
      files: File[],
      source: NoteSource
    ): Promise<boolean> => {
      const cleanText = text.trim();
      if (!cleanText && files.length === 0) return false;
      if (files.length <= MAX_ATTACHMENTS_PER_NOTE) {
        await sendNoteToPad(HOLDING_AREA_ID, cleanText, files, source);
        return true;
      }
      const chunks = chunkFilesForNotes(files, MAX_ATTACHMENTS_PER_NOTE);
      for (let i = 0; i < chunks.length; i++) {
        await sendNoteToPad(HOLDING_AREA_ID, i === 0 ? cleanText : '', chunks[i], source);
      }
      return true;
    };

    const revealHoldingIfEnabled = () => {
      if (!openHoldingOnShare) return;
      setActiveTab('holding');
      setActiveNotepadId(HOLDING_AREA_ID);
      setMobileShowStream(true);
      setInPadSearchOpen(false);
      setInPadSearchQuery('');
      setMoveTargetNote(null);
      setSettingsOpen(false);
    };

    async function ingestShares() {
      if (ingestingShareRef.current) return;
      ingestingShareRef.current = true;
      let savedCount = 0;
      let skippedCount = 0;
      let savedFilesCount = 0;

      try {
        // 1. Native Android ShareIntentPlugin queue
        const nativeShares = await readPendingNativeShares();
        for (const s of nativeShares) {
          if (cancelled) break;
          skippedCount += s.skippedFiles;
          if (s.text || s.files.length > 0) {
            const didSave = await saveSharedPayload(s.text, s.files, 'share_intent');
            if (didSave) {
              savedCount += 1;
              savedFilesCount += s.files.length;
            }
          }
          await s.acknowledge();
        }

        // 2. PWA Share Target IndexedDB queue (POST multipart shares)
        try {
          const pwaShares = await consumeStagedPwaShares();
          for (const s of pwaShares) {
            if (cancelled) break;
            const combined = combineSharedText(s.title, s.text, s.url);
            if (combined || s.files.length > 0) {
              const didSave = await saveSharedPayload(combined, s.files, 'pwa_share');
              if (didSave) {
                savedCount += 1;
                savedFilesCount += s.files.length;
              }
            }
          }
        } catch {
          // Ignore if IndexedDB share store empty/unavailable
        }

        // 3. Lenient GET Share Target fallback (works even if browser omits shared=1)
        const params = new URLSearchParams(window.location.search);
        const hasShareError = params.get('shareError') === '1';
        const hadSharedFlag = params.get('shared') === '1';
        const getText = combineSharedText(
          params.get('title'),
          params.get('text'),
          params.get('url')
        );
        if (getText) {
          window.history.replaceState({}, '', window.location.pathname);
          const didSave = await saveSharedPayload(getText, [], 'pwa_share');
          if (didSave) savedCount += 1;
        } else if (hadSharedFlag || hasShareError) {
          window.history.replaceState({}, '', window.location.pathname);
        }

        if (savedCount > 0) {
          revealHoldingIfEnabled();
          const detail =
            savedFilesCount > 0
              ? `Saved ${savedCount} shared item${savedCount === 1 ? '' : 's'} (${savedFilesCount} file${savedFilesCount === 1 ? '' : 's'}) to Holding Area`
              : `Saved ${savedCount} shared item${savedCount === 1 ? '' : 's'} to Holding Area`;
          showToast(
            skippedCount > 0
              ? `${detail} · ${skippedCount} unreadable file${skippedCount === 1 ? '' : 's'} skipped`
              : detail
          );
        } else if (skippedCount > 0 || hasShareError) {
          showToast('Could not read the shared item. Try sharing it again.');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save shared item.');
      } finally {
        ingestingShareRef.current = false;
      }
    }

    void ingestShares();

    // Legacy custom event listener fallback
    const onNativeShare = (evt: Event) => {
      const detail = (evt as CustomEvent<{ title?: string; text?: string; url?: string; files?: File[] }>).detail;
      if (!detail) return;
      const text = combineSharedText(detail.title, detail.text, detail.url);
      const files = Array.isArray(detail.files) ? detail.files : [];
      if (!text && files.length === 0) return;
      void saveSharedPayload(text, files, 'share_intent').then((didSave) => {
        if (didSave) {
          revealHoldingIfEnabled();
          showToast('Saved incoming share to Holding Area');
        }
      });
    };
    window.addEventListener('notey:share-intent', onNativeShare);

    return () => {
      cancelled = true;
      window.removeEventListener('notey:share-intent', onNativeShare);
    };
  }, [user, settings, bootstrapping, shareSignal, openHoldingOnShare, sendNoteToPad, showToast]);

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

  const completeVaultUnlock = useCallback(() => {
    setPinModalOpen(false);
    setPinModalError(null);
    if (pendingPinIntent.kind === 'unlock_notepad') {
      setUnlockedNotepadIds((prev) => {
        const next = new Set(prev);
        next.add(pendingPinIntent.padId);
        return next;
      });
    } else {
      setIsPrivateRevealed(true);
      if (!moveTargetNote) {
        if (activeTab !== 'notepads' || mobileShowStream) {
          const history = navHistoryRef.current;
          const last = history[history.length - 1];
          if (
            !last ||
            last.tab !== activeTab ||
            last.notepadId !== activeNotepadId ||
            last.mobileShowStream !== mobileShowStream
          ) {
            history.push({ tab: activeTab, notepadId: activeNotepadId, mobileShowStream });
            if (history.length > 20) history.shift();
          }
        }
        setActiveTab('notepads');
        setMobileShowStream(false);
      }
      showToast('Unlocked');
    }
    resetIdleLockTimer();
  }, [
    pendingPinIntent,
    moveTargetNote,
    activeTab,
    activeNotepadId,
    mobileShowStream,
    showToast,
    resetIdleLockTimer,
  ]);

  const handleBiometricUnlock = useCallback(async () => {
    if (biometricBusyRef.current || !hasPinConfigured || !biometricEnabled || !biometricStatus.isAvailable) {
      return;
    }
    biometricBusyRef.current = true;
    setBiometricBusy(true);
    setPinModalError(null);
    try {
      const targetName =
        pendingPinIntent.kind === 'unlock_notepad'
          ? notepadsById[pendingPinIntent.padId]?.name || 'notepad'
          : 'Notey';
      const result = await verifyWithBiometrics({
        title: `Unlock ${targetName}`,
        subtitle: 'Confirm your identity',
        description: `Use ${biometricStatus.label.toLowerCase()} or tap Use PIN.`,
        negativeButtonText: 'Use PIN',
      });
      if (result.success) {
        completeVaultUnlock();
      } else if (!result.cancelled && result.errorMessage) {
        setPinModalError(result.errorMessage);
      }
    } finally {
      biometricBusyRef.current = false;
      setBiometricBusy(false);
    }
  }, [
    hasPinConfigured,
    biometricEnabled,
    biometricStatus.isAvailable,
    biometricStatus.label,
    pendingPinIntent,
    notepadsById,
    completeVaultUnlock,
  ]);

  const handleToggleBiometric = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        writeBiometricEnabledPreference(false);
        setBiometricEnabled(false);
        showToast('Fingerprint unlock disabled');
        return;
      }
      if (!hasPinConfigured) {
        showToast('Set a PIN first');
        return;
      }
      if (!biometricStatus.isAvailable || biometricBusyRef.current) {
        return;
      }
      biometricBusyRef.current = true;
      setBiometricToggleBusy(true);
      try {
        const result = await verifyWithBiometrics({
          title: 'Enable Fingerprint Unlock',
          subtitle: 'Confirm your identity',
          description: 'Verify to unlock Notey with your fingerprint.',
          negativeButtonText: 'Cancel',
        });
        if (result.success) {
          writeBiometricEnabledPreference(true);
          setBiometricEnabled(true);
          showToast('Fingerprint unlock enabled');
        } else if (!result.cancelled && result.errorMessage) {
          showToast(result.errorMessage);
        }
      } finally {
        biometricBusyRef.current = false;
        setBiometricToggleBusy(false);
      }
    },
    [hasPinConfigured, biometricStatus.isAvailable, showToast]
  );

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
        if (pendingPinIntent.kind === 'setup_pin' && pendingPinIntent.thenSetPrivacy && user) {
          const { padId, mode } = pendingPinIntent.thenSetPrivacy;
          await applyNotepadPrivacyChange(padId, mode);
        } else {
          showToast('PIN saved');
        }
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

      completeVaultUnlock();
    } catch (err) {
      setPinModalError(err instanceof Error ? err.message : 'PIN check failed.');
    } finally {
      setPinModalBusy(false);
    }
  };

  const handleTogglePadsViewMode = (mode: NotepadsViewMode) => {
    setPadsViewMode(mode);
    try {
      window.localStorage.setItem(PADS_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage quota or private browsing errors
    }
  };

  const handleToggleDefaultDailyView = (enabled: boolean) => {
    setDefaultDailyView(enabled);
    try {
      window.localStorage.setItem(DEFAULT_LINK_VIEW_MODE_STORAGE_KEY, enabled ? 'daily' : 'split');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleAutoSplitLinks = (enabled: boolean) => {
    setAutoSplitLinks(enabled);
    try {
      window.localStorage.setItem(AUTO_SPLIT_LINKS_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleOpenHoldingOnShare = (enabled: boolean) => {
    setOpenHoldingOnShare(enabled);
    try {
      window.localStorage.setItem(OPEN_HOLDING_ON_SHARE_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  };

  const handleTogglePinNotepad = async (pad: Notepad) => {
    if (!user || pad.isSystemHolding) return;
    const nextPinned = !pad.isPinned;
    setNotepads((prev) =>
      prev.map((p) => (p.id === pad.id ? { ...p, isPinned: nextPinned } : p))
    );
    try {
      await updateNotepadPinned(user.uid, pad.id, nextPinned);
      showToast(nextPinned ? `Pinned "${pad.name}"` : `Unpinned "${pad.name}"`);
    } catch (err) {
      setNotepads((prev) =>
        prev.map((p) => (p.id === pad.id ? { ...p, isPinned: pad.isPinned } : p))
      );
      showToast(err instanceof Error ? err.message : 'Could not update pin.');
    }
  };

  const applyNotepadPrivacyChange = async (padId: string, mode: PrivacyMode) => {
    if (!user) return;
    const target = notepads.find((p) => p.id === padId);
    if (!target || target.isSystemHolding) return;
    const prevMode = target.privacyMode;
    setNotepads((prev) =>
      prev.map((p) => (p.id === padId ? { ...p, privacyMode: mode } : p))
    );
    if (mode !== 'standard') {
      setUnlockedNotepadIds((prev) => {
        const next = new Set(prev);
        next.add(padId);
        return next;
      });
    }
    try {
      await updateNotepadPrivacyMode(user.uid, padId, mode);
      if (mode === 'hidden') {
        showToast('Set to Hidden — hold top-left title to reveal after locking');
      } else if (mode === 'locked') {
        showToast('Set to Locked');
      } else {
        showToast('Set to Standard');
      }
      resetIdleLockTimer();
    } catch (err) {
      setNotepads((prev) =>
        prev.map((p) => (p.id === padId ? { ...p, privacyMode: prevMode } : p))
      );
      showToast(err instanceof Error ? err.message : 'Could not update privacy mode.');
    }
  };

  const handleChangeNotepadPrivacyMode = (pad: Notepad, mode: PrivacyMode) => {
    if (pad.isSystemHolding || mode === pad.privacyMode) return;
    if (mode !== 'standard' && !hasPinConfigured) {
      setPendingPinIntent({ kind: 'setup_pin', thenSetPrivacy: { padId: pad.id, mode } });
      setPinModalMode('setup');
      setPinModalError(null);
      setPinModalOpen(true);
      return;
    }
    void applyNotepadPrivacyChange(pad.id, mode);
  };

  const handleSaveNotepad = async (data: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
    keepRevisionHistory: boolean;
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
      const targetPad = notepadsById[targetNotepadId];
      const isTargetStandard =
        !targetPad || targetPad.isSystemHolding || targetPad.privacyMode === 'standard';
      setUnlockedNotesCache((prev) =>
        isTargetStandard
          ? prev.map((n) =>
              n.id === moveTargetNote.id ? { ...n, notepadId: targetNotepadId } : n
            )
          : prev.filter((n) => n.id !== moveTargetNote.id)
      );
      setGalleryPrivateNotes((prev) =>
        isTargetStandard
          ? prev.filter((n) => n.id !== moveTargetNote.id)
          : prev.some((n) => n.id === moveTargetNote.id)
            ? prev.map((n) =>
                n.id === moveTargetNote.id ? { ...n, notepadId: targetNotepadId } : n
              )
            : [{ ...moveTargetNote, notepadId: targetNotepadId }, ...prev]
      );
      if (viewerTarget?.note.id === moveTargetNote.id) {
        setViewerTarget(null);
      }
      const displayLabel = targetPad?.name || 'notepad';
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
        setGalleryPrivateNotes((prev) => prev.filter((n) => n.id !== target.id));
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
        setGalleryPrivateNotes((prev) =>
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

  const pushNavHistory = () => {
    const history = navHistoryRef.current;
    const last = history[history.length - 1];
    if (
      !last ||
      last.tab !== activeTab ||
      last.notepadId !== activeNotepadId ||
      last.mobileShowStream !== mobileShowStream
    ) {
      history.push({ tab: activeTab, notepadId: activeNotepadId, mobileShowStream });
      if (history.length > 20) history.shift();
    }
  };

  const selectNotepad = (pad: Notepad) => {
    const nextTab: ActiveTab = pad.isSystemHolding ? 'holding' : 'notepads';
    if (nextTab !== activeTab || pad.id !== activeNotepadId || !mobileShowStream) {
      pushNavHistory();
    }
    setActiveNotepadId(pad.id);
    setActiveTab(nextTab);
    setInPadSearchOpen(false);
    setInPadSearchQuery('');
    setMobileShowStream(true);
  };

  const handleSelectTab = (tab: ActiveTab) => {
    if (tab !== activeTab) {
      pushNavHistory();
    }
    setActiveTab(tab);
    if (tab === 'holding') {
      navHistoryRef.current = [];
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
            : 'This permanently deletes the note.',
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
      <div className="h-[100dvh] overflow-y-auto flex items-center justify-center p-6 bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pb-safe">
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
      <div className="h-[100dvh] overflow-y-auto flex items-center justify-center p-6 bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pb-safe">
        <div className="text-sm font-medium opacity-70">Opening Notey…</div>
      </div>
    );
  }

  const showMobileNotepadsBrowser = activeTab === 'notepads' && !mobileShowStream;
  const navItems: readonly { id: ActiveTab; label: string; Icon: typeof Inbox }[] = [
    { id: 'holding', label: 'Holding', Icon: Inbox },
    { id: 'notepads', label: 'Notepads', Icon: FolderKanban },
    { id: 'gallery', label: 'Media', Icon: Images },
    { id: 'search', label: 'Search', Icon: Search },
  ];

  const renderPadGlyph = (pad: Notepad) =>
    pad.privacyMode === 'hidden' ? (
      <EyeOff className="w-4 h-4" />
    ) : pad.privacyMode === 'locked' ? (
      <Lock className="w-4 h-4" />
    ) : (
      <span className="font-semibold text-xs">
        {pad.name.slice(0, 1).toUpperCase()}
      </span>
    );

  const notepadSections =
    pinnedNotepads.length > 0
      ? [
          { key: 'pinned', title: 'Pinned', items: pinnedNotepads },
          ...(unpinnedNotepads.length > 0
            ? [{ key: 'other', title: 'Notepads', items: unpinnedNotepads }]
            : []),
        ]
      : visibleNotepads.length > 0
        ? [{ key: 'all', title: null, items: visibleNotepads }]
        : [];

  return (
    <div className="h-[100dvh] w-full flex flex-col md:flex-row bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pl-safe pr-safe overflow-hidden">
      {/* Tablet & Desktop Left Sidebar Rail */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 xl:w-80 shrink-0 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-r border-[#203151]/10 dark:border-white/10">
        {/* Sidebar Header */}
        <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-[#203151]/10 dark:border-white/10 shrink-0">
          <button
            type="button"
            {...titleLongPress.handlers}
            onClick={() => handleSelectTab('holding')}
            aria-label="Notey home"
            className="flex items-center gap-2.5 shrink-0 cursor-pointer long-press-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#203151] dark:focus-visible:ring-[#FFCB15] rounded-xl py-1 pr-1"
          >
            <span className="w-8 h-8 rounded-lg bg-[#203151] dark:bg-[#2E2E2E] flex items-center justify-center shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="#FFFDF9" strokeWidth="2" />
                <path d="M8 8h8M8 12h6" stroke="#FFFDF9" strokeWidth="2" strokeLinecap="round" />
                <circle cx="15.5" cy="16.5" r="2.5" fill="#FFCB15" />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
              Notey
            </span>
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingNotepad(null);
                setNotepadEditorOpen(true);
              }}
              aria-label="New notepad"
              title="New notepad"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
            >
              <Plus className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              title="Settings"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        {/* Primary Sidebar Navigation */}
        <nav
          aria-label="Primary navigation"
          className="p-2.5 space-y-1 border-b border-[#203151]/10 dark:border-white/10 shrink-0"
        >
          {(
            [
              { id: 'holding', label: 'Holding Area', Icon: Inbox },
              { id: 'gallery', label: 'Media', Icon: Images },
              { id: 'search', label: 'Overall Search', Icon: Search },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212] font-semibold'
                    : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC]/70 dark:hover:bg-white/8'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Notepads List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          <div className="px-2 pt-0.5 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Notepads
              </span>
              <span className="text-xs text-[#203151]/45 dark:text-[#F4F0E8]/45 tabular-nums">
                {visibleNotepads.length}
              </span>
            </div>
            <div
              role="group"
              aria-label="Notepads layout"
              className="flex items-center p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]"
            >
              <button
                type="button"
                onClick={() => handleTogglePadsViewMode('list')}
                aria-label="List view"
                aria-pressed={padsViewMode === 'list'}
                className={`w-7 h-7 rounded-[9px] flex items-center justify-center transition-colors ${
                  padsViewMode === 'list'
                    ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/55 dark:text-[#F4F0E8]/55 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleTogglePadsViewMode('tile')}
                aria-label="Tile view"
                aria-pressed={padsViewMode === 'tile'}
                className={`w-7 h-7 rounded-[9px] flex items-center justify-center transition-colors ${
                  padsViewMode === 'tile'
                    ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/55 dark:text-[#F4F0E8]/55 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {visibleNotepads.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
              No notepads yet. Click + to create one.
            </div>
          )}

          {notepadSections.map((section) => (
            <div key={section.key} className="space-y-1">
              {section.title && (
                <div className="px-2 pb-0.5 text-xs font-medium text-[#203151]/50 dark:text-[#F4F0E8]/50">
                  {section.title}
                </div>
              )}
              <div
                className={
                  padsViewMode === 'tile' ? 'grid grid-cols-2 gap-1.5' : 'space-y-1'
                }
              >
                {section.items.map((pad) => {
                  const isSelected =
                    activeTab === 'notepads' && activeNotepadId === pad.id;

                  if (padsViewMode === 'tile') {
                    return (
                      <div
                        key={pad.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => selectNotepad(pad)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectNotepad(pad);
                          }
                        }}
                        className={`group relative rounded-xl p-2.5 flex flex-col gap-2 cursor-pointer transition-colors border ${
                          isSelected
                            ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A] border-[#203151]/20 dark:border-[#FFCB15]/40'
                            : 'bg-[#F7F3EB]/70 dark:bg-[#121212]/50 border-[#203151]/10 dark:border-white/10 hover:bg-[#EFE9DC]/60 dark:hover:bg-white/8'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: pad.color }}
                          >
                            {renderPadGlyph(pad)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleTogglePinNotepad(pad);
                            }}
                            aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                              pad.isPinned
                                ? 'text-[#203151] dark:text-[#FFCB15] bg-[#203151]/8 dark:bg-[#FFCB15]/15'
                                : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#203151]/10 dark:hover:bg-white/10'
                            }`}
                          >
                            <Pin className={`w-3.5 h-3.5 ${pad.isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                        <span className="text-xs font-semibold truncate">{pad.name}</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={pad.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => selectNotepad(pad)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectNotepad(pad);
                        }
                      }}
                      className={`group w-full min-h-[44px] pl-2 pr-1.5 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A] font-semibold'
                          : 'hover:bg-[#EFE9DC]/55 dark:hover:bg-white/6'
                      }`}
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: pad.color }}
                      >
                        {renderPadGlyph(pad)}
                      </span>
                      <span className="text-sm truncate flex-1">{pad.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTogglePinNotepad(pad);
                        }}
                        aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          pad.isPinned
                            ? 'text-[#203151] dark:text-[#FFCB15]'
                            : 'text-[#203151]/30 dark:text-[#F4F0E8]/30 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#203151]/10 dark:hover:bg-white/10'
                        }`}
                      >
                        <Pin className={`w-3.5 h-3.5 ${pad.isPinned ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Sidebar Footer Actions */}
        {(isPrivateRevealed || showDriveReconnectBanner || !isOnline) && (
          <div className="p-3 border-t border-[#203151]/10 dark:border-white/10 space-y-2 shrink-0">
            {isPrivateRevealed && (
              <button
                type="button"
                onClick={lockNow}
                className="w-full h-10 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock now
              </button>
            )}
            {showDriveReconnectBanner && (
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => void handleConnectDrive()}
                className="w-full h-10 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] text-xs font-medium hover:opacity-90 disabled:opacity-50"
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
        )}
      </aside>

      {/* Mobile Top Navigation Bar */}
      <header className="md:hidden shrink-0 z-30 bg-[#FFFDF9]/95 dark:bg-[#1E1E1E]/95 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="h-14 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            {...titleLongPress.handlers}
            onClick={() => handleSelectTab('holding')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer long-press-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#203151] dark:focus-visible:ring-[#FFCB15] rounded-xl py-1 pr-1"
            aria-label="Notey home"
          >
            <span className="w-8 h-8 rounded-lg bg-[#203151] dark:bg-[#2E2E2E] flex items-center justify-center shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="#FFFDF9" strokeWidth="2" />
                <path d="M8 8h8M8 12h6" stroke="#FFFDF9" strokeWidth="2" strokeLinecap="round" />
                <circle cx="15.5" cy="16.5" r="2.5" fill="#FFCB15" />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
              Notey
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {isPrivateRevealed && (
              <button
                type="button"
                onClick={lockNow}
                aria-label="Lock now"
                className="h-9 px-3 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Lock</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              title="Settings"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#203151] dark:focus-visible:ring-[#FFCB15]"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="grid grid-cols-4 border-t border-[#203151]/8 dark:border-white/8"
        >
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative h-12 sm:h-11 px-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[11px] sm:text-xs font-medium min-w-0 transition-colors ${
                  active
                    ? 'text-[#203151] dark:text-[#FFCB15] font-semibold'
                    : 'text-[#203151]/58 dark:text-[#F4F0E8]/58'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full leading-tight">{label}</span>
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 sm:left-3 sm:right-3 h-[2px] rounded-full bg-[#203151] dark:bg-[#FFCB15]" />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        {!isOnline && (
          <div className="md:hidden shrink-0 px-4 py-1.5 bg-[#FFCB15]/20 dark:bg-[#FFCB15]/15 border-b border-[#203151]/8 dark:border-white/8 text-center text-xs font-medium">
            Offline — cached notes &amp; local upload queue active
          </div>
        )}

        {activeTab === 'gallery' && (
          <UnlockedGallery
            notes={galleryNotes}
            notepadsById={notepadsById}
            loading={unlockedCacheLoading || (galleryIncludePrivate && galleryPrivateLoading)}
            driveConnected={driveConnected}
            driveReconnecting={driveState === 'reconnecting'}
            showPrivateToggle={isPrivateRevealed}
            includePrivate={galleryIncludePrivate}
            onToggleIncludePrivate={() => setGalleryIncludePrivate((v) => !v)}
            onRefresh={() => {
              void loadUnlockedCache();
              if (isPrivateRevealed && galleryIncludePrivate) {
                void loadGalleryPrivateNotes();
              }
            }}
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

        {showMobileNotepadsBrowser && (
          <div className="md:hidden flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212]">
            <div className="shrink-0 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
              <div className="h-[52px] px-4 flex items-center justify-between gap-3">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h1 className="text-[15px] font-semibold truncate">Notepads</h1>
                  <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0">
                    {visibleNotepads.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Notepads layout"
                    className="flex items-center p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]"
                  >
                    <button
                      type="button"
                      onClick={() => handleTogglePadsViewMode('list')}
                      aria-label="List view"
                      aria-pressed={padsViewMode === 'list'}
                      className={`w-8 h-8 rounded-[10px] flex items-center justify-center transition-colors ${
                        padsViewMode === 'list'
                          ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                          : 'text-[#203151]/55 dark:text-[#F4F0E8]/55 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePadsViewMode('tile')}
                      aria-label="Tile view"
                      aria-pressed={padsViewMode === 'tile'}
                      className={`w-8 h-8 rounded-[10px] flex items-center justify-center transition-colors ${
                        padsViewMode === 'tile'
                          ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                          : 'text-[#203151]/55 dark:text-[#F4F0E8]/55 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNotepad(null);
                      setNotepadEditorOpen(true);
                    }}
                    className="h-9 px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:opacity-90 transition-opacity"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>New</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {showDriveReconnectBanner && (
                <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Cloud className="w-5 h-5 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
                    <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                      {queuedCount > 0
                        ? `Connect Google Drive to sync ${queuedCount} queued file${queuedCount === 1 ? '' : 's'}.`
                        : 'Connect Google Drive to sync photos, videos, and files across devices.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() => void handleConnectDrive()}
                    className="h-9 px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {driveBusy ? 'Connecting…' : 'Connect Drive'}
                  </button>
                </div>
              )}

              {visibleNotepads.length === 0 && (
                <div className="py-16 text-center px-6">
                  <h2 className="text-base font-semibold">No notepads yet</h2>
                  <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
                    Create your first notepad to organize notes, links, and files.
                  </p>
                </div>
              )}

              {notepadSections.map((section) => (
                <section key={section.key} className="space-y-2.5">
                  {section.title && (
                    <h2 className="px-1 text-xs font-semibold text-[#203151]/55 dark:text-[#F4F0E8]/55">
                      {section.title}
                    </h2>
                  )}
                  <div
                    className={
                      padsViewMode === 'tile' ? 'grid grid-cols-2 gap-3' : 'space-y-2'
                    }
                  >
                    {section.items.map((pad) => {
                      const privacyLabel =
                        pad.privacyMode === 'hidden'
                          ? 'Hidden'
                          : pad.privacyMode === 'locked'
                            ? 'Locked'
                            : null;

                      if (padsViewMode === 'tile') {
                        return (
                          <div
                            key={pad.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => selectNotepad(pad)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectNotepad(pad);
                              }
                            }}
                            className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 hover:bg-[#EFE9DC]/45 dark:hover:bg-[#2A2A2A] p-4 flex flex-col gap-3 min-h-[112px] cursor-pointer transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
                                style={{ backgroundColor: pad.color }}
                              >
                                {renderPadGlyph(pad)}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleTogglePinNotepad(pad);
                                }}
                                aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                                className={`w-9 h-9 -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center transition-colors ${
                                  pad.isPinned
                                    ? 'text-[#203151] dark:text-[#FFCB15] bg-[#203151]/8 dark:bg-[#FFCB15]/14'
                                    : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                }`}
                              >
                                <Pin className={`w-4 h-4 ${pad.isPinned ? 'fill-current' : ''}`} />
                              </button>
                            </div>
                            <div className="min-w-0 mt-auto">
                              <div className="text-[15px] font-semibold truncate">{pad.name}</div>
                              {privacyLabel && (
                                <div className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 mt-0.5">
                                  {privacyLabel}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={pad.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => selectNotepad(pad)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              selectNotepad(pad);
                            }
                          }}
                          className="w-full min-h-[60px] pl-4 pr-2 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 hover:bg-[#EFE9DC]/45 dark:hover:bg-[#2A2A2A] flex items-center gap-3 text-left cursor-pointer transition-colors"
                        >
                          <span
                            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: pad.color }}
                          >
                            {renderPadGlyph(pad)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-semibold truncate">{pad.name}</div>
                            {privacyLabel && (
                              <div className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
                                {privacyLabel}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleTogglePinNotepad(pad);
                            }}
                            aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                              pad.isPinned
                                ? 'text-[#203151] dark:text-[#FFCB15] bg-[#203151]/8 dark:bg-[#FFCB15]/14'
                                : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                            }`}
                          >
                            <Pin className={`w-4 h-4 ${pad.isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}

        {(activeTab === 'holding' || activeTab === 'notepads') && (
          <div
            className={
              showMobileNotepadsBrowser
                ? 'hidden md:flex flex-1 min-h-0 flex-col'
                : 'flex flex-1 min-h-0 flex-col'
            }
          >
            <NotepadStream
              notepad={activeNotepad}
              notes={notes}
            loading={notesLoading}
            hasMore={notesHasMore}
            loadingMore={loadingMoreNotes}
            isUnlocked={isNotepadUnlocked(activeNotepad)}
            driveConnected={driveConnected}
            uploadProgress={uploadProgress}
            searchOpen={inPadSearchOpen}
            searchQuery={inPadSearchQuery}
            onToggleSearch={setInPadSearchOpen}
            onSearchQueryChange={setInPadSearchQuery}
            onBack={activeTab === 'notepads' ? () => setMobileShowStream(false) : undefined}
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
            onEditNotepad={() => {
              setEditingNotepad(activeNotepad);
              setNotepadEditorOpen(true);
            }}
            onChangePrivacyMode={(mode) => handleChangeNotepadPrivacyMode(activeNotepad, mode)}
            onRequestDeleteNotepad={() =>
              setConfirmDelete({ type: 'notepad', notepad: activeNotepad })
            }
            onLoadMore={() => void handleLoadMoreNotes()}
            onSendNote={(text, files) => sendNoteToPad(activeNotepad.id, text, files, 'composer')}
            onSaveEditNote={async (noteId, text) => {
              const existingNote = notes.find((n) => n.id === noteId);
              if (existingNote && existingNote.text === text) return;
              const links = extractLinks(text);
              const now = Date.now();
              const nextRevisions: NoteRevision[] | undefined =
                activeNotepad.keepRevisionHistory && existingNote
                  ? [
                      ...(existingNote.revisions || []),
                      { text: existingNote.text, savedAt: now, kind: 'edit' as const },
                    ].slice(-MAX_REVISIONS_PER_NOTE)
                  : undefined;
              await updateNoteText(user.uid, noteId, text, links, nextRevisions);
              setNotes((prev) =>
                prev.map((n) =>
                  n.id === noteId
                    ? {
                        ...n,
                        text,
                        links,
                        updatedAt: now,
                        ...(nextRevisions !== undefined ? { revisions: nextRevisions } : {}),
                      }
                    : n
                )
              );
              setUnlockedNotesCache((prev) =>
                prev.map((n) =>
                  n.id === noteId ? { ...n, text, links, updatedAt: now } : n
                )
              );
              if (nextRevisions !== undefined) {
                showToast('Saved · revision recorded');
              }
            }}
            onRestoreNoteRevision={async (note: NoteItem, revision: NoteRevision) => {
              if (note.text === revision.text) return;
              const links = extractLinks(revision.text);
              const now = Date.now();
              const nextRevisions: NoteRevision[] = [
                ...(note.revisions || []),
                { text: note.text, savedAt: now, kind: 'restore' as const },
              ].slice(-MAX_REVISIONS_PER_NOTE);
              await updateNoteText(user.uid, note.id, revision.text, links, nextRevisions);
              setNotes((prev) =>
                prev.map((n) =>
                  n.id === note.id
                    ? {
                        ...n,
                        text: revision.text,
                        links,
                        revisions: nextRevisions,
                        updatedAt: now,
                      }
                    : n
                )
              );
              setUnlockedNotesCache((prev) =>
                prev.map((n) =>
                  n.id === note.id
                    ? { ...n, text: revision.text, links, updatedAt: now }
                    : n
                )
              );
              showToast('Restored previous version');
            }}
            onRequestMoveNote={(note) => setMoveTargetNote(note)}
            onRequestDeleteNote={(note) => setConfirmDelete({ type: 'note', note })}
            onToggleDeadLink={(note, url) => void handleToggleDeadLink(note, url)}
            onBulkCleanupLinks={handleBulkCleanupLinks}
            onOpenAttachment={(note, attachment) => setViewerTarget({ note, attachment })}
            onRetryQueue={() => void flushMediaQueue()}
            migratingLinks={migratingLinks}
            biometricActive={biometricEnabled && biometricStatus.isAvailable && hasPinConfigured}
            defaultLinkViewMode={defaultDailyView ? 'daily' : 'split'}
            backHandlerRef={streamBackHandlerRef}
            />
          </div>
        )}
      </main>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] px-4 py-2.5 text-sm font-medium shadow-lg text-center leading-snug max-w-[min(92vw,28rem)] break-words animate-sheet-up"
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
        biometricAvailable={biometricEnabled && biometricStatus.isAvailable && hasPinConfigured}
        biometricBusy={biometricBusy}
        biometricLabel={biometricStatus.label}
        onRequestBiometric={() => void handleBiometricUnlock()}
        onSubmitPin={(pin) => void handlePinSubmit(pin)}
        onClose={() => setPinModalOpen(false)}
      />

      <NotepadEditorModal
        open={notepadEditorOpen}
        editingNotepad={editingNotepad}
        busy={savingNotepad}
        onSave={(data) => void handleSaveNotepad(data)}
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
        driveState={driveState}
        driveBusy={driveBusy}
        queuedCount={queuedCount}
        flushingQueue={flushingQueue}
        isPrivateRevealed={isPrivateRevealed}
        biometricStatus={biometricStatus}
        biometricEnabled={biometricEnabled}
        biometricToggleBusy={biometricToggleBusy}
        defaultDailyView={defaultDailyView}
        padsViewMode={padsViewMode}
        autoSplitLinks={autoSplitLinks}
        openHoldingOnShare={openHoldingOnShare}
        galleryIncludePrivate={galleryIncludePrivate}
        onToggleBiometric={(enabled) => void handleToggleBiometric(enabled)}
        onChangeTheme={(themePreference) => {
          void updateVaultPreferences(user.uid, { themePreference }, settings).then(setSettings);
        }}
        onChangeAutoLock={(autoLockMinutes: AutoLockMinutes) => {
          void updateVaultPreferences(user.uid, { autoLockMinutes }, settings).then(setSettings);
        }}
        onToggleLockOnHide={(lockOnHide) => {
          void updateVaultPreferences(user.uid, { lockOnHide }, settings).then(setSettings);
        }}
        onToggleDefaultDailyView={handleToggleDefaultDailyView}
        onTogglePadsViewMode={handleTogglePadsViewMode}
        onToggleAutoSplitLinks={handleToggleAutoSplitLinks}
        onToggleOpenHoldingOnShare={handleToggleOpenHoldingOnShare}
        onToggleGalleryIncludePrivate={setGalleryIncludePrivate}
        onConnectDrive={() => void handleConnectDrive()}
        onDisconnectDrive={() => {
          clearInMemoryDriveToken({ nextState: 'disconnected', disableAutoConnect: true });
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
