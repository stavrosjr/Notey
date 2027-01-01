import { Check, Pipette, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NOTEPAD_COLORS } from '../lib/constants';
import { getNotepadThemeStyle } from '../lib/notepadColors';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isDarkHex(hex: string): boolean {
  if (!HEX_COLOR_RE.test(hex)) return true;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lum = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lum(r) + 0.7152 * lum(g) + 0.0722 * lum(b) <= 0.179;
}

interface NotepadColorPickerProps {
  /** Currently selected 6-digit hex colour, or `undefined` when inheriting parent colour. */
  value?: string;
  /** Parent colour shown in preview / inherit control when `allowInherit` is true. */
  fallbackColor?: string;
  allowInherit?: boolean;
  previewLabel?: string;
  showPreview?: boolean;
  onChange: (nextColor: string | undefined) => void;
}

export function NotepadColorPicker({
  value,
  fallbackColor = NOTEPAD_COLORS[0],
  allowInherit = false,
  previewLabel = 'Sample notepad',
  showPreview = true,
  onChange,
}: NotepadColorPickerProps) {
  const effectiveHex = value && HEX_COLOR_RE.test(value) ? value.toUpperCase() : fallbackColor.toUpperCase();
  const [hexDraft, setHexDraft] = useState(effectiveHex);
  const [hexError, setHexError] = useState<string | null>(null);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHexDraft(effectiveHex);
    setHexError(null);
  }, [effectiveHex, value]);

  const previewStyle = useMemo(
    () => getNotepadThemeStyle(effectiveHex, false),
    [effectiveHex]
  );

  const isPreset = Boolean(
    value && NOTEPAD_COLORS.some((c) => c.toUpperCase() === value.toUpperCase())
  );
  const isCustomActive = Boolean(value && HEX_COLOR_RE.test(value) && !isPreset);

  const handleHexInputChange = (raw: string) => {
    const cleaned = raw.replace(/[^#0-9a-fA-F]/g, '').slice(0, 7);
    const normalized = cleaned.startsWith('#') ? cleaned : cleaned ? `#${cleaned.slice(0, 6)}` : '';
    setHexDraft(normalized.toUpperCase());

    if (!normalized) {
      setHexError(null);
      if (allowInherit) onChange(undefined);
      return;
    }

    if (HEX_COLOR_RE.test(normalized)) {
      setHexError(null);
      onChange(normalized.toUpperCase());
    } else if (normalized.length === 7) {
      setHexError('Use a 6-digit hex code like #2E5A88.');
    } else {
      setHexError(null);
    }
  };

  const handleHexBlur = () => {
    if (!hexDraft) {
      if (allowInherit) {
        setHexError(null);
        onChange(undefined);
      } else {
        setHexDraft(effectiveHex);
        setHexError(null);
      }
      return;
    }
    if (!HEX_COLOR_RE.test(hexDraft)) {
      setHexError('Enter a valid 6-digit hex code (e.g. #2E5A88).');
    }
  };

  return (
    <div className="space-y-3">
      {allowInherit && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setHexError(null);
              onChange(undefined);
            }}
            aria-pressed={!value}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              !value
                ? 'bg-[#203151]/8 dark:bg-[#FFCB15]/12 border-[#203151] dark:border-[#FFCB15] text-[#203151] dark:text-[#FFCB15]'
                : 'border-[#203151]/12 dark:border-white/12 text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC]/60 dark:hover:bg-white/5'
            }`}
          >
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15 dark:border-white/20"
              style={{ backgroundColor: fallbackColor }}
            />
            <span>Inherit notepad colour</span>
            {!value && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>

          {value && (
            <button
              type="button"
              onClick={() => {
                setHexError(null);
                onChange(undefined);
              }}
              aria-label="Reset to notepad colour"
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}

      {/* 20 Curated Preset Swatches */}
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
        {NOTEPAD_COLORS.map((swatch) => {
          const selected = Boolean(value && value.toUpperCase() === swatch.toUpperCase());
          const lightCheck = isDarkHex(swatch);
          return (
            <button
              key={swatch}
              type="button"
              onClick={() => {
                setHexError(null);
                onChange(swatch.toUpperCase());
              }}
              aria-label={`Choose colour ${swatch}`}
              aria-pressed={selected}
              className={`aspect-square min-h-[40px] w-full rounded-full flex items-center justify-center transition-transform ${
                selected
                  ? 'ring-2 ring-offset-2 ring-[#203151] dark:ring-[#FFCB15] dark:ring-offset-[#1E1E1E] scale-105'
                  : 'hover:scale-105 ring-1 ring-black/10 dark:ring-white/15'
              }`}
              style={{ backgroundColor: swatch }}
            >
              {selected && (
                <Check
                  className={`w-4 h-4 stroke-[2.5] ${
                    lightCheck ? 'text-[#FFFDF9]' : 'text-[#121212]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Custom Hex & Native Colour Picker */}
      <div className="flex items-center gap-2.5 pt-0.5">
        <div className="relative shrink-0">
          <input
            ref={colorInputRef}
            type="color"
            value={HEX_COLOR_RE.test(effectiveHex) ? effectiveHex : '#203151'}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setHexDraft(next);
              setHexError(null);
              onChange(next);
            }}
            aria-label="Open custom colour picker"
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => colorInputRef.current?.click()}
            title="Pick a custom colour"
            aria-label="Pick a custom colour"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform shrink-0 ${
              isCustomActive
                ? 'ring-2 ring-offset-2 ring-[#203151] dark:ring-[#FFCB15] dark:ring-offset-[#1E1E1E]'
                : 'ring-1 ring-[#203151]/20 dark:ring-white/20 hover:scale-[1.03]'
            }`}
            style={{ backgroundColor: effectiveHex }}
          >
            <Pipette
              className={`w-4 h-4 ${
                isDarkHex(effectiveHex) ? 'text-[#FFFDF9]' : 'text-[#121212]'
              }`}
            />
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => handleHexInputChange(e.target.value)}
            onBlur={handleHexBlur}
            placeholder="#2E5A88"
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-label="Custom hex colour code"
            className={`w-full min-h-[44px] rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border px-3 font-mono text-sm tracking-wide uppercase focus:outline-none focus:ring-2 ${
              hexError
                ? 'border-[#9E473E] focus:ring-[#9E473E]/40'
                : 'border-[#203151]/12 dark:border-white/12 focus:ring-[#203151]/35 dark:focus:ring-[#FFCB15]/60'
            }`}
          />
        </div>
      </div>

      {hexError && (
        <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">{hexError}</p>
      )}

      {showPreview && (
        <div
          style={previewStyle}
          className="pad-themed rounded-2xl overflow-hidden border border-[var(--pad-border)] bg-[var(--pad-canvas-bg)]"
        >
          <div className="px-3.5 py-2.5 bg-[var(--pad-header-bg)] border-b-2 border-[var(--pad-accent-line)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)] text-xs font-semibold flex items-center justify-center shrink-0">
                {(previewLabel.trim() || 'S').slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs font-semibold truncate text-[var(--pad-accent-text)]">
                {previewLabel.trim() || 'Sample notepad'}
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0">
              {effectiveHex}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
