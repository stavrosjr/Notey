import {
  Cloud,
  Compass,
  Copy,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { type MutableRefObject, useEffect, useMemo, useState } from 'react';
import { MAX_DESIGN_TITLE_LEN } from '../lib/constants';
import type { DesignStarterPreset } from '../lib/designDrafts';
import { getDrivePreviewObjectUrl } from '../lib/drive';
import { getLocalDesignDraft } from '../lib/offlineQueue';
import type { DesignDraftMeta } from '../types/notey';

type DesignFilter = 'all' | 'draft' | 'published';

interface DesignsViewProps {
  drafts: DesignDraftMeta[];
  loading: boolean;
  driveConnected: boolean;
  driveReconnecting?: boolean;
  busyDraftId?: string | null;
  backHandlerRef: MutableRefObject<(() => boolean) | null>;
  onRefresh: () => void;
  onConnectDrive: () => void;
  onCreateDesign: (opts: {
    title: string;
    artboardWidth: 1920 | 1280;
    artboardHeight: 1280 | 1600;
    preset: DesignStarterPreset;
  }) => void;
  onResumeDesign: (meta: DesignDraftMeta) => void;
  onSendToNotebook: (meta: DesignDraftMeta) => void;
  onRenameDesign: (meta: DesignDraftMeta, nextTitle: string) => Promise<void>;
  onDuplicateDesign: (meta: DesignDraftMeta) => void;
  onDeleteDesign: (meta: DesignDraftMeta) => void;
}

function formatDesignTimestamp(ms: number): string {
  try {
    const diff = Date.now() - ms;
    if (diff < 60_000) return 'Just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

function DesignPreviewThumb({
  meta,
  driveConnected,
}: {
  meta: DesignDraftMeta;
  driveConnected: boolean;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let localObjectUrl: string | null = null;
    setFailed(false);

    const loadPreview = async () => {
      try {
        const local = await getLocalDesignDraft(meta.id);
        if (!active) return;
        if (local?.previewBlob) {
          localObjectUrl = URL.createObjectURL(local.previewBlob);
          setSrc(localObjectUrl);
          return;
        }
      } catch {
        // Ignore IndexedDB errors and fall back to Drive preview
      }

      if (meta.drivePreviewFileId) {
        try {
          const url = await getDrivePreviewObjectUrl(meta.drivePreviewFileId, {
            allowNetwork: driveConnected,
            mimeType: 'image/png',
          });
          if (active) setSrc(url);
          return;
        } catch {
          // Fall back to blueprint graphic
        }
      }

      if (active) setSrc(null);
    };

    void loadPreview();

    return () => {
      active = false;
      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
      }
    };
  }, [meta.id, meta.updatedAt, meta.drivePreviewFileId, driveConnected]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={meta.title}
        onError={() => setFailed(true)}
        className="w-full h-full object-contain bg-[#FAF7F0] dark:bg-[#161616]"
      />
    );
  }

  return (
    <div className="w-full h-full bg-[#FAF7F0] dark:bg-[#161616] relative flex flex-col items-center justify-center p-4 select-none overflow-hidden">
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full text-[#203151]/8 dark:text-white/8"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={`grid-${meta.id}`}
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#grid-${meta.id})`} />
      </svg>
      <div className="relative z-10 flex flex-col items-center gap-1.5 text-[#203151]/45 dark:text-[#F4F0E8]/45">
        <Compass className="w-6 h-6" />
        <span className="text-[11px] font-medium tabular-nums">
          {meta.artboardWidth} × {meta.artboardHeight}
        </span>
      </div>
    </div>
  );
}

export function DesignsView({
  drafts,
  loading,
  driveConnected,
  driveReconnecting = false,
  busyDraftId = null,
  backHandlerRef,
  onRefresh,
  onConnectDrive,
  onCreateDesign,
  onResumeDesign,
  onSendToNotebook,
  onRenameDesign,
  onDuplicateDesign,
  onDeleteDesign,
}: DesignsViewProps) {
  const [filter, setFilter] = useState<DesignFilter>('all');

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newOrientation, setNewOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [newPreset, setNewPreset] = useState<DesignStarterPreset>('build');

  const [renamingDraft, setRenamingDraft] = useState<DesignDraftMeta | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  useEffect(() => {
    backHandlerRef.current = () => {
      if (renamingDraft) {
        setRenamingDraft(null);
        return true;
      }
      if (newModalOpen) {
        setNewModalOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, newModalOpen, renamingDraft]);

  const counts = useMemo(() => {
    let draftCount = 0;
    let publishedCount = 0;
    for (const d of drafts) {
      if (d.status === 'published') publishedCount += 1;
      else draftCount += 1;
    }
    return { all: drafts.length, draft: draftCount, published: publishedCount };
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    if (filter === 'all') return drafts;
    return drafts.filter((d) => d.status === filter);
  }, [drafts, filter]);

  const handleOpenNewModal = () => {
    setNewTitle('');
    setNewOrientation('landscape');
    setNewPreset('build');
    setNewModalOpen(true);
  };

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    const artboardWidth = newOrientation === 'landscape' ? 1920 : 1280;
    const artboardHeight = newOrientation === 'landscape' ? 1280 : 1600;
    setNewModalOpen(false);
    onCreateDesign({
      title: newTitle.trim() || 'Untitled Design',
      artboardWidth,
      artboardHeight,
      preset: newPreset,
    });
  };

  const handleStartRename = (meta: DesignDraftMeta) => {
    setRenamingDraft(meta);
    setRenameValue(meta.title);
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingDraft) return;
    const trimmed = renameValue.trim().slice(0, MAX_DESIGN_TITLE_LEN);
    if (!trimmed) return;
    setRenamingBusy(true);
    try {
      await onRenameDesign(renamingDraft, trimmed);
      setRenamingDraft(null);
    } finally {
      setRenamingBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#F7F3EB] dark:bg-[#121212]">
      {/* Header */}
      <div className="shrink-0 bg-[#FFFDF9]/85 dark:bg-[#1E1E1E]/85 backdrop-blur-md border-b border-[#203151]/10 dark:border-white/10">
        <div className="max-w-5xl mx-auto h-[52px] px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0 flex-1">
            <h1 className="text-[15px] sm:text-base font-semibold truncate">Designs</h1>
            {!loading && drafts.length > 0 && (
              <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums shrink-0">
                {drafts.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Filter designs"
              className="hidden sm:flex items-center p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]"
            >
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'draft', label: `Drafts (${counts.draft})` },
                  { id: 'published', label: `Published (${counts.published})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  aria-pressed={filter === item.id}
                  className={`h-8 px-2.5 rounded-[10px] text-xs font-medium whitespace-nowrap transition-colors ${
                    filter === item.id
                      ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                      : 'text-[#203151]/65 dark:text-[#F4F0E8]/65 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh designs"
              title="Refresh designs"
              className="w-9 h-9 flex items-center justify-center rounded-xl text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleOpenNewModal}
              className="h-9 px-3 sm:px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>New Design</span>
            </button>
          </div>
        </div>

        {/* Compact mobile filter row */}
        {drafts.length > 0 && (
          <div className="sm:hidden max-w-5xl mx-auto px-3 pb-2.5 flex items-center gap-1">
            <div
              role="group"
              aria-label="Filter designs"
              className="flex-1 grid grid-cols-3 p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]"
            >
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'draft', label: `Drafts (${counts.draft})` },
                  { id: 'published', label: `Published (${counts.published})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  aria-pressed={filter === item.id}
                  className={`h-8 px-2 rounded-[10px] text-[11px] font-medium whitespace-nowrap transition-colors ${
                    filter === item.id
                      ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                      : 'text-[#203151]/65 dark:text-[#F4F0E8]/65'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="max-w-5xl mx-auto">
          {!driveConnected && !driveReconnecting && (
            <div className="mb-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
                <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                  Connect Google Drive to sync layered design drafts and previews across devices. Local drafts still save offline.
                </p>
              </div>
              <button
                type="button"
                onClick={onConnectDrive}
                className="h-9 px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap"
              >
                Connect Drive
              </button>
            </div>
          )}

          {loading && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-64 rounded-2xl bg-[#EFE9DC]/70 dark:bg-[#1E1E1E] animate-pulse"
                />
              ))}
            </div>
          )}

          {!loading && drafts.length === 0 && (
            <div className="min-h-[300px] flex flex-col items-center justify-center text-center px-6">
              <div className="w-12 h-12 rounded-2xl bg-[#EFE9DC] dark:bg-[#1E1E1E] flex items-center justify-center mb-3 text-[#203151]/70 dark:text-[#FFCB15]">
                <Compass className="w-6 h-6" />
              </div>
              <h2 className="text-base font-semibold">No build designs yet</h2>
              <p className="mt-1.5 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65 max-w-md">
                Sketch media walls, shelving layouts, or cable runs with grid snapping, dimension callouts, and editable layers—then send finished drawings to any notebook.
              </p>
              <button
                type="button"
                onClick={handleOpenNewModal}
                className="mt-5 h-10 px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
              >
                <Plus className="w-4 h-4" />
                <span>Create first design</span>
              </button>
            </div>
          )}

          {!loading && drafts.length > 0 && filteredDrafts.length === 0 && (
            <div className="min-h-[220px] flex flex-col items-center justify-center text-center px-6">
              <h2 className="text-sm font-semibold">
                No {filter === 'published' ? 'published designs' : 'drafts'} yet
              </h2>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="mt-3 h-9 px-3.5 rounded-xl bg-[#EFE9DC] dark:bg-[#1E1E1E] text-xs font-semibold"
              >
                Show all ({counts.all})
              </button>
            </div>
          )}

          {!loading && filteredDrafts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDrafts.map((meta) => {
                const isBusy = busyDraftId === meta.id;
                const isPublished = meta.status === 'published';
                return (
                  <article
                    key={meta.id}
                    className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onResumeDesign(meta)}
                      className="block w-full aspect-[16/10] border-b border-[#203151]/10 dark:border-white/10 overflow-hidden text-left hover:opacity-95 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[#203151] dark:focus-visible:ring-[#FFCB15]"
                      aria-label={`Open ${meta.title}`}
                    >
                      <DesignPreviewThumb meta={meta} driveConnected={driveConnected} />
                    </button>

                    <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-semibold truncate">{meta.title}</h3>
                        <p className="mt-0.5 text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65 tabular-nums truncate">
                          <span
                            className={
                              isPublished
                                ? 'font-semibold text-[#203151] dark:text-[#FFCB15]'
                                : 'font-medium'
                            }
                          >
                            {isPublished
                              ? meta.publishedNotepadName
                                ? `Published · ${meta.publishedNotepadName}`
                                : 'Published to Notebook'
                              : 'Draft'}
                          </span>
                          {' · '}
                          {meta.artboardWidth} × {meta.artboardHeight}
                          {' · '}
                          {meta.layerCount} layer{meta.layerCount === 1 ? '' : 's'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#203151]/50 dark:text-[#F4F0E8]/50 tabular-nums">
                          Edited {formatDesignTimestamp(meta.updatedAt)}
                        </p>
                      </div>

                      {meta.buildNotes && (
                        <p className="text-xs text-[#203151]/75 dark:text-[#F4F0E8]/75 line-clamp-2 leading-relaxed">
                          {meta.buildNotes}
                        </p>
                      )}

                      <div className="mt-auto pt-2 border-t border-[#203151]/8 dark:border-white/8 flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onResumeDesign(meta)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          {isBusy ? 'Opening…' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSendToNotebook(meta)}
                          title="Send to Notebook"
                          aria-label={`Send ${meta.title} to notebook`}
                          className="min-h-[38px] px-2.5 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] text-[#203151] dark:text-[#F4F0E8] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#E4DCCB] dark:hover:bg-white/15 transition-colors disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5 shrink-0" />
                          <span>Send</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStartRename(meta)}
                          title="Rename draft"
                          aria-label={`Rename ${meta.title}`}
                          className="w-[38px] h-[38px] rounded-xl flex items-center justify-center text-[#203151]/70 dark:text-[#F4F0E8]/70 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors disabled:opacity-50"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDuplicateDesign(meta)}
                          title="Duplicate draft"
                          aria-label={`Duplicate ${meta.title}`}
                          className="w-[38px] h-[38px] rounded-xl flex items-center justify-center text-[#203151]/70 dark:text-[#F4F0E8]/70 hover:bg-[#EFE9DC] dark:hover:bg-white/10 transition-colors disabled:opacity-50"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDeleteDesign(meta)}
                          title="Delete design"
                          aria-label={`Delete ${meta.title}`}
                          className="w-[38px] h-[38px] rounded-xl flex items-center justify-center text-[#9E473E] dark:text-[#E58D84] hover:bg-[#9E473E]/10 dark:hover:bg-[#E58D84]/15 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* New Design Setup Modal */}
      {newModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => setNewModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitNew}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 pb-safe shadow-xl space-y-4 animate-sheet-up"
          >
            <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">New Build Design</h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                aria-label="Close"
                className="w-10 h-10 -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label
                htmlFor="new-design-title"
                className="block text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70 mb-1.5"
              >
                Title
              </label>
              <input
                id="new-design-title"
                type="text"
                autoFocus
                maxLength={MAX_DESIGN_TITLE_LEN}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Living room media wall"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/15 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70 mb-1.5">
                Artboard Size
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewOrientation('landscape')}
                  aria-pressed={newOrientation === 'landscape'}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    newOrientation === 'landscape'
                      ? 'bg-[#203151] text-[#FFFDF9] border-[#203151] dark:bg-[#FFCB15] dark:text-[#121212] dark:border-[#FFCB15]'
                      : 'bg-[#F7F3EB] dark:bg-[#121212] border-[#203151]/12 dark:border-white/12'
                  }`}
                >
                  <div className="text-xs font-semibold">Landscape</div>
                  <div className="text-[11px] opacity-75 tabular-nums mt-0.5">1920 × 1280</div>
                </button>
                <button
                  type="button"
                  onClick={() => setNewOrientation('portrait')}
                  aria-pressed={newOrientation === 'portrait'}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    newOrientation === 'portrait'
                      ? 'bg-[#203151] text-[#FFFDF9] border-[#203151] dark:bg-[#FFCB15] dark:text-[#121212] dark:border-[#FFCB15]'
                      : 'bg-[#F7F3EB] dark:bg-[#121212] border-[#203151]/12 dark:border-white/12'
                  }`}
                >
                  <div className="text-xs font-semibold">Portrait</div>
                  <div className="text-[11px] opacity-75 tabular-nums mt-0.5">1280 × 1600</div>
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70 mb-1.5">
                Starter Layers &amp; Grid
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewPreset('build')}
                  aria-pressed={newPreset === 'build'}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    newPreset === 'build'
                      ? 'bg-[#203151] text-[#FFFDF9] border-[#203151] dark:bg-[#FFCB15] dark:text-[#121212] dark:border-[#FFCB15]'
                      : 'bg-[#F7F3EB] dark:bg-[#121212] border-[#203151]/12 dark:border-white/12'
                  }`}
                >
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>Technical Build</span>
                  </div>
                  <div className="text-[11px] opacity-75 mt-0.5">4 layers + snap grid</div>
                </button>
                <button
                  type="button"
                  onClick={() => setNewPreset('blank')}
                  aria-pressed={newPreset === 'blank'}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    newPreset === 'blank'
                      ? 'bg-[#203151] text-[#FFFDF9] border-[#203151] dark:bg-[#FFCB15] dark:text-[#121212] dark:border-[#FFCB15]'
                      : 'bg-[#F7F3EB] dark:bg-[#121212] border-[#203151]/12 dark:border-white/12'
                  }`}
                >
                  <div className="text-xs font-semibold">Blank Canvas</div>
                  <div className="text-[11px] opacity-75 mt-0.5">1 plain layer</div>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="h-10 px-4 rounded-xl text-xs font-semibold text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold hover:opacity-90"
              >
                Create &amp; Open
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Draft Modal */}
      {renamingDraft && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => !renamingBusy && setRenamingDraft(null)}
        >
          <form
            onSubmit={(e) => void handleSubmitRename(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 pb-safe shadow-xl space-y-4 animate-sheet-up"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Rename Design</h2>
              <button
                type="button"
                disabled={renamingBusy}
                onClick={() => setRenamingDraft(null)}
                aria-label="Close"
                className="w-9 h-9 -mr-1 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              maxLength={MAX_DESIGN_TITLE_LEN}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/15 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={renamingBusy}
                onClick={() => setRenamingDraft(null)}
                className="h-10 px-4 rounded-xl text-xs font-semibold text-[#203151]/75 dark:text-[#F4F0E8]/75 hover:bg-[#EFE9DC] dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renamingBusy || !renameValue.trim()}
                className="h-10 px-5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold disabled:opacity-50"
              >
                {renamingBusy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
