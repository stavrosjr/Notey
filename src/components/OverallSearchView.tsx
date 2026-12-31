import { ArrowLeft, Pin, Search, Star, X } from 'lucide-react';
import { useMemo } from 'react';
import { formatDateHeader, formatTimeOnly } from '../lib/constants';
import type { Notepad, NoteItem } from '../types/notey';

interface OverallSearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  notes: NoteItem[];
  notepadsById: Record<string, Notepad>;
  loading: boolean;
  onSelectResult: (note: NoteItem) => void;
  onBack?: () => void;
}

export function OverallSearchView({
  query,
  onQueryChange,
  notes,
  notepadsById,
  loading,
  onSelectResult,
  onBack,
}: OverallSearchViewProps) {
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return notes.filter((n) => {
      if (n.text.toLowerCase().includes(q)) return true;
      if (n.links.some((l) => l.toLowerCase().includes(q))) return true;
      if (n.attachments.some((a) => a.name.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [query, notes]);

  return (
    <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212]">
      <div className="shrink-0 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2">
          <div className="max-w-3xl mx-auto flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to notepads"
                title="Back to notepads"
                className="md:hidden w-9 h-9 -ml-1 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 px-3 h-10 focus-within:ring-2 focus-within:ring-[#203151]/25 dark:focus-within:ring-[#FFCB15]/40">
              <Search className="w-4 h-4 text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Search Holding Area & unlocked notepads…"
                className="flex-1 min-w-0 bg-transparent text-[15px] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  aria-label="Clear search"
                  className="w-8 h-8 -mr-1 flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {loading && (
            <p className="text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">Searching…</p>
          )}

          {!loading && !query.trim() && (
            <div className="py-16 text-center text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              Type a keyword, link, or filename to search across Holding Area and unlocked notepads.
            </div>
          )}

          {!loading && query.trim() && matches.length === 0 && (
            <div className="py-16 text-center text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              No notes matched &ldquo;{query.trim()}&rdquo;.
            </div>
          )}

          {!loading && query.trim() && matches.length > 0 && (
            <div className="px-1 text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums">
              {matches.length} result{matches.length === 1 ? '' : 's'}
            </div>
          )}

          {!loading &&
            matches.map((note) => {
              const pad = notepadsById[note.notepadId];
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onSelectResult(note)}
                  className="w-full text-left rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-4 hover:bg-[#EFE9DC]/45 dark:hover:bg-[#2A2A2A] transition-colors"
                >
                  <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums flex flex-wrap items-center gap-1.5">
                    <span>
                      {pad?.name || 'Holding Area'} · {formatDateHeader(note.dateKey)} ·{' '}
                      {formatTimeOnly(note.createdAt)}
                    </span>
                    {note.isPinned && (
                      <span className="inline-flex items-center gap-0.5 text-[#203151] dark:text-[#FFCB15] font-medium">
                        · <Pin className="w-3 h-3 fill-current" /> Pinned
                      </span>
                    )}
                    {note.isImportant && (
                      <span className="inline-flex items-center gap-0.5 text-[#B87D2B] dark:text-[#FFCB15] font-medium">
                        · <Star className="w-3 h-3 fill-current" /> Important
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[15px] line-clamp-3 break-words">
                    {note.text ||
                      (note.attachments.length > 0
                        ? note.attachments.map((a) => a.name).join(', ')
                        : note.links[0] || 'Untitled note')}
                  </p>
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
}
