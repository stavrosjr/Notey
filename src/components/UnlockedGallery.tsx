import { ArrowLeft, Cloud, Eye, EyeOff, Lock, RefreshCw } from 'lucide-react';
import { formatDateHeader } from '../lib/constants';
import type { NoteAttachment, Notepad, NoteItem } from '../types/notey';
import { AttachmentCard } from './AttachmentCard';

interface UnlockedGalleryProps {
  notes: NoteItem[];
  notepadsById: Record<string, Notepad>;
  loading: boolean;
  driveConnected: boolean;
  driveReconnecting?: boolean;
  showPrivateToggle: boolean;
  includePrivate: boolean;
  onToggleIncludePrivate: () => void;
  onRefresh: () => void;
  onConnectDrive: () => void;
  onOpenAttachment: (note: NoteItem, attachment: NoteAttachment) => void;
  onEditImage?: (note: NoteItem, attachment: NoteAttachment) => void;
  onBack?: () => void;
}

export function UnlockedGallery({
  notes,
  notepadsById,
  loading,
  driveConnected,
  driveReconnecting = false,
  showPrivateToggle,
  includePrivate,
  onToggleIncludePrivate,
  onRefresh,
  onConnectDrive,
  onOpenAttachment,
  onEditImage,
  onBack,
}: UnlockedGalleryProps) {
  const mediaItems = notes.flatMap((note) => {
    const pad = notepadsById[note.notepadId];
    return note.attachments.map((attachment) => ({
      note,
      attachment,
      notepadName: pad?.name || 'Holding Area',
      privacyMode: pad?.privacyMode || 'standard',
    }));
  });

  return (
    <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212]">
      <div className="shrink-0 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="max-w-5xl mx-auto h-[52px] px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to notepads"
                title="Back to notepads"
                className="md:hidden w-9 h-9 -ml-1.5 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="flex items-baseline gap-2 min-w-0 flex-1">
              <h1 className="text-[15px] sm:text-base font-semibold truncate">Media</h1>
              {!loading && mediaItems.length > 0 && (
                <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0">
                  {mediaItems.length}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {showPrivateToggle && (
              <button
                type="button"
                onClick={onToggleIncludePrivate}
                aria-pressed={includePrivate}
                className={`h-9 px-2.5 sm:px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  includePrivate
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                    : 'bg-[#EFE9DC] dark:bg-[#121212] text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#E4DCCB] dark:hover:bg-white/10'
                }`}
              >
                {includePrivate ? (
                  <>
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Private shown</span>
                    <span className="sm:hidden">Private</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Show private</span>
                    <span className="sm:hidden">Private</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh gallery"
              title="Refresh gallery"
              className="w-9 h-9 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="max-w-5xl mx-auto">
          {!driveConnected && !driveReconnecting && (
            <div className="mb-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
                <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                  Connect Google Drive to load previews for synced full-resolution files.
                </p>
              </div>
              <button
                type="button"
                onClick={onConnectDrive}
                className="h-9 px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap"
              >
                Connect Drive
              </button>
            </div>
          )}

          {loading && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-square rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E1E1E] animate-pulse"
                />
              ))}
            </div>
          )}

          {!loading && mediaItems.length === 0 && (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
              <h2 className="text-base font-semibold">No media yet</h2>
              <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 max-w-sm">
                Photos, videos, PDFs, and files saved in Holding Area and your notepads appear here.
              </p>
            </div>
          )}

          {!loading && mediaItems.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {mediaItems.map(({ note, attachment, notepadName, privacyMode }) => (
                <div
                  key={`${note.id}-${attachment.id}`}
                  className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-2 space-y-2"
                >
                  <AttachmentCard
                    attachment={attachment}
                    driveConnected={driveConnected}
                    compact
                    onOpen={(a) => onOpenAttachment(note, a)}
                    onEdit={onEditImage ? (a) => onEditImage(note, a) : undefined}
                  />
                  <div className="px-1 pb-0.5">
                    <div className="text-xs font-medium truncate">{attachment.name}</div>
                    <div className="text-[11px] text-[#203151]/60 dark:text-[#F4F0E8]/60 truncate tabular-nums flex items-center gap-1">
                      {privacyMode === 'locked' && <Lock className="w-3 h-3 shrink-0" />}
                      {privacyMode === 'hidden' && <EyeOff className="w-3 h-3 shrink-0" />}
                      <span className="truncate">
                        {notepadName} · {formatDateHeader(note.dateKey)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
