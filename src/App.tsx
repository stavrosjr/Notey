import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BiometryType } from '@capgo/capacitor-native-biometric';
import type { User } from 'firebase/auth';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Cloud,
  Compass,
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
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NotepadStream } from './components/NotepadStream';

const ConfirmModal = lazy(() =>
  import('./components/ConfirmModal').then((m) => ({ default: m.ConfirmModal }))
);
const DesignsView = lazy(() =>
  import('./components/DesignsView').then((m) => ({ default: m.DesignsView }))
);
const DrawingPadModal = lazy(() =>
  import('./components/DrawingPadModal').then((m) => ({ default: m.DrawingPadModal }))
);
import type { DrawingInitialImage } from './components/DrawingPadModal';
const MediaViewerModal = lazy(() =>
  import('./components/MediaViewerModal').then((m) => ({ default: m.MediaViewerModal }))
);
const MoveNotepadSheet = lazy(() =>
  import('./components/MoveNotepadSheet').then((m) => ({ default: m.MoveNotepadSheet }))
);
const MoveSheet = lazy(() =>
  import('./components/MoveSheet').then((m) => ({ default: m.MoveSheet }))
);
import type { PadPickerMode } from './components/MoveSheet';
const NotepadEditorModal = lazy(() =>
  import('./components/NotepadEditorModal').then((m) => ({ default: m.NotepadEditorModal }))
);
const OverallSearchView = lazy(() =>
  import('./components/OverallSearchView').then((m) => ({ default: m.OverallSearchView }))
);
const PinModal = lazy(() =>
  import('./components/PinModal').then((m) => ({ default: m.PinModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const SignedOutScreen = lazy(() =>
  import('./components/SignedOutScreen').then((m) => ({ default: m.SignedOutScreen }))
);
const UnlockedGallery = lazy(() =>
  import('./components/UnlockedGallery').then((m) => ({ default: m.UnlockedGallery }))
);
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
  MAX_LINKS_PER_NOTE,
  MAX_REVISIONS_PER_NOTE,
  OPEN_HOLDING_ON_SHARE_STORAGE_KEY,
  PADS_VIEW_MODE_STORAGE_KEY,
  SESSION_HINT_STORAGE_KEY,
  THEME_PREFERENCE_STORAGE_KEY,
  toLocalDateKey,
} from './lib/constants';
import {
  buildNoteyBackupPayload,
  triggerBackupFileDownload,
} from './lib/backupExport';
import {
  chunkFilesForNotes,
  combineSharedText,
  readPendingNativeShares,
  subscribeNativeShareReceived,
} from './lib/shareIntent';
import { derivePinHash, verifyPin } from './lib/crypto';
import { getNotepadThemeStyle } from './lib/notepadColors';
import {
  clearDrivePreviewCache,
  deleteDriveFile,
  DriveNotConnectedError,
  DriveUnauthorizedError,
  fetchDriveFileBlob,
  findOrCreateVaultFolder,
  uploadBlobToDrive,
} from './lib/drive';
import { getCachedImageBlob, putCachedImageBlob } from './lib/imageCache';
import {
  buildPublishedDesignSummary,
  createEmptyDesignPayload,
  deleteDesignDraftAll,
  duplicateDesignDraftAll,
  hydrateDesignDraftPayload,
  saveDesignDraftAll,
  type DesignStarterPreset,
} from './lib/designDrafts';
import {
  clearInMemoryDriveToken,
  connectGoogleDriveAccess,
  getDriveConnectionState,
  isDriveTokenExpiringSoon,
  isSilentDriveRefreshInCooldown,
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
  fetchNoteCountsForNotepads,
  fetchUnlockedNotesForSearchAndGallery,
  getNoteById,
  listDesignDrafts,
  listNotepads,
  listNotesForNotepad,
  moveNoteToNotepad,
  moveNotesBatch,
  readCachedVaultAndHolding,
  renameDesignDraftMeta,
  replaceNoteWithSplitLinks,
  updateDesignDraftMeta,
  updateNoteAttachments,
  updateNoteDeadLinks,
  updateNotesDeadLinksBatch,
  updateNoteImportant,
  updateNotesImportantBatch,
  updateNotePinned,
  updateNotesPinnedBatch,
  updateNotepad,
  updateNotepadPinned,
  updateNotepadPrivacyMode,
  updateNotepadSections,
  updateNotesSectionBatch,
  updateNoteRevisions,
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
  isLinkFlaggedDead,
  isStandaloneLinkNote,
  stripLinksFromText,
} from './lib/links';
import { hasCodeBlock } from './lib/markdown';
import { measureMediaDimensions } from './lib/mediaUtils';
import { computeNotepadMergePlan } from './lib/notepadSections';
import {
  consumeStagedPwaShares,
  enqueueMediaBlob,
  getLocalDesignDraft,
  getQueuedMediaItem,
  listQueuedMediaForUser,
  removeQueuedMedia,
  removeQueuedMediaForNote,
  updateQueuedMediaStatus,
} from './lib/offlineQueue';
import type {
  ActiveTab,
  AutoLockMinutes,
  DesignDraftMeta,
  DesignDraftPayload,
  NoteAttachment,
  Notepad,
  NotepadSection,
  NotepadsViewMode,
  NoteItem,
  NoteRevision,
  NoteSource,
  PrivacyMode,
  ThemePreference,
  VaultSettings,
} from './types/notey';

type PendingDeleteTarget =
  | { type: 'notes'; notes: NoteItem[] }
  | { type: 'attachment'; note: NoteItem; attachment: NoteAttachment }
  | { type: 'notepad'; notepad: Notepad }
  | { type: 'design'; design: DesignDraftMeta }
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
  const [hasSessionHint] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SESSION_HINT_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [settings, setSettings] = useState<VaultSettings | null>(null);
  const [notepads, setNotepads] = useState<Notepad[]>([]);
  const [bootstrapping, setBootstrapping] = useState(false);
  const skipNextNotesFetchKeyRef = useRef<string | null>(null);
  const activeTabRef = useRef<ActiveTab>('holding');
  const activeNotepadIdRef = useRef<string>(HOLDING_AREA_ID);

  const [activeTab, setActiveTab] = useState<ActiveTab>('holding');
  const [activeNotepadId, setActiveNotepadId] = useState<string>(HOLDING_AREA_ID);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const pendingSectionIdOnSwitchRef = useRef<string | null>(null);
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
  const [noteCountsById, setNoteCountsById] = useState<Record<string, number>>({});
  const fetchedCountIdsRef = useRef<Set<string>>(new Set());
  const lastOnlineForCountsRef = useRef<boolean>(false);

  const [designDrafts, setDesignDrafts] = useState<DesignDraftMeta[]>([]);
  const [designsLoading, setDesignsLoading] = useState(false);
  const [designsBusyId, setDesignsBusyId] = useState<string | null>(null);
  const [designPadOpen, setDesignPadOpen] = useState(false);
  const [activeDesignPayload, setActiveDesignPayload] = useState<DesignDraftPayload | null>(null);
  const [activeDesignMeta, setActiveDesignMeta] = useState<DesignDraftMeta | null>(null);
  const [pendingPublishDesign, setPendingPublishDesign] = useState<{
    payload: DesignDraftPayload;
    meta: DesignDraftMeta;
    file: File;
  } | null>(null);
  const [publishingDesignBusy, setPublishingDesignBusy] = useState(false);
  const [editingImage, setEditingImage] = useState<{
    note: NoteItem;
    initialImage: DrawingInitialImage;
  } | null>(null);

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
      return window.localStorage.getItem(AUTO_SPLIT_LINKS_STORAGE_KEY) === '1';
    } catch {
      return false;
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
  const [driveReconnectSettled, setDriveReconnectSettled] = useState(false);
  const driveConnected = driveState === 'connected';
  const willAutoReconnectDrive =
    Boolean(user && settings && isOnline) &&
    !driveConnected &&
    Boolean(user && settings && shouldAutoReconnectDrive(user.uid, Boolean(settings.driveFolderId)));
  const showDriveReconnectBanner =
    !driveConnected &&
    driveState !== 'reconnecting' &&
    (!willAutoReconnectDrive || driveReconnectSettled);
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
  const designsBackHandlerRef = useRef<(() => boolean) | null>(null);
  const designPadBackHandlerRef = useRef<(() => boolean) | null>(null);
  const imageEditBackHandlerRef = useRef<(() => boolean) | null>(null);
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
  const [notepadEditorDefaultType, setNotepadEditorDefaultType] = useState<'standard' | 'draft'>('standard');
  const [editingNotepad, setEditingNotepad] = useState<Notepad | null>(null);
  const [savingNotepad, setSavingNotepad] = useState(false);

  const [moveTargetNotes, setMoveTargetNotes] = useState<NoteItem[]>([]);
  const [padPickerMode, setPadPickerMode] = useState<PadPickerMode>('move');
  const [movingNote, setMovingNote] = useState(false);

  const [mergeSourcePad, setMergeSourcePad] = useState<Notepad | null>(null);
  const [mergeSourceNotes, setMergeSourceNotes] = useState<NoteItem[]>([]);
  const [mergeSourceLoading, setMergeSourceLoading] = useState(false);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [removeEmptyPadPrompt, setRemoveEmptyPadPrompt] = useState<{
    sourcePad: Notepad;
    targetPadName: string;
    movedCount: number;
  } | null>(null);
  const [removingEmptyPad, setRemovingEmptyPad] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportBusyFormat, setExportBusyFormat] = useState<'json' | 'markdown' | null>(null);
  const [viewerTarget, setViewerTarget] = useState<{
    note: NoteItem;
    attachment: NoteAttachment;
  } | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<PendingDeleteTarget>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingDeleteRef = useRef<{
    uid: string;
    notes: NoteItem[];
    token: string;
    timerId: number;
  } | null>(null);

  const showToast = useCallback(
    (
      message: string,
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      setToast({
        message,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const duration = options?.durationMs ?? (options?.actionLabel ? 6000 : 3200);
      toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
    },
    []
  );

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

  const visibleNotepadIdsKey = useMemo(
    () =>
      visibleNotepads
        .map((p) => p.id)
        .sort()
        .join(','),
    [visibleNotepads]
  );

  const adjustNoteCounts = useCallback((deltas: Record<string, number>) => {
    const entries = Object.entries(deltas).filter(([, delta]) => delta !== 0);
    if (entries.length === 0) return;
    setNoteCountsById((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [padId, delta] of entries) {
        if (prev[padId] === undefined && delta < 0) continue;
        const updated = Math.max(0, (prev[padId] ?? 0) + delta);
        if (prev[padId] !== updated) {
          next[padId] = updated;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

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

  useEffect(() => {
    activeTabRef.current = activeTab;
    activeNotepadIdRef.current = activeNotepadId;
  }, [activeTab, activeNotepadId]);

  useEffect(() => {
    setActiveSectionId(pendingSectionIdOnSwitchRef.current);
    pendingSectionIdOnSwitchRef.current = null;
  }, [activeNotepadId]);

  // Theme sync (light / dark / system) + persist for pre-paint script
  useEffect(() => {
    const pref: ThemePreference = settings?.themePreference || 'system';
    if (settings?.themePreference) {
      try {
        window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, pref);
      } catch {
        // Ignore storage errors
      }
    }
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
      try {
        window.localStorage.setItem(SESSION_HINT_STORAGE_KEY, u ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (!u) {
        autoReconnectAttemptedUidRef.current = null;
        skipNextNotesFetchKeyRef.current = null;
        setDriveReconnectSettled(false);
        setSettings(null);
        setNotepads([]);
        setNotes([]);
        setUnlockedNotesCache([]);
        setGalleryIncludePrivate(false);
        setGalleryPrivateNotes([]);
        setNoteCountsById({});
        fetchedCountIdsRef.current.clear();
        setDesignDrafts([]);
        setDesignPadOpen(false);
        setActiveDesignPayload(null);
        setActiveDesignMeta(null);
        setPendingPublishDesign(null);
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

  // Check native Android biometric availability after first paint so startup stays snappy
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (!active) return;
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
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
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

  // Defer silent Google Drive reconnect until the UI and notes are interactive.
  useEffect(() => {
    if (!user || !settings || bootstrapping || !isOnline) return;
    if (autoReconnectAttemptedUidRef.current === user.uid) return;

    const shouldReconnect =
      !driveConnected && shouldAutoReconnectDrive(user.uid, Boolean(settings.driveFolderId));
    if (!shouldReconnect) {
      autoReconnectAttemptedUidRef.current = user.uid;
      setDriveReconnectSettled(true);
      return;
    }

    let cancelled = false;
    const runReconnect = () => {
      if (cancelled) return;
      autoReconnectAttemptedUidRef.current = user.uid;
      void refreshGoogleDriveAccessSilently({ keepConnectedOnFailure: false }).finally(() => {
        if (!cancelled) setDriveReconnectSettled(true);
      });
    };

    const idleWin = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof idleWin.requestIdleCallback === 'function') {
      const idleId = idleWin.requestIdleCallback(runReconnect, { timeout: 600 });
      return () => {
        cancelled = true;
        idleWin.cancelIdleCallback?.(idleId);
      };
    }

    const timer = window.setTimeout(runReconnect, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user, settings, bootstrapping, isOnline, driveConnected]);

  useEffect(() => {
    if (!user || !settings) return;
    const maybeRenewOnResume = () => {
      if (!Capacitor.isNativePlatform()) return;
      if (biometricBusyRef.current || !navigator.onLine) return;
      if (!shouldAutoReconnectDrive(user.uid, Boolean(settings.driveFolderId))) return;
      if (getDriveConnectionState() === 'needs_reconnect') return;
      if (isSilentDriveRefreshInCooldown()) return;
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
      if (editingImage) {
        if (imageEditBackHandlerRef.current?.()) {
          return true;
        }
        setEditingImage(null);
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
      if (pendingPublishDesign) {
        setPendingPublishDesign(null);
        return true;
      }
      if (removeEmptyPadPrompt) {
        if (!removingEmptyPad) setRemoveEmptyPadPrompt(null);
        return true;
      }
      if (mergeSourcePad) {
        if (!mergeBusy) setMergeSourcePad(null);
        return true;
      }
      if (moveTargetNotes.length > 0) {
        setMoveTargetNotes([]);
        return true;
      }
      if (designPadOpen) {
        if (designPadBackHandlerRef.current?.()) {
          return true;
        }
        setDesignPadOpen(false);
        return true;
      }
      if (designsBackHandlerRef.current?.()) {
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
      if (activeTab === 'search' || activeTab === 'gallery') {
        setActiveTab('notepads');
        setMobileShowStream(false);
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

  // Cache-first vault + Holding Area hydration, followed by parallel background sync
  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    let cancelled = false;

    const maybeAutoSplitNotes = async (
      padId: string,
      loadedNotes: NoteItem[]
    ): Promise<NoteItem[]> => {
      if (!autoSplitLinks || migratedPadsRef.current.has(padId)) return loadedNotes;
      migratedPadsRef.current.add(padId);
      const bulkNotes = loadedNotes.filter(
        (n) =>
          n.attachments.length === 0 &&
          !hasCodeBlock(n.text) &&
          extractAllLinks(n.text).length >= 2
      );
      if (bulkNotes.length === 0) return loadedNotes;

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
        let splitDelta = 0;
        for (const n of loadedNotes) {
          const rep = replacementsByOldId.get(n.id);
          if (rep) {
            nextNotes.push(...rep);
            splitDelta += rep.length - 1;
          } else {
            nextNotes.push(n);
          }
        }
        if (splitDelta !== 0) {
          adjustNoteCounts({ [padId]: splitDelta });
        }
        if (totalLinksSplit > 0) {
          showToast(`Split ${totalLinksSplit} links into individual messages`);
        }
        return nextNotes;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not split older links.');
        return loadedNotes;
      } finally {
        setMigratingLinks(false);
      }
    };

    const syncFromServer = async (hydratedFromCache: boolean) => {
      try {
        const [{ settings: s, notepads: pads }, holdingRes] = await Promise.all([
          ensureVaultBootstrap(uid),
          listNotesForNotepad(uid, HOLDING_AREA_ID, null),
        ]);
        if (cancelled) return;

        setSettings(s);
        setNotepads(pads);
        setActiveNotepadId((curr) =>
          pads.some((p) => p.id === curr) ? curr : HOLDING_AREA_ID
        );

        const stillViewingHolding = activeNotepadIdRef.current === HOLDING_AREA_ID;
        if (stillViewingHolding) {
          skipNextNotesFetchKeyRef.current = `${uid}:${HOLDING_AREA_ID}`;
          const finalNotes = await maybeAutoSplitNotes(HOLDING_AREA_ID, holdingRes.notes);
          if (cancelled) return;
          if (activeNotepadIdRef.current === HOLDING_AREA_ID) {
            setNotes(finalNotes);
            setNotesCursor(holdingRes.lastDoc);
            setNotesHasMore(holdingRes.hasMore);
            setNotesLoading(false);
          }
        }

        // Count queued offline items & warm design drafts silently in the background.
        void refreshQueuedCount(uid);
        void listDesignDrafts(uid)
          .then((list) => {
            if (!cancelled) setDesignDrafts(list);
          })
          .catch(() => {});
      } catch (err) {
        if (!cancelled && !hydratedFromCache) {
          showToast(err instanceof Error ? err.message : 'Could not load Notey.');
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    };

    setBootstrapping(true);
    void readCachedVaultAndHolding(uid).then((cached) => {
      if (cancelled) return;
      if (cached) {
        skipNextNotesFetchKeyRef.current = `${uid}:${HOLDING_AREA_ID}`;
        setSettings(cached.settings);
        setNotepads(cached.notepads);
        setActiveNotepadId((curr) =>
          cached.notepads.some((p) => p.id === curr) ? curr : HOLDING_AREA_ID
        );
        setNotes(cached.holdingNotes);
        setNotesCursor(cached.holdingLastDoc);
        setNotesHasMore(cached.holdingHasMore);
        setNotesLoading(false);
        setBootstrapping(false);
        void syncFromServer(true);
      } else {
        void syncFromServer(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [user, refreshQueuedCount, showToast, adjustNoteCounts]);

  // Fetch server-side note counts for visible notepads (re-runs for newly revealed pads or reconnect)
  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !visibleNotepadIdsKey) return;

    const cameBackOnline = isOnline && !lastOnlineForCountsRef.current;
    lastOnlineForCountsRef.current = isOnline;
    if (!isOnline) return;

    const visibleIds = visibleNotepadIdsKey.split(',').filter(Boolean);
    const idsToFetch = cameBackOnline
      ? visibleIds
      : visibleIds.filter((id) => !fetchedCountIdsRef.current.has(id));
    if (idsToFetch.length === 0) return;

    let cancelled = false;
    void fetchNoteCountsForNotepads(uid, idsToFetch).then((fetched) => {
      if (cancelled) return;
      const fetchedIds = Object.keys(fetched);
      if (fetchedIds.length === 0) return;
      for (const id of fetchedIds) {
        fetchedCountIdsRef.current.add(id);
      }
      setNoteCountsById((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [id, count] of Object.entries(fetched)) {
          if (prev[id] !== count) {
            next[id] = count;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, isOnline, visibleNotepadIdsKey]);

  // Load notes for active notepad when switching notepads or unlocking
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
              let splitDelta = 0;
              for (const n of currentNotes) {
                const rep = replacementsByOldId.get(n.id);
                if (rep) {
                  nextNotes.push(...rep);
                  splitDelta += rep.length - 1;
                } else {
                  nextNotes.push(n);
                }
              }
              currentNotes = nextNotes;
              setNotes(nextNotes);
              if (splitDelta !== 0) {
                adjustNoteCounts({ [pad.id]: splitDelta });
              }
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

        if (!res.hasMore) {
          fetchedCountIdsRef.current.add(pad.id);
          const exactCount = currentNotes.length;
          setNoteCountsById((prev) =>
            prev[pad.id] === exactCount ? prev : { ...prev, [pad.id]: exactCount }
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load notes.');
      } finally {
        setNotesLoading(false);
      }
    },
    [isNotepadUnlocked, autoSplitLinks, adjustNoteCounts, showToast]
  );

  useEffect(() => {
    if (!user || !activeNotepad) return;
    const fetchKey = `${user.uid}:${activeNotepad.id}`;
    if (skipNextNotesFetchKeyRef.current === fetchKey) {
      skipNextNotesFetchKeyRef.current = null;
      return;
    }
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

  const loadDesignDrafts = useCallback(async () => {
    if (!user) return;
    setDesignsLoading(true);
    try {
      const items = await listDesignDrafts(user.uid);
      setDesignDrafts(items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load designs.');
    } finally {
      setDesignsLoading(false);
    }
  }, [user, showToast]);

  useEffect(() => {
    if (user && activeTab === 'designs') {
      void loadDesignDrafts();
    }
  }, [user, activeTab, loadDesignDrafts]);

  const flushMediaQueue = useCallback(async (opts?: { manual?: boolean }) => {
    if (!user || !settings || flushingQueue) return;
    if (!isOnline) {
      if (opts?.manual) showToast('You are offline — queued files will upload when back online.');
      return;
    }
    if (!driveConnected) {
      if (opts?.manual) showToast('Connect Google Drive in Settings to upload queued files.');
      return;
    }
    setFlushingQueue(true);
    try {
      const queued = await listQueuedMediaForUser(user.uid);
      if (queued.length === 0) {
        if (opts?.manual) showToast('No queued local files found to upload.');
        return;
      }

      let folderId = settings.driveFolderId;
      folderId = await findOrCreateVaultFolder(folderId);
      if (folderId !== settings.driveFolderId) {
        await updateVaultDriveFolderId(user.uid, folderId);
        setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
      }

      let syncedCount = 0;
      let lastError: string | null = null;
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

          // Look up the note in local state first, then fall back to Firestore so
          // uploads never get dropped when the user is viewing a different notepad.
          const noteSnap =
            notes.find((n) => n.id === item.noteId) ??
            unlockedNotesCache.find((n) => n.id === item.noteId) ??
            galleryPrivateNotes.find((n) => n.id === item.noteId) ??
            (await getNoteById(user.uid, item.noteId));

          if (noteSnap) {
            const nextAtts: NoteAttachment[] = noteSnap.attachments.map((att) => {
              if (att.id !== item.attachmentId) return att;
              const { localQueueId: _removed, ...rest } = att;
              void _removed;
              return {
                ...rest,
                driveFileId: uploaded.id,
                syncStatus: 'synced' as const,
                sizeBytes: uploaded.sizeBytes,
              };
            });
            await updateNoteAttachments(user.uid, item.noteId, nextAtts);
            setNotes((prev) =>
              prev.map((n) => (n.id === item.noteId ? { ...n, attachments: nextAtts } : n))
            );
            setUnlockedNotesCache((prev) =>
              prev.map((n) => (n.id === item.noteId ? { ...n, attachments: nextAtts } : n))
            );
            setGalleryPrivateNotes((prev) =>
              prev.map((n) => (n.id === item.noteId ? { ...n, attachments: nextAtts } : n))
            );
            setViewerTarget((prev) => {
              if (!prev || prev.note.id !== item.noteId) return prev;
              const updatedAtt = nextAtts.find((a) => a.id === prev.attachment.id);
              return updatedAtt
                ? { note: { ...prev.note, attachments: nextAtts }, attachment: updatedAtt }
                : prev;
            });
          }

          // Safe to remove local blob only after Firestore updated (or note was confirmed deleted).
          await removeQueuedMedia(item.id);
          setUploadProgress((prev) => {
            if (!(item.id in prev)) return prev;
            const next = { ...prev };
            delete next[item.id];
            return next;
          });
          syncedCount += 1;
        } catch (err) {
          if (err instanceof DriveUnauthorizedError || err instanceof DriveNotConnectedError) {
            await updateQueuedMediaStatus(item.id, 'queued');
            showToast(err.message);
            break;
          }
          const msg = err instanceof Error ? err.message : 'Upload failed';
          lastError = msg;
          await updateQueuedMediaStatus(item.id, 'error', msg);
        }
      }
      await refreshQueuedCount(user.uid);
      if (syncedCount > 0) {
        showToast(`Synced ${syncedCount} queued file${syncedCount === 1 ? '' : 's'} to Drive`);
      } else if (lastError) {
        showToast(lastError);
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
  }, [
    user,
    settings,
    driveConnected,
    isOnline,
    flushingQueue,
    notes,
    unlockedNotesCache,
    galleryPrivateNotes,
    refreshQueuedCount,
    showToast,
  ]);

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
      source: NoteSource = 'composer',
      sectionId?: string,
      splitLinksOverride?: boolean
    ) => {
      if (!user || !settings) return;
      const cleanSectionId = sectionId && sectionId.trim().length > 0 ? sectionId : undefined;
      const noteId = generateSafeId('nt');
      const links = extractLinks(text);
      const attachments: NoteAttachment[] = [];

      const limitedFiles = files.slice(0, MAX_ATTACHMENTS_PER_NOTE);

      // Mass link paste (2+ URLs, no attachments, no code block): split into standalone single-link messages
      const shouldSplitLinks = splitLinksOverride ?? autoSplitLinks;
      if (shouldSplitLinks && limitedFiles.length === 0 && !hasCodeBlock(text)) {
        const allLinks = extractAllLinks(text);
        if (allLinks.length >= 2) {
          const remainder = stripLinksFromText(text);
          const batchInputs: BatchNoteInput[] = [];
          if (remainder.length > 0) {
            batchInputs.push({
              notepadId: targetNotepadId,
              ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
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
              ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
              text: url,
              links: [url],
              attachments: [],
              source,
            });
          }

          const createdItems = await createNotesBatch(user.uid, batchInputs);
          adjustNoteCounts({ [targetNotepadId]: createdItems.length });
          if (activeNotepadId === targetNotepadId) {
            setNotes((prev) => [...prev, ...createdItems]);
          }
          if (unlockedStandardPadIds.includes(targetNotepadId)) {
            setUnlockedNotesCache((prev) => [...createdItems.slice().reverse(), ...prev]);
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
      let driveUploadError: string | null = null;

      if (limitedFiles.length > 0 && driveConnected && isOnline) {
        try {
          folderId = await findOrCreateVaultFolder(folderId);
          if (folderId !== settings.driveFolderId) {
            await updateVaultDriveFolderId(user.uid, folderId);
            setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          }
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) {
            driveUploadError = err.message;
          } else {
            driveUploadError = err instanceof Error ? err.message : 'Could not access Google Drive folder.';
          }
          folderId = undefined;
        }
      }

      for (const file of limitedFiles) {
        const attId = generateSafeId('att');
        const kind = inferAttachmentKind(file.type || '', file.name);
        const dims = await measureMediaDimensions(file, kind);
        const dimFields = {
          ...(typeof dims.width === 'number' && dims.width > 0 ? { width: dims.width } : {}),
          ...(typeof dims.height === 'number' && dims.height > 0 ? { height: dims.height } : {}),
        };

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
              ...dimFields,
              syncStatus: 'synced',
            });
            continue;
          } catch (err) {
            if (err instanceof DriveUnauthorizedError) {
              clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
              driveUploadError = 'Drive session expired — file staged locally.';
            } else {
              driveUploadError = err instanceof Error ? err.message : 'Drive upload failed.';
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
          ...dimFields,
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
          ...dimFields,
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
        ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
        text,
        links,
        attachments,
        source,
      });

      adjustNoteCounts({ [targetNotepadId]: 1 });
      if (activeNotepadId === targetNotepadId) {
        setNotes((prev) => [...prev, created]);
      }
      if (unlockedStandardPadIds.includes(targetNotepadId)) {
        setUnlockedNotesCache((prev) => [created, ...prev]);
      }
      await refreshQueuedCount(user.uid);
      if (attachments.some((a) => a.syncStatus === 'queued')) {
        showToast(
          driveUploadError
            ? `Saved locally — ${driveUploadError}`
            : driveConnected
              ? 'Saved offline — queued for Drive upload'
              : 'Saved locally — connect Drive to sync media'
        );
      } else if (isSingleDup) {
        showToast('Saved — flagged as duplicate');
      }
      return created;
    },
    [
      user,
      settings,
      driveConnected,
      isOnline,
      activeNotepadId,
      notes,
      autoSplitLinks,
      unlockedStandardPadIds,
      adjustNoteCounts,
      refreshQueuedCount,
      showToast,
    ]
  );

  const handleOpenImageEditor = useCallback(
    async (note: NoteItem, attachment: NoteAttachment) => {
      if (!user || attachment.kind !== 'image') return;
      const pad = notepadsById[note.notepadId];
      if (pad && pad.privacyMode !== 'standard' && !unlockedNotepadIds.has(pad.id) && !isPrivateRevealed) {
        showToast('Unlock this notepad first to edit its images.');
        return;
      }
      try {
        let blob: Blob | null = null;
        if (attachment.localQueueId) {
          const queued = await getQueuedMediaItem(attachment.localQueueId);
          if (queued) blob = queued.blob;
        }
        if (!blob && attachment.driveFileId) {
          blob = await getCachedImageBlob(attachment.driveFileId);
        }
        if (!blob && attachment.driveFileId) {
          if (!driveConnected) {
            showToast('Connect Google Drive to load this image for editing.');
            return;
          }
          blob = await fetchDriveFileBlob(attachment.driveFileId);
          void putCachedImageBlob(
            attachment.driveFileId,
            blob,
            attachment.mimeType || blob.type
          );
        }
        if (!blob) {
          showToast('Image file is unavailable locally or in Google Drive.');
          return;
        }
        setViewerTarget(null);
        setEditingImage({
          note,
          initialImage: {
            noteId: note.id,
            attachment,
            blob,
            key: `${note.id}:${attachment.id}:${Date.now()}`,
          },
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not open image for editing.');
      }
    },
    [user, notepadsById, unlockedNotepadIds, isPrivateRevealed, driveConnected, showToast]
  );

  const handleSaveOverEditedImage = useCallback(
    async (file: File, target: { noteId: string; attachment: NoteAttachment }) => {
      if (!user || !settings) return;
      const sourceNote =
        notes.find((n) => n.id === target.noteId) ||
        unlockedNotesCache.find((n) => n.id === target.noteId) ||
        editingImage?.note;
      if (!sourceNote) {
        throw new Error('Could not find the original note.');
      }
      const dims = await measureMediaDimensions(file, 'image');
      const dimFields = {
        ...(typeof dims.width === 'number' && dims.width > 0 ? { width: dims.width } : {}),
        ...(typeof dims.height === 'number' && dims.height > 0 ? { height: dims.height } : {}),
      };
      const newAttId = generateSafeId('att');
      let nextAttachment: NoteAttachment | null = null;
      let folderId = settings.driveFolderId;

      if (driveConnected && isOnline) {
        try {
          folderId = await findOrCreateVaultFolder(folderId);
          if (folderId !== settings.driveFolderId) {
            await updateVaultDriveFolderId(user.uid, folderId);
            setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          }
          const tempQueueId = generateSafeId('q');
          const uploaded = await uploadBlobToDrive(
            file,
            file.name,
            file.type || 'image/png',
            folderId,
            (pct) => {
              setUploadProgress((prev) => ({ ...prev, [tempQueueId]: pct }));
            }
          );
          nextAttachment = {
            id: newAttId,
            name: uploaded.name,
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes,
            kind: 'image',
            driveFileId: uploaded.id,
            ...dimFields,
            syncStatus: 'synced',
          };
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) {
            clearInMemoryDriveToken({ nextState: 'needs_reconnect' });
          }
        }
      }

      if (!nextAttachment) {
        const queueId = generateSafeId('q');
        await enqueueMediaBlob({
          id: queueId,
          ownerUid: user.uid,
          noteId: sourceNote.id,
          attachmentId: newAttId,
          notepadId: sourceNote.notepadId,
          name: file.name,
          mimeType: file.type || 'image/png',
          sizeBytes: file.size,
          kind: 'image',
          ...dimFields,
          blob: file,
          status: 'queued',
          attempts: 0,
          createdAt: Date.now(),
        });
        nextAttachment = {
          id: newAttId,
          name: file.name,
          mimeType: file.type || 'image/png',
          sizeBytes: file.size,
          kind: 'image',
          localQueueId: queueId,
          ...dimFields,
          syncStatus: 'queued',
        };
        await refreshQueuedCount(user.uid);
      }

      // Replace only the targeted attachment (keep any other attachments in combined notes).
      // Keep the previous Drive file untouched as a backup.
      const nextAttachments = sourceNote.attachments.map((att) =>
        att.id === target.attachment.id ? nextAttachment! : att
      );
      await updateNoteAttachments(user.uid, sourceNote.id, nextAttachments);

      const now = Date.now();
      const pad = notepadsById[sourceNote.notepadId];
      let nextRevisions: NoteRevision[] | undefined;
      if (pad?.keepRevisionHistory) {
        nextRevisions = [
          ...(sourceNote.revisions || []),
          { text: sourceNote.text, savedAt: now, kind: 'edit' as const },
        ].slice(-MAX_REVISIONS_PER_NOTE);
        await updateNoteRevisions(user.uid, sourceNote.id, nextRevisions);
      }

      const patchNote = (n: NoteItem): NoteItem =>
        n.id === sourceNote.id
          ? {
              ...n,
              attachments: nextAttachments,
              updatedAt: now,
              ...(nextRevisions !== undefined ? { revisions: nextRevisions } : {}),
            }
          : n;
      setNotes((prev) => prev.map(patchNote));
      setUnlockedNotesCache((prev) => prev.map(patchNote));
      setViewerTarget((prev) =>
        prev && prev.note.id === sourceNote.id && prev.attachment.id === target.attachment.id
          ? null
          : prev
      );
      showToast(
        nextAttachment.syncStatus === 'queued'
          ? 'Updated offline · queued for Drive'
          : pad?.keepRevisionHistory
            ? 'Saved over image · revision recorded'
            : 'Saved over image'
      );
    },
    [
      user,
      settings,
      notes,
      unlockedNotesCache,
      editingImage,
      driveConnected,
      isOnline,
      notepadsById,
      refreshQueuedCount,
      showToast,
    ]
  );

  const handleSaveAsNewEditedImage = useCallback(
    async (
      file: File,
      caption: string,
      target: { noteId: string; attachment: NoteAttachment }
    ) => {
      const sourceNote =
        notes.find((n) => n.id === target.noteId) ||
        unlockedNotesCache.find((n) => n.id === target.noteId) ||
        editingImage?.note;
      const targetPadId = sourceNote?.notepadId || activeNotepadId;
      if (!targetPadId) {
        throw new Error('Could not determine target notepad.');
      }
      await sendNoteToPad(targetPadId, caption, [file], 'composer', sourceNote?.sectionId);
      showToast('Saved as new note');
    },
    [notes, unlockedNotesCache, editingImage, activeNotepadId, sendNoteToPad, showToast]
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
        const countDeltas: Record<string, number> = {};
        const countedIds = new Set<string>();
        for (const n of [...notes, ...unlockedNotesCache]) {
          if (removedSet.has(n.id) && !countedIds.has(n.id)) {
            countedIds.add(n.id);
            countDeltas[n.notepadId] = (countDeltas[n.notepadId] || 0) - 1;
          }
        }
        adjustNoteCounts(countDeltas);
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
    [user, notes, unlockedNotesCache, viewerTarget, adjustNoteCounts, showToast]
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
      setMoveTargetNotes([]);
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
      if (moveTargetNotes.length === 0) {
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
    moveTargetNotes.length,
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
        showToast('Set to Hidden — hold Holding tab to reveal after locking');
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
        fetchedCountIdsRef.current.add(created.id);
        setNoteCountsById((prev) => ({ ...prev, [created.id]: 0 }));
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

  const handleSaveSections = useCallback(
    async (padId: string, nextSections: NotepadSection[], deletedSectionId?: string) => {
      if (!user) return;
      try {
        const saved = await updateNotepadSections(user.uid, padId, nextSections);
        setNotepads((prev) =>
          prev.map((p) =>
            p.id === padId
              ? { ...p, sections: saved.length > 0 ? saved : undefined, updatedAt: Date.now() }
              : p
          )
        );
        if (deletedSectionId) {
          const candidates =
            activeNotepadIdRef.current === padId && !notesHasMore
              ? notes
              : await fetchAllNotesInNotepad(user.uid, padId);
          const affectedIds = candidates
            .filter((n) => n.sectionId === deletedSectionId)
            .map((n) => n.id);
          if (affectedIds.length > 0) {
            await updateNotesSectionBatch(user.uid, affectedIds, null);
          }
          const stripDeletedSection = (list: NoteItem[]) =>
            list.map((n) => {
              if (n.notepadId === padId && n.sectionId === deletedSectionId) {
                const { sectionId: _removed, ...rest } = n;
                return rest;
              }
              return n;
            });
          setNotes(stripDeletedSection);
          setUnlockedNotesCache(stripDeletedSection);
          setGalleryPrivateNotes(stripDeletedSection);
          setActiveSectionId((curr) => (curr === deletedSectionId ? null : curr));
          showToast('Section removed · notes kept in All');
        } else {
          showToast('Sections saved');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update sections.');
      }
    },
    [user, notes, notesHasMore, showToast]
  );

  const handleOpenMergeNotepad = useCallback(
    async (sourcePad: Notepad) => {
      if (!user || sourcePad.isSystemHolding) return;
      setNotepadEditorOpen(false);
      setEditingNotepad(null);
      setMergeSourcePad(sourcePad);
      setMergeSourceNotes([]);
      setMergeSourceLoading(true);
      try {
        const allNotes =
          activeNotepadIdRef.current === sourcePad.id && !notesHasMore
            ? notes
            : await fetchAllNotesInNotepad(user.uid, sourcePad.id);
        setMergeSourceNotes(allNotes);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load notepad notes.');
        setMergeSourcePad(null);
      } finally {
        setMergeSourceLoading(false);
      }
    },
    [user, notes, notesHasMore, showToast]
  );

  const handleConfirmMergeNotepad = useCallback(
    async (targetPadId: string, keepSourceColor: boolean) => {
      if (!user || !mergeSourcePad || mergeBusy) return;
      const targetPad = notepadsById[targetPadId];
      if (!targetPad || targetPad.isSystemHolding || targetPad.id === mergeSourcePad.id) return;

      const plan = computeNotepadMergePlan({
        sourcePad: mergeSourcePad,
        sourceNotes: mergeSourceNotes,
        targetPad,
        keepSourceColor,
      });
      if (!plan.canFit) {
        showToast(
          `Not enough section slots in ${targetPad.name} (${plan.availableSlots} left, ${plan.requiredSlots} needed).`
        );
        return;
      }

      setMergeBusy(true);
      try {
        // Persist target sections first so moved notes never reference a missing tab.
        const savedSections = await updateNotepadSections(
          user.uid,
          targetPad.id,
          plan.nextTargetSections
        );

        const groupedIds = new Map<string, string[]>();
        const updatedNotes: NoteItem[] = [];
        const movedIdSet = new Set<string>();
        for (const note of mergeSourceNotes) {
          movedIdSet.add(note.id);
          const destSectionId =
            note.sectionId && plan.sectionIdMap[note.sectionId]
              ? plan.sectionIdMap[note.sectionId]
              : plan.unsectionedTargetSectionId;
          const bucketKey = destSectionId || '';
          const bucket = groupedIds.get(bucketKey);
          if (bucket) {
            bucket.push(note.id);
          } else {
            groupedIds.set(bucketKey, [note.id]);
          }
          const { sectionId: _oldSec, ...rest } = note;
          updatedNotes.push({
            ...rest,
            notepadId: targetPad.id,
            ...(destSectionId ? { sectionId: destSectionId } : {}),
          });
        }

        await Promise.all(
          Array.from(groupedIds.entries()).map(([secKey, ids]) =>
            moveNotesBatch(user.uid, ids, targetPad.id, secKey || null)
          )
        );

        setNotepads((prev) =>
          prev.map((p) =>
            p.id === targetPad.id
              ? { ...p, sections: savedSections.length > 0 ? savedSections : undefined, updatedAt: Date.now() }
              : p
          )
        );

        const isTargetStandard = targetPad.privacyMode === 'standard';
        setUnlockedNotesCache((prev) => {
          const without = prev.filter((n) => !movedIdSet.has(n.id));
          return isTargetStandard
            ? [...updatedNotes, ...without].sort((a, b) => b.createdAt - a.createdAt)
            : without;
        });
        setGalleryPrivateNotes((prev) => {
          const without = prev.filter((n) => !movedIdSet.has(n.id));
          return !isTargetStandard && isPrivateRevealed
            ? [...updatedNotes, ...without].sort((a, b) => b.createdAt - a.createdAt)
            : without;
        });
        adjustNoteCounts({
          [mergeSourcePad.id]: -mergeSourceNotes.length,
          [targetPad.id]: mergeSourceNotes.length,
        });

        const sourceSnapshot = mergeSourcePad;
        const movedCount = mergeSourceNotes.length;
        setMergeSourcePad(null);
        setMergeSourceNotes([]);

        pendingSectionIdOnSwitchRef.current =
          plan.newSections.length === 1 ? plan.firstCreatedSectionId : null;
        setActiveNotepadId(targetPad.id);
        setActiveTab('notepads');
        setMobileShowStream(true);

        setRemoveEmptyPadPrompt({
          sourcePad: sourceSnapshot,
          targetPadName: targetPad.name,
          movedCount,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not move notepad.');
      } finally {
        setMergeBusy(false);
      }
    },
    [
      user,
      mergeSourcePad,
      mergeSourceNotes,
      mergeBusy,
      notepadsById,
      isPrivateRevealed,
      adjustNoteCounts,
      showToast,
    ]
  );

  const handleConfirmRemoveEmptyPad = useCallback(async () => {
    if (!user || !removeEmptyPadPrompt || removingEmptyPad) return;
    const { sourcePad } = removeEmptyPadPrompt;
    setRemovingEmptyPad(true);
    try {
      await deleteNotepadAndNotes(user.uid, sourcePad.id, []);
      setNotepads((prev) => prev.filter((p) => p.id !== sourcePad.id));
      fetchedCountIdsRef.current.delete(sourcePad.id);
      setNoteCountsById((prev) => {
        if (!(sourcePad.id in prev)) return prev;
        const next = { ...prev };
        delete next[sourcePad.id];
        return next;
      });
      setRemoveEmptyPadPrompt(null);
      showToast(`Removed empty "${sourcePad.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove empty notepad.');
    } finally {
      setRemovingEmptyPad(false);
    }
  }, [user, removeEmptyPadPrompt, removingEmptyPad, showToast]);

  const handlePromoteSection = useCallback(
    async (parentPad: Notepad, section: NotepadSection) => {
      if (!user || parentPad.isSystemHolding) return;
      try {
        const allParentNotes =
          activeNotepadIdRef.current === parentPad.id && !notesHasMore
            ? notes
            : await fetchAllNotesInNotepad(user.uid, parentPad.id);
        const sectionNotes = allParentNotes.filter((n) => n.sectionId === section.id);
        const sectionNoteIds = sectionNotes.map((n) => n.id);
        const sectionIdSet = new Set(sectionNoteIds);

        const maxOrder = notepads.reduce((m, p) => Math.max(m, p.sortOrder), 0);
        const created = await createNotepad(user.uid, {
          name: section.name,
          color: section.color || parentPad.color,
          privacyMode: parentPad.privacyMode,
          keepRevisionHistory: Boolean(parentPad.keepRevisionHistory),
          sortOrder: maxOrder + 1,
        });

        if (sectionNoteIds.length > 0) {
          await moveNotesBatch(user.uid, sectionNoteIds, created.id, null);
        }

        const remainingSections = (parentPad.sections || [])
          .filter((s) => s.id !== section.id)
          .map((s, idx) => ({ ...s, sortOrder: idx }));
        const savedSections = await updateNotepadSections(user.uid, parentPad.id, remainingSections);

        setNotepads((prev) => [
          ...prev.map((p) =>
            p.id === parentPad.id
              ? { ...p, sections: savedSections.length > 0 ? savedSections : undefined, updatedAt: Date.now() }
              : p
          ),
          created,
        ]);

        if (parentPad.privacyMode !== 'standard' && unlockedNotepadIds.has(parentPad.id)) {
          setUnlockedNotepadIds((prev) => {
            const next = new Set(prev);
            next.add(created.id);
            return next;
          });
        }

        const promoteNoteUpdate = (list: NoteItem[]) =>
          list.map((n) => {
            if (!sectionIdSet.has(n.id)) return n;
            const { sectionId: _oldSec, ...rest } = n;
            return { ...rest, notepadId: created.id };
          });
        setUnlockedNotesCache(promoteNoteUpdate);
        setGalleryPrivateNotes(promoteNoteUpdate);
        setNotes((prev) => prev.filter((n) => !sectionIdSet.has(n.id)));

        fetchedCountIdsRef.current.add(created.id);
        setNoteCountsById((prev) => ({
          ...prev,
          [created.id]: sectionNotes.length,
          ...(parentPad.id in prev
            ? { [parentPad.id]: Math.max(0, prev[parentPad.id] - sectionNotes.length) }
            : {}),
        }));

        pendingSectionIdOnSwitchRef.current = null;
        setActiveNotepadId(created.id);
        setActiveTab('notepads');
        setMobileShowStream(true);
        showToast(
          sectionNotes.length > 0
            ? `Created "${created.name}" (${sectionNotes.length} note${sectionNotes.length === 1 ? '' : 's'})`
            : `Created "${created.name}"`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not create notepad from section.');
      }
    },
    [user, notes, notesHasMore, notepads, unlockedNotepadIds, showToast]
  );

  const isDriveFileReferencedElsewhere = useCallback(
    (driveFileId: string, excludingNoteIds: string | Set<string>): boolean => {
      const excluded =
        typeof excludingNoteIds === 'string' ? new Set([excludingNoteIds]) : excludingNoteIds;
      const checkList = (list: NoteItem[]) =>
        list.some(
          (n) =>
            !excluded.has(n.id) &&
            n.attachments.some((att) => att.driveFileId === driveFileId)
        );
      return (
        checkList(notes) ||
        checkList(unlockedNotesCache) ||
        checkList(galleryPrivateNotes)
      );
    },
    [notes, unlockedNotesCache, galleryPrivateNotes]
  );

  const commitNotesDelete = useCallback(
    async (uid: string, targets: NoteItem[]) => {
      if (targets.length === 0) return;
      const targetIdSet = new Set(targets.map((n) => n.id));
      try {
        for (const target of targets) {
          for (const att of target.attachments) {
            if (
              att.driveFileId &&
              driveConnected &&
              !isDriveFileReferencedElsewhere(att.driveFileId, targetIdSet)
            ) {
              await deleteDriveFile(att.driveFileId);
            }
          }
          await removeQueuedMediaForNote(target.id);
        }
        if (targets.length === 1) {
          await deleteNoteDoc(uid, targets[0].id);
        } else {
          await deleteNotesBatch(
            uid,
            targets.map((n) => n.id)
          );
        }
        await refreshQueuedCount(uid);
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          showToast(err.message);
        } else {
          showToast(err instanceof Error ? err.message : 'Delete failed.');
        }
      }
    },
    [driveConnected, isDriveFileReferencedElsewhere, refreshQueuedCount, showToast]
  );

  const flushPendingNoteDelete = useCallback(() => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timerId);
    pendingDeleteRef.current = null;
    void commitNotesDelete(pending.uid, pending.notes);
  }, [commitNotesDelete]);

  const restoreNotesToLocalState = useCallback(
    (restoredList: NoteItem[]) => {
      if (restoredList.length === 0) return;
      const matchingActive = restoredList.filter(
        (n) => activeNotepadIdRef.current === n.notepadId
      );
      if (matchingActive.length > 0) {
        setNotes((prev) => {
          const existing = new Set(prev.map((n) => n.id));
          const toAdd = matchingActive.filter((n) => !existing.has(n.id));
          if (toAdd.length === 0) return prev;
          return [...prev, ...toAdd].sort((a, b) => a.createdAt - b.createdAt);
        });
      }
      const standardRestored: NoteItem[] = [];
      const privateRestored: NoteItem[] = [];
      for (const note of restoredList) {
        const pad = notepadsById[note.notepadId];
        const isStandardOrHolding =
          !pad || pad.isSystemHolding || pad.privacyMode === 'standard';
        if (isStandardOrHolding) {
          standardRestored.push(note);
        } else if (isPrivateRevealed) {
          privateRestored.push(note);
        }
      }
      if (standardRestored.length > 0) {
        setUnlockedNotesCache((prev) => {
          const existing = new Set(prev.map((n) => n.id));
          const toAdd = standardRestored.filter((n) => !existing.has(n.id));
          if (toAdd.length === 0) return prev;
          return [...toAdd, ...prev].sort((a, b) => b.createdAt - a.createdAt);
        });
      }
      if (privateRestored.length > 0) {
        setGalleryPrivateNotes((prev) => {
          const existing = new Set(prev.map((n) => n.id));
          const toAdd = privateRestored.filter((n) => !existing.has(n.id));
          if (toAdd.length === 0) return prev;
          return [...toAdd, ...prev].sort((a, b) => b.createdAt - a.createdAt);
        });
      }
    },
    [notepadsById, isPrivateRevealed]
  );

  const handleTogglePinNote = useCallback(
    async (note: NoteItem) => {
      if (!user) return;
      const prevPinned = Boolean(note.isPinned);
      const nextPinned = !prevPinned;
      const applyLocal = (val: boolean) => {
        setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, isPinned: val } : n)));
        setUnlockedNotesCache((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, isPinned: val } : n))
        );
        setGalleryPrivateNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, isPinned: val } : n))
        );
      };
      applyLocal(nextPinned);
      try {
        await updateNotePinned(user.uid, note.id, nextPinned);
        showToast(nextPinned ? 'Pinned to top' : 'Unpinned');
      } catch (err) {
        applyLocal(prevPinned);
        showToast(err instanceof Error ? err.message : 'Could not update pin.');
      }
    },
    [user, showToast]
  );

  const handleTogglePinNotes = useCallback(
    async (groupNotes: NoteItem[]) => {
      if (!user || groupNotes.length === 0) return;
      if (groupNotes.length === 1) {
        await handleTogglePinNote(groupNotes[0]);
        return;
      }
      const nextPinned = !groupNotes.every((n) => Boolean(n.isPinned));
      const prevMap = new Map(groupNotes.map((n) => [n.id, Boolean(n.isPinned)]));
      const applyLocal = (override?: boolean) => {
        const updateList = (list: NoteItem[]) =>
          list.map((n) => {
            if (!prevMap.has(n.id)) return n;
            return { ...n, isPinned: override !== undefined ? override : prevMap.get(n.id)! };
          });
        setNotes(updateList);
        setUnlockedNotesCache(updateList);
        setGalleryPrivateNotes(updateList);
      };
      applyLocal(nextPinned);
      try {
        await updateNotesPinnedBatch(
          user.uid,
          groupNotes.map((n) => n.id),
          nextPinned
        );
        const noun = groupNotes.every((n) => isStandaloneLinkNote(n).isLinkOnly) ? 'links' : 'items';
        showToast(
          nextPinned ? `Pinned ${groupNotes.length} ${noun} to top` : `Unpinned ${groupNotes.length} ${noun}`
        );
      } catch (err) {
        applyLocal();
        showToast(err instanceof Error ? err.message : 'Could not update pins.');
      }
    },
    [user, handleTogglePinNote, showToast]
  );

  const handleToggleImportantNote = useCallback(
    async (note: NoteItem) => {
      if (!user) return;
      const prevImportant = Boolean(note.isImportant);
      const nextImportant = !prevImportant;
      const applyLocal = (val: boolean) => {
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, isImportant: val } : n))
        );
        setUnlockedNotesCache((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, isImportant: val } : n))
        );
        setGalleryPrivateNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, isImportant: val } : n))
        );
      };
      applyLocal(nextImportant);
      try {
        await updateNoteImportant(user.uid, note.id, nextImportant);
        showToast(nextImportant ? 'Marked as Important' : 'Removed Important flag');
      } catch (err) {
        applyLocal(prevImportant);
        showToast(err instanceof Error ? err.message : 'Could not update Important flag.');
      }
    },
    [user, showToast]
  );

  const handleToggleImportantNotes = useCallback(
    async (groupNotes: NoteItem[]) => {
      if (!user || groupNotes.length === 0) return;
      if (groupNotes.length === 1) {
        await handleToggleImportantNote(groupNotes[0]);
        return;
      }
      const nextImportant = !groupNotes.every((n) => Boolean(n.isImportant));
      const prevMap = new Map(groupNotes.map((n) => [n.id, Boolean(n.isImportant)]));
      const applyLocal = (override?: boolean) => {
        const updateList = (list: NoteItem[]) =>
          list.map((n) => {
            if (!prevMap.has(n.id)) return n;
            return {
              ...n,
              isImportant: override !== undefined ? override : prevMap.get(n.id)!,
            };
          });
        setNotes(updateList);
        setUnlockedNotesCache(updateList);
        setGalleryPrivateNotes(updateList);
      };
      applyLocal(nextImportant);
      try {
        await updateNotesImportantBatch(
          user.uid,
          groupNotes.map((n) => n.id),
          nextImportant
        );
        const noun = groupNotes.every((n) => isStandaloneLinkNote(n).isLinkOnly) ? 'links' : 'items';
        showToast(
          nextImportant
            ? `Marked ${groupNotes.length} ${noun} as Important`
            : `Removed Important flag from ${groupNotes.length} ${noun}`
        );
      } catch (err) {
        applyLocal();
        showToast(err instanceof Error ? err.message : 'Could not update Important flag.');
      }
    },
    [user, handleToggleImportantNote, showToast]
  );

  const handleToggleDeadLinksGroup = useCallback(
    async (entries: { note: NoteItem; url: string }[]) => {
      if (!user || entries.length === 0) return;
      if (entries.length === 1) {
        await handleToggleDeadLink(entries[0].note, entries[0].url);
        return;
      }
      const allDead = entries.every(({ note, url }) => isLinkFlaggedDead(note, url));
      const prevMap = new Map<string, string[]>();
      const nextMap = new Map<string, string[]>();

      for (const { note, url } of entries) {
        if (!prevMap.has(note.id)) {
          prevMap.set(note.id, note.deadLinks || []);
        }
        const currentDead = nextMap.get(note.id) ?? (note.deadLinks || []);
        const targetKey = canonicalizeUrlKey(url);
        const nextDead = allDead
          ? currentDead.filter((d) => d !== url && canonicalizeUrlKey(d) !== targetKey)
          : currentDead.some((d) => d === url || canonicalizeUrlKey(d) === targetKey)
            ? currentDead
            : [...currentDead, url];
        nextMap.set(note.id, nextDead);
      }
      const updates = Array.from(nextMap.entries()).map(([noteId, deadLinks]) => ({
        noteId,
        deadLinks,
      }));

      const applyLocal = (map: Map<string, string[]>) => {
        const updateList = (list: NoteItem[]) =>
          list.map((n) => (map.has(n.id) ? { ...n, deadLinks: map.get(n.id)! } : n));
        setNotes(updateList);
        setUnlockedNotesCache(updateList);
        setGalleryPrivateNotes(updateList);
      };
      applyLocal(nextMap);
      try {
        await updateNotesDeadLinksBatch(user.uid, updates);
        showToast(
          allDead
            ? `Restored ${entries.length} links`
            : `Flagged ${entries.length} links as dead`
        );
      } catch (err) {
        applyLocal(prevMap);
        showToast(err instanceof Error ? err.message : 'Could not update link flags.');
      }
    },
    [user, handleToggleDeadLink, showToast]
  );

  const handleUndoMoveNotes = useCallback(
    async (movedNotes: NoteItem[], previousNotepadId: string, targetNotepadId: string) => {
      if (!user || movedNotes.length === 0) return;
      const movedIds = movedNotes.map((n) => n.id);
      const movedIdSet = new Set(movedIds);
      const samePad = movedNotes.every((n) => n.notepadId === targetNotepadId);
      try {
        const groups = new Map<string, { notepadId: string; sectionId: string | null; ids: string[] }>();
        for (const n of movedNotes) {
          const prevSec = n.sectionId ?? null;
          const key = `${n.notepadId}::${prevSec ?? ''}`;
          const existing = groups.get(key);
          if (existing) {
            existing.ids.push(n.id);
          } else {
            groups.set(key, { notepadId: n.notepadId, sectionId: prevSec, ids: [n.id] });
          }
        }
        await Promise.all(
          Array.from(groups.values()).map((g) => {
            if (g.notepadId === targetNotepadId) {
              return updateNotesSectionBatch(user.uid, g.ids, g.sectionId);
            }
            if (g.ids.length === 1) {
              return moveNoteToNotepad(user.uid, g.ids[0], g.notepadId, g.sectionId);
            }
            return moveNotesBatch(user.uid, g.ids, g.notepadId, g.sectionId);
          })
        );
        const restoredById = new Map(movedNotes.map((n) => [n.id, n]));
        if (samePad) {
          const restoreInPlace = (list: NoteItem[]) =>
            list.map((n) => restoredById.get(n.id) ?? n);
          setNotes(restoreInPlace);
          setUnlockedNotesCache(restoreInPlace);
          setGalleryPrivateNotes(restoreInPlace);
          showToast('Move undone');
          return;
        }
        if (activeNotepadIdRef.current === targetNotepadId) {
          setNotes((prev) => prev.filter((n) => !movedIdSet.has(n.id)));
        } else if (activeNotepadIdRef.current === previousNotepadId) {
          setNotes((prev) => {
            const existing = new Set(prev.map((n) => n.id));
            const toAdd = movedNotes.filter((n) => !existing.has(n.id));
            if (toAdd.length === 0) return prev;
            return [...prev, ...toAdd].sort((a, b) => a.createdAt - b.createdAt);
          });
        }
        const prevPad = notepadsById[previousNotepadId];
        const isPrevStandard =
          !prevPad || prevPad.isSystemHolding || prevPad.privacyMode === 'standard';
        setUnlockedNotesCache((prev) => {
          const without = prev.filter((n) => !movedIdSet.has(n.id));
          return isPrevStandard
            ? [...movedNotes, ...without].sort((a, b) => b.createdAt - a.createdAt)
            : without;
        });
        setGalleryPrivateNotes((prev) => {
          const without = prev.filter((n) => !movedIdSet.has(n.id));
          return !isPrevStandard && isPrivateRevealed
            ? [...movedNotes, ...without].sort((a, b) => b.createdAt - a.createdAt)
            : without;
        });
        const moveUndoDeltas: Record<string, number> = {};
        for (const n of movedNotes) {
          if (n.notepadId === targetNotepadId) continue;
          moveUndoDeltas[targetNotepadId] = (moveUndoDeltas[targetNotepadId] || 0) - 1;
          moveUndoDeltas[n.notepadId] = (moveUndoDeltas[n.notepadId] || 0) + 1;
        }
        if (Object.keys(moveUndoDeltas).length > 0) {
          adjustNoteCounts(moveUndoDeltas);
        }
        showToast('Move undone');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not undo move.');
      }
    },
    [user, notepadsById, isPrivateRevealed, adjustNoteCounts, showToast]
  );

  const handleMoveNote = async (targetNotepadId: string, targetSectionId?: string | null) => {
    if (!user || moveTargetNotes.length === 0) return;
    setMovingNote(true);
    const sourceNotes = moveTargetNotes;
    const targetPad = notepadsById[targetNotepadId];
    const cleanSectionId =
      typeof targetSectionId === 'string' && targetSectionId.trim().length > 0
        ? targetSectionId
        : null;
    const targetSectionName = cleanSectionId
      ? targetPad?.sections?.find((s) => s.id === cleanSectionId)?.name
      : undefined;
    const displayLabel = targetSectionName
      ? `${targetPad?.name || 'notepad'} · ${targetSectionName}`
      : targetPad?.name || 'notepad';
    const isTargetStandard =
      !targetPad || targetPad.isSystemHolding || targetPad.privacyMode === 'standard';

    const withTargetPlacement = (n: NoteItem): NoteItem => {
      const { sectionId: _prevSec, ...rest } = n;
      return {
        ...rest,
        notepadId: targetNotepadId,
        ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
      };
    };

    try {
      if (padPickerMode === 'copy_to_draft') {
        if (sourceNotes.length === 1) {
          const sourceNote = sourceNotes[0];
          const syncedAttachments = sourceNote.attachments.filter((a) => a.syncStatus === 'synced');
          const skippedCount = sourceNote.attachments.length - syncedAttachments.length;
          const created = await createNote(user.uid, {
            notepadId: targetNotepadId,
            ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
            text: sourceNote.text,
            links: sourceNote.links,
            deadLinks: sourceNote.deadLinks,
            attachments: syncedAttachments,
            isPinned: false,
            isImportant: Boolean(sourceNote.isImportant),
            dateKey: toLocalDateKey(Date.now()),
            source: 'composer',
          });
          adjustNoteCounts({ [targetNotepadId]: 1 });
          if (activeNotepadId === targetNotepadId) {
            setNotes((prev) => [...prev, created]);
          }
          if (isTargetStandard) {
            setUnlockedNotesCache((prev) => [created, ...prev]);
          } else if (isPrivateRevealed) {
            setGalleryPrivateNotes((prev) => [created, ...prev]);
          }
          setMoveTargetNotes([]);
          showToast(
            skippedCount > 0
              ? `Copied to ${displayLabel} (${skippedCount} unsynced file${skippedCount === 1 ? '' : 's'} skipped)`
              : `Copied to ${displayLabel}`
          );
          return;
        }

        const combinedText = sourceNotes
          .map((n) => n.text.trim())
          .filter(Boolean)
          .join('\n');
        const combinedLinks = extractLinks(combinedText);
        const deadKeySet = new Set<string>();
        for (const n of sourceNotes) {
          for (const d of n.deadLinks || []) {
            deadKeySet.add(canonicalizeUrlKey(d));
          }
        }
        const combinedDeadLinks = combinedLinks
          .filter((l) => deadKeySet.has(canonicalizeUrlKey(l)))
          .slice(0, MAX_LINKS_PER_NOTE);
        const allSyncedAttachments = sourceNotes.flatMap((n) =>
          n.attachments.filter((a) => a.syncStatus === 'synced')
        );
        const combinedAttachments = allSyncedAttachments.slice(0, MAX_ATTACHMENTS_PER_NOTE);
        const totalAttachmentCount = sourceNotes.reduce((sum, n) => sum + n.attachments.length, 0);
        const skippedAttachments = totalAttachmentCount - combinedAttachments.length;
        const created = await createNote(user.uid, {
          notepadId: targetNotepadId,
          ...(cleanSectionId ? { sectionId: cleanSectionId } : {}),
          text: combinedText,
          links: combinedLinks,
          deadLinks: combinedDeadLinks,
          attachments: combinedAttachments,
          isPinned: false,
          isImportant: sourceNotes.some((n) => Boolean(n.isImportant)),
          dateKey: toLocalDateKey(Date.now()),
          source: 'composer',
        });
        adjustNoteCounts({ [targetNotepadId]: 1 });
        if (activeNotepadId === targetNotepadId) {
          setNotes((prev) => [...prev, created]);
        }
        if (isTargetStandard) {
          setUnlockedNotesCache((prev) => [created, ...prev]);
        } else if (isPrivateRevealed) {
          setGalleryPrivateNotes((prev) => [created, ...prev]);
        }
        setMoveTargetNotes([]);
        const noun = sourceNotes.every((n) => isStandaloneLinkNote(n).isLinkOnly) ? 'links' : 'items';
        showToast(
          skippedAttachments > 0
            ? `Copied ${sourceNotes.length} ${noun} to ${displayLabel} (${skippedAttachments} file${skippedAttachments === 1 ? '' : 's'} skipped)`
            : `Copied ${sourceNotes.length} ${noun} to ${displayLabel}`
        );
        return;
      }

      const previousNotepadId = sourceNotes[0].notepadId;
      const movedIds = sourceNotes.map((n) => n.id);
      const movedIdSet = new Set(movedIds);
      const isSameNotepad = sourceNotes.every((n) => n.notepadId === targetNotepadId);

      if (isSameNotepad) {
        await updateNotesSectionBatch(user.uid, movedIds, cleanSectionId);
        const updatePlacement = (list: NoteItem[]) =>
          list.map((n) => (movedIdSet.has(n.id) ? withTargetPlacement(n) : n));
        setNotes(updatePlacement);
        setUnlockedNotesCache(updatePlacement);
        setGalleryPrivateNotes(updatePlacement);
        setMoveTargetNotes([]);
        const moveNoun = sourceNotes.every((n) => isStandaloneLinkNote(n).isLinkOnly) ? 'links' : 'items';
        const sectionToastLabel = targetSectionName ? targetSectionName : 'All (no section)';
        showToast(
          sourceNotes.length > 1
            ? `Moved ${sourceNotes.length} ${moveNoun} to ${sectionToastLabel}`
            : `Moved to ${sectionToastLabel}`,
          {
            actionLabel: 'Undo',
            durationMs: 6000,
            onAction: () => {
              void handleUndoMoveNotes(sourceNotes, previousNotepadId, targetNotepadId);
            },
          }
        );
        return;
      }

      if (movedIds.length === 1) {
        await moveNoteToNotepad(user.uid, movedIds[0], targetNotepadId, cleanSectionId);
      } else {
        await moveNotesBatch(user.uid, movedIds, targetNotepadId, cleanSectionId);
      }
      const moveDeltas: Record<string, number> = {};
      for (const n of sourceNotes) {
        if (n.notepadId === targetNotepadId) continue;
        moveDeltas[n.notepadId] = (moveDeltas[n.notepadId] || 0) - 1;
        moveDeltas[targetNotepadId] = (moveDeltas[targetNotepadId] || 0) + 1;
      }
      adjustNoteCounts(moveDeltas);
      const movedUpdated = sourceNotes.map(withTargetPlacement);
      setNotes((prev) => prev.filter((n) => !movedIdSet.has(n.id)));
      setUnlockedNotesCache((prev) =>
        isTargetStandard
          ? prev.map((n) => (movedIdSet.has(n.id) ? withTargetPlacement(n) : n))
          : prev.filter((n) => !movedIdSet.has(n.id))
      );
      setGalleryPrivateNotes((prev) => {
        if (isTargetStandard) {
          return prev.filter((n) => !movedIdSet.has(n.id));
        }
        const existing = new Set(prev.map((n) => n.id));
        const updated = prev.map((n) => (movedIdSet.has(n.id) ? withTargetPlacement(n) : n));
        const missing = movedUpdated.filter((n) => !existing.has(n.id));
        return missing.length > 0 ? [...missing, ...updated] : updated;
      });
      if (viewerTarget && movedIdSet.has(viewerTarget.note.id)) {
        setViewerTarget(null);
      }
      setMoveTargetNotes([]);
      const moveNoun = sourceNotes.every((n) => isStandaloneLinkNote(n).isLinkOnly) ? 'links' : 'items';
      showToast(
        sourceNotes.length > 1
          ? `Moved ${sourceNotes.length} ${moveNoun} to ${displayLabel}`
          : `Moved to ${displayLabel}`,
        {
          actionLabel: 'Undo',
          durationMs: 6000,
          onAction: () => {
            void handleUndoMoveNotes(sourceNotes, previousNotepadId, targetNotepadId);
          },
        }
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : padPickerMode === 'copy_to_draft'
            ? 'Could not copy note.'
            : 'Could not move note.'
      );
    } finally {
      setMovingNote(false);
    }
  };

  const handleExportBackup = useCallback(
    async (format: 'json' | 'markdown') => {
      if (!user || !settings || exportBusyFormat !== null) return;
      setExportBusyFormat(format);
      try {
        const unlockedPads = notepads.filter((p) => isNotepadUnlocked(p));
        const excludedCount = notepads.length - unlockedPads.length;
        const fetchedEntries = await Promise.all(
          unlockedPads.map(async (pad) => ({
            padId: pad.id,
            padNotes: await fetchAllNotesInNotepad(user.uid, pad.id),
          }))
        );
        const notesByPadId: Record<string, NoteItem[]> = {};
        for (const entry of fetchedEntries) {
          notesByPadId[entry.padId] = entry.padNotes;
        }
        const payload = buildNoteyBackupPayload({
          appVersion: __APP_VERSION__,
          userUid: user.uid,
          userEmail: user.email || '',
          settings,
          unlockedNotepads: unlockedPads,
          excludedCount,
          notesByPadId,
        });
        const filename = triggerBackupFileDownload(format, payload);
        showToast(
          `Exported ${payload.summary.noteCount} note${payload.summary.noteCount === 1 ? '' : 's'} to ${filename}`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Backup export failed.');
      } finally {
        setExportBusyFormat(null);
      }
    },
    [user, settings, exportBusyFormat, notepads, isNotepadUnlocked, showToast]
  );

  const handleExecuteConfirmedDelete = async () => {
    if (!user || !confirmDelete) return;
    setDeletingBusy(true);
    try {
      if (confirmDelete.type === 'notes') {
        const targets = confirmDelete.notes;
        const uid = user.uid;
        const targetIdSet = new Set(targets.map((n) => n.id));
        const token = targets.map((n) => n.id).join(',');
        flushPendingNoteDelete();
        const deleteDeltas: Record<string, number> = {};
        const restoreDeltas: Record<string, number> = {};
        for (const n of targets) {
          deleteDeltas[n.notepadId] = (deleteDeltas[n.notepadId] || 0) - 1;
          restoreDeltas[n.notepadId] = (restoreDeltas[n.notepadId] || 0) + 1;
        }
        adjustNoteCounts(deleteDeltas);
        setNotes((prev) => prev.filter((n) => !targetIdSet.has(n.id)));
        setUnlockedNotesCache((prev) => prev.filter((n) => !targetIdSet.has(n.id)));
        setGalleryPrivateNotes((prev) => prev.filter((n) => !targetIdSet.has(n.id)));
        if (viewerTarget && targetIdSet.has(viewerTarget.note.id)) {
          setViewerTarget(null);
        }
        setConfirmDelete(null);

        const timerId = window.setTimeout(() => {
          pendingDeleteRef.current = null;
          void commitNotesDelete(uid, targets);
        }, 6000);
        pendingDeleteRef.current = { uid, notes: targets, token, timerId };

        const deleteNoun = targets.every((n) => isStandaloneLinkNote(n).isLinkOnly)
          ? 'links'
          : 'items';
        showToast(
          targets.length > 1 ? `Deleted ${targets.length} ${deleteNoun}` : 'Note deleted',
          {
            actionLabel: 'Undo',
            durationMs: 6000,
            onAction: () => {
              const pending = pendingDeleteRef.current;
              if (!pending || pending.token !== token) return;
              window.clearTimeout(pending.timerId);
              pendingDeleteRef.current = null;
              restoreNotesToLocalState(pending.notes);
              adjustNoteCounts(restoreDeltas);
              showToast('Delete undone');
            },
          }
        );
        return;
      } else if (confirmDelete.type === 'attachment') {
        const { note, attachment } = confirmDelete;
        if (
          attachment.driveFileId &&
          driveConnected &&
          !isDriveFileReferencedElsewhere(attachment.driveFileId, note.id)
        ) {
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
        flushPendingNoteDelete();
        const pad = confirmDelete.notepad;
        const padNotes = await fetchAllNotesInNotepad(user.uid, pad.id);
        for (const n of padNotes) {
          for (const att of n.attachments) {
            if (
              att.driveFileId &&
              driveConnected &&
              !isDriveFileReferencedElsewhere(att.driveFileId, n.id)
            ) {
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
        fetchedCountIdsRef.current.delete(pad.id);
        setNoteCountsById((prev) => {
          if (!(pad.id in prev)) return prev;
          const next = { ...prev };
          delete next[pad.id];
          return next;
        });
        setActiveNotepadId(HOLDING_AREA_ID);
        setActiveTab('holding');
        await refreshQueuedCount(user.uid);
        showToast(`Deleted "${pad.name}"`);
      } else if (confirmDelete.type === 'design') {
        const target = confirmDelete.design;
        await deleteDesignDraftAll({
          uid: user.uid,
          meta: target,
          driveConnected,
        });
        setDesignDrafts((prev) => prev.filter((d) => d.id !== target.id));
        if (activeDesignMeta?.id === target.id) {
          setActiveDesignMeta(null);
          setActiveDesignPayload(null);
          setDesignPadOpen(false);
        }
        showToast(`Deleted "${target.title}"`);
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

  const handleCreateNewDesign = useCallback(
    (opts: {
      title: string;
      artboardWidth: 1920 | 1280;
      artboardHeight: 1280 | 1600;
      preset: DesignStarterPreset;
    }) => {
      if (!user) return;
      const isDarkDoc = document.documentElement.classList.contains('dark');
      const payload = createEmptyDesignPayload({
        ownerUid: user.uid,
        title: opts.title,
        artboardWidth: opts.artboardWidth,
        artboardHeight: opts.artboardHeight,
        preset: opts.preset,
        paperTone: isDarkDoc ? 'dark' : 'light',
      });
      setActiveDesignMeta(null);
      setActiveDesignPayload(payload);
      setDesignPadOpen(true);
    },
    [user]
  );

  const handleResumeDesign = useCallback(
    async (meta: DesignDraftMeta) => {
      if (!user) return;
      setDesignsBusyId(meta.id);
      try {
        const hydrated = await hydrateDesignDraftPayload({
          meta,
          driveConnected,
          isOnline,
        });
        const payload =
          hydrated ||
          createEmptyDesignPayload({
            id: meta.id,
            ownerUid: user.uid,
            title: meta.title,
            artboardWidth: meta.artboardWidth,
            artboardHeight: meta.artboardHeight,
            preset: 'blank',
          });
        setActiveDesignMeta(meta);
        setActiveDesignPayload({
          ...payload,
          title: meta.title,
        });
        setDesignPadOpen(true);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not open design draft.');
      } finally {
        setDesignsBusyId(null);
      }
    },
    [user, driveConnected, isOnline, showToast]
  );

  const handleSaveDesignDraft = useCallback(
    async (payload: DesignDraftPayload, previewBlob: Blob) => {
      if (!user || !settings) return;
      const existingMeta =
        designDrafts.find((d) => d.id === payload.id) ||
        (activeDesignMeta?.id === payload.id ? activeDesignMeta : null);

      const { meta: savedMeta, syncedToDrive } = await saveDesignDraftAll({
        uid: user.uid,
        payload,
        previewBlob,
        existingMeta,
        driveConnected,
        isOnline,
        driveFolderId: settings.driveFolderId,
        onDriveFolderResolved: (folderId) => {
          void updateVaultDriveFolderId(user.uid, folderId);
          setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
        },
      });

      setActiveDesignMeta(savedMeta);
      setActiveDesignPayload(payload);
      setDesignDrafts((prev) => {
        const rest = prev.filter((d) => d.id !== savedMeta.id);
        return [savedMeta, ...rest];
      });
      if (!syncedToDrive && !driveConnected) {
        showToast('Draft saved locally — connect Drive to sync across devices');
      }
    },
    [user, settings, designDrafts, activeDesignMeta, driveConnected, isOnline, showToast]
  );

  const handlePublishDesignFromPad = useCallback(
    async (payload: DesignDraftPayload, exportedPngFile: File) => {
      if (!user || !settings) return;
      const existingMeta =
        designDrafts.find((d) => d.id === payload.id) ||
        (activeDesignMeta?.id === payload.id ? activeDesignMeta : null);

      const { meta: savedMeta } = await saveDesignDraftAll({
        uid: user.uid,
        payload,
        previewBlob: exportedPngFile,
        existingMeta,
        driveConnected,
        isOnline,
        driveFolderId: settings.driveFolderId,
        onDriveFolderResolved: (folderId) => {
          void updateVaultDriveFolderId(user.uid, folderId);
          setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
        },
      });

      setActiveDesignMeta(savedMeta);
      setActiveDesignPayload(payload);
      setDesignDrafts((prev) => {
        const rest = prev.filter((d) => d.id !== savedMeta.id);
        return [savedMeta, ...rest];
      });
      setPendingPublishDesign({ payload, meta: savedMeta, file: exportedPngFile });
    },
    [user, settings, designDrafts, activeDesignMeta, driveConnected, isOnline]
  );

  const handlePublishDesignFromList = useCallback(
    async (meta: DesignDraftMeta) => {
      if (!user) return;
      setDesignsBusyId(meta.id);
      try {
        const localRecord = await getLocalDesignDraft(meta.id);
        let previewBlob: Blob | null = localRecord?.previewBlob || null;
        if (!previewBlob && driveConnected && isOnline && meta.drivePreviewFileId) {
          previewBlob = await fetchDriveFileBlob(meta.drivePreviewFileId).catch(() => null);
        }
        const hydrated =
          localRecord?.payload ||
          (await hydrateDesignDraftPayload({ meta, driveConnected, isOnline }));

        if (!previewBlob) {
          const payloadToOpen =
            hydrated ||
            createEmptyDesignPayload({
              id: meta.id,
              ownerUid: user.uid,
              title: meta.title,
              artboardWidth: meta.artboardWidth,
              artboardHeight: meta.artboardHeight,
              preset: 'blank',
            });
          setActiveDesignMeta(meta);
          setActiveDesignPayload({ ...payloadToOpen, title: meta.title });
          setDesignPadOpen(true);
          showToast('Tap Send in the drawing toolbar to export and choose a notebook');
          return;
        }

        const safeSlug =
          (meta.title || 'design')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 40) || 'design';
        const file = new File([previewBlob], `${safeSlug}.png`, { type: 'image/png' });
        const payload =
          hydrated ||
          createEmptyDesignPayload({
            id: meta.id,
            ownerUid: user.uid,
            title: meta.title,
            artboardWidth: meta.artboardWidth,
            artboardHeight: meta.artboardHeight,
            preset: 'blank',
          });
        setPendingPublishDesign({ payload, meta, file });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not prepare design for notebook.');
      } finally {
        setDesignsBusyId(null);
      }
    },
    [user, driveConnected, isOnline, showToast]
  );

  const handleConfirmPublishToNotepad = useCallback(
    async (targetNotepadId: string, targetSectionId?: string | null) => {
      if (!user || !pendingPublishDesign || publishingDesignBusy) return;
      const targetPad = notepadsById[targetNotepadId];
      if (!targetPad) return;

      setPublishingDesignBusy(true);
      try {
        const { payload, meta, file } = pendingPublishDesign;
        const summary = buildPublishedDesignSummary({
          title: payload.title || meta.title,
          buildNotes: payload.buildNotes ?? meta.buildNotes,
          artboardWidth: payload.artboardWidth,
          artboardHeight: payload.artboardHeight,
          layerNames: payload.layers.map((l) => l.name),
        });

        const createdNote = await sendNoteToPad(
          targetNotepadId,
          summary,
          [file],
          'composer',
          targetSectionId || undefined
        );
        const publishedAt = Date.now();
        await updateDesignDraftMeta(user.uid, meta.id, {
          status: 'published',
          publishedNotepadId: targetPad.id,
          publishedNotepadName: targetPad.name,
          publishedNoteId: createdNote?.id || '',
          publishedAt,
        });

        const updatedMeta: DesignDraftMeta = {
          ...meta,
          status: 'published',
          publishedNotepadId: targetPad.id,
          publishedNotepadName: targetPad.name,
          publishedNoteId: createdNote?.id || meta.publishedNoteId,
          publishedAt,
          updatedAt: publishedAt,
        };
        setDesignDrafts((prev) => [updatedMeta, ...prev.filter((d) => d.id !== meta.id)]);
        setActiveDesignMeta((curr) => (curr?.id === meta.id ? updatedMeta : curr));
        if (
          createdNote &&
          (targetPad.isSystemHolding || targetPad.privacyMode === 'standard')
        ) {
          setUnlockedNotesCache((prev) => [createdNote, ...prev]);
        } else if (createdNote && isPrivateRevealed) {
          setGalleryPrivateNotes((prev) => [createdNote, ...prev]);
        }

        setPendingPublishDesign(null);
        setDesignPadOpen(false);
        showToast(`Sent "${meta.title}" to ${targetPad.name}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not publish design to notebook.');
      } finally {
        setPublishingDesignBusy(false);
      }
    },
    [
      user,
      pendingPublishDesign,
      publishingDesignBusy,
      notepadsById,
      sendNoteToPad,
      isPrivateRevealed,
      showToast,
    ]
  );

  const handleRenameDesign = useCallback(
    async (meta: DesignDraftMeta, nextTitle: string) => {
      if (!user) return;
      await renameDesignDraftMeta(user.uid, meta.id, nextTitle);
      const local = await getLocalDesignDraft(meta.id).catch(() => undefined);
      if (local?.payload) {
        const updatedPayload: DesignDraftPayload = {
          ...local.payload,
          title: nextTitle,
          updatedAt: Date.now(),
        };
        await saveDesignDraftAll({
          uid: user.uid,
          payload: updatedPayload,
          previewBlob: local.previewBlob || new Blob([], { type: 'image/png' }),
          existingMeta: { ...meta, title: nextTitle },
          driveConnected,
          isOnline,
          driveFolderId: settings?.driveFolderId,
        }).catch(() => {});
      }
      setDesignDrafts((prev) =>
        prev.map((d) =>
          d.id === meta.id ? { ...d, title: nextTitle, updatedAt: Date.now() } : d
        )
      );
      if (activeDesignMeta?.id === meta.id) {
        setActiveDesignMeta((curr) => (curr ? { ...curr, title: nextTitle } : curr));
        setActiveDesignPayload((curr) => (curr ? { ...curr, title: nextTitle } : curr));
      }
      showToast('Design renamed');
    },
    [user, driveConnected, isOnline, settings?.driveFolderId, activeDesignMeta?.id, showToast]
  );

  const handleDuplicateDesign = useCallback(
    async (meta: DesignDraftMeta) => {
      if (!user || !settings) return;
      setDesignsBusyId(meta.id);
      try {
        const duplicated = await duplicateDesignDraftAll({
          uid: user.uid,
          sourceMeta: meta,
          driveConnected,
          isOnline,
          driveFolderId: settings.driveFolderId,
          onDriveFolderResolved: (folderId) => {
            void updateVaultDriveFolderId(user.uid, folderId);
            setSettings((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          },
        });
        setDesignDrafts((prev) => [duplicated, ...prev]);
        showToast(`Duplicated "${meta.title}"`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not duplicate design.');
      } finally {
        setDesignsBusyId(null);
      }
    },
    [user, settings, driveConnected, isOnline, showToast]
  );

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
    if (confirmDelete.type === 'notes') {
      const count = confirmDelete.notes.length;
      if (count > 1) {
        const noun = confirmDelete.notes.every((n) => isStandaloneLinkNote(n).isLinkOnly)
          ? 'links'
          : 'items';
        const driveCount = confirmDelete.notes.reduce(
          (sum, n) => sum + n.attachments.filter((a) => a.driveFileId).length,
          0
        );
        return {
          title: `Delete ${count} ${noun}?`,
          description:
            driveCount > 0
              ? `This permanently deletes all ${count} ${noun} in this daily group and removes ${driveCount} linked file${driveCount === 1 ? '' : 's'} from Google Drive.`
              : `This permanently deletes all ${count} ${noun} in this daily group.`,
          label: `Delete ${count} ${noun}`,
        };
      }
      const single = confirmDelete.notes[0];
      const driveCount = single ? single.attachments.filter((a) => a.driveFileId).length : 0;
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
    if (confirmDelete.type === 'design') {
      return {
        title: `Delete "${confirmDelete.design.title}"?`,
        description:
          'This removes the design draft and its saved drawing files from this device and Google Drive (when connected). Any copy already sent to a notebook stays intact.',
        label: 'Delete design',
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
  if (!authReady && !hasSessionHint) {
    return (
      <div className="h-[100dvh] w-full bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pb-safe" />
    );
  }

  if (authReady && !user) {
    return (
      <Suspense
        fallback={
          <div className="h-[100dvh] w-full bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pb-safe" />
        }
      >
        <SignedOutScreen
          onSignIn={() => void handleSignIn()}
          isSigningIn={signingIn}
          notice={authNotice}
        />
      </Suspense>
    );
  }

  if (!authReady || !user || bootstrapping || !settings || !activeNotepad) {
    return (
      <div className="h-[100dvh] w-full flex flex-col md:flex-row bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] pt-safe pl-safe pr-safe overflow-hidden">
        <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 xl:w-80 shrink-0 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-r border-[#203151]/10 dark:border-white/10">
          <div className="p-2.5 pt-3 space-y-1 border-b border-[#203151]/10 dark:border-white/10">
            <div className="h-10 rounded-xl bg-[#203151]/10 dark:bg-white/10" />
            <div className="h-10 rounded-xl bg-[#EFE9DC]/60 dark:bg-white/5" />
            <div className="h-10 rounded-xl bg-[#EFE9DC]/60 dark:bg-white/5" />
          </div>
          <div className="p-3 space-y-2.5">
            <div className="h-11 rounded-xl bg-[#EFE9DC]/50 dark:bg-white/5" />
            <div className="h-11 rounded-xl bg-[#EFE9DC]/40 dark:bg-white/5" />
          </div>
        </aside>
        <div className="md:hidden shrink-0 h-12 bg-[#FFFDF9]/95 dark:bg-[#1E1E1E]/95 border-b border-[#203151]/10 dark:border-white/10 grid grid-cols-4">
          <div className="m-2 rounded-lg bg-[#203151]/10 dark:bg-white/10" />
          <div className="m-2 rounded-lg bg-[#EFE9DC]/60 dark:bg-white/5" />
          <div className="m-2 rounded-lg bg-[#EFE9DC]/60 dark:bg-white/5" />
          <div className="m-2 rounded-lg bg-[#EFE9DC]/60 dark:bg-white/5" />
        </div>
        <main className="flex-1 min-w-0 min-h-0 flex flex-col justify-between p-4">
          <div className="h-10 max-w-md rounded-2xl bg-[#FFFDF9]/80 dark:bg-[#1E1E1E]/80 border border-[#203151]/8 dark:border-white/8" />
          <div className="space-y-3 my-auto max-w-lg w-full">
            <div className="h-16 rounded-2xl bg-[#FFFDF9]/80 dark:bg-[#1E1E1E]/80 border border-[#203151]/8 dark:border-white/8" />
            <div className="h-12 w-3/4 rounded-2xl bg-[#FFFDF9]/65 dark:bg-[#1E1E1E]/65 border border-[#203151]/8 dark:border-white/8" />
          </div>
          <div className="h-12 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10" />
        </main>
      </div>
    );
  }

  const showMobileNotepadsBrowser = activeTab === 'notepads' && !mobileShowStream;
  const navItems: readonly { id: ActiveTab; label: string; Icon: typeof Inbox }[] = [
    { id: 'holding', label: 'Holding', Icon: Inbox },
    { id: 'notepads', label: 'Notepads', Icon: FolderKanban },
    { id: 'designs', label: 'Designs', Icon: Compass },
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
      {/* Tablet & Desktop Left Sidebar Rail (navigation starts directly at top) */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 xl:w-80 shrink-0 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-r border-[#203151]/10 dark:border-white/10">
        {/* Primary Sidebar Navigation */}
        <nav
          aria-label="Primary navigation"
          className="p-2.5 pt-3 space-y-1 border-b border-[#203151]/10 dark:border-white/10 shrink-0"
        >
          {(
            [
              { id: 'holding', label: 'Holding Area', Icon: Inbox },
              { id: 'designs', label: 'Designs', Icon: Compass },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id && !settingsOpen;
            const isHolding = id === 'holding';
            return (
              <button
                key={id}
                type="button"
                {...(isHolding ? titleLongPress.handlers : {})}
                onClick={() => handleSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors ${
                  isHolding ? 'long-press-target' : ''
                } ${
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
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-expanded={settingsOpen}
            className={`w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition-colors ${
              settingsOpen
                ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212] font-semibold'
                : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC]/70 dark:hover:bg-white/8'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="truncate">Settings</span>
          </button>
        </nav>

        {/* Sidebar Notepads List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          <div className="px-2 pt-0.5 flex items-center justify-between gap-1.5">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-[#203151]/60 dark:text-[#F4F0E8]/60 truncate">
                Notepads
              </span>
              <span className="text-xs text-[#203151]/45 dark:text-[#F4F0E8]/45 tabular-nums shrink-0">
                {visibleNotepads.length}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectTab('search')}
                aria-label="Search Holding Area and notepads"
                title="Search Holding Area and notepads"
                aria-pressed={activeTab === 'search' && !settingsOpen}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                  activeTab === 'search' && !settingsOpen
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                    : 'text-[#203151]/75 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('gallery')}
                aria-label="Media gallery"
                title="Media gallery"
                aria-pressed={activeTab === 'gallery' && !settingsOpen}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                  activeTab === 'gallery' && !settingsOpen
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                    : 'text-[#203151]/75 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                }`}
              >
                <Images className="w-3.5 h-3.5" />
              </button>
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
              <button
                type="button"
                onClick={() => {
                  setEditingNotepad(null);
                  setNotepadEditorDefaultType('standard');
                  setNotepadEditorOpen(true);
                }}
                aria-label="New notepad"
                title="New notepad"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
              >
                <Plus className="w-4 h-4" />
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
                  const rawCount = noteCountsById[pad.id];
                  const padCount = typeof rawCount === 'number' && rawCount > 0 ? rawCount : null;

                  const padThemeStyle = getNotepadThemeStyle(pad.color, pad.isSystemHolding);

                  if (padsViewMode === 'tile') {
                    return (
                      <div
                        key={pad.id}
                        role="button"
                        tabIndex={0}
                        style={padThemeStyle}
                        onClick={() => selectNotepad(pad)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectNotepad(pad);
                          }
                        }}
                        className={`pad-themed group relative overflow-hidden rounded-xl p-2.5 pt-3 flex flex-col gap-2 cursor-pointer transition-colors border ${
                          isSelected
                            ? 'bg-[var(--pad-card-active-bg)] border-[var(--pad-border-strong)]'
                            : 'bg-[var(--pad-card-bg)] border-[var(--pad-border)] hover:bg-[var(--pad-card-hover-bg)] hover:border-[var(--pad-border-strong)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 top-0 h-[3px] bg-[var(--pad-accent-line)]"
                        />
                        <div className="flex items-start justify-between gap-1">
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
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
                                ? 'text-[var(--pad-accent-text)] bg-[var(--pad-pill-bg)]'
                                : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--pad-pill-bg)]'
                            }`}
                          >
                            <Pin className={`w-3.5 h-3.5 ${pad.isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                        <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                          <span className="text-xs font-semibold truncate">{pad.name}</span>
                          {padCount !== null && (
                            <span
                              aria-label={`${padCount} ${padCount === 1 ? 'note' : 'notes'}`}
                              className="text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0"
                            >
                              {padCount}
                            </span>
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
                      style={padThemeStyle}
                      onClick={() => selectNotepad(pad)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectNotepad(pad);
                        }
                      }}
                      className={`pad-themed group w-full min-h-[44px] pl-2 pr-1.5 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--pad-card-active-bg)] border-[var(--pad-border-strong)] font-semibold'
                          : 'bg-[var(--pad-card-bg)] border-[var(--pad-border)] hover:bg-[var(--pad-card-hover-bg)] hover:border-[var(--pad-border-strong)]'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
                        {renderPadGlyph(pad)}
                      </span>
                      <span className="text-sm truncate flex-1">{pad.name}</span>
                      {padCount !== null && (
                        <span
                          aria-label={`${padCount} ${padCount === 1 ? 'note' : 'notes'}`}
                          className="text-xs text-[#203151]/50 dark:text-[#F4F0E8]/50 tabular-nums shrink-0"
                        >
                          {padCount}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTogglePinNotepad(pad);
                        }}
                        aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          pad.isPinned
                            ? 'text-[var(--pad-accent-text)]'
                            : 'text-[#203151]/30 dark:text-[#F4F0E8]/30 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--pad-pill-bg)]'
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

      {/* Mobile Top Navigation Bar (moved up, no logo/name row, Settings integrated) */}
      <header className="md:hidden shrink-0 z-30 bg-[#FFFDF9]/95 dark:bg-[#1E1E1E]/95 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10 flex items-stretch">
        <nav
          aria-label="Primary navigation"
          className="flex-1 min-w-0 grid grid-cols-4"
        >
          {navItems.map(({ id, label, Icon }) => {
            const active =
              (id === 'notepads'
                ? activeTab === 'notepads' || activeTab === 'search' || activeTab === 'gallery'
                : activeTab === id) && !settingsOpen;
            const isHolding = id === 'holding';
            return (
              <button
                key={id}
                type="button"
                {...(isHolding ? titleLongPress.handlers : {})}
                onClick={() => handleSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative h-12 sm:h-11 px-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[11px] sm:text-xs font-medium min-w-0 transition-colors ${
                  isHolding ? 'long-press-target' : ''
                } ${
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
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            aria-expanded={settingsOpen}
            className={`relative h-12 sm:h-11 px-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[11px] sm:text-xs font-medium min-w-0 transition-colors ${
              settingsOpen
                ? 'text-[#203151] dark:text-[#FFCB15] font-semibold'
                : 'text-[#203151]/58 dark:text-[#F4F0E8]/58'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full leading-tight">Settings</span>
            {settingsOpen && (
              <span className="absolute bottom-0 left-2 right-2 sm:left-3 sm:right-3 h-[2px] rounded-full bg-[#203151] dark:bg-[#FFCB15]" />
            )}
          </button>
        </nav>

        {isPrivateRevealed && (
          <button
            type="button"
            onClick={lockNow}
            aria-label="Lock now"
            title="Lock now"
            className="px-2.5 sm:px-3 shrink-0 border-l border-[#203151]/10 dark:border-white/10 bg-[#203151]/6 dark:bg-[#FFCB15]/12 text-[#203151] dark:text-[#FFCB15] text-[11px] font-semibold inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap hover:opacity-90 transition-opacity"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight">Lock</span>
          </button>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        {!isOnline && (
          <div className="md:hidden shrink-0 px-4 py-1.5 bg-[#FFCB15]/20 dark:bg-[#FFCB15]/15 border-b border-[#203151]/8 dark:border-white/8 text-center text-xs font-medium">
            Offline — cached notes &amp; local upload queue active
          </div>
        )}

        {activeTab === 'designs' && (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-sm opacity-60">
                Loading designs…
              </div>
            }
          >
            <DesignsView
              drafts={designDrafts}
              loading={designsLoading}
              driveConnected={driveConnected}
              driveReconnecting={driveState === 'reconnecting'}
              busyDraftId={designsBusyId}
              backHandlerRef={designsBackHandlerRef}
              onRefresh={() => void loadDesignDrafts()}
              onConnectDrive={() => void handleConnectDrive()}
              onCreateDesign={handleCreateNewDesign}
              onResumeDesign={(meta) => void handleResumeDesign(meta)}
              onSendToNotebook={(meta) => void handlePublishDesignFromList(meta)}
              onRenameDesign={handleRenameDesign}
              onDuplicateDesign={(meta) => void handleDuplicateDesign(meta)}
              onDeleteDesign={(meta) => setConfirmDelete({ type: 'design', design: meta })}
            />
          </Suspense>
        )}

        {activeTab === 'gallery' && (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-sm opacity-60">
                Loading media…
              </div>
            }
          >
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
              onEditImage={(note, attachment) => void handleOpenImageEditor(note, attachment)}
              onBack={() => {
                setActiveTab('notepads');
                setMobileShowStream(false);
              }}
            />
          </Suspense>
        )}

        {activeTab === 'search' && (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-sm opacity-60">
                Loading search…
              </div>
            }
          >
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
              onBack={() => {
                setActiveTab('notepads');
                setMobileShowStream(false);
              }}
            />
          </Suspense>
        )}

        {showMobileNotepadsBrowser && (
          <div className="md:hidden flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212]">
            <div className="shrink-0 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
              <div className="h-[52px] px-3 sm:px-4 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <h1 className="text-[15px] font-semibold truncate">Notepads</h1>
                  <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0">
                    {visibleNotepads.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectTab('search')}
                    aria-label="Search Holding Area and notepads"
                    title="Search Holding Area and notepads"
                    className="w-9 h-9 rounded-xl bg-[#EFE9DC]/80 dark:bg-[#121212] text-[#203151]/80 dark:text-[#F4F0E8]/85 flex items-center justify-center hover:bg-[#E4DCCB] dark:hover:bg-white/10 transition-colors"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('gallery')}
                    aria-label="Media gallery"
                    title="Media gallery"
                    className="w-9 h-9 rounded-xl bg-[#EFE9DC]/80 dark:bg-[#121212] text-[#203151]/80 dark:text-[#F4F0E8]/85 flex items-center justify-center hover:bg-[#E4DCCB] dark:hover:bg-white/10 transition-colors"
                  >
                    <Images className="w-4 h-4" />
                  </button>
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
                      setNotepadEditorDefaultType('standard');
                      setNotepadEditorOpen(true);
                    }}
                    className="h-9 px-3 sm:px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:opacity-90 transition-opacity"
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
                      const rawCount = noteCountsById[pad.id];
                      const padCount = typeof rawCount === 'number' && rawCount > 0 ? rawCount : null;

                      const padThemeStyle = getNotepadThemeStyle(pad.color, pad.isSystemHolding);

                      if (padsViewMode === 'tile') {
                        return (
                          <div
                            key={pad.id}
                            role="button"
                            tabIndex={0}
                            style={padThemeStyle}
                            onClick={() => selectNotepad(pad)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectNotepad(pad);
                              }
                            }}
                            className="pad-themed relative overflow-hidden rounded-2xl bg-[var(--pad-card-bg)] border border-[var(--pad-border)] hover:bg-[var(--pad-card-hover-bg)] hover:border-[var(--pad-border-strong)] p-4 pt-[19px] flex flex-col gap-3 min-h-[112px] cursor-pointer transition-colors"
                          >
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 top-0 h-[3px] bg-[var(--pad-accent-line)]"
                            />
                            <div className="flex items-start justify-between gap-2">
                              <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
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
                                    ? 'text-[var(--pad-accent-text)] bg-[var(--pad-pill-bg)]'
                                    : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 hover:bg-[var(--pad-pill-bg)]'
                                }`}
                              >
                                <Pin className={`w-4 h-4 ${pad.isPinned ? 'fill-current' : ''}`} />
                              </button>
                            </div>
                            <div className="min-w-0 mt-auto">
                              <div className="flex items-baseline justify-between gap-2 min-w-0">
                                <div className="text-[15px] font-semibold truncate">{pad.name}</div>
                                {padCount !== null && (
                                  <span
                                    aria-label={`${padCount} ${padCount === 1 ? 'note' : 'notes'}`}
                                    className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0"
                                  >
                                    {padCount}
                                  </span>
                                )}
                              </div>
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
                          style={padThemeStyle}
                          onClick={() => selectNotepad(pad)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              selectNotepad(pad);
                            }
                          }}
                          className="pad-themed w-full min-h-[60px] pl-4 pr-2 rounded-2xl bg-[var(--pad-card-bg)] border border-[var(--pad-border)] hover:bg-[var(--pad-card-hover-bg)] hover:border-[var(--pad-border-strong)] flex items-center gap-3 text-left cursor-pointer transition-colors"
                        >
                          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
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
                          {padCount !== null && (
                            <span
                              aria-label={`${padCount} ${padCount === 1 ? 'note' : 'notes'}`}
                              className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0"
                            >
                              {padCount}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleTogglePinNotepad(pad);
                            }}
                            aria-label={pad.isPinned ? `Unpin ${pad.name}` : `Pin ${pad.name}`}
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                              pad.isPinned
                                ? 'text-[var(--pad-accent-text)] bg-[var(--pad-pill-bg)]'
                                : 'text-[#203151]/35 dark:text-[#F4F0E8]/35 hover:bg-[var(--pad-pill-bg)]'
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
            onRequestMergeIntoNotepad={
              activeNotepad.isSystemHolding
                ? undefined
                : () => void handleOpenMergeNotepad(activeNotepad)
            }
            onLoadMore={() => void handleLoadMoreNotes()}
            activeSectionId={activeSectionId}
            onSelectSection={setActiveSectionId}
            onSaveSections={(nextSections, deletedSectionId) =>
              handleSaveSections(activeNotepad.id, nextSections, deletedSectionId)
            }
            onPromoteSection={
              activeNotepad.isSystemHolding
                ? undefined
                : (section) => handlePromoteSection(activeNotepad, section)
            }
            autoSplitLinks={autoSplitLinks}
            onSendNote={async (text, files, sectionId, splitLinks) => {
              await sendNoteToPad(
                activeNotepad.id,
                text,
                files,
                'composer',
                sectionId,
                splitLinks
              );
            }}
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
            onTogglePinNote={(note) => void handleTogglePinNote(note)}
            onToggleImportantNote={(note) => void handleToggleImportantNote(note)}
            onRequestMoveNote={(note) => {
              setPadPickerMode('move');
              setMoveTargetNotes([note]);
            }}
            onRequestMoveToStandard={(note) => {
              setPadPickerMode('move_to_standard');
              setMoveTargetNotes([note]);
            }}
            onRequestCopyToDraft={(note) => {
              setPadPickerMode('copy_to_draft');
              setMoveTargetNotes([note]);
            }}
            onRequestDeleteNote={(note) => setConfirmDelete({ type: 'notes', notes: [note] })}
            onToggleDeadLink={(note, url) => void handleToggleDeadLink(note, url)}
            onTogglePinNotes={(groupNotes) => void handleTogglePinNotes(groupNotes)}
            onToggleImportantNotes={(groupNotes) => void handleToggleImportantNotes(groupNotes)}
            onToggleDeadLinksGroup={(entries) => void handleToggleDeadLinksGroup(entries)}
            onRequestMoveNotes={(groupNotes) => {
              setPadPickerMode('move');
              setMoveTargetNotes(groupNotes);
            }}
            onRequestMoveNotesToStandard={(groupNotes) => {
              setPadPickerMode('move_to_standard');
              setMoveTargetNotes(groupNotes);
            }}
            onRequestCopyNotesToDraft={(groupNotes) => {
              setPadPickerMode('copy_to_draft');
              setMoveTargetNotes(groupNotes);
            }}
            onRequestDeleteNotes={(groupNotes) =>
              setConfirmDelete({ type: 'notes', notes: groupNotes })
            }
            onBulkCleanupLinks={handleBulkCleanupLinks}
            onOpenAttachment={(note, attachment) => setViewerTarget({ note, attachment })}
            onEditImage={(note, attachment) => void handleOpenImageEditor(note, attachment)}
            onRetryQueue={() => void flushMediaQueue({ manual: true })}
            migratingLinks={migratingLinks}
            biometricActive={biometricEnabled && biometricStatus.isAvailable && hasPinConfigured}
            defaultLinkViewMode={defaultDailyView ? 'daily' : 'split'}
            backHandlerRef={streamBackHandlerRef}
            />
          </div>
        )}
      </main>

      {/* Toast / Undo Snackbar */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] px-4 py-2 text-sm font-medium shadow-lg flex items-center gap-3 leading-snug max-w-[min(92vw,28rem)] animate-sheet-up"
        >
          <span className="break-words min-w-0">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                if (toastTimerRef.current !== null) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
                fn?.();
              }}
              className="shrink-0 px-2.5 py-1 -mr-1.5 rounded-lg bg-[#FFFDF9]/18 dark:bg-[#121212]/12 hover:bg-[#FFFDF9]/28 dark:hover:bg-[#121212]/22 text-xs font-semibold tracking-wide uppercase transition-colors"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* Modals & Sheets (lazy-loaded on demand) */}
      {pinModalOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {notepadEditorOpen && (
        <Suspense fallback={null}>
          <NotepadEditorModal
            open={notepadEditorOpen}
            editingNotepad={editingNotepad}
            defaultPadType={notepadEditorDefaultType}
            busy={savingNotepad}
            onSave={(data) => void handleSaveNotepad(data)}
            onRequestMergeIntoNotepad={
              editingNotepad && !editingNotepad.isSystemHolding
                ? () => void handleOpenMergeNotepad(editingNotepad)
                : undefined
            }
            onClose={() => {
              setNotepadEditorOpen(false);
              setEditingNotepad(null);
              setNotepadEditorDefaultType('standard');
            }}
          />
        </Suspense>
      )}

      {Boolean(mergeSourcePad) && (
        <Suspense fallback={null}>
          <MoveNotepadSheet
            open={Boolean(mergeSourcePad)}
            sourcePad={mergeSourcePad}
            sourceNotes={mergeSourceNotes}
            loadingSourceNotes={mergeSourceLoading}
            notepads={notepads}
            isPrivateRevealed={isPrivateRevealed}
            busy={mergeBusy}
            onConfirmMerge={(targetPadId, keepSourceColor) =>
              handleConfirmMergeNotepad(targetPadId, keepSourceColor)
            }
            onClose={() => {
              if (!mergeBusy) {
                setMergeSourcePad(null);
                setMergeSourceNotes([]);
              }
            }}
          />
        </Suspense>
      )}

      {designPadOpen && activeDesignPayload && (
        <Suspense fallback={null}>
          <DrawingPadModal
            open={designPadOpen}
            mode="design"
            notepadName="Designs"
            initialDraft={activeDesignPayload}
            backHandlerRef={designPadBackHandlerRef}
            onSaveDraft={handleSaveDesignDraft}
            onPublishDesign={handlePublishDesignFromPad}
            onClose={() => setDesignPadOpen(false)}
          />
        </Suspense>
      )}

      {editingImage && (
        <Suspense fallback={null}>
          <DrawingPadModal
            open={Boolean(editingImage)}
            notepadName={notepadsById[editingImage.note.notepadId]?.name || 'Image'}
            initialImage={editingImage.initialImage}
            backHandlerRef={imageEditBackHandlerRef}
            onSaveOverImage={handleSaveOverEditedImage}
            onSaveAsNewImage={handleSaveAsNewEditedImage}
            onClose={() => setEditingImage(null)}
          />
        </Suspense>
      )}

      {Boolean(pendingPublishDesign) && (
        <Suspense fallback={null}>
          <MoveSheet
            open={Boolean(pendingPublishDesign)}
            mode="publish_design"
            noteLabel={pendingPublishDesign?.meta.title || 'Design'}
            currentNotepadId=""
            notepads={notepads}
            isPrivateRevealed={isPrivateRevealed}
            hasPinConfigured={hasPinConfigured}
            busy={publishingDesignBusy}
            zIndexClass="z-[90]"
            onMove={(padId, secId) => void handleConfirmPublishToNotepad(padId, secId)}
            onRequestRevealPin={openRevealPinPrompt}
            onClose={() => {
              if (!publishingDesignBusy) setPendingPublishDesign(null);
            }}
          />
        </Suspense>
      )}

      {moveTargetNotes.length > 0 && (
        <Suspense fallback={null}>
          <MoveSheet
            open={moveTargetNotes.length > 0}
            mode={padPickerMode}
            noteLabel={
              moveTargetNotes.length > 1
                ? `${moveTargetNotes.length} links`
                : moveTargetNotes[0]?.text.slice(0, 60) ||
                  moveTargetNotes[0]?.attachments[0]?.name ||
                  'Note'
            }
            currentNotepadId={moveTargetNotes[0]?.notepadId || activeNotepadId}
            currentSectionId={moveTargetNotes[0]?.sectionId}
            notepads={notepads}
            isPrivateRevealed={isPrivateRevealed}
            hasPinConfigured={hasPinConfigured}
            busy={movingNote}
            onMove={(padId, secId) => void handleMoveNote(padId, secId)}
            onCreateDraftPad={() => {
              setMoveTargetNotes([]);
              setEditingNotepad(null);
              setNotepadEditorDefaultType('draft');
              setNotepadEditorOpen(true);
            }}
            onRequestRevealPin={openRevealPinPrompt}
            onClose={() => setMoveTargetNotes([])}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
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
            onFlushQueue={() => void flushMediaQueue({ manual: true })}
            onSetupOrChangePin={() => {
              setPendingPinIntent({ kind: 'setup_pin' });
              setPinModalMode('setup');
              setPinModalError(null);
              setPinModalOpen(true);
            }}
            onLockNow={lockNow}
            exportBusyFormat={exportBusyFormat}
            onExportBackup={(format) => void handleExportBackup(format)}
            onSignOut={() => {
              flushPendingNoteDelete();
              setActiveSectionId(null);
              void signOutNotey().then(() => {
                if (Capacitor.isNativePlatform()) {
                  setMobileShowStream(false);
                }
              });
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {Boolean(viewerTarget) && (
        <Suspense fallback={null}>
          <MediaViewerModal
            open={Boolean(viewerTarget)}
            attachment={viewerTarget?.attachment || null}
            driveConnected={driveConnected}
            onConnectDrive={() => void handleConnectDrive()}
            onMoveNote={
              viewerTarget
                ? () => {
                    setPadPickerMode('move');
                    setMoveTargetNotes([viewerTarget.note]);
                  }
                : undefined
            }
            onEditImage={
              viewerTarget && viewerTarget.attachment.kind === 'image'
                ? () => {
                    const { note, attachment } = viewerTarget;
                    void handleOpenImageEditor(note, attachment);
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
        </Suspense>
      )}

      {Boolean(confirmDelete && confirmCopy) && (
        <Suspense fallback={null}>
          <ConfirmModal
            open={Boolean(confirmDelete && confirmCopy)}
            title={confirmCopy?.title || ''}
            description={confirmCopy?.description || ''}
            confirmLabel={confirmCopy?.label || 'Delete'}
            busy={deletingBusy}
            onConfirm={() => void handleExecuteConfirmedDelete()}
            onCancel={() => setConfirmDelete(null)}
          />
        </Suspense>
      )}

      {Boolean(removeEmptyPadPrompt) && (
        <Suspense fallback={null}>
          <ConfirmModal
            open={Boolean(removeEmptyPadPrompt)}
            title={`Remove empty "${removeEmptyPadPrompt?.sourcePad.name || ''}"?`}
            description={`Moved ${removeEmptyPadPrompt?.movedCount || 0} note${
              removeEmptyPadPrompt?.movedCount === 1 ? '' : 's'
            } into ${removeEmptyPadPrompt?.targetPadName || 'the target notepad'}. Remove the now-empty "${
              removeEmptyPadPrompt?.sourcePad.name || ''
            }" notepad, or keep it in your list?`}
            confirmLabel="Remove notepad"
            cancelLabel="Keep empty"
            destructive
            busy={removingEmptyPad}
            onConfirm={() => void handleConfirmRemoveEmptyPad()}
            onCancel={() => {
              if (removingEmptyPad) return;
              const prompt = removeEmptyPadPrompt;
              setRemoveEmptyPadPrompt(null);
              if (prompt) {
                showToast(
                  `Moved ${prompt.movedCount} note${prompt.movedCount === 1 ? '' : 's'} · kept empty "${prompt.sourcePad.name}"`
                );
              }
            }}
          />
        </Suspense>
      )}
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
