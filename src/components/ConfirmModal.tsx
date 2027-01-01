import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 sm:p-6 shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-modal-title" className="text-lg font-semibold leading-snug min-w-0 break-words">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] -mt-1.5 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-[#203151]/75 dark:text-[#F4F0E8]/75 break-words">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-sm font-medium text-[#203151] dark:text-[#F4F0E8] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[44px] px-5 rounded-xl text-sm font-medium whitespace-nowrap disabled:opacity-50 transition-opacity ${
              destructive
                ? 'bg-[#9E473E] text-white hover:bg-[#893A32]'
                : 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
