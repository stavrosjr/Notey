import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface NativeStagedFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  path: string;
}

interface NativePendingShare {
  id: string;
  title?: string;
  text?: string;
  createdAt?: number;
  skippedFiles?: number;
  files?: NativeStagedFile[];
}

interface ShareIntentPluginInterface {
  getPendingShares(): Promise<{ shares: NativePendingShare[] }>;
  acknowledgeShare(options: { id: string }): Promise<void>;
  addListener(
    eventName: 'shareReceived',
    listenerFunc: (event: { timestamp: number }) => void
  ): Promise<PluginListenerHandle>;
}

const ShareIntent = registerPlugin<ShareIntentPluginInterface>('ShareIntent');

export interface ResolvedIncomingShare {
  id: string;
  text: string;
  files: File[];
  skippedFiles: number;
  acknowledge: () => Promise<void>;
}

export function isNativeAndroidShareSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * Combines shared title/text/url while avoiding duplicated values
 * (many Android apps copy the shared URL into both text and url fields).
 */
export function combineSharedText(
  title?: string | null,
  text?: string | null,
  url?: string | null
): string {
  const parts: string[] = [];
  const pushUnique = (raw?: string | null) => {
    const val = (raw || '').trim();
    if (!val) return;
    const alreadyPresent = parts.some(
      (existing) => existing === val || existing.includes(val)
    );
    if (!alreadyPresent) {
      parts.push(val);
    }
  };
  // Push url/text first so redundant title identical to URL/text is skipped cleanly
  const cleanTitle = (title || '').trim();
  const cleanText = (text || '').trim();
  const cleanUrl = (url || '').trim();

  if (cleanTitle && cleanTitle !== cleanUrl && cleanTitle !== cleanText && !cleanText.includes(cleanTitle)) {
    parts.push(cleanTitle);
  }
  pushUnique(cleanText);
  pushUnique(cleanUrl);
  return parts.join('\n').trim();
}

export function chunkFilesForNotes(files: File[], maxPerNote: number): File[][] {
  if (files.length === 0) return [];
  const safeMax = Math.max(1, maxPerNote);
  const chunks: File[][] = [];
  for (let i = 0; i < files.length; i += safeMax) {
    chunks.push(files.slice(i, i + safeMax));
  }
  return chunks;
}

export async function readPendingNativeShares(): Promise<ResolvedIncomingShare[]> {
  if (!isNativeAndroidShareSupported()) return [];

  let shares: NativePendingShare[] = [];
  try {
    const res = await ShareIntent.getPendingShares();
    shares = Array.isArray(res?.shares) ? res.shares : [];
  } catch {
    return [];
  }

  const resolved: ResolvedIncomingShare[] = [];

  for (const item of shares) {
    if (!item?.id) continue;
    const files: File[] = [];
    let skippedFiles = typeof item.skippedFiles === 'number' ? item.skippedFiles : 0;

    for (const meta of item.files || []) {
      if (!meta?.path) {
        skippedFiles += 1;
        continue;
      }
      try {
        const fileUrl = Capacitor.convertFileSrc(meta.path);
        const response = await fetch(fileUrl);
        if (!response.ok) {
          skippedFiles += 1;
          continue;
        }
        const blob = await response.blob();
        if (blob.size <= 0) {
          skippedFiles += 1;
          continue;
        }
        files.push(
          new File([blob], meta.name || 'shared-file', {
            type: meta.mimeType || blob.type || 'application/octet-stream',
          })
        );
      } catch {
        skippedFiles += 1;
      }
    }

    const combinedText = combineSharedText(item.title, item.text, undefined);
    const id = item.id;
    resolved.push({
      id,
      text: combinedText,
      files,
      skippedFiles,
      acknowledge: async () => {
        try {
          await ShareIntent.acknowledgeShare({ id });
        } catch {
          // Ignore cleanup errors after successful save
        }
      },
    });
  }

  return resolved;
}

export async function subscribeNativeShareReceived(
  onShare: () => void
): Promise<() => void> {
  if (!isNativeAndroidShareSupported()) {
    return () => {};
  }
  try {
    const handle = await ShareIntent.addListener('shareReceived', () => {
      onShare();
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
