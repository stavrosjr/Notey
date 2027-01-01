import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  generateSafeId,
  MAX_SECTION_NAME_LEN,
  MAX_SECTIONS_PER_NOTEPAD,
} from '../lib/constants';
import { formatPrivacyLabel } from '../lib/notepadSections';
import type { Notepad, NotepadSection } from '../types/notey';
import { NotepadColorPicker } from './NotepadColorPicker';

interface SectionsModalProps {
  open: boolean;
  notepad: Notepad;
  /** Initial note counts by sectionId for loaded notes. */
  noteCountsBySectionId: Record<string, number>;
  /** Start directly with the "Add section" form open. */
  initialMode?: 'manage' | 'add';
  busy?: boolean;
  onSaveSections: (
    nextSections: NotepadSection[],
    deletedSectionId?: string
  ) => Promise<void>;
  onPromoteSection?: (section: NotepadSection) => Promise<void>;
  onClose: () => void;
}

export function SectionsModal({
  open,
  notepad,
  noteCountsBySectionId,
  initialMode = 'manage',
  busy = false,
  onSaveSections,
  onPromoteSection,
  onClose,
}: SectionsModalProps) {
  const sections = notepad.sections || [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmPromoteId, setConfirmPromoteId] = useState<string | null>(null);

  const [draftName, setDraftName] = useState('');
  const [draftColor, setDraftColor] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditingId(null);
    setConfirmDeleteId(null);
    setConfirmPromoteId(null);
    setDraftName('');
    setDraftColor(undefined);
    setError(null);
    setAddingNew(initialMode === 'add' || sections.length === 0);
  }, [open, initialMode, notepad.id, sections.length === 0]);

  if (!open) return null;

  const atLimit = sections.length >= MAX_SECTIONS_PER_NOTEPAD;

  const startAdd = () => {
    if (atLimit || busy) return;
    setEditingId(null);
    setConfirmDeleteId(null);
    setConfirmPromoteId(null);
    setDraftName('');
    setDraftColor(undefined);
    setError(null);
    setAddingNew(true);
  };

  const startEdit = (section: NotepadSection) => {
    if (busy) return;
    setAddingNew(false);
    setConfirmDeleteId(null);
    setConfirmPromoteId(null);
    setEditingId(section.id);
    setDraftName(section.name);
    setDraftColor(section.color);
    setError(null);
  };

  const cancelDraft = () => {
    setAddingNew(false);
    setEditingId(null);
    setDraftName('');
    setDraftColor(undefined);
    setError(null);
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim().slice(0, MAX_SECTION_NAME_LEN);
    if (!trimmed) {
      setError('Enter a section name.');
      return;
    }
    if (sections.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      setError('A section with that name already exists.');
      return;
    }
    const cleanColor =
      draftColor && /^#[0-9a-fA-F]{6}$/.test(draftColor)
        ? draftColor.toUpperCase()
        : undefined;
    const newSection: NotepadSection = {
      id: generateSafeId('sec'),
      name: trimmed,
      sortOrder: sections.length,
      ...(cleanColor ? { color: cleanColor } : {}),
    };
    setError(null);
    await onSaveSections([...sections, newSection]);
    cancelDraft();
  };

  const handleSaveEdit = async (e: React.FormEvent, targetId: string) => {
    e.preventDefault();
    const trimmed = draftName.trim().slice(0, MAX_SECTION_NAME_LEN);
    if (!trimmed) {
      setError('Enter a section name.');
      return;
    }
    if (
      sections.some(
        (s) => s.id !== targetId && s.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setError('A section with that name already exists.');
      return;
    }
    const cleanColor =
      draftColor && /^#[0-9a-fA-F]{6}$/.test(draftColor)
        ? draftColor.toUpperCase()
        : undefined;
    const next = sections.map((s) => {
      if (s.id !== targetId) return s;
      const updated: NotepadSection = {
        id: s.id,
        name: trimmed,
        sortOrder: s.sortOrder,
      };
      if (cleanColor) updated.color = cleanColor;
      return updated;
    });
    setError(null);
    await onSaveSections(next);
    cancelDraft();
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= sections.length || busy) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    const reindexed = copy.map((s, idx) => ({ ...s, sortOrder: idx }));
    await onSaveSections(reindexed);
  };

  const handleConfirmDelete = async (sectionId: string) => {
    if (busy) return;
    const next = sections
      .filter((s) => s.id !== sectionId)
      .map((s, idx) => ({ ...s, sortOrder: idx }));
    setConfirmDeleteId(null);
    if (editingId === sectionId) cancelDraft();
    await onSaveSections(next, sectionId);
  };

  const handleConfirmPromote = async (section: NotepadSection) => {
    if (busy || !onPromoteSection) return;
    setConfirmPromoteId(null);
    await onPromoteSection(section);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Manage sections"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md max-h-[90dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-5 pb-3 border-b border-[#203151]/10 dark:border-white/10">
          <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">Sections</h2>
              <p className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 mt-0.5 tabular-nums truncate">
                {notepad.name} · {sections.length} / {MAX_SECTIONS_PER_NOTEPAD}
              </p>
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
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          {sections.length === 0 && !addingNew && (
            <p className="text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 py-4 text-center">
              No sections yet. Add tabs to group notes inside {notepad.name}.
            </p>
          )}

          {sections.length > 0 && (
            <div className="divide-y divide-[#203151]/8 dark:divide-white/8">
              {sections.map((section, idx) => {
                const isEditing = editingId === section.id;
                const isConfirmingDelete = confirmDeleteId === section.id;
                const isConfirmingPromote = confirmPromoteId === section.id;
                const count = noteCountsBySectionId[section.id] || 0;
                const swatch = section.color || notepad.color;

                if (isEditing) {
                  return (
                    <form
                      key={section.id}
                      onSubmit={(e) => void handleSaveEdit(e, section.id)}
                      className="py-3 space-y-3"
                    >
                      <div>
                        <label
                          htmlFor={`sec-edit-${section.id}`}
                          className="block text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70 mb-1"
                        >
                          Section name
                        </label>
                        <input
                          id={`sec-edit-${section.id}`}
                          type="text"
                          autoFocus
                          maxLength={MAX_SECTION_NAME_LEN}
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          placeholder="e.g. Ideas, Links, Receipts"
                          className="w-full min-h-[44px] rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#203151]/35 dark:focus:ring-[#FFCB15]/60"
                        />
                      </div>

                      <div>
                        <span className="block text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70 mb-2">
                          Accent colour (optional)
                        </span>
                        <NotepadColorPicker
                          value={draftColor}
                          fallbackColor={notepad.color}
                          allowInherit
                          previewLabel={draftName.trim() || section.name}
                          showPreview={false}
                          onChange={setDraftColor}
                        />
                      </div>

                      {error && (
                        <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">
                          {error}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={cancelDraft}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="min-h-[40px] px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{busy ? 'Saving…' : 'Save section'}</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                if (isConfirmingPromote) {
                  return (
                    <div key={section.id} className="py-3 space-y-2.5">
                      <div className="space-y-1">
                        <p className="text-sm leading-snug">
                          Create notepad <span className="font-semibold">{section.name}</span>?
                          {count > 0
                            ? ` Its ${count} loaded note${count === 1 ? '' : 's'} will move with it.`
                            : ' Any notes inside will move with it.'}
                        </p>
                        <p className="text-[11px] text-[#203151]/60 dark:text-[#F4F0E8]/60">
                          Inherits {formatPrivacyLabel(notepad.privacyMode)}
                          {notepad.keepRevisionHistory ? ' · Draft pad' : ''}
                          {section.color ? ' · Section colour' : ' · Notepad colour'}
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmPromoteId(null)}
                          className="min-h-[38px] px-3 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmPromote(section)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold disabled:opacity-50"
                        >
                          {busy ? 'Creating…' : 'Create notepad'}
                        </button>
                      </div>
                    </div>
                  );
                }

                if (isConfirmingDelete) {
                  return (
                    <div key={section.id} className="py-3 space-y-2.5">
                      <p className="text-sm leading-snug">
                        Remove <span className="font-semibold">{section.name}</span>?
                        {count > 0
                          ? ` Its ${count} loaded note${count === 1 ? '' : 's'} will stay in All.`
                          : ' Any notes inside will stay in All.'}
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-3 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmDelete(section.id)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#9E473E] text-[#FFFDF9] text-xs font-semibold disabled:opacity-50"
                        >
                          {busy ? 'Removing…' : 'Remove section'}
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={section.id}
                    className="py-2.5 flex items-center justify-between gap-2 min-h-[52px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
                        style={{ backgroundColor: swatch }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{section.name}</div>
                        <div className="text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums">
                          {count} {count === 1 ? 'note' : 'notes'}
                          {!section.color ? ' · Inherited colour' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => void handleMove(idx, -1)}
                        aria-label={`Move ${section.name} up`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === sections.length - 1}
                        onClick={() => void handleMove(idx, 1)}
                        aria-label={`Move ${section.name} down`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:bg-[#EFE9DC] dark:hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      {onPromoteSection && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setAddingNew(false);
                            setEditingId(null);
                            setConfirmDeleteId(null);
                            setConfirmPromoteId(section.id);
                          }}
                          aria-label={`Move ${section.name} to its own notepad`}
                          title="Move to own notepad"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEdit(section)}
                        aria-label={`Edit ${section.name}`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setAddingNew(false);
                          setEditingId(null);
                          setConfirmPromoteId(null);
                          setConfirmDeleteId(section.id);
                        }}
                        aria-label={`Remove ${section.name}`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add New Section Form */}
          {addingNew && (
            <form
              onSubmit={(e) => void handleSaveNew(e)}
              className="pt-2 space-y-3 border-t border-[#203151]/10 dark:border-white/10"
            >
              <div>
                <label
                  htmlFor="new-section-name"
                  className="block text-xs font-medium text-[#203151]/75 dark:text-[#F4F0E8]/75 mb-1.5"
                >
                  New section name
                </label>
                <input
                  id="new-section-name"
                  type="text"
                  autoFocus
                  maxLength={MAX_SECTION_NAME_LEN}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="e.g. Ideas, Links, Receipts"
                  className="w-full min-h-[44px] rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#203151]/35 dark:focus:ring-[#FFCB15]/60"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#203151]/75 dark:text-[#F4F0E8]/75 mb-2">
                  Accent colour (optional)
                </span>
                <NotepadColorPicker
                  value={draftColor}
                  fallbackColor={notepad.color}
                  allowInherit
                  previewLabel={draftName.trim() || 'New section'}
                  showPreview={false}
                  onChange={setDraftColor}
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-[#9E473E] dark:text-[#F7A49B]">{error}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={cancelDraft}
                  className="min-h-[42px] px-4 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{busy ? 'Adding…' : 'Add section'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 pt-3 pb-1 border-t border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#203151]/55 dark:text-[#F4F0E8]/55 truncate">
            Sections share this notepad’s settings.
          </span>
          {!addingNew && !editingId && !atLimit && (
            <button
              type="button"
              disabled={busy}
              onClick={startAdd}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add section</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
