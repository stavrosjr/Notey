export type PrivacyMode = 'standard' | 'locked' | 'hidden';
export type NotepadsViewMode = 'list' | 'tile';
export type ThemePreference = 'light' | 'dark' | 'system';
export type AutoLockMinutes = 1 | 5 | 15;
export type AttachmentKind = 'image' | 'video' | 'pdf' | 'audio' | 'file';
export type AttachmentSyncStatus = 'synced' | 'queued' | 'uploading' | 'error';
export type NoteSource = 'composer' | 'share_intent' | 'pwa_share';
export type ActiveTab = 'holding' | 'notepads' | 'gallery' | 'search';

export interface VaultSettings {
  ownerUid: string;
  pinHash?: string;
  pinSalt?: string;
  pinIterations?: number;
  autoLockMinutes: AutoLockMinutes;
  lockOnHide: boolean;
  driveFolderId?: string;
  themePreference: ThemePreference;
  createdAt: number;
  updatedAt: number;
}

export interface Notepad {
  id: string;
  ownerUid: string;
  name: string;
  color: string;
  privacyMode: PrivacyMode;
  keepRevisionHistory?: boolean;
  isPinned?: boolean;
  isSystemHolding: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface NoteAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  driveFileId?: string;
  localQueueId?: string;
  width?: number;
  height?: number;
  syncStatus: AttachmentSyncStatus;
}

export interface NoteRevision {
  text: string;
  savedAt: number;
  kind?: 'edit' | 'restore';
}

export interface NoteItem {
  id: string;
  ownerUid: string;
  notepadId: string;
  text: string;
  links: string[];
  deadLinks?: string[];
  revisions?: NoteRevision[];
  attachments: NoteAttachment[];
  isPinned?: boolean;
  isImportant?: boolean;
  dateKey: string; // YYYY-MM-DD local date used for single-header date grouping
  source: NoteSource;
  createdAt: number;
  updatedAt: number;
}

export interface QueuedMediaRecord {
  id: string; // localQueueId
  ownerUid: string;
  noteId: string;
  attachmentId: string;
  notepadId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  width?: number;
  height?: number;
  blob: Blob;
  status: 'queued' | 'uploading' | 'error';
  errorMessage?: string;
  attempts: number;
  createdAt: number;
}

export interface IncomingSharePayload {
  title?: string;
  text?: string;
  url?: string;
  files?: File[];
  source: NoteSource;
}
