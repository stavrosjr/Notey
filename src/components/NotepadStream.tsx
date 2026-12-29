import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  EyeOff,
  FolderInput,
  Globe,
  History,
  Link2Off,
  Lock,
  MoreVertical,
  Paperclip,
  Pin,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  formatDateHeader,
  formatTimeOnly,
  MAX_NOTE_TEXT_LEN,
} from '../lib/constants';
import {
  analyzeNotepadLinks,
  isLinkFlaggedDead,
  isStandaloneLinkNote,
  toSafeHref,
} from '../lib/links';
import {
  applyMarkdownFormat,
  isCursorInsideCodeFence,
  type MarkdownAction,
} from '../lib/markdown';
import type { NoteAttachment, Notepad, NoteItem, NoteRevision, PrivacyMode } from '../types/notey';
import { AttachmentCard } from './AttachmentCard';
import type { CleanupMode } from './LinkCleanupModal';
import { MarkdownContent } from './MarkdownContent';
import { MarkdownToolbar } from './MarkdownToolbar';

const LinkCleanupModal = lazy(() =>
  import('./LinkCleanupModal').then((m) => ({ default: m.LinkCleanupModal }))
);
const RevisionHistoryModal = lazy(() =>
  import('./RevisionHistoryModal').then((m) => ({ default: m.RevisionHistoryModal }))
);
const RichNoteEditorModal = lazy(() =>
  import('./RichNoteEditorModal').then((m) => ({ default: m.RichNoteEditorModal }))
);

interface NotepadStreamProps {
  notepad: Notepad;
  notes: NoteItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  isUnlocked: boolean;
  driveConnected: boolean;
  uploadProgress: Record<string, number>;
  searchOpen: boolean;
  searchQuery: string;
  onToggleSearch: (open: boolean) => void;
  onSearchQueryChange: (q: string) => void;
  onBack?: () => void;
  onRequestUnlock: () => void;
  onEditNotepad: () => void;
  onChangePrivacyMode: (mode: PrivacyMode) => void;
  onRequestDeleteNotepad: () => void;
  onLoadMore: () => void;
  onSendNote: (text: string, files: File[]) => Promise<void>;
  onSaveEditNote: (noteId: string, text: string) => Promise<void>;
  onRestoreNoteRevision: (note: NoteItem, revision: NoteRevision) => Promise<void>;
  onTogglePinNote: (note: NoteItem) => void;
  onToggleImportantNote: (note: NoteItem) => void;
  onRequestMoveNote: (note: NoteItem) => void;
  onRequestMoveToStandard: (note: NoteItem) => void;
  onRequestCopyToDraft: (note: NoteItem) => void;
  onRequestDeleteNote: (note: NoteItem) => void;
  onToggleDeadLink: (note: NoteItem, url: string) => void;
  onTogglePinNotes: (notes: NoteItem[]) => void;
  onToggleImportantNotes: (notes: NoteItem[]) => void;
  onToggleDeadLinksGroup: (entries: { note: NoteItem; url: string }[]) => void;
  onRequestMoveNotes: (notes: NoteItem[]) => void;
  onRequestMoveNotesToStandard: (notes: NoteItem[]) => void;
  onRequestCopyNotesToDraft: (notes: NoteItem[]) => void;
  onRequestDeleteNotes: (notes: NoteItem[]) => void;
  onBulkCleanupLinks: (noteIds: string[], mode: CleanupMode) => Promise<void>;
  onOpenAttachment: (note: NoteItem, attachment: NoteAttachment) => void;
  onRetryQueue: () => void;
  migratingLinks?: boolean;
  biometricActive?: boolean;
  defaultLinkViewMode?: 'split' | 'daily';
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

const PRIVACY_MODE_OPTIONS: {
  id: PrivacyMode;
  label: string;
  desc: string;
  Icon: typeof Globe;
}[] = [
  { id: 'standard', label: 'Standard', desc: 'Visible in lists & gallery', Icon: Globe },
  { id: 'locked', label: 'Locked', desc: 'PIN to open, media hidden', Icon: Lock },
  { id: 'hidden', label: 'Hidden', desc: 'Hidden until unlocked', Icon: EyeOff },
];

export function NotepadStream({
  notepad,
  notes,
  loading,
  hasMore,
  loadingMore,
  isUnlocked,
  driveConnected,
  uploadProgress,
  searchOpen,
  searchQuery,
  onToggleSearch,
  onSearchQueryChange,
  onBack,
  onRequestUnlock,
  onEditNotepad,
  onChangePrivacyMode,
  onRequestDeleteNotepad,
  onLoadMore,
  onSendNote,
  onSaveEditNote,
  onRestoreNoteRevision,
  onTogglePinNote,
  onToggleImportantNote,
  onRequestMoveNote,
  onRequestMoveToStandard,
  onRequestCopyToDraft,
  onRequestDeleteNote,
  onToggleDeadLink,
  onTogglePinNotes,
  onToggleImportantNotes,
  onToggleDeadLinksGroup,
  onRequestMoveNotes,
  onRequestMoveNotesToStandard,
  onRequestCopyNotesToDraft,
  onRequestDeleteNotes,
  onBulkCleanupLinks,
  onOpenAttachment,
  onRetryQueue,
  migratingLinks = false,
  biometricActive = false,
  defaultLinkViewMode = 'daily',
  backHandlerRef,
}: NotepadStreamProps) {
  const [draftText, setDraftText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [linkViewMode, setLinkViewMode] = useState<'split' | 'daily'>(defaultLinkViewMode);
  const [privacyMenuOpen, setPrivacyMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [padBarExpanded, setPadBarExpanded] = useState(false);
  const [historyNoteId, setHistoryNoteId] = useState<string | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);

  // Rich editing & expandable composer state
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [composerLangMenuOpen, setComposerLangMenuOpen] = useState(false);
  const [richEditorOpen, setRichEditorOpen] = useState(false);
  const [richEditorMode, setRichEditorMode] = useState<'new' | 'edit'>('new');
  const [richEditorNoteId, setRichEditorNoteId] = useState<string | null>(null);
  const [richEditorInitialText, setRichEditorInitialText] = useState('');
  const [richEditorBusy, setRichEditorBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const privacyMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Reset transient overlays and apply default link view mode when switching notepads or changing Settings default.
  useEffect(() => {
    setLinkViewMode(defaultLinkViewMode);
    setCleanupModalOpen(false);
    setPrivacyMenuOpen(false);
    setMoreMenuOpen(false);
    setComposerLangMenuOpen(false);
    setRichEditorOpen(false);
    setPadBarExpanded(false);
    setHistoryNoteId(null);
  }, [notepad.id, defaultLinkViewMode]);

  // Let system back button close open dialogs/menus/expanded composer cleanly first.
  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (historyNoteId) {
        if (!historyBusy) setHistoryNoteId(null);
        return true;
      }
      if (cleanupModalOpen) {
        if (!cleanupBusy) setCleanupModalOpen(false);
        return true;
      }
      if (composerLangMenuOpen) {
        setComposerLangMenuOpen(false);
        return true;
      }
      if (composerExpanded) {
        setComposerExpanded(false);
        return true;
      }
      if (moreMenuOpen) {
        setMoreMenuOpen(false);
        return true;
      }
      if (privacyMenuOpen) {
        setPrivacyMenuOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [
    backHandlerRef,
    historyNoteId,
    historyBusy,
    cleanupModalOpen,
    cleanupBusy,
    composerLangMenuOpen,
    composerExpanded,
    moreMenuOpen,
    privacyMenuOpen,
  ]);

  // Close privacy popover on outside click or Escape
  useEffect(() => {
    if (!privacyMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (privacyMenuRef.current && !privacyMenuRef.current.contains(e.target as Node)) {
        setPrivacyMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrivacyMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [privacyMenuOpen]);

  // Close mobile overflow menu on outside click or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  const isLockedAndSealed =
    (notepad.privacyMode === 'locked' || notepad.privacyMode === 'hidden') && !isUnlocked;

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => {
      if (n.text.toLowerCase().includes(q)) return true;
      if (n.links.some((l) => l.toLowerCase().includes(q))) return true;
      if (n.attachments.some((a) => a.name.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [notes, searchQuery]);

  const { duplicateNoteIds, deadNoteIds } = useMemo(() => analyzeNotepadLinks(notes), [notes]);

  const historyNote = useMemo(
    () => (historyNoteId ? notes.find((n) => n.id === historyNoteId) || null : null),
    [notes, historyNoteId]
  );

  const deadStandaloneIds = useMemo(
    () =>
      notes
        .filter((n) => deadNoteIds.has(n.id) && isStandaloneLinkNote(n).isLinkOnly)
        .map((n) => n.id),
    [notes, deadNoteIds]
  );

  const duplicateIdList = useMemo(() => Array.from(duplicateNoteIds), [duplicateNoteIds]);

  const combinedCleanupIds = useMemo(() => {
    const set = new Set<string>([...deadStandaloneIds, ...duplicateIdList]);
    return Array.from(set);
  }, [deadStandaloneIds, duplicateIdList]);

  const handleConfirmCleanup = async (mode: CleanupMode) => {
    const ids =
      mode === 'dead'
        ? deadStandaloneIds
        : mode === 'duplicates'
          ? duplicateIdList
          : combinedCleanupIds;
    if (ids.length === 0) {
      setCleanupModalOpen(false);
      return;
    }
    setCleanupBusy(true);
    try {
      await onBulkCleanupLinks(ids, mode);
      setCleanupModalOpen(false);
    } finally {
      setCleanupBusy(false);
    }
  };

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => Boolean(n.isPinned)),
    [filteredNotes]
  );

  const unpinnedNotes = useMemo(
    () => filteredNotes.filter((n) => !n.isPinned),
    [filteredNotes]
  );

  // Group unpinned notes under ONE overarching date header per calendar day.
  const dateGroups = useMemo(() => {
    const groups: { dateKey: string; label: string; items: NoteItem[] }[] = [];
    for (const note of unpinnedNotes) {
      const last = groups[groups.length - 1];
      if (!last || last.dateKey !== note.dateKey) {
        groups.push({
          dateKey: note.dateKey,
          label: formatDateHeader(note.dateKey),
          items: [note],
        });
      } else {
        last.items.push(note);
      }
    }
    return groups;
  }, [unpinnedNotes]);

  useEffect(() => {
    if (!searchOpen && notes.length > 0 && !loadingMore) {
      bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [notepad.id, notes.length, searchOpen, loadingMore]);

  const handleFilePick = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setStagedFiles((prev) => [...prev, ...Array.from(files)].slice(0, 10));
  };

  const handleSend = async () => {
    const trimmed = draftText.trim();
    if ((!trimmed && stagedFiles.length === 0) || sending) return;
    setSending(true);
    try {
      await onSendNote(trimmed, stagedFiles);
      setDraftText('');
      setStagedFiles([]);
      setComposerLangMenuOpen(false);
      setComposerExpanded(false);
    } finally {
      setSending(false);
    }
  };

  const handleComposerFormat = (action: MarkdownAction, language = '') => {
    const el = composerRef.current;
    const start = el ? el.selectionStart : draftText.length;
    const end = el ? el.selectionEnd : draftText.length;
    const result = applyMarkdownFormat(draftText, start, end, action, language);
    if (result.nextText.length > MAX_NOTE_TEXT_LEN) return;
    setDraftText(result.nextText);
    setComposerExpanded(true);
    window.requestAnimationFrame(() => {
      const target = composerRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (isCursorInsideCodeFence(draftText, start) || start !== end) {
        e.preventDefault();
        const insert = '  ';
        const nextText = draftText.slice(0, start) + insert + draftText.slice(end);
        if (nextText.length > MAX_NOTE_TEXT_LEN) return;
        setDraftText(nextText);
        window.requestAnimationFrame(() => {
          el.setSelectionRange(start + insert.length, start + insert.length);
        });
      }
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSend();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && !composerExpanded) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleCopy = (note: NoteItem) => {
    void navigator.clipboard?.writeText(note.text);
    setCopiedId(note.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1500);
  };

  const handleCopyDailyGroup = (groupKey: string, texts: string[]) => {
    if (texts.length === 0) return;
    void navigator.clipboard?.writeText(texts.join('\n'));
    const key = `daily-${groupKey}`;
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
  };

  const openFullNewEditor = () => {
    setComposerLangMenuOpen(false);
    setRichEditorMode('new');
    setRichEditorNoteId(null);
    setRichEditorInitialText(draftText);
    setRichEditorOpen(true);
  };

  const openFullEditEditor = (note: NoteItem) => {
    setRichEditorMode('edit');
    setRichEditorNoteId(note.id);
    setRichEditorInitialText(note.text);
    setRichEditorOpen(true);
  };

  const handleRichEditorSave = async (text: string) => {
    setRichEditorBusy(true);
    try {
      if (richEditorMode === 'edit' && richEditorNoteId) {
        await onSaveEditNote(richEditorNoteId, text);
      } else {
        await onSendNote(text, stagedFiles);
        setDraftText('');
        setStagedFiles([]);
        setComposerExpanded(false);
      }
      setRichEditorOpen(false);
      setRichEditorNoteId(null);
    } finally {
      setRichEditorBusy(false);
    }
  };

  const headerTitle = notepad.name;
  const activePrivacyOption =
    PRIVACY_MODE_OPTIONS.find((opt) => opt.id === notepad.privacyMode) || PRIVACY_MODE_OPTIONS[0];
  const ActivePrivacyIcon = activePrivacyOption.Icon;

  return (
    <div
      className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212] relative"
      onDragOver={(e) => {
        if (isLockedAndSealed) return;
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        if (isLockedAndSealed) return;
        e.preventDefault();
        setIsDragging(false);
        handleFilePick(e.dataTransfer.files);
      }}
    >
      {/* Contextual Sub-view Toolbar */}
      <div className="shrink-0 z-20 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="max-w-5xl mx-auto h-[52px] px-2.5 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to notepads"
                className="md:hidden w-9 h-9 -ml-0.5 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <ArrowLeft className="w-[18px] h-[18px]" />
              </button>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 text-white text-xs font-semibold ${
                  notepad.isSystemHolding ? 'bg-[#203151] dark:bg-[#2E2E2E]' : ''
                }`}
                style={notepad.isSystemHolding ? undefined : { backgroundColor: notepad.color }}
              >
                {notepad.privacyMode === 'hidden' ? (
                  <EyeOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : notepad.privacyMode === 'locked' ? (
                  <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  headerTitle.slice(0, 1).toUpperCase()
                )}
              </span>
              <div className="min-w-0">
                <h1 className="text-[14px] sm:text-base font-semibold leading-tight truncate">
                  {headerTitle}
                </h1>
                {!notepad.isSystemHolding && notepad.keepRevisionHistory && (
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55 leading-none whitespace-nowrap">
                    <History className="w-3 h-3 shrink-0" />
                    <span>Draft pad · Revisions on</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!notepad.isSystemHolding && !isLockedAndSealed && (
              <div className="relative" ref={privacyMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setPrivacyMenuOpen((o) => !o);
                  }}
                  aria-haspopup="menu"
                  aria-expanded={privacyMenuOpen}
                  aria-label={`Privacy mode: ${activePrivacyOption.label}`}
                  className={`h-9 px-2 sm:px-2.5 rounded-xl inline-flex items-center gap-1 sm:gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    notepad.privacyMode === 'standard'
                      ? 'bg-[#EFE9DC] dark:bg-[#121212] text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#E4DCCB] dark:hover:bg-white/10'
                      : 'bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212]'
                  }`}
                >
                  <ActivePrivacyIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{activePrivacyOption.label}</span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
                </button>
                {privacyMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-56 max-w-[calc(100vw-1.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 z-40 animate-fade-in"
                  >
                    {PRIVACY_MODE_OPTIONS.map(({ id, label, desc, Icon }) => {
                      const selected = notepad.privacyMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            setPrivacyMenuOpen(false);
                            if (id !== notepad.privacyMode) {
                              onChangePrivacyMode(id);
                            }
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-xl flex items-start gap-2.5 transition-colors ${
                            selected
                              ? 'bg-[#203151]/8 dark:bg-[#FFCB15]/14 text-[#203151] dark:text-[#FFCB15]'
                              : 'hover:bg-[#EFE9DC]/65 dark:hover:bg-white/8'
                          }`}
                        >
                          <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold flex items-center justify-between gap-2">
                              <span>{label}</span>
                              {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                            <div className="text-[11px] text-[#203151]/60 dark:text-[#F4F0E8]/60 mt-0.5">
                              {desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {!isLockedAndSealed && (
              <div
                role="group"
                aria-label="Link view mode"
                className="flex items-center p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]"
              >
                <button
                  type="button"
                  onClick={() => setLinkViewMode('split')}
                  className={`h-8 px-2 sm:px-2.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                    linkViewMode === 'split'
                      ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                      : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                  }`}
                >
                  Split
                </button>
                <button
                  type="button"
                  onClick={() => setLinkViewMode('daily')}
                  className={`h-8 px-2 sm:px-2.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                    linkViewMode === 'daily'
                      ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                      : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                  }`}
                >
                  Daily
                </button>
              </div>
            )}

            {/* Desktop inline secondary actions */}
            {!isLockedAndSealed && (
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleSearch(!searchOpen)}
                  aria-label="Search in notepad"
                  title="Search in notepad"
                  className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
                    searchOpen
                      ? 'bg-[#EFE9DC] dark:bg-white/12 text-[#203151] dark:text-[#FFCB15]'
                      : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                  }`}
                >
                  <Search className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={onEditNotepad}
                  aria-label="Notepad options"
                  title="Notepad options"
                  className="w-9 h-9 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
                >
                  <SlidersHorizontal className="w-[18px] h-[18px]" />
                </button>
                {!notepad.isSystemHolding && (
                  <button
                    type="button"
                    onClick={onRequestDeleteNotepad}
                    aria-label="Delete notepad"
                    title="Delete notepad"
                    className="w-9 h-9 flex items-center justify-center rounded-xl text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10 transition-colors"
                  >
                    <Trash2 className="w-[17px] h-[17px]" />
                  </button>
                )}
              </div>
            )}

            {/* Mobile overflow menu for secondary actions so toolbar never clips at 320px */}
            {!isLockedAndSealed && (
              <div className="relative sm:hidden" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setPrivacyMenuOpen(false);
                    setMoreMenuOpen((o) => !o);
                  }}
                  aria-label="Notepad actions"
                  aria-haspopup="menu"
                  aria-expanded={moreMenuOpen}
                  className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
                    searchOpen || moreMenuOpen
                      ? 'bg-[#EFE9DC] dark:bg-white/12 text-[#203151] dark:text-[#FFCB15]'
                      : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                  }`}
                >
                  <MoreVertical className="w-[18px] h-[18px]" />
                </button>
                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-48 max-w-[calc(100vw-1.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 z-40 animate-fade-in"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onToggleSearch(!searchOpen);
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-medium hover:bg-[#EFE9DC]/65 dark:hover:bg-white/8"
                    >
                      <Search className="w-4 h-4 shrink-0" />
                      <span>{searchOpen ? 'Close search' : 'Search notes'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onEditNotepad();
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-medium hover:bg-[#EFE9DC]/65 dark:hover:bg-white/8"
                    >
                      <SlidersHorizontal className="w-4 h-4 shrink-0" />
                      <span>Notepad options</span>
                    </button>
                    {!notepad.isSystemHolding && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onRequestDeleteNotepad();
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-medium text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span>Delete notepad</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Privacy & Revision Bar (collapsed by default) */}
      {!notepad.isSystemHolding && !isLockedAndSealed && (
        <div className="shrink-0 z-10 bg-[#FFFDF9]/70 dark:bg-[#1A1A1A]/90 border-b border-[#203151]/8 dark:border-white/8">
          <div className="max-w-5xl mx-auto px-3 sm:px-6">
            {padBarExpanded ? (
              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notepad.privacyMode === 'locked'}
                    onClick={() =>
                      onChangePrivacyMode(
                        notepad.privacyMode === 'locked' ? 'standard' : 'locked'
                      )
                    }
                    className="h-8 pl-2.5 pr-1.5 rounded-lg bg-[#EFE9DC]/65 dark:bg-white/[0.04] border border-[#203151]/10 dark:border-white/10 inline-flex items-center gap-2 text-xs text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>PIN lock</span>
                    <span
                      aria-hidden="true"
                      className={`relative w-7 h-4 rounded-full transition-colors shrink-0 ${
                        notepad.privacyMode === 'locked'
                          ? 'bg-[#203151]/45 dark:bg-[#F4F0E8]/35'
                          : 'bg-[#203151]/15 dark:bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-[#FFFDF9]/95 dark:bg-[#F4F0E8]/80 shadow-sm transition-transform ${
                          notepad.privacyMode === 'locked' ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={notepad.privacyMode === 'hidden'}
                    onClick={() =>
                      onChangePrivacyMode(
                        notepad.privacyMode === 'hidden' ? 'standard' : 'hidden'
                      )
                    }
                    className="h-8 pl-2.5 pr-1.5 rounded-lg bg-[#EFE9DC]/65 dark:bg-white/[0.04] border border-[#203151]/10 dark:border-white/10 inline-flex items-center gap-2 text-xs text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                  >
                    <EyeOff className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>Hidden</span>
                    <span
                      aria-hidden="true"
                      className={`relative w-7 h-4 rounded-full transition-colors shrink-0 ${
                        notepad.privacyMode === 'hidden'
                          ? 'bg-[#203151]/45 dark:bg-[#F4F0E8]/35'
                          : 'bg-[#203151]/15 dark:bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-[#FFFDF9]/95 dark:bg-[#F4F0E8]/80 shadow-sm transition-transform ${
                          notepad.privacyMode === 'hidden' ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>

                  {notepad.keepRevisionHistory && (
                    <span className="h-8 px-2.5 rounded-lg bg-[#EFE9DC]/45 dark:bg-white/[0.03] border border-[#203151]/8 dark:border-white/8 inline-flex items-center gap-1.5 text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 whitespace-nowrap">
                      <History className="w-3.5 h-3.5 shrink-0" />
                      <span>Revisions on send</span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setPadBarExpanded(false)}
                  aria-expanded="true"
                  aria-label="Collapse notepad controls"
                  className="w-8 h-8 -mr-1 rounded-lg flex items-center justify-center text-[#203151]/55 dark:text-[#F4F0E8]/55 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0 transition-colors"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPadBarExpanded(true)}
                aria-expanded="false"
                aria-label="Expand notepad controls"
                className="w-full h-7 flex items-center justify-between gap-2 text-[11px] text-[#203151]/50 dark:text-[#F4F0E8]/50 hover:text-[#203151]/75 dark:hover:text-[#F4F0E8]/75 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  {notepad.keepRevisionHistory ? (
                    <>
                      <History className="w-3 h-3 shrink-0" />
                      <span className="truncate">Revisions on send</span>
                    </>
                  ) : (
                    <span>Privacy &amp; controls</span>
                  )}
                  {notepad.privacyMode !== 'standard' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{notepad.privacyMode === 'locked' ? 'PIN lock on' : 'Hidden'}</span>
                    </>
                  )}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* In-Notepad Search Bar */}
      {searchOpen && !isLockedAndSealed && (
        <div className="shrink-0 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-b border-[#203151]/10 dark:border-white/10">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2">
            <Search className="w-4 h-4 text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder={`Search inside ${notepad.name}…`}
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none min-h-[36px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 px-2 shrink-0"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSearchQueryChange('');
                onToggleSearch(false);
              }}
              aria-label="Close search"
              className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Link Cleanup / Migration Bar */}
      {!isLockedAndSealed &&
        (migratingLinks || deadStandaloneIds.length > 0 || duplicateIdList.length > 0) && (
          <div className="shrink-0 px-3 sm:px-5 py-2 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 border-b border-[#203151]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex items-center gap-2 text-[#203151]/75 dark:text-[#F4F0E8]/75 truncate tabular-nums">
              {migratingLinks ? (
                <span>Splitting bulk links into individual messages…</span>
              ) : (
                <>
                  {deadStandaloneIds.length > 0 && (
                    <span className="font-medium text-[#9E473E] dark:text-[#F7A49B]">
                      {deadStandaloneIds.length} dead
                    </span>
                  )}
                  {deadStandaloneIds.length > 0 && duplicateIdList.length > 0 && <span>·</span>}
                  {duplicateIdList.length > 0 && (
                    <span className="font-medium text-[#B87D2B] dark:text-[#F3CF94]">
                      {duplicateIdList.length} duplicate
                      {duplicateIdList.length === 1 ? '' : 's'}
                    </span>
                  )}
                </>
              )}
            </div>
            {!migratingLinks && combinedCleanupIds.length > 0 && (
              <button
                type="button"
                onClick={() => setCleanupModalOpen(true)}
                className="min-h-[32px] px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ml-auto"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Clean up ({combinedCleanupIds.length})
              </button>
            )}
          </div>
        )}

      {/* Locked Gate */}
      {isLockedAndSealed && (
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#EFE9DC] dark:bg-[#1E1E1E] flex items-center justify-center shrink-0">
            <Lock className="w-7 h-7 text-[#203151] dark:text-[#FFCB15]" />
          </div>
          <h2 className="mt-4 text-lg font-semibold break-words max-w-full">{notepad.name} is locked</h2>
          <button
            type="button"
            onClick={onRequestUnlock}
            className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold"
          >
            {biometricActive ? 'Unlock with fingerprint or PIN' : 'Unlock with PIN'}
          </button>
        </div>
      )}

      {/* Message Stream */}
      {!isLockedAndSealed && (
        <>
          <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-5">
            {hasMore && !searchQuery && (
              <div className="text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="min-h-[40px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-[#1E1E1E] text-xs font-medium hover:opacity-90 disabled:opacity-50"
                >
                  {loadingMore ? 'Loading older notes…' : 'Load older notes'}
                </button>
              </div>
            )}

            {loading && (
              <div className="space-y-3 max-w-2xl mx-auto pt-4">
                <div className="h-16 rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E1E1E] animate-pulse" />
                <div className="h-24 rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E1E1E] animate-pulse" />
              </div>
            )}

            {!loading && pinnedNotes.length === 0 && dateGroups.length === 0 && (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-6">
                <h2 className="text-base font-semibold">
                  {searchQuery
                    ? 'No matching notes in this notepad'
                    : notepad.isSystemHolding
                      ? 'Your Holding Area is clear'
                      : `No notes in ${notepad.name} yet`}
                </h2>
                <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 max-w-sm">
                  {searchQuery
                    ? 'Try a different keyword or clear the search filter.'
                    : notepad.keepRevisionHistory
                      ? 'Type a quick note, paste a link, or attach photos, PDFs, and files below. Revisions are saved when you send.'
                      : 'Type a quick note, paste a link, or attach photos, PDFs, and files below.'}
                </p>
              </div>
            )}

            {!loading &&
              (() => {
                const renderRichText = (text: string, note: NoteItem) => (
                  <MarkdownContent text={text} note={note} />
                );

                const renderNoteCard = (note: NoteItem, opts?: { showDateInMeta?: boolean }) => {
                  const linkInfo = isStandaloneLinkNote(note);
                  const isDead =
                    linkInfo.isLinkOnly && linkInfo.url
                      ? isLinkFlaggedDead(note, linkInfo.url)
                      : false;
                  const isDup = duplicateNoteIds.has(note.id);
                  const primaryUrl =
                    linkInfo.url || (note.links.length === 1 ? note.links[0] : undefined);
                  const isPinned = Boolean(note.isPinned);
                  const isImportant = Boolean(note.isImportant);

                  return (
                    <article
                      key={note.id}
                      className={`rounded-2xl border px-4 py-3 transition-colors ${
                        isImportant
                          ? 'bg-[#FFFDF6] dark:bg-[#211E16] border-[#B87D2B]/40 dark:border-[#FFCB15]/35 border-l-[3px] border-l-[#B87D2B] dark:border-l-[#FFCB15]'
                          : 'bg-[#FFFDF9] dark:bg-[#1E1E1E] border-[#203151]/10 dark:border-white/10'
                      } ${isDead ? 'opacity-70' : ''}`}
                    >
                      {note.attachments.length > 0 && (
                        <div className="space-y-2 mb-2.5">
                          {note.attachments.map((att) => (
                            <AttachmentCard
                              key={att.id}
                              attachment={att}
                              driveConnected={driveConnected}
                              uploadProgress={
                                att.localQueueId ? uploadProgress[att.localQueueId] : undefined
                              }
                              onOpen={(a) => onOpenAttachment(note, a)}
                              onRetryQueue={onRetryQueue}
                            />
                          ))}
                        </div>
                      )}

                      {linkInfo.isLinkOnly && linkInfo.url && linkInfo.href ? (
                        <div className="space-y-1.5">
                          <a
                            href={linkInfo.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`block text-[15px] leading-relaxed underline underline-offset-2 break-all ${
                              isDead
                                ? 'line-through text-[#9E473E] dark:text-[#F7A49B]'
                                : 'text-[#2E5A88] dark:text-[#8BB8E8]'
                            }`}
                          >
                            {linkInfo.url}
                          </a>
                          {(isDead || isDup) && (
                            <div className="flex items-center gap-1.5 text-xs font-medium">
                              {isDead && (
                                <span className="text-[#9E473E] dark:text-[#F7A49B]">Dead</span>
                              )}
                              {isDead && isDup && (
                                <span
                                  aria-hidden="true"
                                  className="text-[#203151]/35 dark:text-[#F4F0E8]/35"
                                >
                                  ·
                                </span>
                              )}
                              {isDup && (
                                <span className="text-[#8C5B18] dark:text-[#F3CF94]">
                                  Duplicate
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          {note.text && renderRichText(note.text, note)}
                          {note.links.length > 0 && !note.text && (
                            <div className="mt-1 space-y-1">
                              {note.links.map((url) => {
                                const dead = isLinkFlaggedDead(note, url);
                                return (
                                  <a
                                    key={url}
                                    href={/^https?:\/\//i.test(url) ? url : `https://${url}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`block text-sm underline underline-offset-2 break-all ${
                                      dead
                                        ? 'line-through text-[#9E473E] dark:text-[#F7A49B]'
                                        : 'text-[#2E5A88] dark:text-[#8BB8E8]'
                                    }`}
                                  >
                                    {url}
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}

                      <div className="mt-2 pt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
                        <span className="tabular-nums min-w-0 inline-flex flex-wrap items-center gap-1.5">
                          <span>
                            {opts?.showDateInMeta ? `${formatDateHeader(note.dateKey)} · ` : ''}
                            {formatTimeOnly(note.createdAt)}
                            {note.source !== 'composer' ? ' · Shared' : ''}
                          </span>
                          {isImportant && (
                            <span className="inline-flex items-center gap-1 text-[#B87D2B] dark:text-[#FFCB15] font-medium">
                              <span aria-hidden="true">·</span>
                              <Star className="w-3 h-3 fill-current shrink-0" />
                              <span>Important</span>
                            </span>
                          )}
                        </span>
                        <div className="flex flex-wrap items-center justify-end gap-0.5 -mr-1.5 ml-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => onTogglePinNote(note)}
                            aria-label={isPinned ? 'Unpin note' : 'Pin note'}
                            aria-pressed={isPinned}
                            title={isPinned ? 'Unpin note' : 'Pin to top'}
                            className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors ${
                              isPinned
                                ? 'text-[#203151] dark:text-[#FFCB15] bg-[#203151]/8 dark:bg-[#FFCB15]/15'
                                : 'hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                            }`}
                          >
                            <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleImportantNote(note)}
                            aria-label={
                              isImportant ? 'Remove Important flag' : 'Mark as Important'
                            }
                            aria-pressed={isImportant}
                            title={isImportant ? 'Remove Important flag' : 'Mark as Important'}
                            className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors ${
                              isImportant
                                ? 'text-[#B87D2B] dark:text-[#FFCB15] bg-[#B87D2B]/12 dark:bg-[#FFCB15]/15'
                                : 'hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isImportant ? 'fill-current' : ''}`}
                            />
                          </button>
                          {note.text && (
                            <button
                              type="button"
                              onClick={() => handleCopy(note)}
                              aria-label="Copy text"
                              title="Copy text"
                              className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                            >
                              {copiedId === note.id ? (
                                <Check className="w-3.5 h-3.5 text-[#3A7D6B]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {primaryUrl && (
                            <button
                              type="button"
                              onClick={() => onToggleDeadLink(note, primaryUrl)}
                              aria-label={
                                isLinkFlaggedDead(note, primaryUrl)
                                  ? 'Unflag dead link'
                                  : 'Flag link as dead'
                              }
                              title={
                                isLinkFlaggedDead(note, primaryUrl)
                                  ? 'Restore link'
                                  : 'Flag as dead'
                              }
                              className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg ${
                                isLinkFlaggedDead(note, primaryUrl)
                                  ? 'text-[#9E473E] bg-[#9E473E]/12 dark:text-[#F7A49B] dark:bg-[#9E473E]/25'
                                  : 'hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                              }`}
                            >
                              <Link2Off className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(notepad.keepRevisionHistory ||
                            (note.revisions && note.revisions.length > 0)) && (
                            <button
                              type="button"
                              onClick={() => setHistoryNoteId(note.id)}
                              aria-label="Revision history"
                              title="Revision history"
                              className="min-w-[34px] min-h-[34px] px-1.5 flex items-center justify-center gap-1 rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                            >
                              <History className="w-3.5 h-3.5 shrink-0" />
                              {note.revisions && note.revisions.length > 0 && (
                                <span className="text-[11px] tabular-nums opacity-75">
                                  {note.revisions.length}
                                </span>
                              )}
                            </button>
                          )}
                          {notepad.keepRevisionHistory ? (
                            <button
                              type="button"
                              onClick={() => onRequestMoveToStandard(note)}
                              aria-label="Move to Standard pad"
                              title="Move to Standard pad"
                              className="min-h-[34px] px-2 flex items-center gap-1 rounded-lg text-[11px] font-medium text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 whitespace-nowrap"
                            >
                              <ArrowRight className="w-3 h-3 shrink-0" />
                              <span>To Standard</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRequestCopyToDraft(note)}
                              aria-label="Copy to Draft pad"
                              title="Copy to Draft pad"
                              className="min-h-[34px] px-2 flex items-center gap-1 rounded-lg text-[11px] font-medium text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 whitespace-nowrap"
                            >
                              <History className="w-3 h-3 shrink-0" />
                              <span>To Draft</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openFullEditEditor(note)}
                            aria-label="Edit note"
                            title="Edit note"
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestMoveNote(note)}
                            aria-label="Move note"
                            title="Move note"
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteNote(note)}
                            aria-label="Delete note"
                            title="Delete note"
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                };

                return (
                  <>
                    {pinnedNotes.length > 0 && (
                      <section className="max-w-3xl mx-auto space-y-2.5">
                        <div className="flex justify-center py-1">
                          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#203151]/75 dark:text-[#FFCB15]/90 bg-[#EFE9DC]/85 dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 px-3 py-1 rounded-md">
                            <Pin className="w-3 h-3 fill-current" />
                            <span>Pinned</span>
                            <span className="tabular-nums opacity-70">{pinnedNotes.length}</span>
                          </h2>
                        </div>
                        {pinnedNotes.map((note) => renderNoteCard(note, { showDateInMeta: true }))}
                      </section>
                    )}

                    {dateGroups.map((group) => {
                      const singleNote = group.items.length === 1 ? group.items[0] : null;
                      const singleStandalone = singleNote ? isStandaloneLinkNote(singleNote) : null;
                      const renderAsCombinedDailyCard =
                        linkViewMode === 'daily' &&
                        group.items.length > 0 &&
                        (group.items.length > 1 ||
                          Boolean(
                            singleStandalone?.isLinkOnly &&
                              singleStandalone.url &&
                              singleStandalone.href
                          ));

                      const groupNotes = group.items;
                      const allStandaloneLinks =
                        renderAsCombinedDailyCard &&
                        groupNotes.every((n) => {
                          const info = isStandaloneLinkNote(n);
                          return info.isLinkOnly && Boolean(info.url) && Boolean(info.href);
                        });
                      const groupLinkEntries = renderAsCombinedDailyCard
                        ? groupNotes.flatMap((note) => {
                            const info = isStandaloneLinkNote(note);
                            if (info.isLinkOnly && info.url) {
                              return [{ note, url: info.url }];
                            }
                            return note.links.map((url) => ({ note, url }));
                          })
                        : [];
                      const copyableTexts = renderAsCombinedDailyCard
                        ? groupNotes.map((n) => n.text.trim()).filter(Boolean)
                        : [];
                      const itemWord = allStandaloneLinks ? 'link' : 'item';

                      return (
                        <section key={group.dateKey} className="max-w-3xl mx-auto space-y-2.5">
                          <div className="sticky top-0 z-10 flex justify-center py-1 pointer-events-none">
                            <h2 className="text-xs font-semibold tracking-wide text-[#203151]/70 dark:text-[#F4F0E8]/75 bg-[#F7F3EB]/92 dark:bg-[#121212]/92 backdrop-blur-sm px-3 py-1 rounded-md">
                              {group.label}
                            </h2>
                          </div>

                          {renderAsCombinedDailyCard ? (
                            <article className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/8 dark:border-white/8 divide-y divide-[#203151]/8 dark:divide-white/8 shadow-[0_1px_2px_rgba(32,49,81,0.04)] overflow-hidden">
                              {groupNotes.map((note) => {
                                const info = isStandaloneLinkNote(note);
                                const isImportant = Boolean(note.isImportant);
                                const isDup = duplicateNoteIds.has(note.id);

                                if (info.isLinkOnly && info.url && info.href) {
                                  const url = info.url;
                                  const href = info.href;
                                  const isDead = isLinkFlaggedDead(note, url);
                                  return (
                                    <div
                                      key={note.id}
                                      className={`px-4 py-2.5 space-y-1 ${
                                        isImportant
                                          ? 'bg-[#B87D2B]/[0.05] dark:bg-[#FFCB15]/[0.05]'
                                          : ''
                                      } ${isDead ? 'opacity-65' : ''}`}
                                    >
                                      <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`block text-[14px] leading-snug underline underline-offset-2 break-all ${
                                          isDead
                                            ? 'line-through text-[#9E473E] dark:text-[#F7A49B]'
                                            : 'text-[#2E5A88] dark:text-[#8BB8E8]'
                                        }`}
                                      >
                                        {url}
                                      </a>
                                      {(isImportant || isDead || isDup) && (
                                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                                          {isImportant && (
                                            <span className="inline-flex items-center gap-1 text-[#B87D2B] dark:text-[#FFCB15]">
                                              <Star className="w-3 h-3 fill-current shrink-0" />
                                              <span>Important</span>
                                            </span>
                                          )}
                                          {isImportant && (isDead || isDup) && (
                                            <span
                                              aria-hidden="true"
                                              className="text-[#203151]/35 dark:text-[#F4F0E8]/35"
                                            >
                                              ·
                                            </span>
                                          )}
                                          {isDead && (
                                            <span className="text-[#9E473E] dark:text-[#F7A49B]">
                                              Dead
                                            </span>
                                          )}
                                          {isDead && isDup && (
                                            <span
                                              aria-hidden="true"
                                              className="text-[#203151]/35 dark:text-[#F4F0E8]/35"
                                            >
                                              ·
                                            </span>
                                          )}
                                          {isDup && (
                                            <span className="text-[#8C5B18] dark:text-[#F3CF94]">
                                              Duplicate
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                }

                                const hasDeadLink = note.links.some((url) =>
                                  isLinkFlaggedDead(note, url)
                                );
                                return (
                                  <div
                                    key={note.id}
                                    className={`px-4 py-3 space-y-2 ${
                                      isImportant
                                        ? 'bg-[#B87D2B]/[0.05] dark:bg-[#FFCB15]/[0.05]'
                                        : ''
                                    }`}
                                  >
                                    {note.attachments.length > 0 && (
                                      <div className="space-y-2">
                                        {note.attachments.map((att) => (
                                          <AttachmentCard
                                            key={att.id}
                                            attachment={att}
                                            driveConnected={driveConnected}
                                            uploadProgress={
                                              att.localQueueId
                                                ? uploadProgress[att.localQueueId]
                                                : undefined
                                            }
                                            onOpen={(a) => onOpenAttachment(note, a)}
                                            onRetryQueue={onRetryQueue}
                                          />
                                        ))}
                                      </div>
                                    )}
                                    {note.text && renderRichText(note.text, note)}
                                    {note.links.length > 0 && !note.text && (
                                      <div className="space-y-1">
                                        {note.links.map((url) => {
                                          const dead = isLinkFlaggedDead(note, url);
                                          const safeHref = toSafeHref(url);
                                          if (!safeHref) return null;
                                          return (
                                            <a
                                              key={url}
                                              href={safeHref}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className={`block text-sm underline underline-offset-2 break-all ${
                                                dead
                                                  ? 'line-through text-[#9E473E] dark:text-[#F7A49B]'
                                                  : 'text-[#2E5A88] dark:text-[#8BB8E8]'
                                              }`}
                                            >
                                              {url}
                                            </a>
                                          );
                                        })}
                                      </div>
                                    )}
                                    {(isImportant || hasDeadLink || isDup) && (
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                                        {isImportant && (
                                          <span className="inline-flex items-center gap-1 text-[#B87D2B] dark:text-[#FFCB15]">
                                            <Star className="w-3 h-3 fill-current shrink-0" />
                                            <span>Important</span>
                                          </span>
                                        )}
                                        {isImportant && (hasDeadLink || isDup) && (
                                          <span
                                            aria-hidden="true"
                                            className="text-[#203151]/35 dark:text-[#F4F0E8]/35"
                                          >
                                            ·
                                          </span>
                                        )}
                                        {hasDeadLink && (
                                          <span className="text-[#9E473E] dark:text-[#F7A49B]">
                                            Dead
                                          </span>
                                        )}
                                        {hasDeadLink && isDup && (
                                          <span
                                            aria-hidden="true"
                                            className="text-[#203151]/35 dark:text-[#F4F0E8]/35"
                                          >
                                            ·
                                          </span>
                                        )}
                                        {isDup && (
                                          <span className="text-[#8C5B18] dark:text-[#F3CF94]">
                                            Duplicate
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {(() => {
                                const allPinned = groupNotes.every((n) => Boolean(n.isPinned));
                                const allImportant = groupNotes.every((n) =>
                                  Boolean(n.isImportant)
                                );
                                const allDead =
                                  groupLinkEntries.length > 0 &&
                                  groupLinkEntries.every(({ note, url }) =>
                                    isLinkFlaggedDead(note, url)
                                  );
                                const copyKey = `daily-${group.dateKey}`;
                                return (
                                  <div className="px-3.5 sm:px-4 py-2 bg-[#F7F3EB]/50 dark:bg-[#121212]/40 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums">
                                      {groupNotes.length} {itemWord}
                                      {groupNotes.length === 1 ? '' : 's'}
                                    </span>
                                    <div className="flex flex-wrap items-center justify-end gap-0.5 -mr-1 ml-auto shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => onTogglePinNotes(groupNotes)}
                                        aria-label={
                                          allPinned
                                            ? `Unpin all ${itemWord}s`
                                            : `Pin all ${itemWord}s`
                                        }
                                        aria-pressed={allPinned}
                                        title={allPinned ? 'Unpin all' : 'Pin all to top'}
                                        className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors ${
                                          allPinned
                                            ? 'text-[#203151] dark:text-[#FFCB15] bg-[#203151]/8 dark:bg-[#FFCB15]/15'
                                            : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                        }`}
                                      >
                                        <Pin
                                          className={`w-3.5 h-3.5 ${
                                            allPinned ? 'fill-current' : ''
                                          }`}
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onToggleImportantNotes(groupNotes)}
                                        aria-label={
                                          allImportant
                                            ? 'Remove Important flag from all'
                                            : 'Mark all as Important'
                                        }
                                        aria-pressed={allImportant}
                                        title={
                                          allImportant
                                            ? 'Remove Important flag from all'
                                            : 'Mark all Important'
                                        }
                                        className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors ${
                                          allImportant
                                            ? 'text-[#B87D2B] dark:text-[#FFCB15] bg-[#B87D2B]/12 dark:bg-[#FFCB15]/15'
                                            : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                        }`}
                                      >
                                        <Star
                                          className={`w-3.5 h-3.5 ${
                                            allImportant ? 'fill-current' : ''
                                          }`}
                                        />
                                      </button>
                                      {copyableTexts.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyDailyGroup(group.dateKey, copyableTexts)
                                          }
                                          aria-label={
                                            allStandaloneLinks ? 'Copy all links' : 'Copy all text'
                                          }
                                          title={
                                            allStandaloneLinks ? 'Copy all links' : 'Copy all text'
                                          }
                                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
                                        >
                                          {copiedId === copyKey ? (
                                            <Check className="w-3.5 h-3.5 text-[#3A7D6B]" />
                                          ) : (
                                            <Copy className="w-3.5 h-3.5" />
                                          )}
                                        </button>
                                      )}
                                      {groupLinkEntries.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => onToggleDeadLinksGroup(groupLinkEntries)}
                                          aria-label={
                                            allDead
                                              ? 'Unflag all dead links'
                                              : 'Flag all links as dead'
                                          }
                                          aria-pressed={allDead}
                                          title={allDead ? 'Restore all links' : 'Flag all as dead'}
                                          className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors ${
                                            allDead
                                              ? 'text-[#9E473E] bg-[#9E473E]/12 dark:text-[#F7A49B] dark:bg-[#9E473E]/25'
                                              : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                          }`}
                                        >
                                          <Link2Off className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {notepad.keepRevisionHistory ? (
                                        <button
                                          type="button"
                                          onClick={() => onRequestMoveNotesToStandard(groupNotes)}
                                          aria-label="Move all to Standard pad"
                                          title="Move all to Standard pad"
                                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
                                        >
                                          <ArrowRight className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => onRequestCopyNotesToDraft(groupNotes)}
                                          aria-label="Copy all to Draft pad"
                                          title="Copy all to Draft pad"
                                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
                                        >
                                          <History className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onRequestMoveNotes(groupNotes)}
                                        aria-label={`Move all ${itemWord}s`}
                                        title="Move all to notepad"
                                        className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors"
                                      >
                                        <FolderInput className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onRequestDeleteNotes(groupNotes)}
                                        aria-label={`Delete all ${itemWord}s`}
                                        title={`Delete all ${itemWord}s`}
                                        className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()}
                            </article>
                          ) : (
                            group.items.map((note) => renderNoteCard(note))
                          )}
                        </section>
                      );
                    })}
                  </>
                );
              })()}
            <div ref={bottomAnchorRef} />
          </div>

          {/* Drag Overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-30 bg-[#203151]/20 dark:bg-[#FFCB15]/15 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
              <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] px-6 py-4 text-sm font-semibold shadow-lg">
                Drop files to attach to {notepad.name}
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="shrink-0 px-3 sm:px-6 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] bg-[#FFFDF9] dark:bg-[#1E1E1E] border-t border-[#203151]/10 dark:border-white/10">
            <div className="max-w-3xl mx-auto space-y-2">
              {composerExpanded && (
                <div className="pt-0.5 pb-1.5 border-b border-[#203151]/8 dark:border-white/8">
                  <MarkdownToolbar
                    compact
                    onFormat={handleComposerFormat}
                    langMenuOpen={composerLangMenuOpen}
                    onToggleLangMenu={setComposerLangMenuOpen}
                    onOpenFullEditor={openFullNewEditor}
                  />
                </div>
              )}

              {stagedFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {stagedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center gap-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#2A2A2A] px-2.5 py-1.5 text-xs max-w-full"
                    >
                      <span className="truncate max-w-[180px]">{file.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${file.name}`}
                        className="text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#9E473E]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-1.5 sm:gap-2 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleFilePick(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach files"
                  className="min-w-[40px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] flex items-center justify-center shrink-0 hover:opacity-90"
                >
                  <Paperclip className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerLangMenuOpen(false);
                    setComposerExpanded((v) => !v);
                  }}
                  aria-label={composerExpanded ? 'Collapse formatting toolbar' : 'Expand formatting toolbar'}
                  aria-expanded={composerExpanded}
                  title={composerExpanded ? 'Collapse composer' : 'Format & code'}
                  className={`min-w-[40px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    composerExpanded
                      ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#363636] dark:text-[#FFCB15]'
                      : 'bg-[#EFE9DC] dark:bg-[#2A2A2A] hover:opacity-90'
                  }`}
                >
                  {composerExpanded ? (
                    <ChevronDown className="w-5 h-5" />
                  ) : (
                    <ChevronUp className="w-5 h-5" />
                  )}
                </button>
                <textarea
                  ref={composerRef}
                  rows={composerExpanded ? 4 : 1}
                  maxLength={MAX_NOTE_TEXT_LEN}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    composerExpanded
                      ? 'Write Markdown or paste code… (Ctrl+Enter to send)'
                      : `Write to ${notepad.name}…`
                  }
                  className={`flex-1 min-w-0 rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 px-3 sm:px-3.5 py-2.5 leading-snug resize-none focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15] ${
                    composerExpanded
                      ? 'min-h-[104px] max-h-56 text-[14px] font-mono'
                      : 'min-h-[44px] sm:min-h-[46px] max-h-32 text-[15px]'
                  }`}
                />
                <button
                  type="button"
                  disabled={sending || (!draftText.trim() && stagedFiles.length === 0)}
                  onClick={() => void handleSend()}
                  aria-label="Send note"
                  className="min-w-[40px] min-h-[44px] sm:min-w-[46px] sm:min-h-[46px] rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {richEditorOpen && (
        <Suspense fallback={null}>
          <RichNoteEditorModal
            open={richEditorOpen}
            mode={richEditorMode}
            notepadName={notepad.name}
            initialText={richEditorInitialText}
            busy={richEditorBusy}
            backHandlerRef={backHandlerRef}
            onSave={handleRichEditorSave}
            onClose={() => {
              if (!richEditorBusy) {
                setRichEditorOpen(false);
                setRichEditorNoteId(null);
              }
            }}
          />
        </Suspense>
      )}

      {Boolean(historyNote) && (
        <Suspense fallback={null}>
          <RevisionHistoryModal
            open={Boolean(historyNote)}
            note={historyNote}
            busy={historyBusy}
            onRestore={async (revision) => {
              if (!historyNote) return;
              setHistoryBusy(true);
              try {
                await onRestoreNoteRevision(historyNote, revision);
                setHistoryNoteId(null);
              } finally {
                setHistoryBusy(false);
              }
            }}
            onClose={() => {
              if (!historyBusy) setHistoryNoteId(null);
            }}
          />
        </Suspense>
      )}

      {cleanupModalOpen && (
        <Suspense fallback={null}>
          <LinkCleanupModal
            open={cleanupModalOpen}
            deadCount={deadStandaloneIds.length}
            duplicateCount={duplicateIdList.length}
            combinedCount={combinedCleanupIds.length}
            busy={cleanupBusy}
            onConfirmCleanup={(mode) => void handleConfirmCleanup(mode)}
            onClose={() => {
              if (!cleanupBusy) setCleanupModalOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
