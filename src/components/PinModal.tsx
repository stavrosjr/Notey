import { Delete, Lock, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface PinModalProps {
  open: boolean;
  mode: 'unlock' | 'setup';
  title?: string;
  subtitle?: string;
  busy?: boolean;
  error?: string | null;
  onSubmitPin: (pin: string) => void;
  onClose: () => void;
}

const PIN_MIN = 4;
const PIN_MAX = 6;

export function PinModal({
  open,
  mode,
  title,
  subtitle,
  busy = false,
  error = null,
  onSubmitPin,
  onClose,
}: PinModalProps) {
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPin('');
      setFirstPin(null);
      setLocalError(null);
    }
  }, [open, mode]);

  const handleConfirm = useCallback(
    (value: string) => {
      if (value.length < PIN_MIN) {
        setLocalError(`Enter at least ${PIN_MIN} digits.`);
        return;
      }
      if (mode === 'setup' && firstPin === null) {
        setFirstPin(value);
        setPin('');
        setLocalError(null);
        return;
      }
      if (mode === 'setup' && firstPin !== null) {
        if (value !== firstPin) {
          setLocalError('PINs did not match. Try again.');
          setPin('');
          setFirstPin(null);
          return;
        }
      }
      setLocalError(null);
      onSubmitPin(value);
    },
    [firstPin, mode, onSubmitPin]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (busy) return;
      setLocalError(null);
      setPin((prev) => {
        if (prev.length >= PIN_MAX) return prev;
        return prev + digit;
      });
    },
    [busy]
  );

  const backspace = useCallback(() => {
    if (busy) return;
    setLocalError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (/^\d$/.test(e.key)) {
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        backspace();
      } else if (e.key === 'Enter') {
        handleConfirm(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, appendDigit, backspace, handleConfirm, pin]);

  if (!open) return null;

  const heading =
    title ||
    (mode === 'setup'
      ? firstPin === null
        ? 'Create Vault PIN'
        : 'Confirm Vault PIN'
      : 'Enter Vault PIN');

  const desc =
    subtitle ||
    (mode === 'setup'
      ? firstPin === null
        ? 'Choose a 4 to 6 digit PIN stored as a salted PBKDF2 hash.'
        : 'Re-enter your PIN to confirm.'
      : 'Unlocks private notepads for this session.');

  const displayError = localError || error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-3xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 p-6 shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="w-10 h-10 rounded-xl bg-[#EFE9DC] dark:bg-[#1E2C44] flex items-center justify-center">
            <Lock className="w-5 h-5 text-[#203151] dark:text-[#FFCB15]" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN prompt"
            className="min-w-[44px] min-h-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h2 className="mt-3 text-lg font-semibold">{heading}</h2>
        <p className="mt-1 text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65">{desc}</p>

        <div className="mt-5 flex items-center justify-center gap-3 h-8" aria-label="PIN dots">
          {Array.from({ length: PIN_MAX }).map((_, i) => (
            <span
              key={i}
              className={`w-3.5 h-3.5 rounded-full transition-colors ${
                i < pin.length
                  ? 'bg-[#203151] dark:bg-[#FFCB15]'
                  : 'border border-[#203151]/30 dark:border-white/30 bg-transparent'
              }`}
            />
          ))}
        </div>

        <div className="min-h-[20px] mt-2 text-center">
          {displayError && (
            <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">{displayError}</p>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => appendDigit(d)}
              className="min-h-[52px] rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E2C44] text-lg font-semibold tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#273957] active:scale-95 transition-transform"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={backspace}
            aria-label="Backspace"
            className="min-h-[52px] rounded-2xl bg-transparent hover:bg-[#EFE9DC]/60 dark:hover:bg-white/10 flex items-center justify-center text-[#203151]/75 dark:text-[#F4F0E8]/75"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => appendDigit('0')}
            className="min-h-[52px] rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E2C44] text-lg font-semibold tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#273957] active:scale-95 transition-transform"
          >
            0
          </button>
          <button
            type="button"
            disabled={busy || pin.length < PIN_MIN}
            onClick={() => handleConfirm(pin)}
            className="min-h-[52px] rounded-2xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#101828] text-sm font-semibold disabled:opacity-40 active:scale-95 transition-transform"
          >
            {busy ? '…' : mode === 'setup' && firstPin === null ? 'Next' : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
