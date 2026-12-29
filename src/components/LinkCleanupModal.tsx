import { CopyX, Link2Off, Trash2, X } from 'lucide-react';

export type CleanupMode = 'both' | 'dead' | 'duplicates';

interface LinkCleanupModalProps {
  open: boolean;
  deadCount: number;
  duplicateCount: number;
  combinedCount: number;
  busy?: boolean;
  onConfirmCleanup: (mode: CleanupMode) => void;
  onClose: () => void;
}

export function LinkCleanupModal({
  open,
  deadCount,
  duplicateCount,
  combinedCount,
  busy = false,
  onConfirmCleanup,
  onClose,
}: LinkCleanupModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cleanup-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="cleanup-modal-title" className="text-lg font-semibold">
              Clean up links
            </h2>
            <p className="mt-1 text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65 leading-relaxed">
              Permanently remove flagged links from this notepad. The earliest copy of any
              duplicated link is always kept.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close cleanup dialog"
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-2.5">
          {deadCount > 0 && duplicateCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirmCleanup('both')}
              className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-[#9E473E] text-[#FFFDF9] text-sm font-semibold flex items-center justify-between gap-3 text-left hover:opacity-90 disabled:opacity-50"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span className="leading-snug">Delete dead &amp; duplicates</span>
              </span>
              <span className="tabular-nums text-xs opacity-90 shrink-0">{combinedCount}</span>
            </button>
          )}

          {deadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirmCleanup('dead')}
              className={`w-full min-h-[46px] px-4 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-3 text-left disabled:opacity-50 ${
                duplicateCount === 0
                  ? 'bg-[#9E473E] text-[#FFFDF9] font-semibold hover:opacity-90'
                  : 'bg-[#9E473E]/12 text-[#7A3028] dark:bg-[#9E473E]/25 dark:text-[#F7C7C2] hover:bg-[#9E473E]/18'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Link2Off className="w-4 h-4 shrink-0" />
                <span className="leading-snug">Delete dead links only</span>
              </span>
              <span className="tabular-nums text-xs opacity-90 shrink-0">{deadCount}</span>
            </button>
          )}

          {duplicateCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirmCleanup('duplicates')}
              className={`w-full min-h-[46px] px-4 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-3 text-left disabled:opacity-50 ${
                deadCount === 0
                  ? 'bg-[#B87D2B] text-[#FFFDF9] font-semibold hover:opacity-90'
                  : 'bg-[#B87D2B]/14 text-[#7A4F14] dark:bg-[#B87D2B]/25 dark:text-[#F3CF94] hover:bg-[#B87D2B]/22'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <CopyX className="w-4 h-4 shrink-0" />
                <span className="leading-snug">Delete duplicates only</span>
              </span>
              <span className="tabular-nums text-xs opacity-90 shrink-0">{duplicateCount}</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Deleting…' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
