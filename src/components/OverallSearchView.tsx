import { Search, X } from 'lucide-react';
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
}

export function OverallSearchView({
  query,
  onQueryChange,
  notes,
  notepadsById,
  loading,
  onSelectResult,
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
    <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#101828]">
      <header className="shrink-0 px-4 sm:px-6 py-3 bg-[#FFFDF9]/90 dark:bg-[#172236]/90 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-2.5 rounded-xl bg-[#F7F3EB] dark:bg-[#101828] border border-[#203151]/15 dark:border-white/15 px-3 min-h-[46px]">
            <Search className="w-4 h-4 text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search Holding Area and unlocked Standard notepads…"
              className="flex-1 bg-transparent text-[15px] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear search"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#EFE9DC] dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55">
            Locked, Disguised, and Hidden notepads are strictly excluded from overall search.
          </p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {loading && <p className="text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">Searching…</p>}

          {!loading && !query.trim() && (
            <div className="py-16 text-center text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              Type a keyword, link, or filename to search unlocked notes.
            </div>
          )}

          {!loading && query.trim() && matches.length === 0 && (
            <div className="py-16 text-center text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
              No unlocked notes matched &ldquo;{query.trim()}&rdquo;.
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
                  className="w-full text-left rounded-2xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/8 dark:border-white/8 p-4 hover:bg-[#EFE9DC]/45 dark:hover:bg-[#1E2C44] transition-colors"
                >
                  <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums">
                    {pad?.name || 'Holding Area'} · {formatDateHeader(note.dateKey)} ·{' '}
                    {formatTimeOnly(note.createdAt)}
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
