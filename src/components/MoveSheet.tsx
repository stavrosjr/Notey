import { BookOpen, Calendar, EyeOff, Inbox, ListChecks, Lock, Utensils, X } from 'lucide-react';
import type { Notepad } from '../types/notey';

interface MoveSheetProps {
  open: boolean;
  noteLabel: string;
  currentNotepadId: string;
  notepads: Notepad[];
  isPrivateRevealed: boolean;
  hasPinConfigured: boolean;
  busy?: boolean;
  onMove: (targetNotepadId: string) => void;
  onRequestRevealPin: () => void;
  onClose: () => void;
}

function DecoyGlyph({ icon }: { icon?: string }) {
  if (icon === 'book') return <BookOpen className="w-4 h-4 text-white" />;
  if (icon === 'utensils') return <Utensils className="w-4 h-4 text-white" />;
  if (icon === 'calendar') return <Calendar className="w-4 h-4 text-white" />;
  return <ListChecks className="w-4 h-4 text-white" />;
}

export function MoveSheet({
  open,
  noteLabel,
  currentNotepadId,
  notepads,
  isPrivateRevealed,
  hasPinConfigured,
  busy = false,
  onMove,
  onRequestRevealPin,
  onClose,
}: MoveSheetProps) {
  if (!open) return null;

  const standardPads = notepads.filter(
    (p) => p.id !== currentNotepadId && (p.isSystemHolding || p.privacyMode === 'standard')
  );
  const lockedPads = notepads.filter(
    (p) => p.id !== currentNotepadId && p.privacyMode === 'locked'
  );
  const disguisedPads = notepads.filter(
    (p) => p.id !== currentNotepadId && p.privacyMode === 'disguised'
  );
  const hiddenPads = notepads.filter(
    (p) => p.id !== currentNotepadId && p.privacyMode === 'hidden'
  );

  const hasUnrevealedPrivate = !isPrivateRevealed && hiddenPads.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 pb-safe shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 pb-3 border-b border-[#203151]/10 dark:border-white/10">
          <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">Move to notepad</h2>
              <p className="text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65 truncate mt-0.5">
                {noteLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {standardPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Standard
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {standardPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onMove(pad.id)}
                    className="w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[#EFE9DC]/65 dark:hover:bg-white/5 text-left transition-colors"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: pad.color }}
                    >
                      {pad.isSystemHolding ? (
                        <Inbox className="w-4 h-4" />
                      ) : (
                        <span className="text-sm font-semibold">
                          {pad.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="font-medium text-sm truncate">{pad.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {lockedPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Locked (contents stay sealed)
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {lockedPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onMove(pad.id)}
                    className="w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[#EFE9DC]/65 dark:hover:bg-white/5 text-left transition-colors"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: pad.color }}
                    >
                      <Lock className="w-4 h-4" />
                    </span>
                    <span className="font-medium text-sm truncate">{pad.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {disguisedPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                {isPrivateRevealed ? 'Disguised (revealed)' : 'Lists'}
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {disguisedPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onMove(pad.id)}
                    className="w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[#EFE9DC]/65 dark:hover:bg-white/5 text-left transition-colors"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: isPrivateRevealed ? pad.color : '#4A5568' }}
                    >
                      <DecoyGlyph icon={pad.decoyIcon} />
                    </span>
                    <span className="font-medium text-sm truncate">
                      {isPrivateRevealed ? pad.name : pad.decoyName || 'Grocery List'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isPrivateRevealed && hiddenPads.length > 0 && (
            <div>
              <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Hidden (revealed)
              </div>
              <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                {hiddenPads.map((pad) => (
                  <button
                    key={pad.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onMove(pad.id)}
                    className="w-full min-h-[54px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[#EFE9DC]/65 dark:hover:bg-white/5 text-left transition-colors"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: pad.color }}
                    >
                      <EyeOff className="w-4 h-4" />
                    </span>
                    <span className="font-medium text-sm truncate">{pad.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasUnrevealedPrivate && hasPinConfigured && (
            <div className="pt-2 px-2">
              <button
                type="button"
                onClick={onRequestRevealPin}
                className="w-full min-h-[44px] rounded-xl border border-dashed border-[#203151]/25 dark:border-white/25 text-xs font-medium text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC]/40 dark:hover:bg-white/5"
              >
                Unlock private destinations with PIN
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
