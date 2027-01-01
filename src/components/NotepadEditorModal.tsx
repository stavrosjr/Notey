import { FolderInput, History, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_NOTEPAD_NAME_LEN, NOTEPAD_COLORS } from '../lib/constants';
import type { Notepad, PrivacyMode } from '../types/notey';
import { NotepadColorPicker } from './NotepadColorPicker';

interface NotepadEditorModalProps {
  open: boolean;
  editingNotepad: Notepad | null;
  defaultPadType?: 'standard' | 'draft';
  busy?: boolean;
  onSave: (data: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
    keepRevisionHistory: boolean;
  }) => void;
  onRequestMergeIntoNotepad?: () => void;
  onClose: () => void;
}

type PadType = 'standard' | 'draft';

export function NotepadEditorModal({
  open,
  editingNotepad,
  defaultPadType = 'standard',
  busy = false,
  onSave,
  onRequestMergeIntoNotepad,
  onClose,
}: NotepadEditorModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(NOTEPAD_COLORS[0]);
  const [padType, setPadType] = useState<PadType>('standard');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingNotepad) {
      setName(editingNotepad.name);
      setColor(editingNotepad.color);
      setPadType(editingNotepad.keepRevisionHistory ? 'draft' : 'standard');
    } else {
      setName('');
      setColor(NOTEPAD_COLORS[0]);
      setPadType(defaultPadType);
    }
    setError(null);
  }, [open, editingNotepad, defaultPadType]);

  if (!open) return null;

  const isHolding = editingNotepad?.isSystemHolding === true;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a notepad name.');
      return;
    }
    const cleanColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color.toUpperCase() : NOTEPAD_COLORS[0];
    setError(null);
    onSave({
      name: trimmed.slice(0, MAX_NOTEPAD_NAME_LEN),
      color: cleanColor,
      privacyMode: isHolding ? 'standard' : editingNotepad?.privacyMode ?? 'standard',
      keepRevisionHistory: isHolding ? false : padType === 'draft',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold min-w-0 truncate">
            {editingNotepad ? 'Edit notepad' : 'New notepad'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="pad-name-input">
              Name
            </label>
            <input
              id="pad-name-input"
              type="text"
              maxLength={MAX_NOTEPAD_NAME_LEN}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Work Links, Receipts, Journal"
              className="w-full min-h-[44px] rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#203151]/35 dark:focus:ring-[#FFCB15]/60"
            />
          </div>

          <div>
            <span className="block text-sm font-medium mb-2">Colour</span>
            <NotepadColorPicker
              value={color}
              previewLabel={name.trim() || editingNotepad?.name || 'Sample notepad'}
              onChange={(next) => {
                if (next) setColor(next);
              }}
            />
          </div>

          {!isHolding && (
            <div>
              <span className="block text-sm font-medium mb-2">Notepad type</span>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setPadType('standard')}
                  aria-pressed={padType === 'standard'}
                  className={`w-full text-left px-4 py-3.5 rounded-2xl border transition-colors ${
                    padType === 'standard'
                      ? 'bg-[#203151]/8 dark:bg-[#FFCB15]/10 border-[#203151] dark:border-[#FFCB15]'
                      : 'bg-transparent border-[#203151]/12 dark:border-white/12 hover:bg-[#EFE9DC]/50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="text-[15px] font-semibold">Standard pad</div>
                  <div className="text-[13px] text-[#203151]/65 dark:text-[#F4F0E8]/65 mt-0.5">
                    Everyday notes, links, and media.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPadType('draft')}
                  aria-pressed={padType === 'draft'}
                  className={`w-full text-left px-4 py-3.5 rounded-2xl border transition-colors ${
                    padType === 'draft'
                      ? 'bg-[#203151]/8 dark:bg-[#FFCB15]/12 border-[#203151] dark:border-[#FFCB15]'
                      : 'bg-transparent border-[#203151]/12 dark:border-white/12 hover:bg-[#EFE9DC]/50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <History
                      className={`w-4 h-4 mt-1 shrink-0 ${
                        padType === 'draft'
                          ? 'text-[#203151] dark:text-[#FFCB15]'
                          : 'text-[#203151]/60 dark:text-[#F4F0E8]/60'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold">Draft pad</div>
                      <div className="text-[13px] leading-snug text-[#203151]/70 dark:text-[#F4F0E8]/70 mt-0.5">
                        Keeps revision history on send. Perfect for brain dumps, staging, or drafting.
                      </div>
                      <div className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 mt-1.5">
                        Restore previous versions anytime
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {editingNotepad && !isHolding && onRequestMergeIntoNotepad && (
            <div className="pt-3 border-t border-[#203151]/10 dark:border-white/10">
              <button
                type="button"
                disabled={busy}
                onClick={onRequestMergeIntoNotepad}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F7F3EB] dark:bg-white/6 hover:bg-[#EFE9DC] dark:hover:bg-white/10 text-sm font-medium text-[#203151] dark:text-[#F4F0E8] flex items-center gap-2.5 transition-colors disabled:opacity-50"
              >
                <FolderInput className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate">Move into another notepad…</span>
              </button>
            </div>
          )}

          {error && <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">{error}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-sm font-medium whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {busy ? 'Saving…' : editingNotepad ? 'Save changes' : 'Create notepad'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
