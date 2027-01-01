import { formatBytes, formatDateHeader, formatTimeOnly, toLocalDateKey } from './constants';
import type { Notepad, NoteItem, VaultSettings } from '../types/notey';

export interface ExportedAttachmentInfo {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: NoteItem['attachments'][number]['kind'];
  syncStatus: NoteItem['attachments'][number]['syncStatus'];
  driveFileId?: string;
  driveViewUrl?: string;
  width?: number;
  height?: number;
}

export interface ExportedNoteRecord {
  id: string;
  notepadId: string;
  sectionId?: string;
  text: string;
  links: string[];
  deadLinks: string[];
  isPinned: boolean;
  isImportant: boolean;
  dateKey: string;
  source: NoteItem['source'];
  createdAt: string;
  updatedAt: string;
  revisions: { text: string; savedAt: string; kind: 'edit' | 'restore' }[];
  attachments: ExportedAttachmentInfo[];
}

export interface ExportedNotepadRecord {
  id: string;
  name: string;
  color: string;
  privacyMode: Notepad['privacyMode'];
  type: 'holding' | 'draft' | 'standard';
  isPinned: boolean;
  isSystemHolding: boolean;
  sections?: { id: string; name: string; color?: string; sortOrder: number }[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  notes: ExportedNoteRecord[];
}

export interface NoteyBackupPayload {
  app: 'Notey';
  version: string;
  exportedAt: string;
  account: {
    uid: string;
    email: string;
  };
  vault: {
    autoLockMinutes: VaultSettings['autoLockMinutes'];
    lockOnHide: boolean;
    themePreference: VaultSettings['themePreference'];
    hasPinConfigured: boolean;
    driveFolderId: string | null;
    driveFolderUrl: string | null;
  };
  summary: {
    unlockedNotepadCount: number;
    excludedLockedOrHiddenCount: number;
    noteCount: number;
    driveFileCount: number;
  };
  notepads: ExportedNotepadRecord[];
}

function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

export function buildNoteyBackupPayload(params: {
  appVersion: string;
  userUid: string;
  userEmail: string;
  settings: VaultSettings;
  unlockedNotepads: Notepad[];
  excludedCount: number;
  notesByPadId: Record<string, NoteItem[]>;
}): NoteyBackupPayload {
  let noteCount = 0;
  let driveFileCount = 0;

  const notepads: ExportedNotepadRecord[] = params.unlockedNotepads.map((pad) => {
    const padNotes = [...(params.notesByPadId[pad.id] || [])].sort((a, b) => {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return a.createdAt - b.createdAt;
    });

    const exportedNotes: ExportedNoteRecord[] = padNotes.map((note) => {
      noteCount += 1;
      const attachments: ExportedAttachmentInfo[] = note.attachments.map((att) => {
        if (att.driveFileId) driveFileCount += 1;
        return {
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          kind: att.kind,
          syncStatus: att.syncStatus,
          ...(att.driveFileId
            ? {
                driveFileId: att.driveFileId,
                driveViewUrl: `https://drive.google.com/file/d/${att.driveFileId}/view`,
              }
            : {}),
          ...(typeof att.width === 'number' ? { width: att.width } : {}),
          ...(typeof att.height === 'number' ? { height: att.height } : {}),
        };
      });

      return {
        id: note.id,
        notepadId: note.notepadId,
        ...(note.sectionId ? { sectionId: note.sectionId } : {}),
        text: note.text,
        links: note.links,
        deadLinks: note.deadLinks || [],
        isPinned: Boolean(note.isPinned),
        isImportant: Boolean(note.isImportant),
        dateKey: note.dateKey,
        source: note.source,
        createdAt: toIso(note.createdAt),
        updatedAt: toIso(note.updatedAt),
        revisions: (note.revisions || []).map((rev) => ({
          text: rev.text,
          savedAt: toIso(rev.savedAt),
          kind: rev.kind === 'restore' ? 'restore' : 'edit',
        })),
        attachments,
      };
    });

    return {
      id: pad.id,
      name: pad.name,
      color: pad.color,
      privacyMode: pad.privacyMode,
      type: pad.isSystemHolding ? 'holding' : pad.keepRevisionHistory ? 'draft' : 'standard',
      isPinned: Boolean(pad.isPinned),
      isSystemHolding: pad.isSystemHolding,
      ...(pad.sections && pad.sections.length > 0 ? { sections: pad.sections } : {}),
      sortOrder: pad.sortOrder,
      createdAt: toIso(pad.createdAt),
      updatedAt: toIso(pad.updatedAt),
      notes: exportedNotes,
    };
  });

  const driveFolderId = params.settings.driveFolderId || null;

  return {
    app: 'Notey',
    version: params.appVersion,
    exportedAt: new Date().toISOString(),
    account: {
      uid: params.userUid,
      email: params.userEmail,
    },
    vault: {
      autoLockMinutes: params.settings.autoLockMinutes,
      lockOnHide: params.settings.lockOnHide,
      themePreference: params.settings.themePreference,
      hasPinConfigured: Boolean(params.settings.pinHash && params.settings.pinSalt),
      driveFolderId,
      driveFolderUrl: driveFolderId
        ? `https://drive.google.com/drive/folders/${driveFolderId}`
        : null,
    },
    summary: {
      unlockedNotepadCount: notepads.length,
      excludedLockedOrHiddenCount: params.excludedCount,
      noteCount,
      driveFileCount,
    },
    notepads,
  };
}

export function formatBackupAsMarkdown(payload: NoteyBackupPayload): string {
  const lines: string[] = [
    `# Notey Backup`,
    '',
    `- **Exported:** ${payload.exportedAt}`,
    `- **Version:** ${payload.version}`,
    `- **Account:** ${payload.account.email || payload.account.uid}`,
    `- **Unlocked Notepads:** ${payload.summary.unlockedNotepadCount}`,
    `- **Notes:** ${payload.summary.noteCount}`,
    `- **Drive Attachments:** ${payload.summary.driveFileCount}`,
    ...(payload.summary.excludedLockedOrHiddenCount > 0
      ? [`- **Sealed Notepads Excluded:** ${payload.summary.excludedLockedOrHiddenCount}`]
      : []),
    ...(payload.vault.driveFolderId
      ? [
          `- **Google Drive Vault Folder:** \`${payload.vault.driveFolderId}\` (${payload.vault.driveFolderUrl})`,
        ]
      : []),
    '',
    '---',
    '',
  ];

  for (const pad of payload.notepads) {
    const typeLabel =
      pad.type === 'holding' ? 'Holding Area' : pad.type === 'draft' ? 'Draft pad' : 'Standard pad';
    lines.push(`## ${pad.name}`);
    lines.push(
      `_Type: ${typeLabel} · Privacy: ${pad.privacyMode}${pad.isPinned ? ' · Pinned' : ''} · Notes: ${pad.notes.length}_`
    );
    lines.push('');

    if (pad.notes.length === 0) {
      lines.push('_No notes in this notepad._');
      lines.push('');
      continue;
    }

    const sectionNames = new Map((pad.sections || []).map((s) => [s.id, s.name]));

    for (const note of pad.notes) {
      const createdMs = Date.parse(note.createdAt);
      const stamp = Number.isFinite(createdMs)
        ? `${formatDateHeader(note.dateKey)} ${formatTimeOnly(createdMs)}`
        : note.dateKey;
      const flags: string[] = [];
      const secName = note.sectionId ? sectionNames.get(note.sectionId) : undefined;
      if (secName) flags.push(`Section: ${secName}`);
      if (note.isPinned) flags.push('Pinned');
      if (note.isImportant) flags.push('Important');
      if (note.source !== 'composer') flags.push('Shared');
      const flagSuffix = flags.length > 0 ? ` — ${flags.join(' · ')}` : '';

      lines.push(`### ${stamp}${flagSuffix}`);
      lines.push('');
      if (note.text.trim()) {
        lines.push(note.text);
        lines.push('');
      }
      if (note.deadLinks.length > 0) {
        lines.push(`- **Dead links:** ${note.deadLinks.join(', ')}`);
      }
      if (note.attachments.length > 0) {
        lines.push('- **Attachments:**');
        for (const att of note.attachments) {
          const size = formatBytes(att.sizeBytes);
          const drivePart = att.driveFileId
            ? ` · Drive ID: \`${att.driveFileId}\` ([Open](${att.driveViewUrl}))`
            : ` · Status: ${att.syncStatus}`;
          lines.push(`  - ${att.name} (${att.mimeType}, ${size}${drivePart})`);
        }
      }
      if (note.revisions.length > 0) {
        lines.push(`- **Revisions (${note.revisions.length}):**`);
        for (const rev of note.revisions) {
          lines.push(`  - [${rev.savedAt}] (${rev.kind}) ${rev.text.replace(/\s+/g, ' ').slice(0, 140)}`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function triggerBackupFileDownload(
  format: 'json' | 'markdown',
  payload: NoteyBackupPayload
): string {
  const datePart = toLocalDateKey(Date.now());
  const filename =
    format === 'json' ? `notey-backup-${datePart}.json` : `notey-backup-${datePart}.md`;
  const content =
    format === 'json' ? JSON.stringify(payload, null, 2) : formatBackupAsMarkdown(payload);
  const mimeType =
    format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
