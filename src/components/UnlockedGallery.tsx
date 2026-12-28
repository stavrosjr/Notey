import { Cloud, Eye, EyeOff, Lock, RefreshCw } from 'lucide-react';
import { formatDateHeader } from '../lib/constants';
import type { NoteAttachment, Notepad, NoteItem } from '../types/notey';
import { AttachmentCard } from './AttachmentCard';

interface UnlockedGalleryProps {
  notes: NoteItem[];
  notepadsById: Record<string, Notepad>;
  loading: boolean;
  driveConnected: boolean;
  showPrivateToggle: boolean;
  includePrivate: boolean;
  onToggleIncludePrivate: () => void;
  onRefresh: () => void;
  onConnectDrive: () => void;
  onOpenAttachment: (note: NoteItem, attachment: NoteAttachment) => void;
}

export function UnlockedGallery({
  notes,
  notepadsById,
  loading,
  driveConnected,
  showPrivateToggle,
  includePrivate,
  onToggleIncludePrivate,
  onRefresh,
  onConnectDrive,
  onOpenAttachment,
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
    <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#101828]">
      <header className="shrink-0 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[#FFFDF9]/90 dark:bg-[#172236]/90 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div>
          <h1 className="text-base font-semibold">Media</h1>
        </div>
        <div className="flex items-center gap-1.5">
          {showPrivateToggle && (
            <button
              type="button"
              onClick={onToggleIncludePrivate}
              aria-pressed={includePrivate}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                includePrivate
                  ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#101828]'
                  : 'bg-[#EFE9DC] dark:bg-[#101828] text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#E4DCCB] dark:hover:bg-white/10'
              }`}
            >
              {includePrivate ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Private shown
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Show private
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh gallery"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EFE9DC] dark:hover:bg-white/10"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {!driveConnected && (
          <div className="max-w-4xl mx-auto mb-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Cloud className="w-5 h-5 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
              <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                Connect Google Drive to load previews for synced full-resolution files.
              </p>
            </div>
            <button
              type="button"
              onClick={onConnectDrive}
              className="min-h-[40px] px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-xs font-semibold whitespace-nowrap"
            >
              Connect Drive
            </button>
          </div>
        )}

        {loading && (
          <div className="max-w-5xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#172236] animate-pulse"
              />
            ))}
          </div>
        )}

        {!loading && mediaItems.length === 0 && (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
            <h2 className="text-base font-semibold">No media yet</h2>
            <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 max-w-sm">
              Photos, videos, PDFs, and files saved in your notepads appear here.
            </p>
          </div>
        )}

        {!loading && mediaItems.length > 0 && (
          <div className="max-w-5xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {mediaItems.map(({ note, attachment, notepadName, privacyMode }) => (
              <div
                key={`${note.id}-${attachment.id}`}
                className="rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 p-2 space-y-2"
              >
                <AttachmentCard
                  attachment={attachment}
                  driveConnected={driveConnected}
                  compact
                  onOpen={(a) => onOpenAttachment(note, a)}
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
  );
}
