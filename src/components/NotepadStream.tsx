import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  EyeOff,
  FolderInput,
  Globe,
  Link2Off,
  Lock,
  Paperclip,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLongPress } from '../hooks/useLongPress';
import {
  formatDateHeader,
  formatTimeOnly,
  MAX_NOTE_TEXT_LEN,
} from '../lib/constants';
import {
  analyzeNotepadLinks,
  isLinkFlaggedDead,
  isStandaloneLinkNote,
  tokenizeTextWithLinks,
} from '../lib/links';
import type { NoteAttachment, Notepad, NoteItem, PrivacyMode } from '../types/notey';
import { AttachmentCard } from './AttachmentCard';
import { LinkCleanupModal, type CleanupMode } from './LinkCleanupModal';

interface NotepadStreamProps {
  notepad: Notepad;
  notes: NoteItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  isUnlocked: boolean;
  isPrivateRevealed: boolean;
  driveConnected: boolean;
  uploadProgress: Record<string, number>;
  searchOpen: boolean;
  searchQuery: string;
  onToggleSearch: (open: boolean) => void;
  onSearchQueryChange: (q: string) => void;
  onBackMobile?: () => void;
  onLongPressHeader: () => void;
  onRequestUnlock: () => void;
  onLockNow: () => void;
  onOpenSettings: () => void;
  onEditNotepad: () => void;
  onChangePrivacyMode: (mode: PrivacyMode) => void;
  onRequestDeleteNotepad: () => void;
  onLoadMore: () => void;
  onSendNote: (text: string, files: File[]) => Promise<void>;
  onSaveEditNote: (noteId: string, text: string) => Promise<void>;
  onRequestMoveNote: (note: NoteItem) => void;
  onRequestDeleteNote: (note: NoteItem) => void;
  onToggleDeadLink: (note: NoteItem, url: string) => void;
  onBulkCleanupLinks: (noteIds: string[], mode: CleanupMode) => Promise<void>;
  onOpenAttachment: (note: NoteItem, attachment: NoteAttachment) => void;
  onRetryQueue: () => void;
  migratingLinks?: boolean;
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
  isPrivateRevealed,
  driveConnected,
  uploadProgress,
  searchOpen,
  searchQuery,
  onToggleSearch,
  onSearchQueryChange,
  onBackMobile,
  onLongPressHeader,
  onRequestUnlock,
  onLockNow,
  onOpenSettings,
  onEditNotepad,
  onChangePrivacyMode,
  onRequestDeleteNotepad,
  onLoadMore,
  onSendNote,
  onSaveEditNote,
  onRequestMoveNote,
  onRequestDeleteNote,
  onToggleDeadLink,
  onBulkCleanupLinks,
  onOpenAttachment,
  onRetryQueue,
  migratingLinks = false,
}: NotepadStreamProps) {
  const [draftText, setDraftText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [linkViewMode, setLinkViewMode] = useState<'split' | 'daily'>('split');
  const [privacyMenuOpen, setPrivacyMenuOpen] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const privacyMenuRef = useRef<HTMLDivElement | null>(null);
  const longPressHeader = useLongPress({ delayMs: 600, onLongPress: onLongPressHeader });

  // Reset to individual messages by default when opening a notepad.
  useEffect(() => {
    setLinkViewMode('split');
    setCleanupModalOpen(false);
    setPrivacyMenuOpen(false);
  }, [notepad.id]);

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

  // Group notes under ONE overarching date header per calendar day.
  const dateGroups = useMemo(() => {
    const groups: { dateKey: string; label: string; items: NoteItem[] }[] = [];
    for (const note of filteredNotes) {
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
  }, [filteredNotes]);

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
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleCopy = (note: NoteItem) => {
    void navigator.clipboard?.writeText(note.text);
    setCopiedId(note.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1500);
  };

  const handleSaveEdit = async (noteId: string) => {
    await onSaveEditNote(noteId, editingText.trim());
    setEditingNoteId(null);
    setEditingText('');
  };

  const headerTitle = notepad.name;
  const activePrivacyOption =
    PRIVACY_MODE_OPTIONS.find((opt) => opt.id === notepad.privacyMode) || PRIVACY_MODE_OPTIONS[0];
  const ActivePrivacyIcon = activePrivacyOption.Icon;

  return (
    <div
      className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#101828] relative"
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
      {/* Header */}
      <header className="shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 bg-[#FFFDF9]/90 dark:bg-[#172236]/90 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to notepads"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div
            {...longPressHeader.handlers}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer long-press-target py-1"
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white text-sm font-semibold"
              style={{
                backgroundColor: notepad.color,
              }}
            >
              {notepad.privacyMode === 'hidden' ? (
                <EyeOff className="w-4 h-4" />
              ) : notepad.privacyMode === 'locked' ? (
                <Lock className="w-4 h-4" />
              ) : (
                headerTitle.slice(0, 1).toUpperCase()
              )}
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-semibold leading-tight truncate">{headerTitle}</h1>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!notepad.isSystemHolding && !isLockedAndSealed && (
            <div className="relative mr-1" ref={privacyMenuRef}>
              <button
                type="button"
                onClick={() => setPrivacyMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={privacyMenuOpen}
                aria-label={`Privacy mode: ${activePrivacyOption.label}`}
                className={`min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  notepad.privacyMode === 'standard'
                    ? 'bg-[#EFE9DC] dark:bg-[#101828] text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#E4DCCB] dark:hover:bg-white/10'
                    : 'bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828]'
                }`}
              >
                <ActivePrivacyIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{activePrivacyOption.label}</span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
              </button>
              {privacyMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-56 rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 z-40 animate-fade-in"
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
                          <div className="text-xs font-semibold flex items-center justify-between">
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
              className="flex items-center p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#101828] mr-1"
            >
              <button
                type="button"
                onClick={() => setLinkViewMode('split')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  linkViewMode === 'split'
                    ? 'bg-[#FFFDF9] dark:bg-[#273957] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                }`}
              >
                Split
              </button>
              <button
                type="button"
                onClick={() => setLinkViewMode('daily')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  linkViewMode === 'daily'
                    ? 'bg-[#FFFDF9] dark:bg-[#273957] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                }`}
              >
                Daily
              </button>
            </div>
          )}
          {!isLockedAndSealed && (
            <button
              type="button"
              onClick={() => onToggleSearch(!searchOpen)}
              aria-label="Search in notepad"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <Search className="w-5 h-5" />
            </button>
          )}
          {isPrivateRevealed && (
            <button
              type="button"
              onClick={onLockNow}
              className="min-h-[38px] px-3 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-xs font-semibold whitespace-nowrap hidden sm:inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock now
            </button>
          )}
          {!isLockedAndSealed && (
            <button
              type="button"
              onClick={onEditNotepad}
              aria-label="Notepad settings"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <Settings2 className="w-5 h-5" />
            </button>
          )}
          {!notepad.isSystemHolding && !isLockedAndSealed && (
            <button
              type="button"
              onClick={onRequestDeleteNotepad}
              aria-label="Delete notepad"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
          >
            <span className="w-2 h-2 rounded-full bg-[#203151] dark:bg-[#FFCB15]" />
          </button>
        </div>
      </header>

      {/* In-Notepad Search Bar */}
      {searchOpen && !isLockedAndSealed && (
        <div className="shrink-0 px-4 py-2.5 bg-[#FFFDF9] dark:bg-[#172236] border-b border-[#203151]/10 dark:border-white/10 flex items-center gap-2">
          <Search className="w-4 h-4 text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={`Search inside ${notepad.name}…`}
            className="flex-1 bg-transparent text-sm focus:outline-none min-h-[36px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 px-2"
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
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Link Cleanup / Migration Bar */}
      {!isLockedAndSealed &&
        (migratingLinks || deadStandaloneIds.length > 0 || duplicateIdList.length > 0) && (
          <div className="shrink-0 px-3 sm:px-5 py-2 bg-[#FFFDF9]/85 dark:bg-[#172236]/85 border-b border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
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
                className="min-h-[32px] px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Clean up ({combinedCleanupIds.length})
              </button>
            )}
          </div>
        )}

      {/* Locked Gate */}
      {isLockedAndSealed && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#EFE9DC] dark:bg-[#172236] flex items-center justify-center">
            <Lock className="w-7 h-7 text-[#203151] dark:text-[#FFCB15]" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">{notepad.name} is locked</h2>
          <button
            type="button"
            onClick={onRequestUnlock}
            className="mt-5 min-h-[46px] px-6 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-sm font-semibold"
          >
            Unlock with PIN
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
                  className="min-h-[40px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-[#172236] text-xs font-medium hover:opacity-90 disabled:opacity-50"
                >
                  {loadingMore ? 'Loading older notes…' : 'Load older notes'}
                </button>
              </div>
            )}

            {loading && (
              <div className="space-y-3 max-w-2xl mx-auto pt-4">
                <div className="h-16 rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#172236] animate-pulse" />
                <div className="h-24 rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#172236] animate-pulse" />
              </div>
            )}

            {!loading && dateGroups.length === 0 && (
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
                    : 'Type a quick note, paste a link, or attach photos, PDFs, and files below.'}
                </p>
              </div>
            )}

            {!loading &&
              dateGroups.map((group) => (
                <section key={group.dateKey} className="max-w-3xl mx-auto space-y-2.5">
                  <div className="sticky top-0 z-10 flex justify-center py-1 pointer-events-none">
                    <h2 className="text-xs font-semibold tracking-wide text-[#203151]/70 dark:text-[#F4F0E8]/75 bg-[#F7F3EB]/92 dark:bg-[#101828]/92 backdrop-blur-sm px-3 py-1 rounded-md">
                      {group.label}
                    </h2>
                  </div>

                  {(() => {
                    const renderRichText = (text: string, note: NoteItem) => {
                      const segments = tokenizeTextWithLinks(text);
                      if (segments.length === 0) return null;
                      return (
                        <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                          {segments.map((seg, idx) => {
                            if (seg.type === 'link' && seg.href) {
                              const dead = isLinkFlaggedDead(note, seg.value);
                              return (
                                <a
                                  key={`${seg.value}-${idx}`}
                                  href={seg.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`underline underline-offset-2 break-all ${
                                    dead
                                      ? 'line-through text-[#9E473E]/75 dark:text-[#F7A49B]/75'
                                      : 'text-[#2E5A88] dark:text-[#8BB8E8]'
                                  }`}
                                >
                                  {seg.value}
                                </a>
                              );
                            }
                            return <span key={idx}>{seg.value}</span>;
                          })}
                        </p>
                      );
                    };

                    const standaloneEntries =
                      linkViewMode === 'daily'
                        ? group.items
                            .map((note) => ({ note, info: isStandaloneLinkNote(note) }))
                            .filter((x) => x.info.isLinkOnly && x.info.url && x.info.href)
                        : [];
                    const dailyLinkNoteIds = new Set(standaloneEntries.map((x) => x.note.id));
                    const itemsToRender =
                      linkViewMode === 'daily'
                        ? group.items.filter((n) => !dailyLinkNoteIds.has(n.id))
                        : group.items;

                    return (
                      <>
                        {linkViewMode === 'daily' && standaloneEntries.length > 0 && (
                          <article className="rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 divide-y divide-[#203151]/8 dark:divide-white/8 shadow-[0_1px_2px_rgba(32,49,81,0.04)] overflow-hidden">
                            <div className="px-4 py-2 text-[11px] font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60 bg-[#F7F3EB]/50 dark:bg-[#101828]/40 tabular-nums">
                              {standaloneEntries.length} link
                              {standaloneEntries.length === 1 ? '' : 's'}
                            </div>
                            {standaloneEntries.map(({ note, info }) => {
                              const url = info.url!;
                              const href = info.href!;
                              const isDead = isLinkFlaggedDead(note, url);
                              const isDup = duplicateNoteIds.has(note.id);
                              return (
                                <div
                                  key={note.id}
                                  className={`px-4 py-2.5 flex items-center justify-between gap-2 ${
                                    isDead ? 'opacity-65' : ''
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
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
                                    {(isDead || isDup) && (
                                      <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                                        {isDead && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#9E473E]/12 text-[#9E473E] dark:bg-[#9E473E]/25 dark:text-[#F7A49B]">
                                            Dead
                                          </span>
                                        )}
                                        {isDup && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#B87D2B]/14 text-[#8C5B18] dark:bg-[#B87D2B]/25 dark:text-[#F3CF94]">
                                            Duplicate
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(note)}
                                      aria-label="Copy link"
                                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                                    >
                                      {copiedId === note.id ? (
                                        <Check className="w-3.5 h-3.5 text-[#3A7D6B]" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onToggleDeadLink(note, url)}
                                      aria-label={isDead ? 'Unflag dead link' : 'Flag link as dead'}
                                      title={isDead ? 'Restore link' : 'Flag as dead'}
                                      className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg ${
                                        isDead
                                          ? 'text-[#9E473E] bg-[#9E473E]/12 dark:text-[#F7A49B] dark:bg-[#9E473E]/25'
                                          : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                      }`}
                                    >
                                      <Link2Off className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRequestDeleteNote(note)}
                                      aria-label="Delete link"
                                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </article>
                        )}

                        {itemsToRender.map((note) => {
                          const isEditing = editingNoteId === note.id;
                          const linkInfo = isStandaloneLinkNote(note);
                          const isDead =
                            linkInfo.isLinkOnly && linkInfo.url
                              ? isLinkFlaggedDead(note, linkInfo.url)
                              : false;
                          const isDup = duplicateNoteIds.has(note.id);
                          const primaryUrl =
                            linkInfo.url || (note.links.length === 1 ? note.links[0] : undefined);

                          return (
                            <article
                              key={note.id}
                              className={`rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 px-4 py-3 shadow-[0_1px_2px_rgba(32,49,81,0.04)] ${
                                isDead ? 'opacity-70' : ''
                              }`}
                            >
                              {note.attachments.length > 0 && (
                                <div className="space-y-2 mb-2.5">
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

                              {isEditing ? (
                                <div className="space-y-2">
                                  <textarea
                                    rows={3}
                                    maxLength={MAX_NOTE_TEXT_LEN}
                                    value={editingText}
                                    onChange={(e) => setEditingText(e.target.value)}
                                    className="w-full rounded-xl bg-[#F7F3EB] dark:bg-[#101828] border border-[#203151]/15 dark:border-white/15 p-2.5 text-[15px] focus:outline-none"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingNoteId(null)}
                                      className="min-h-[36px] px-3 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEdit(note.id)}
                                      className="min-h-[36px] px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-xs font-semibold"
                                    >
                                      Save
                                    </button>
                                  </div>
                                </div>
                              ) : linkInfo.isLinkOnly && linkInfo.url && linkInfo.href ? (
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
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                                      {isDead && (
                                        <span className="px-2 py-0.5 rounded bg-[#9E473E]/12 text-[#9E473E] dark:bg-[#9E473E]/25 dark:text-[#F7A49B]">
                                          Dead
                                        </span>
                                      )}
                                      {isDup && (
                                        <span className="px-2 py-0.5 rounded bg-[#B87D2B]/14 text-[#8C5B18] dark:bg-[#B87D2B]/25 dark:text-[#F3CF94]">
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

                              <div className="mt-2 pt-1.5 flex items-center justify-between gap-2 text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
                                <span className="tabular-nums">
                                  {formatTimeOnly(note.createdAt)}
                                  {note.source !== 'composer' ? ' · Shared' : ''}
                                </span>
                                <div className="flex items-center gap-0.5 -mr-1.5">
                                  {note.text && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(note)}
                                      aria-label="Copy text"
                                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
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
                                      className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg ${
                                        isLinkFlaggedDead(note, primaryUrl)
                                          ? 'text-[#9E473E] bg-[#9E473E]/12 dark:text-[#F7A49B] dark:bg-[#9E473E]/25'
                                          : 'hover:bg-[#EFE9DC] dark:hover:bg-white/10'
                                      }`}
                                    >
                                      <Link2Off className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteId(note.id);
                                      setEditingText(note.text);
                                    }}
                                    aria-label="Edit note"
                                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onRequestMoveNote(note)}
                                    aria-label="Move note"
                                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                                  >
                                    <FolderInput className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onRequestDeleteNote(note)}
                                    aria-label="Delete note"
                                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </>
                    );
                  })()}
                </section>
              ))}
            <div ref={bottomAnchorRef} />
          </div>

          {/* Drag Overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-30 bg-[#203151]/20 dark:bg-[#FFCB15]/15 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
              <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] px-6 py-4 text-sm font-semibold shadow-lg">
                Drop files to attach to {notepad.name}
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="shrink-0 px-3 sm:px-6 pt-2.5 pb-3 bg-[#FFFDF9] dark:bg-[#172236] border-t border-[#203151]/10 dark:border-white/10">
            <div className="max-w-3xl mx-auto">
              {stagedFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {stagedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center gap-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#1E2C44] px-2.5 py-1.5 text-xs max-w-full"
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

              <div className="flex items-end gap-2">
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
                  className="min-w-[46px] min-h-[46px] rounded-xl bg-[#EFE9DC] dark:bg-[#1E2C44] flex items-center justify-center shrink-0 hover:opacity-90"
                >
                  <Paperclip className="w-5 h-5" />
                </button>
                <textarea
                  rows={1}
                  maxLength={MAX_NOTE_TEXT_LEN}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={`Write to ${notepad.name}…`}
                  className="flex-1 min-h-[46px] max-h-32 rounded-xl bg-[#F7F3EB] dark:bg-[#101828] border border-[#203151]/12 dark:border-white/12 px-3.5 py-2.5 text-[15px] leading-snug resize-none focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15]"
                />
                <button
                  type="button"
                  disabled={sending || (!draftText.trim() && stagedFiles.length === 0)}
                  onClick={() => void handleSend()}
                  aria-label="Send note"
                  className="min-w-[46px] min-h-[46px] rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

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
    </div>
  );
}
