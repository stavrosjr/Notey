import { Delete, Fingerprint, Lock, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface PinModalProps {
  open: boolean;
  mode: 'unlock' | 'setup';
  title?: string;
  subtitle?: string;
  busy?: boolean;
  error?: string | null;
  biometricAvailable?: boolean;
  biometricBusy?: boolean;
  biometricLabel?: string;
  onRequestBiometric?: () => void;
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
  biometricAvailable = false,
  biometricBusy = false,
  biometricLabel = 'Fingerprint',
  onRequestBiometric,
  onSubmitPin,
  onClose,
}: PinModalProps) {
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const autoPromptedRef = useRef(false);

  useEffect(() => {
    if (open) {
      setPin('');
      setFirstPin(null);
      setLocalError(null);
    } else {
      autoPromptedRef.current = false;
    }
  }, [open, mode]);

  // Auto-trigger native biometric prompt once when opened in unlock mode.
  useEffect(() => {
    if (!open || mode !== 'unlock' || !biometricAvailable || !onRequestBiometric) {
      return;
    }
    if (autoPromptedRef.current) return;
    const timer = window.setTimeout(() => {
      if (autoPromptedRef.current) return;
      autoPromptedRef.current = true;
      onRequestBiometric();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [open, mode, biometricAvailable, onRequestBiometric]);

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
      if (busy || biometricBusy) return;
      setLocalError(null);
      setPin((prev) => {
        if (prev.length >= PIN_MAX) return prev;
        return prev + digit;
      });
    },
    [busy, biometricBusy]
  );

  const backspace = useCallback(() => {
    if (busy || biometricBusy) return;
    setLocalError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [busy, biometricBusy]);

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

  const canUseBiometric = mode === 'unlock' && biometricAvailable && Boolean(onRequestBiometric);

  const heading =
    title ||
    (mode === 'setup'
      ? firstPin === null
        ? 'Create PIN'
        : 'Confirm PIN'
      : 'Enter PIN');

  const desc =
    subtitle ||
    (mode === 'setup'
      ? firstPin === null
        ? 'Choose a 4 to 6 digit PIN.'
        : 'Re-enter your PIN to confirm.'
      : canUseBiometric
        ? `Use ${biometricLabel.toLowerCase()} or enter your PIN.`
        : 'Enter your PIN to continue.');

  const displayError = localError || error;
  const isLockedBusy = busy || biometricBusy;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 backdrop-blur-[2px] p-3 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs max-h-[calc(100dvh-1.5rem)] overflow-y-auto my-auto rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 sm:p-6 shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="w-10 h-10 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[#203151] dark:text-[#FFCB15]" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN prompt"
            className="min-w-[44px] min-h-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h2 className="mt-3 text-lg font-semibold">{heading}</h2>
        <p className="mt-1 text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65">{desc}</p>

        <div className="mt-4 flex items-center justify-center gap-3 h-8" aria-label="PIN dots">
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

        <div className="min-h-[20px] mt-1.5 text-center">
          {displayError && (
            <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B] leading-snug">
              {displayError}
            </p>
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              disabled={isLockedBusy}
              onClick={() => appendDigit(d)}
              className="min-h-[48px] sm:min-h-[52px] rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#2A2A2A] text-lg font-semibold tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#363636] active:scale-95 transition-transform disabled:opacity-50"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            disabled={isLockedBusy}
            onClick={backspace}
            aria-label="Backspace"
            className="min-h-[48px] sm:min-h-[52px] rounded-2xl bg-transparent hover:bg-[#EFE9DC]/60 dark:hover:bg-white/10 flex items-center justify-center text-[#203151]/75 dark:text-[#F4F0E8]/75 disabled:opacity-50"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={isLockedBusy}
            onClick={() => appendDigit('0')}
            className="min-h-[48px] sm:min-h-[52px] rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#2A2A2A] text-lg font-semibold tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#363636] active:scale-95 transition-transform disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={isLockedBusy || pin.length < PIN_MIN}
            onClick={() => handleConfirm(pin)}
            className="min-h-[48px] sm:min-h-[52px] rounded-2xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold disabled:opacity-40 active:scale-95 transition-transform"
          >
            {busy ? '…' : mode === 'setup' && firstPin === null ? 'Next' : 'OK'}
          </button>
        </div>

        {canUseBiometric && (
          <button
            type="button"
            disabled={isLockedBusy}
            onClick={() => {
              setLocalError(null);
              onRequestBiometric?.();
            }}
            className="mt-3 w-full min-h-[44px] px-4 rounded-2xl border border-[#203151]/15 dark:border-white/15 bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:bg-[#EFE9DC] dark:hover:bg-[#363636] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
          >
            <Fingerprint className="w-4 h-4 text-[#203151] dark:text-[#FFCB15] shrink-0" />
            <span>{biometricBusy ? 'Waiting for scan…' : `Use ${biometricLabel.toLowerCase()}`}</span>
          </button>
        )}
      </div>
    </div>
  );
}
