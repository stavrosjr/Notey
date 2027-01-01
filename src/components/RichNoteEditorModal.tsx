import { X } from 'lucide-react';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { MAX_NOTE_TEXT_LEN } from '../lib/constants';
import {
  WysiwygNoteEditor,
  type WysiwygNoteEditorHandle,
} from './WysiwygNoteEditor';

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
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const editorRef = useRef<WysiwygNoteEditorHandle | null>(null);
  const closePopoversRef = useRef<(() => boolean) | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initialText);
      setConfirmDiscard(false);
    }
  }, [open, initialText]);

  const isDirty = draft.trim() !== initialText.trim();
  const isOverLimit = draft.length > MAX_NOTE_TEXT_LEN;

  const requestClose = () => {
    if (busy) return;
    if (closePopoversRef.current?.()) {
      return;
    }
    if (isDirty && draft.trim().length > 0 && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const handleSave = () => {
    if (busy) return;
    const latest = (editorRef.current?.getMarkdown() ?? draft).trim();
    if (!latest || latest.length > MAX_NOTE_TEXT_LEN) return;
    void onSave(latest);
  };

  useEffect(() => {
    if (!open || !backHandlerRef) return;
    const prevHandler = backHandlerRef.current;
    backHandlerRef.current = () => {
      if (closePopoversRef.current?.()) {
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
        if (closePopoversRef.current?.()) return;
        requestClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const canSave = !busy && !isOverLimit && draft.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] pt-safe sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? 'Edit note' : 'New formatted note'}
      onClick={requestClose}
    >
      <div
        className="w-full h-[94dvh] max-h-full sm:h-[82dvh] sm:max-h-[calc(100dvh-2rem)] sm:max-w-4xl flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 shadow-2xl overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-3 sm:px-5 pt-3 pb-2.5 border-b border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] sm:text-base font-semibold truncate">
              {mode === 'edit' ? 'Edit note' : `New note in ${notepadName}`}
            </h2>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={requestClose}
            aria-label="Close editor"
            className="min-w-[40px] min-h-[40px] -mr-1.5 flex items-center justify-center rounded-xl text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Single-Pane WYSIWYG Editor */}
        <div className="flex-1 min-h-[120px] flex flex-col overflow-hidden">
          <WysiwygNoteEditor
            ref={editorRef}
            variant="modal"
            value={draft}
            onChange={(nextMd) => {
              setDraft(nextMd);
              if (confirmDiscard) setConfirmDiscard(false);
            }}
            disabled={busy}
            autoFocus
            placeholder="Write your note… (type # for headings, - [ ] for checklists, ``` for code)"
            onSubmit={handleSave}
            closePopoversRef={closePopoversRef}
          />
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
          <span
            className={`text-xs tabular-nums whitespace-nowrap ${
              isOverLimit
                ? 'font-medium text-[#9E473E] dark:text-[#F7A49B]'
                : 'text-[#203151]/55 dark:text-[#F4F0E8]/55'
            }`}
          >
            {draft.length} / {MAX_NOTE_TEXT_LEN}
            {isOverLimit ? ' · Too long' : ''}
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
              onClick={handleSave}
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
