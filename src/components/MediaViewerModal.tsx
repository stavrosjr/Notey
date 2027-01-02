import { Download, FileText, FolderInput, PencilLine, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '../lib/constants';
import {
  downloadDriveFile,
  DriveNotConnectedError,
  DriveUnauthorizedError,
  getDrivePreviewObjectUrl,
} from '../lib/drive';
import { triggerFileDownloadFromBlob } from '../lib/mediaUtils';
import { getQueuedMediaItem } from '../lib/offlineQueue';
import type { NoteAttachment } from '../types/notey';

interface MediaViewerModalProps {
  open: boolean;
  attachment: NoteAttachment | null;
  driveConnected: boolean;
  onConnectDrive: () => void;
  onMoveNote?: () => void;
  onEditImage?: () => void;
  onRequestDelete?: () => void;
  onClose: () => void;
}

export function MediaViewerModal({
  open,
  attachment,
  driveConnected,
  onConnectDrive,
  onMoveNote,
  onEditImage,
  onRequestDelete,
  onClose,
}: MediaViewerModalProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !attachment) {
      setUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let revokedLocalUrl: string | null = null;

    async function load() {
      if (!attachment) return;
      setLoading(true);
      setError(null);
      try {
        if (attachment.localQueueId) {
          const queued = await getQueuedMediaItem(attachment.localQueueId);
          if (queued && !cancelled) {
            revokedLocalUrl = URL.createObjectURL(queued.blob);
            setUrl(revokedLocalUrl);
            setLoading(false);
            return;
          }
        }
        if (attachment.driveFileId) {
          const driveUrl = await getDrivePreviewObjectUrl(attachment.driveFileId, {
            allowNetwork: driveConnected,
            mimeType: attachment.mimeType,
          });
          if (!cancelled) setUrl(driveUrl);
        } else if (!cancelled) {
          setError(
            attachment.localQueueId
              ? 'This file is missing from local storage and was not uploaded to Google Drive. Re-attach it to upload.'
              : 'Preview unavailable until uploaded.'
          );
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveNotConnectedError || err instanceof DriveUnauthorizedError) {
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Could not load preview.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (revokedLocalUrl) URL.revokeObjectURL(revokedLocalUrl);
    };
  }, [open, attachment, driveConnected]);

  if (!open || !attachment) return null;

  const handleDownload = async () => {
    try {
      if (attachment.localQueueId) {
        const queued = await getQueuedMediaItem(attachment.localQueueId);
        if (queued) {
          triggerFileDownloadFromBlob(queued.blob, attachment.name);
          return;
        }
      }
      if (attachment.driveFileId) {
        await downloadDriveFile(attachment.driveFileId, attachment.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0A0A0A]/95 text-[#F4F0E8] pt-safe pb-safe animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 min-h-14 py-1.5 border-b border-white/10 shrink-0">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold truncate">{attachment.name}</div>
          <div className="text-xs text-[#F4F0E8]/60 tabular-nums truncate">
            {formatBytes(attachment.sizeBytes)}
            {attachment.width && attachment.height
              ? ` · ${attachment.width}×${attachment.height}`
              : ''}
          </div>
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {onEditImage && attachment.kind === 'image' && (
            <button
              type="button"
              onClick={onEditImage}
              aria-label="Draw or edit image"
              title="Draw / Edit"
              className="min-w-[40px] min-h-[40px] sm:min-h-[44px] sm:px-3 flex items-center justify-center gap-1.5 rounded-xl hover:bg-white/10 text-xs font-medium"
            >
              <PencilLine className="w-[18px] h-[18px]" />
              <span className="hidden sm:inline">Draw / Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownload()}
            aria-label="Download"
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl hover:bg-white/10"
          >
            <Download className="w-5 h-5" />
          </button>
          {onMoveNote && (
            <button
              type="button"
              onClick={onMoveNote}
              aria-label="Move note"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl hover:bg-white/10"
            >
              <FolderInput className="w-5 h-5" />
            </button>
          )}
          {onRequestDelete && (
            <button
              type="button"
              onClick={onRequestDelete}
              aria-label="Delete file"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl text-[#F7A49B] hover:bg-white/10"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-auto">
        {loading && <p className="text-sm text-[#F4F0E8]/70">Loading full resolution…</p>}

        {!loading && error && (
          <div className="text-center max-w-sm space-y-3">
            <p className="text-sm text-[#F4F0E8]/80">{error}</p>
            {!driveConnected && attachment.driveFileId && (
              <button
                type="button"
                onClick={onConnectDrive}
                className="min-h-[44px] px-5 rounded-xl bg-[#FFCB15] text-[#121212] text-sm font-semibold"
              >
                Connect Google Drive
              </button>
            )}
          </div>
        )}

        {!loading && !error && url && attachment.kind === 'image' && (
          <img
            src={url}
            alt={attachment.name}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full object-contain rounded-xl"
          />
        )}

        {!loading && !error && url && attachment.kind === 'video' && (
          <video src={url} controls className="max-h-full max-w-full rounded-xl" />
        )}

        {!loading && !error && url && attachment.kind === 'audio' && (
          <audio src={url} controls className="w-full max-w-md" />
        )}

        {!loading && !error && url && attachment.kind === 'pdf' && (
          <iframe
            src={url}
            title={attachment.name}
            className="w-full h-full max-w-4xl rounded-xl bg-white"
          />
        )}

        {!loading && !error && url && attachment.kind === 'file' && (
          <div className="text-center space-y-4">
            <FileText className="w-12 h-12 mx-auto text-[#FFCB15]" />
            <div className="text-base font-medium">{attachment.name}</div>
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="min-h-[44px] px-5 rounded-xl bg-[#FFCB15] text-[#121212] text-sm font-semibold"
            >
              Download file
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
