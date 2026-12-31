import { X } from 'lucide-react';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { MAX_NOTE_TEXT_LEN } from '../lib/constants';
import {
  applyMarkdownFormat,
  isCursorInsideCodeFence,
  type MarkdownAction,
} from '../lib/markdown';
import { MarkdownContent } from './MarkdownContent';
import { MarkdownToolbar } from './MarkdownToolbar';

interface RichNoteEditorModalProps {
  open: boolean;
  mode: 'new' | 'edit';
  notepadName: string;
  initialText: string;
  busy?: boolean;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
  onSave: (text: string) => Promise<void>;
  onClose: () => void;
}

export function RichNoteEditorModal({
  open,
  mode,
  notepadName,
  initialText,
  busy = false,
  backHandlerRef,
  onSave,
  onClose,
}: RichNoteEditorModalProps) {
  const [draft, setDraft] = useState(initialText);
  const [viewTab, setViewTab] = useState<'write' | 'preview'>('write');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initialText);
      setViewTab('write');
      setLangMenuOpen(false);
      setConfirmDiscard(false);
      window.setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }, [open, initialText]);

  const isDirty = draft.trim() !== initialText.trim();

  const requestClose = () => {
    if (busy) return;
    if (langMenuOpen) {
      setLangMenuOpen(false);
      return;
    }
    if (isDirty && draft.trim().length > 0 && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (!open || !backHandlerRef) return;
    const prevHandler = backHandlerRef.current;
    backHandlerRef.current = () => {
      if (langMenuOpen) {
        setLangMenuOpen(false);
        return true;
      }
      if (confirmDiscard) {
        setConfirmDiscard(false);
        return true;
      }
      requestClose();
      return true;
    };
    return () => {
      backHandlerRef.current = prevHandler;
    };
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (draft.trim() && !busy) {
          e.preventDefault();
          void onSave(draft.trim());
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const handleFormat = (action: MarkdownAction, language = '') => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draft.length;
    const end = el ? el.selectionEnd : draft.length;
    const result = applyMarkdownFormat(draft, start, end, action, language);
    if (result.nextText.length > MAX_NOTE_TEXT_LEN) return;
    setDraft(result.nextText);
    setConfirmDiscard(false);
    setViewTab('write');
    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (isCursorInsideCodeFence(draft, start) || start !== end) {
        e.preventDefault();
        const insert = '  ';
        const nextText = draft.slice(0, start) + insert + draft.slice(end);
        if (nextText.length > MAX_NOTE_TEXT_LEN) return;
        setDraft(nextText);
        window.requestAnimationFrame(() => {
          el.setSelectionRange(start + insert.length, start + insert.length);
        });
      }
    }
  };

  const canSave = !busy && draft.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] pt-safe sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? 'Edit note' : 'New formatted note'}
      onClick={requestClose}
    >
      <div
        className="w-full h-[94dvh] max-h-full sm:h-[82dvh] sm:max-h-[calc(100dvh-2rem)] sm:max-w-5xl flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 shadow-2xl overflow-y-auto animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-3 sm:px-5 pt-3 pb-2.5 border-b border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] sm:text-base font-semibold truncate">
              {mode === 'edit' ? 'Edit note' : `New note in ${notepadName}`}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Write / Preview segmented toggle on mobile */}
            <div
              role="group"
              aria-label="Editor mode"
              className="lg:hidden flex items-center p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#121212]"
            >
              <button
                type="button"
                onClick={() => setViewTab('write')}
                className={`min-h-[32px] px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewTab === 'write'
                    ? 'bg-[#FFFDF9] dark:bg-[#363636] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/60 dark:text-[#F4F0E8]/60'
                }`}
              >
                Write
              </button>
              <button
                type="button"
                onClick={() => setViewTab('preview')}
                className={`min-h-[32px] px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewTab === 'preview'
                    ? 'bg-[#FFFDF9] dark:bg-[#363636] text-[#203151] dark:text-[#F4F0E8] shadow-sm'
                    : 'text-[#203151]/60 dark:text-[#F4F0E8]/60'
                }`}
              >
                Preview
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={requestClose}
              aria-label="Close editor"
              className="min-w-[40px] min-h-[40px] -mr-1.5 flex items-center justify-center rounded-xl text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Formatting Toolbar */}
        <div className="shrink-0 px-3 sm:px-5 py-2 border-b border-[#203151]/8 dark:border-white/8 bg-[#F7F3EB]/60 dark:bg-[#181818]">
          <MarkdownToolbar
            onFormat={handleFormat}
            langMenuOpen={langMenuOpen}
            onToggleLangMenu={setLangMenuOpen}
          />
        </div>

        {/* Body: Tabbed on mobile, Split Write + Preview on desktop */}
        <div className="flex-1 min-h-[120px] flex flex-col lg:grid lg:grid-cols-2 lg:divide-x divide-[#203151]/10 dark:divide-white/10">
          {/* Write Pane */}
          <div
            className={`flex-1 min-h-0 flex flex-col p-4 sm:p-5 ${
              viewTab === 'preview' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <textarea
              ref={textareaRef}
              value={draft}
              maxLength={MAX_NOTE_TEXT_LEN}
              onChange={(e) => {
                setDraft(e.target.value);
                if (confirmDiscard) setConfirmDiscard(false);
              }}
              onKeyDown={handleEditorKeyDown}
              placeholder={'Write Markdown or paste a code snippet…\n\n```ts\nconst greeting = "hello";\n```'}
              className="flex-1 w-full min-h-0 bg-transparent text-[14.5px] leading-relaxed font-mono resize-none focus:outline-none text-[#203151] dark:text-[#F4F0E8] placeholder:text-[#203151]/35 dark:placeholder:text-[#F4F0E8]/30"
            />
          </div>

          {/* Preview Pane */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-[#F7F3EB]/50 dark:bg-[#161616] ${
              viewTab === 'write' ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="hidden lg:block text-[11px] font-medium text-[#203151]/45 dark:text-[#F4F0E8]/45 mb-2.5">
              Preview
            </div>
            {draft.trim() ? (
              <MarkdownContent text={draft} />
            ) : (
              <div className="h-full min-h-[160px] flex items-center justify-center text-sm text-[#203151]/45 dark:text-[#F4F0E8]/40">
                Formatted preview will appear here
              </div>
            )}
          </div>
        </div>

        {/* Inline Discard Confirmation Bar */}
        {confirmDiscard && (
          <div className="shrink-0 px-3 sm:px-5 py-2.5 bg-[#9E473E]/12 dark:bg-[#9E473E]/25 border-t border-[#9E473E]/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#7A3028] dark:text-[#F7C7C2]">
              Discard unsaved changes?
            </span>
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[34px] px-3 rounded-lg bg-[#FFFDF9] dark:bg-[#2A2A2A] font-medium whitespace-nowrap"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[34px] px-3 rounded-lg bg-[#9E473E] text-[#FFFDF9] font-semibold whitespace-nowrap"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="shrink-0 px-3 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t border-[#203151]/10 dark:border-white/10 bg-[#FFFDF9] dark:bg-[#1E1E1E] flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums whitespace-nowrap">
            {draft.length} / {MAX_NOTE_TEXT_LEN}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={busy}
              onClick={requestClose}
              className="min-h-[42px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] text-sm font-medium hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void onSave(draft.trim())}
              className="min-h-[42px] px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold hover:opacity-95 disabled:opacity-40 whitespace-nowrap"
            >
              {busy ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Post note'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
