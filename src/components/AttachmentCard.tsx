import { Clock, FileText, Film, Music, Paperclip, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '../lib/constants';
import { getDrivePreviewObjectUrl } from '../lib/drive';
import { getQueuedMediaItem } from '../lib/offlineQueue';
import type { NoteAttachment } from '../types/notey';

interface AttachmentCardProps {
  attachment: NoteAttachment;
  driveConnected: boolean;
  uploadProgress?: number;
  onOpen: (attachment: NoteAttachment) => void;
  onRetryQueue?: () => void;
  compact?: boolean;
}

export function AttachmentCard({
  attachment,
  driveConnected,
  uploadProgress,
  onOpen,
  onRetryQueue,
  compact = false,
}: AttachmentCardProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const isVisual = attachment.kind === 'image';

  useEffect(() => {
    if (!isVisual) return;
    let cancelled = false;
    let localUrl: string | null = null;

    async function loadPreview() {
      setFailed(false);
      if (attachment.localQueueId) {
        const queued = await getQueuedMediaItem(attachment.localQueueId);
        if (queued && !cancelled) {
          localUrl = URL.createObjectURL(queued.blob);
          setPreviewUrl(localUrl);
          return;
        }
      }
      if (attachment.driveFileId && driveConnected) {
        try {
          const url = await getDrivePreviewObjectUrl(attachment.driveFileId);
          if (!cancelled) setPreviewUrl(url);
        } catch {
          if (!cancelled) setFailed(true);
        }
      } else {
        setPreviewUrl(null);
      }
    }

    void loadPreview();
    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [isVisual, attachment.localQueueId, attachment.driveFileId, driveConnected]);

  const statusText =
    attachment.syncStatus === 'uploading'
      ? `Uploading${typeof uploadProgress === 'number' ? ` ${uploadProgress}%` : '…'}`
      : attachment.syncStatus === 'queued'
        ? 'Queued offline'
        : attachment.syncStatus === 'error'
          ? 'Upload failed'
          : null;

  if (isVisual) {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => onOpen(attachment)}
          className={`relative block overflow-hidden rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A] text-left w-full ${
            compact ? 'aspect-square' : 'max-h-[300px] min-h-[140px]'
          }`}
        >
          {previewUrl && !failed ? (
            <img
              src={previewUrl}
              alt={attachment.name}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className={`w-full h-full ${compact ? 'object-cover' : 'max-h-[300px] object-cover'}`}
            />
          ) : (
            <div className="w-full h-full min-h-[120px] flex flex-col items-center justify-center p-3 text-center gap-1.5">
              <Paperclip className="w-5 h-5 text-[#203151]/50 dark:text-[#F4F0E8]/50" />
              <span className="text-xs text-[#203151]/70 dark:text-[#F4F0E8]/70 line-clamp-2">
                {driveConnected || attachment.localQueueId
                  ? attachment.name
                  : 'Connect Drive to view'}
              </span>
            </div>
          )}

          {typeof uploadProgress === 'number' && uploadProgress < 100 && (
            <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/30">
              <div
                className="h-full bg-[#FFCB15] transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}
        </button>

        {statusText && (
          <div className="flex items-center justify-between gap-2 text-xs text-[#203151]/65 dark:text-[#F4F0E8]/65">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {statusText}
            </span>
            {onRetryQueue && attachment.syncStatus !== 'uploading' && (
              <button
                type="button"
                onClick={onRetryQueue}
                className="inline-flex items-center gap-1 font-medium text-[#203151] dark:text-[#FFCB15]"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const Icon =
    attachment.kind === 'video'
      ? Film
      : attachment.kind === 'audio'
        ? Music
        : attachment.kind === 'pdf'
          ? FileText
          : Paperclip;

  return (
    <button
      type="button"
      onClick={() => onOpen(attachment)}
      className="w-full min-h-[52px] rounded-xl bg-[#EFE9DC]/65 dark:bg-[#2A2A2A] px-3 py-2.5 flex items-center gap-3 text-left hover:bg-[#EFE9DC] dark:hover:bg-[#363636] transition-colors"
    >
      <span className="w-9 h-9 rounded-lg bg-[#203151]/10 dark:bg-white/10 flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4 text-[#203151] dark:text-[#FFCB15]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium truncate">{attachment.name}</div>
        <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums">
          {formatBytes(attachment.sizeBytes)}
          {statusText ? ` · ${statusText}` : ''}
        </div>
      </div>
    </button>
  );
}
