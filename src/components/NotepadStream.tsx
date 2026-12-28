import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  Copy,
  Edit3,
  FolderInput,
  ListChecks,
  Lock,
  Paperclip,
  Search,
  Send,
  Settings2,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLongPress } from '../hooks/useLongPress';
import {
  DEFAULT_DECOY_BODY,
  formatDateHeader,
  formatTimeOnly,
  MAX_NOTE_TEXT_LEN,
} from '../lib/constants';
import type { NoteAttachment, Notepad, NoteItem } from '../types/notey';
import { AttachmentCard } from './AttachmentCard';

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
  onRequestDeleteNotepad: () => void;
  onLoadMore: () => void;
  onSendNote: (text: string, files: File[]) => Promise<void>;
  onSaveEditNote: (noteId: string, text: string) => Promise<void>;
  onRequestMoveNote: (note: NoteItem) => void;
  onRequestDeleteNote: (note: NoteItem) => void;
  onOpenAttachment: (note: NoteItem, attachment: NoteAttachment) => void;
  onRetryQueue: () => void;
}

function DecoyHeaderIcon({ icon }: { icon?: string }) {
  if (icon === 'book') return <BookOpen className="w-4 h-4 text-white" />;
  if (icon === 'utensils') return <Utensils className="w-4 h-4 text-white" />;
  if (icon === 'calendar') return <Calendar className="w-4 h-4 text-white" />;
  return <ListChecks className="w-4 h-4 text-white" />;
}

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
  onRequestDeleteNotepad,
  onLoadMore,
  onSendNote,
  onSaveEditNote,
  onRequestMoveNote,
  onRequestDeleteNote,
  onOpenAttachment,
  onRetryQueue,
}: NotepadStreamProps) {
  const [draftText, setDraftText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const longPressHeader = useLongPress({ delayMs: 600, onLongPress: onLongPressHeader });

  const isDisguisedAndSealed = notepad.privacyMode === 'disguised' && !isUnlocked;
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

  const headerTitle = isDisguisedAndSealed
    ? notepad.decoyName || 'Grocery List'
    : notepad.name;

  const decoyLines = (notepad.decoyBody || DEFAULT_DECOY_BODY)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div
      className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#101828] relative"
      onDragOver={(e) => {
        if (isDisguisedAndSealed || isLockedAndSealed) return;
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        if (isDisguisedAndSealed || isLockedAndSealed) return;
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
            title="Long-press to unlock private notepads"
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white text-sm font-semibold"
              style={{
                backgroundColor: isDisguisedAndSealed ? '#4A5568' : notepad.color,
              }}
            >
              {isDisguisedAndSealed ? (
                <DecoyHeaderIcon icon={notepad.decoyIcon} />
              ) : notepad.privacyMode !== 'standard' ? (
                <Lock className="w-4 h-4" />
              ) : (
                headerTitle.slice(0, 1).toUpperCase()
              )}
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-semibold leading-tight truncate">{headerTitle}</h1>
              {!isDisguisedAndSealed && !notepad.isSystemHolding && (
                <p className="text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55 truncate">
                  {notepad.privacyMode === 'standard'
                    ? 'Standard'
                    : notepad.privacyMode === 'locked'
                      ? isUnlocked
                        ? 'Locked · Unlocked'
                        : 'Locked'
                      : notepad.privacyMode === 'disguised'
                        ? 'Disguised · Revealed'
                        : 'Hidden · Revealed'}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!isDisguisedAndSealed && !isLockedAndSealed && (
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
          {!isDisguisedAndSealed && !isLockedAndSealed && (
            <button
              type="button"
              onClick={onEditNotepad}
              aria-label="Notepad settings"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <Settings2 className="w-5 h-5" />
            </button>
          )}
          {!notepad.isSystemHolding && !isDisguisedAndSealed && !isLockedAndSealed && (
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
            aria-label="Vault settings"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
          >
            <span className="w-2 h-2 rounded-full bg-[#203151] dark:bg-[#FFCB15]" />
          </button>
        </div>
      </header>

      {/* In-Notepad Search Bar */}
      {searchOpen && !isDisguisedAndSealed && !isLockedAndSealed && (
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

      {/* Disguised Decoy Body */}
      {isDisguisedAndSealed && (
        <div className="flex-1 overflow-y-auto p-5 sm:p-8 max-w-2xl w-full mx-auto">
          <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 divide-y divide-[#203151]/8 dark:divide-white/8">
            {decoyLines.map((line, i) => (
              <div key={`${line}-${i}`} className="px-4 py-3.5 flex items-center gap-3 text-[15px]">
                <span className="w-4 h-4 rounded border border-[#203151]/30 dark:border-white/30 shrink-0" />
                <span>{line}</span>
              </div>
            ))}
          </div>
          <p className="mt-5 text-xs text-center text-[#203151]/40 dark:text-[#F4F0E8]/40">
            Updated today
          </p>
        </div>
      )}

      {/* Locked Gate */}
      {isLockedAndSealed && (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#EFE9DC] dark:bg-[#172236] flex items-center justify-center">
            <Lock className="w-7 h-7 text-[#203151] dark:text-[#FFCB15]" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">{notepad.name} is locked</h2>
          <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 max-w-xs">
            Contents are excluded from overall search and the unlocked media gallery.
          </p>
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
      {!isDisguisedAndSealed && !isLockedAndSealed && (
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

                  {group.items.map((note) => {
                    const isEditing = editingNoteId === note.id;
                    return (
                      <article
                        key={note.id}
                        className="rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 px-4 py-3 shadow-[0_1px_2px_rgba(32,49,81,0.04)]"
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
                        ) : (
                          <>
                            {note.text && (
                              <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                                {note.text}
                              </p>
                            )}
                            {note.links.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {note.links.map((url) => (
                                  <a
                                    key={url}
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block text-sm text-[#2E5A88] dark:text-[#8BB8E8] underline underline-offset-2 truncate"
                                  >
                                    {url}
                                  </a>
                                ))}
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
    </div>
  );
}
