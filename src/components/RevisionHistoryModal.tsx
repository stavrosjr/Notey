import { History, RotateCcw, X } from 'lucide-react';
import { useEffect } from 'react';
import { formatDateHeader, formatTimeOnly, toLocalDateKey } from '../lib/constants';
import type { NoteItem, NoteRevision } from '../types/notey';

interface RevisionHistoryModalProps {
  open: boolean;
  note: NoteItem | null;
  busy?: boolean;
  onRestore: (revision: NoteRevision) => Promise<void>;
  onClose: () => void;
}

function formatRevisionTimestamp(ms: number): string {
  return `${formatDateHeader(toLocalDateKey(ms))} · ${formatTimeOnly(ms)}`;
}

export function RevisionHistoryModal({
  open,
  note,
  busy = false,
  onRestore,
  onClose,
}: RevisionHistoryModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open || !note) return null;

  const revisions = (note.revisions || []).slice().reverse();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Revision history"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 shadow-2xl overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mt-2.5 sm:hidden shrink-0" />
        <div className="shrink-0 px-5 pt-3 pb-3 border-b border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
            <h2 className="text-base font-semibold truncate">Revision history</h2>
            {revisions.length > 0 && (
              <span className="text-xs text-[#203151]/50 dark:text-[#F4F0E8]/50 tabular-nums shrink-0">
                {revisions.length}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close revision history"
            className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
          {/* Current version */}
          <div className="rounded-2xl bg-[#F7F3EB] dark:bg-[#141414] border border-[#203151]/12 dark:border-white/10 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60">
              <span className="font-semibold text-[#203151] dark:text-[#F4F0E8]">Current</span>
              <span className="tabular-nums">{formatRevisionTimestamp(note.updatedAt)}</span>
            </div>
            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-[#203151]/90 dark:text-[#F4F0E8]/90 max-h-40 overflow-y-auto">
              {note.text || '(empty)'}
            </p>
          </div>

          {revisions.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#203151]/55 dark:text-[#F4F0E8]/55">
              No previous versions yet. Edit and save this note to record a snapshot.
            </div>
          ) : (
            revisions.map((rev, idx) => (
              <div
                key={`${rev.savedAt}-${idx}`}
                className="rounded-2xl bg-[#FFFDF9] dark:bg-[#242424] border border-[#203151]/10 dark:border-white/10 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums">
                    <span>{formatRevisionTimestamp(rev.savedAt)}</span>
                    {rev.kind === 'restore' && (
                      <span className="ml-1.5 text-[#203151]/45 dark:text-[#F4F0E8]/45">
                        · Before restore
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRestore(rev)}
                    className="min-h-[34px] px-3 rounded-lg bg-[#EFE9DC] dark:bg-white/10 hover:bg-[#E4DCCB] dark:hover:bg-white/15 text-[#203151] dark:text-[#F4F0E8] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Restore</span>
                  </button>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-[#203151]/85 dark:text-[#F4F0E8]/85 max-h-40 overflow-y-auto">
                  {rev.text || '(empty)'}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
