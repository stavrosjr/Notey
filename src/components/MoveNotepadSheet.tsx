import {
  AlertTriangle,
  ArrowLeft,
  EyeOff,
  History,
  Loader2,
  Lock,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MAX_SECTIONS_PER_NOTEPAD } from '../lib/constants';
import { getNotepadThemeStyle } from '../lib/notepadColors';
import {
  computeNotepadMergePlan,
  formatPrivacyLabel,
  getPrivacyMismatchWarning,
} from '../lib/notepadSections';
import type { NoteItem, Notepad } from '../types/notey';

interface MoveNotepadSheetProps {
  open: boolean;
  sourcePad: Notepad | null;
  sourceNotes: NoteItem[];
  loadingSourceNotes?: boolean;
  notepads: Notepad[];
  isPrivateRevealed: boolean;
  busy?: boolean;
  onConfirmMerge: (targetPadId: string, keepSourceColor: boolean) => Promise<void>;
  onClose: () => void;
}

export function MoveNotepadSheet({
  open,
  sourcePad,
  sourceNotes,
  loadingSourceNotes = false,
  notepads,
  isPrivateRevealed,
  busy = false,
  onConfirmMerge,
  onClose,
}: MoveNotepadSheetProps) {
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [keepSourceColor, setKeepSourceColor] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedTargetId(null);
    setKeepSourceColor(false);
  }, [open, sourcePad?.id]);

  const selectedTarget = useMemo(
    () => (selectedTargetId ? notepads.find((p) => p.id === selectedTargetId) || null : null),
    [selectedTargetId, notepads]
  );

  const selectedPlan = useMemo(() => {
    if (!sourcePad || !selectedTarget) return null;
    return computeNotepadMergePlan({
      sourcePad,
      sourceNotes,
      targetPad: selectedTarget,
      keepSourceColor,
    });
  }, [sourcePad, sourceNotes, selectedTarget, keepSourceColor]);

  if (!open || !sourcePad) return null;

  const eligiblePads = notepads.filter(
    (p) => !p.isSystemHolding && p.id !== sourcePad.id
  );
  const standardPads = eligiblePads.filter((p) => p.privacyMode === 'standard');
  const lockedPads = eligiblePads.filter((p) => p.privacyMode === 'locked');
  const hiddenPads = isPrivateRevealed
    ? eligiblePads.filter((p) => p.privacyMode === 'hidden')
    : [];

  const hasAnyDestination =
    standardPads.length > 0 || lockedPads.length > 0 || hiddenPads.length > 0;

  const privacyWarning = selectedTarget
    ? getPrivacyMismatchWarning(sourcePad.privacyMode, selectedTarget.privacyMode)
    : null;

  const renderDestinationRow = (pad: Notepad) => {
    const plan = computeNotepadMergePlan({
      sourcePad,
      sourceNotes,
      targetPad: pad,
      keepSourceColor: false,
    });
    const slotsAfter = Math.max(0, MAX_SECTIONS_PER_NOTEPAD - plan.nextTargetSections.length);
    const metaParts: string[] = [];
    if (pad.keepRevisionHistory) metaParts.push('Draft pad');
    if (plan.canFit) {
      if (pad.sections && pad.sections.length > 0) {
        metaParts.push(`${pad.sections.length} section${pad.sections.length === 1 ? '' : 's'}`);
      }
      metaParts.push(
        `+${plan.requiredSlots} tab${plan.requiredSlots === 1 ? '' : 's'} · ${slotsAfter} left`
      );
    } else {
      metaParts.push(
        `Needs ${plan.requiredSlots} slot${plan.requiredSlots === 1 ? '' : 's'} · ${plan.availableSlots} left`
      );
    }

    return (
      <button
        key={pad.id}
        type="button"
        disabled={busy || loadingSourceNotes || !plan.canFit}
        style={getNotepadThemeStyle(pad.color, false)}
        onClick={() => {
          setKeepSourceColor(false);
          setSelectedTargetId(pad.id);
        }}
        className="pad-themed w-full min-h-[56px] px-3 py-2 flex items-center gap-3 rounded-xl hover:bg-[var(--pad-card-hover-bg)] text-left transition-colors disabled:opacity-45 disabled:hover:bg-transparent"
      >
        <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]">
          {pad.privacyMode === 'hidden' ? (
            <EyeOff className="w-4 h-4" />
          ) : pad.privacyMode === 'locked' ? (
            <Lock className="w-4 h-4" />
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
          <span
            className={`block text-[11px] tabular-nums truncate ${
              plan.canFit
                ? 'text-[#203151]/55 dark:text-[#F4F0E8]/55'
                : 'text-[#9E473E] dark:text-[#F7A49B]'
            }`}
          >
            {metaParts.join(' · ')}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Move notepad into another notepad"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md max-h-[88dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-5 pb-3 border-b border-[#203151]/10 dark:border-white/10">
          <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {selectedTarget && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedTargetId(null)}
                  aria-label="Back to notepads"
                  className="min-w-[36px] min-h-[36px] -ml-1.5 flex items-center justify-center rounded-xl text-[#203151]/70 dark:text-[#F4F0E8]/70 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold truncate">
                  {selectedTarget ? `Move into ${selectedTarget.name}` : 'Move into notepad'}
                </h2>
                <p className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 mt-0.5 truncate tabular-nums">
                  {sourcePad.name} · {loadingSourceNotes ? 'Loading notes…' : `${sourceNotes.length} note${sourceNotes.length === 1 ? '' : 's'}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loadingSourceNotes ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Checking notes and sections…</span>
            </div>
          ) : selectedTarget && selectedPlan ? (
            <div className="space-y-4">
              <div className="text-sm leading-relaxed text-[#203151]/80 dark:text-[#F4F0E8]/80">
                <span className="font-semibold">{sourceNotes.length}</span>{' '}
                {sourceNotes.length === 1 ? 'note' : 'notes'} from{' '}
                <span className="font-semibold">{sourcePad.name}</span> will move into{' '}
                <span className="font-semibold">{selectedTarget.name}</span> as{' '}
                {selectedPlan.newSections.length === 1
                  ? 'a new section tab'
                  : `${selectedPlan.newSections.length} section tabs`}
                . You’ll be asked whether to remove the empty original notepad afterwards.
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                  Tabs to add
                </div>
                <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                  {selectedPlan.newSections.map((sec) => (
                    <div
                      key={sec.id}
                      className="py-2 flex items-center gap-2.5 text-sm min-w-0"
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
                        style={{ backgroundColor: sec.color || selectedTarget.color }}
                        aria-hidden="true"
                      />
                      <span className="font-medium truncate flex-1">{sec.name}</span>
                      <span className="text-[11px] text-[#203151]/50 dark:text-[#F4F0E8]/50 shrink-0">
                        {sec.color ? 'Kept colour' : 'Inherited'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-3 min-h-[44px] py-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepSourceColor}
                  disabled={busy}
                  onChange={(e) => setKeepSourceColor(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#203151] dark:accent-[#FFCB15] shrink-0"
                />
                <span className="text-sm text-[#203151]/85 dark:text-[#F4F0E8]/85">
                  Keep original colour as section accent
                </span>
              </label>

              {privacyWarning && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#B45309]/10 dark:bg-[#F59E0B]/12 border border-[#B45309]/25 dark:border-[#F59E0B]/25 px-3.5 py-3 flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#FCD34D] shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed text-[#78350F] dark:text-[#FDE68A]">
                    <div className="font-semibold mb-0.5">
                      Privacy change: {formatPrivacyLabel(sourcePad.privacyMode)} →{' '}
                      {formatPrivacyLabel(selectedTarget.privacyMode)}
                    </div>
                    <div>{privacyWarning}</div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedTargetId(null)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-sm font-medium whitespace-nowrap"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy || !selectedPlan.canFit}
                  onClick={() => void onConfirmMerge(selectedTarget.id, keepSourceColor)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {busy ? 'Moving…' : 'Move notes'}
                </button>
              </div>
            </div>
          ) : !hasAnyDestination ? (
            <p className="py-8 text-center text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              No other notepads available to move into.
            </p>
          ) : (
            <div className="space-y-4">
              {standardPads.length > 0 && (
                <div>
                  <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                    Standard
                  </div>
                  <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                    {standardPads.map(renderDestinationRow)}
                  </div>
                </div>
              )}

              {lockedPads.length > 0 && (
                <div>
                  <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                    Locked
                  </div>
                  <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                    {lockedPads.map(renderDestinationRow)}
                  </div>
                </div>
              )}

              {hiddenPads.length > 0 && (
                <div>
                  <div className="px-3 pb-1 text-xs font-medium text-[#203151]/60 dark:text-[#F4F0E8]/60">
                    Other
                  </div>
                  <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
                    {hiddenPads.map(renderDestinationRow)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
