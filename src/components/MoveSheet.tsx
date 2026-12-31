import { EyeOff, History, Inbox, Lock, Plus, X } from 'lucide-react';
import { getNotepadThemeStyle } from '../lib/notepadColors';
import type { Notepad } from '../types/notey';

export type PadPickerMode = 'move' | 'move_to_standard' | 'copy_to_draft' | 'publish_design';

interface MoveSheetProps {
  open: boolean;
  mode?: PadPickerMode;
  noteLabel: string;
  currentNotepadId: string;
  notepads: Notepad[];
  isPrivateRevealed: boolean;
  hasPinConfigured: boolean;
  busy?: boolean;
  zIndexClass?: string;
  onMove: (targetNotepadId: string) => void;
  onCreateDraftPad?: () => void;
  onRequestRevealPin: () => void;
  onClose: () => void;
}

export function MoveSheet({
  open,
  mode = 'move',
  noteLabel,
  currentNotepadId,
  notepads,
  isPrivateRevealed,
  busy = false,
  zIndexClass = 'z-50',
  onMove,
  onCreateDraftPad,
  onClose,
}: MoveSheetProps) {
  if (!open) return null;

  const isStandardDestinationMode = mode === 'move_to_standard';
  const isCopyToDraftMode = mode === 'copy_to_draft';
  const isPublishDesignMode = mode === 'publish_design';

  const standardPads = notepads.filter((p) => {
    if (!isPublishDesignMode && p.id === currentNotepadId) return false;
    if (isCopyToDraftMode) {
      return Boolean(p.keepRevisionHistory) && (p.privacyMode === 'standard' || p.isSystemHolding);
    }
    if (isStandardDestinationMode) {
      return p.isSystemHolding || (p.privacyMode === 'standard' && !p.keepRevisionHistory);
    }
    return p.isSystemHolding || p.privacyMode === 'standard';
  });

  const lockedPads =
    isStandardDestinationMode
      ? []
      : notepads.filter((p) => {
          if (!isPublishDesignMode && p.id === currentNotepadId) return false;
          if (isCopyToDraftMode) {
            return Boolean(p.keepRevisionHistory) && p.privacyMode === 'locked';
          }
          return p.privacyMode === 'locked';
        });

  const hiddenPads =
    isStandardDestinationMode
      ? []
      : notepads.filter((p) => {
          if (!isPublishDesignMode && p.id === currentNotepadId) return false;
          if (isCopyToDraftMode) {
            return Boolean(p.keepRevisionHistory) && p.privacyMode === 'hidden';
          }
          return p.privacyMode === 'hidden';
        });

  const hasAnyDestination =
    standardPads.length > 0 ||
    lockedPads.length > 0 ||
    (isPrivateRevealed && hiddenPads.length > 0);

  const heading =
    mode === 'move_to_standard'
      ? 'Move to Standard pad'
      : mode === 'copy_to_draft'
        ? 'Copy to Draft pad'
        : mode === 'publish_design'
          ? 'Send design to notebook'
          : 'Move to notepad';

  const standardLabel = isCopyToDraftMode ? 'Draft pads' : 'Standard';

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in`}
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[85dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 pb-safe shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-5 pb-3 border-b border-[#203151]/10 dark:border-white/10">
          <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">{heading}</h2>
              <p className="text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65 truncate mt-0.5">
                {noteLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
          {!hasAnyDestination && (
            <div className="px-4 py-8 text-center space-y-3">
              <p className="text-sm text-[#203151]/70 dark:text-[#F4F0E8]/70">
                {isCopyToDraftMode
                  ? 'No Draft pads yet. Create a Draft pad to revise notes with send-time history.'
                  : 'No destination notepads available.'}
              </p>
              {isCopyToDraftMode && onCreateDraftPad && (
                <button
                  type="button"
                  onClick={onCreateDraftPad}
                  className="min-h-[40px] px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  New Draft pad
                </button>
              )}
            </div>
          )}

          {standardPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                {standardLabel}
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {standardPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    style={getNotepadThemeStyle(pad.color, pad.isSystemHolding)}
                    onClick={() => onMove(pad.id)}
                    className="pad-themed w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[var(--pad-card-hover-bg)] text-left transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
                      {pad.isSystemHolding ? (
                        <Inbox className="w-4 h-4" />
                      ) : pad.keepRevisionHistory ? (
                        <History className="w-4 h-4" />
                      ) : (
                        <span className="text-sm font-semibold">
                          {pad.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="block font-medium text-sm truncate">{pad.name}</span>
                      {pad.keepRevisionHistory && mode === 'move' && (
                        <span className="block text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55">
                          Draft pad
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {lockedPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Locked
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {lockedPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    style={getNotepadThemeStyle(pad.color, pad.isSystemHolding)}
                    onClick={() => onMove(pad.id)}
                    className="pad-themed w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[var(--pad-card-hover-bg)] text-left transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
                      <Lock className="w-4 h-4" />
                    </span>
                    <span className="font-medium text-sm truncate">{pad.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isPrivateRevealed && hiddenPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Other
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {hiddenPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    style={getNotepadThemeStyle(pad.color, pad.isSystemHolding)}
                    onClick={() => onMove(pad.id)}
                    className="pad-themed w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[var(--pad-card-hover-bg)] text-left transition-colors"
                  >
                    <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
                      <EyeOff className="w-4 h-4" />
                    </span>
                    <span className="font-medium text-sm truncate">{pad.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
