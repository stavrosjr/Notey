import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_NOTEPAD_NAME_LEN, NOTEPAD_COLORS } from '../lib/constants';
import type { Notepad, PrivacyMode } from '../types/notey';

interface NotepadEditorModalProps {
  open: boolean;
  editingNotepad: Notepad | null;
  hasPinConfigured: boolean;
  busy?: boolean;
  onSave: (data: {
    name: string;
    color: string;
    privacyMode: PrivacyMode;
  }) => void;
  onRequirePinSetup: () => void;
  onClose: () => void;
}

const MODE_OPTIONS: { id: PrivacyMode; label: string; desc: string }[] = [
  { id: 'standard', label: 'Standard', desc: 'Visible everywhere and searchable.' },
  { id: 'locked', label: 'Locked', desc: 'Listed by name only. PIN required to open.' },
  { id: 'hidden', label: 'Hidden', desc: 'Excluded from lists, search, and gallery by default.' },
];

export function NotepadEditorModal({
  open,
  editingNotepad,
  hasPinConfigured,
  busy = false,
  onSave,
  onRequirePinSetup,
  onClose,
}: NotepadEditorModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(NOTEPAD_COLORS[0]);
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('standard');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingNotepad) {
      setName(editingNotepad.name);
      setColor(editingNotepad.color);
      setPrivacyMode(editingNotepad.privacyMode);
    } else {
      setName('');
      setColor(NOTEPAD_COLORS[0]);
      setPrivacyMode('standard');
    }
    setError(null);
  }, [open, editingNotepad]);

  if (!open) return null;

  const isHolding = editingNotepad?.isSystemHolding === true;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a notepad name.');
      return;
    }
    if (!isHolding && privacyMode !== 'standard' && !hasPinConfigured) {
      onRequirePinSetup();
      return;
    }
    setError(null);
    onSave({
      name: trimmed.slice(0, MAX_NOTEPAD_NAME_LEN),
      color,
      privacyMode: isHolding ? 'standard' : privacyMode,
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
            <div className="flex items-center gap-2.5 flex-wrap">
              {NOTEPAD_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Choose colour ${swatch}`}
                  className={`w-10 h-10 rounded-full transition-transform ${
                    color === swatch
                      ? 'ring-2 ring-offset-2 ring-[#203151] dark:ring-[#FFCB15] dark:ring-offset-[#1E1E1E] scale-105'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          {!isHolding && (
            <div>
              <span className="block text-sm font-medium mb-2">Privacy mode</span>
              <div className="space-y-2">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPrivacyMode(opt.id)}
                    className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors ${
                      privacyMode === opt.id
                        ? 'bg-[#203151]/8 dark:bg-[#FFCB15]/12 border-[#203151] dark:border-[#FFCB15]'
                        : 'bg-transparent border-[#203151]/10 dark:border-white/10 hover:bg-[#EFE9DC]/50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <div className="text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
              {privacyMode !== 'standard' && !hasPinConfigured && (
                <p className="mt-2 text-xs text-[#9E473E] dark:text-[#FFCB15]">
                  You will be prompted to create a PIN first.
                </p>
              )}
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
