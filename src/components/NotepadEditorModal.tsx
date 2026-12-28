import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DECOY_ICONS,
  DEFAULT_DECOY_BODY,
  MAX_DECOY_BODY_LEN,
  MAX_NOTEPAD_NAME_LEN,
  NOTEPAD_COLORS,
} from '../lib/constants';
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
    decoyName?: string;
    decoyIcon?: string;
    decoyBody?: string;
  }) => void;
  onRequirePinSetup: () => void;
  onClose: () => void;
}

const MODE_OPTIONS: { id: PrivacyMode; label: string; desc: string }[] = [
  { id: 'standard', label: 'Standard', desc: 'Visible everywhere and searchable.' },
  { id: 'locked', label: 'Locked', desc: 'Listed by name only. PIN required to open.' },
  { id: 'disguised', label: 'Disguised', desc: 'Shows decoy notes until long-press + PIN.' },
  { id: 'hidden', label: 'Hidden', desc: 'Excluded from lists, search, and gallery until revealed.' },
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
  const [decoyName, setDecoyName] = useState('Grocery List');
  const [decoyIcon, setDecoyIcon] = useState('list');
  const [decoyBody, setDecoyBody] = useState(DEFAULT_DECOY_BODY);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingNotepad) {
      setName(editingNotepad.name);
      setColor(editingNotepad.color);
      setPrivacyMode(editingNotepad.privacyMode);
      setDecoyName(editingNotepad.decoyName || 'Grocery List');
      setDecoyIcon(editingNotepad.decoyIcon || 'list');
      setDecoyBody(editingNotepad.decoyBody || DEFAULT_DECOY_BODY);
    } else {
      setName('');
      setColor(NOTEPAD_COLORS[0]);
      setPrivacyMode('standard');
      setDecoyName('Grocery List');
      setDecoyIcon('list');
      setDecoyBody(DEFAULT_DECOY_BODY);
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
      decoyName: privacyMode === 'disguised' ? decoyName.trim().slice(0, MAX_NOTEPAD_NAME_LEN) : undefined,
      decoyIcon: privacyMode === 'disguised' ? decoyIcon : undefined,
      decoyBody: privacyMode === 'disguised' ? decoyBody.slice(0, MAX_DECOY_BODY_LEN) : undefined,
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
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 p-6 pb-safe shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {editingNotepad ? 'Edit notepad' : 'New notepad'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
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
              className="w-full min-h-[46px] rounded-xl bg-[#F7F3EB] dark:bg-[#101828] border border-[#203151]/15 dark:border-white/15 px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15]"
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
                      ? 'ring-2 ring-offset-2 ring-[#203151] dark:ring-[#FFCB15] dark:ring-offset-[#172236] scale-105'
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
                        : 'bg-transparent border-[#203151]/12 dark:border-white/12 hover:bg-[#EFE9DC]/50 dark:hover:bg-white/5'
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
                  Saving a private notepad will prompt you to create your Vault PIN first.
                </p>
              )}
            </div>
          )}

          {!isHolding && privacyMode === 'disguised' && (
            <div className="space-y-3 rounded-2xl bg-[#EFE9DC]/55 dark:bg-[#101828]/60 p-4">
              <div className="text-sm font-semibold">Decoy appearance</div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="decoy-name">
                  Decoy title
                </label>
                <input
                  id="decoy-name"
                  type="text"
                  maxLength={MAX_NOTEPAD_NAME_LEN}
                  value={decoyName}
                  onChange={(e) => setDecoyName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/15 dark:border-white/15 px-3 text-sm"
                />
              </div>
              <div>
                <span className="block text-xs font-medium mb-1.5">Decoy icon</span>
                <div className="grid grid-cols-2 gap-2">
                  {DECOY_ICONS.map((icon) => (
                    <button
                      key={icon.id}
                      type="button"
                      onClick={() => setDecoyIcon(icon.id)}
                      className={`min-h-[40px] rounded-xl text-xs font-medium border px-2 ${
                        decoyIcon === icon.id
                          ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#101828] border-transparent'
                          : 'border-[#203151]/15 dark:border-white/15'
                      }`}
                    >
                      {icon.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" htmlFor="decoy-body">
                  Decoy note lines
                </label>
                <textarea
                  id="decoy-body"
                  rows={4}
                  maxLength={MAX_DECOY_BODY_LEN}
                  value={decoyBody}
                  onChange={(e) => setDecoyBody(e.target.value)}
                  className="w-full rounded-xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/15 dark:border-white/15 p-3 text-sm resize-none"
                />
              </div>
            </div>
          )}

          {error && <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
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
              className="min-h-[44px] px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-sm font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {busy ? 'Saving…' : editingNotepad ? 'Save changes' : 'Create notepad'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
