import { extractAllLinks } from './links';

export const HOLDING_AREA_ID = 'holding-area';
export const VAULT_SETTINGS_DOC_ID = 'main';
export const DRIVE_VAULT_FOLDER_NAME = 'Notey Vault';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export const MAX_NOTE_TEXT_LEN = 128000;
export const MAX_NOTEPAD_NAME_LEN = 80;
export const MAX_SECTIONS_PER_NOTEPAD = 15;
export const MAX_SECTION_NAME_LEN = 40;
export const MAX_DESIGN_TITLE_LEN = 120;
export const MAX_DESIGN_NOTES_LEN = 2000;
export const MAX_DESIGN_LAYERS_META = 15;
export const MAX_ATTACHMENTS_PER_NOTE = 10;
export const MAX_LINKS_PER_NOTE = 20;
export const MAX_REVISIONS_PER_NOTE = 15;
export const PAGE_SIZE = 40;
export const PADS_VIEW_MODE_STORAGE_KEY = 'notey:padsViewMode';
export const BIOMETRIC_ENABLED_STORAGE_KEY = 'notey:biometricEnabled';
export const DEFAULT_LINK_VIEW_MODE_STORAGE_KEY = 'notey:defaultLinkViewMode';
export const AUTO_SPLIT_LINKS_STORAGE_KEY = 'notey:autoSplitLinks';
export const OPEN_HOLDING_ON_SHARE_STORAGE_KEY = 'notey:openHoldingOnShare';
export const DRIVE_AUTO_CONNECT_STORAGE_PREFIX = 'notey:driveAutoConnect:';
export const THEME_PREFERENCE_STORAGE_KEY = 'notey:themePreference';
export const SESSION_HINT_STORAGE_KEY = 'notey:hasSession';

export const PIN_DEFAULT_ITERATIONS = 150000;

export const NOTEPAD_COLORS = [
  '#203151', // Navy
  '#2E5A88', // Slate Blue
  '#1D6F8A', // Ocean Teal
  '#0F766E', // Deep Cyan
  '#3A7D6B', // Sage
  '#2F6F4E', // Forest
  '#6B8E23', // Olive
  '#D9A700', // Deep Gold
  '#B87D2B', // Ochre
  '#C86A28', // Terracotta
  '#9E473E', // Clay
  '#8E2D45', // Burgundy
  '#B54B6B', // Rose
  '#5A4D7C', // Plum
  '#6E44A0', // Violet
  '#3F51B5', // Indigo
  '#4A5568', // Stone
  '#2F3E46', // Charcoal Teal
  '#5C4033', // Espresso
  '#7A6A58', // Driftwood
] as const;

export function formatDateHeader(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = dt.getDate();
  const month = dt.toLocaleDateString('en-GB', { month: 'short' });
  const year = dt.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatTimeOnly(timestampMs: number): string {
  const dt = new Date(timestampMs);
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toLocalDateKey(timestampMs: number): string {
  const dt = new Date(timestampMs);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function extractLinks(text: string): string[] {
  const matches = extractAllLinks(text);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const cleaned of matches) {
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      unique.push(cleaned.slice(0, 2048));
      if (unique.length >= MAX_LINKS_PER_NOTE) break;
    }
  }
  return unique;
}

export function inferAttachmentKind(mimeType: string, fileName = ''): 'image' | 'video' | 'pdf' | 'audio' | 'file' {
  const m = mimeType.toLowerCase();
  const n = fileName.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  return 'file';
}

export function generateSafeId(prefix = 'nt'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
