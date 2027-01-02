import type { NoteItem } from '../types/notey';

export interface TextLinkSegment {
  type: 'text' | 'link';
  value: string;
  href?: string;
}

const FILE_EXT_BLOCKLIST = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'heic', 'avif', 'tiff',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'rtf', 'odt',
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2',
  'mp3', 'mp4', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'mov', 'avi', 'mkv', 'webm',
  'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'sql', 'md',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'css', 'scss', 'html', 'htm', 'py', 'java', 'kt', 'swift', 'go', 'rs',
  'apk', 'dmg', 'exe', 'msi', 'deb', 'iso', 'img', 'bin', 'log',
]);

// Common TLDs accepted for bare domains without scheme/www/path to avoid false positives.
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int',
  'io', 'co', 'ai', 'app', 'dev', 'me', 'tv', 'cc', 'fm', 'gg', 'ly', 'sh', 'so', 'to', 'ws', 'im', 'la', 'vc', 'ac', 'is', 'bz', 'nu', 'pw',
  'uk', 'us', 'ca', 'au', 'nz', 'de', 'fr', 'es', 'it', 'nl', 'se', 'no', 'dk', 'fi', 'pl', 'pt', 'ie', 'ch', 'at', 'be', 'gr', 'cz', 'ro', 'hu', 'tr', 'ru', 'ua', 'il', 'ae', 'za', 'jp', 'cn', 'kr', 'in', 'sg', 'hk', 'tw', 'br', 'mx', 'ar', 'cl', 'eu', 'asia',
  'info', 'biz', 'name', 'mobi', 'pro', 'vip', 'xyz', 'site', 'online', 'store', 'shop', 'tech', 'cloud', 'blog', 'news', 'media', 'studio', 'design', 'world', 'live', 'life', 'fun', 'club', 'art', 'page', 'link', 'wiki', 'space', 'agency', 'digital', 'games', 'group', 'health', 'host', 'market', 'network', 'photos', 'press', 'social', 'support', 'team', 'tools', 'video', 'watch', 'work', 'zone', 'run', 'gg', 'ly', 'bio', 'lol', 'wtf', 'fyi', 'tips', 'guide', 'today', 'plus', 'one', 'top', 'icu', 'club', 'buzz', 'best', 'click', 'deals', 'events', 'family', 'finance', 'forum', 'gallery', 'global', 'homes', 'house', 'legal', 'local', 'money', 'music', 'ninja', 'party', 'pizza', 'place', 'poker', 'quest', 'radio', 'rocks', 'salon', 'school', 'shoes', 'show', 'sport', 'style', 'today', 'tours', 'trade', 'train', 'travel', 'trust', 'uno', 'website', 'wine', 'works', 'world', 'wtf', 'yoga', 'zone', 'substack',
]);

// Combined pattern matching explicit http(s) URLs, www. domains, and bare domains.
const URL_TOKEN_PATTERN =
  /(?:https?:\/\/[^\s<>"'`{}|\\^[\]]+)|(?:www\.[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::\d{1,5})?(?:\/[^\s<>"'`{}|\\^[\]]*)?)|(?:(?<![a-zA-Z0-9@._/-])(?:[a-zA-Z0-9-]+\.)+([a-zA-Z]{2,24})(?::\d{1,5})?(?:[/?#][^\s<>"'`{}|\\^[\]]*)?)/
    .source;

function trimTrailingPunctuation(raw: string): string {
  let cleaned = raw;
  while (cleaned.length > 0) {
    const last = cleaned[cleaned.length - 1];
    if (last === ')') {
      const openCount = (cleaned.match(/\(/g) || []).length;
      const closeCount = (cleaned.match(/\)/g) || []).length;
      if (closeCount > openCount) {
        cleaned = cleaned.slice(0, -1);
        continue;
      }
      break;
    }
    if (/[.,;:!?'"\]}>]/.test(last)) {
      cleaned = cleaned.slice(0, -1);
      continue;
    }
    break;
  }
  return cleaned;
}

function isValidCandidate(raw: string, bareTld?: string): boolean {
  if (!raw || raw.length > 2048) return false;
  if (/^https?:\/\//i.test(raw)) {
    return toSafeHref(raw) !== null;
  }
  if (/^www\./i.test(raw)) {
    return toSafeHref(raw) !== null;
  }
  // Bare domain checks
  if (!bareTld) return false;
  const tld = bareTld.toLowerCase();
  const hasPathOrQuery = /[/?#]/.test(raw);
  if (!hasPathOrQuery) {
    if (FILE_EXT_BLOCKLIST.has(tld)) return false;
    if (!COMMON_TLDS.has(tld)) return false;
    // Reject purely numeric labels like 1.2 or IP-like junk without scheme
    const labels = raw.split('.');
    if (labels.every((l) => /^\d+$/.test(l))) return false;
  } else {
    // Even with a path, ensure it looks like a valid host
    if (FILE_EXT_BLOCKLIST.has(tld) && !raw.includes('/')) return false;
  }
  return toSafeHref(raw) !== null;
}

/**
 * Converts a detected link (including www. or bare domains) into a safe http(s) href.
 * Returns null if invalid or non-http(s).
 */
export function toSafeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Block dangerous schemes explicitly
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Prevents anchor navigation when the user just dragged to highlight/copy text inside the link.
 */
export function guardLinkClickIfSelecting(e: {
  currentTarget: Node;
  preventDefault: () => void;
}): void {
  if (typeof window === 'undefined' || !window.getSelection) return;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.toString().length === 0) return;
  if (sel.containsNode(e.currentTarget, true)) {
    e.preventDefault();
  }
}

/**
 * Canonical deduplication key for comparing links regardless of scheme, www prefix,
 * case in hostname, trailing slash, or empty hash fragment.
 */
export function canonicalizeUrlKey(raw: string): string {
  const href = toSafeHref(raw);
  if (!href) return raw.trim().toLowerCase();
  try {
    const parsed = new URL(href);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port && parsed.port !== '80' && parsed.port !== '443' ? `:${parsed.port}` : '';
    const pathname = parsed.pathname.replace(/\/+$/, '');
    const search = parsed.search || '';
    const hash = parsed.hash && parsed.hash !== '#' ? parsed.hash : '';
    return `${host}${port}${pathname}${search}${hash}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export interface LinkMatch {
  start: number;
  end: number;
  value: string;
  href: string;
}

/**
 * Finds all clickable URLs/domains in text along with their character offsets.
 */
export function findLinkMatches(text: string): LinkMatch[] {
  if (!text) return [];
  const matches: LinkMatch[] = [];
  const regex = new RegExp(URL_TOKEN_PATTERN, 'gi');

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const rawMatch = match[0];
    const start = match.index;
    if (rawMatch.length === 0) {
      regex.lastIndex = start + 1;
      continue;
    }
    const bareTld = match[1];
    const cleaned = trimTrailingPunctuation(rawMatch);

    if (!cleaned || !isValidCandidate(cleaned, bareTld)) {
      continue;
    }
    const href = toSafeHref(cleaned);
    if (!href) continue;

    const end = start + cleaned.length;
    matches.push({ start, end, value: cleaned, href });
    // Reset regex position so trailing punctuation trimmed from cleaned is preserved as text
    regex.lastIndex = end;
  }

  return matches;
}

/**
 * Splits note text into plain-text and clickable link segments.
 */
export function tokenizeTextWithLinks(text: string): TextLinkSegment[] {
  if (!text) return [];
  const matches = findLinkMatches(text);
  const segments: TextLinkSegment[] = [];
  let lastIndex = 0;

  for (const m of matches) {
    if (m.start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, m.start) });
    }
    segments.push({ type: 'link', value: m.value, href: m.href });
    lastIndex = m.end;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
}

/**
 * Extracts all clickable URLs from text with NO cap (used for splitting mass pastes).
 */
export function extractAllLinks(text: string): string[] {
  if (!text) return [];
  const segments = tokenizeTextWithLinks(text);
  return segments
    .filter((s): s is TextLinkSegment & { href: string } => s.type === 'link' && Boolean(s.href))
    .map((s) => s.value.slice(0, 2048));
}

/**
 * Returns remaining non-link text after stripping all detected URLs and collapsing blank lines.
 */
export function stripLinksFromText(text: string): string {
  const segments = tokenizeTextWithLinks(text);
  return segments
    .filter((s) => s.type === 'text')
    .map((s) => s.value)
    .join(' ')
    .replace(/[\s,;•·|]+/g, ' ')
    .trim();
}

/**
 * Returns true if the note is purely a single standalone link (no attachments, no extra prose).
 */
export function isStandaloneLinkNote(note: NoteItem): {
  isLinkOnly: boolean;
  url?: string;
  href?: string;
} {
  if (note.attachments.length > 0) return { isLinkOnly: false };
  const trimmed = note.text.trim();
  if (!trimmed) {
    if (note.links.length === 1) {
      const href = toSafeHref(note.links[0]);
      if (href) return { isLinkOnly: true, url: note.links[0], href };
    }
    return { isLinkOnly: false };
  }
  const segments = tokenizeTextWithLinks(trimmed);
  const linkSegs = segments.filter((s) => s.type === 'link' && s.href);
  const nonWsText = segments
    .filter((s) => s.type === 'text')
    .map((s) => s.value)
    .join('')
    .trim();
  if (linkSegs.length === 1 && nonWsText === '') {
    return {
      isLinkOnly: true,
      url: linkSegs[0].value,
      href: linkSegs[0].href,
    };
  }
  return { isLinkOnly: false };
}

/**
 * Determines if a note's link(s) are flagged as dead.
 */
export function isLinkFlaggedDead(note: NoteItem, url: string): boolean {
  const dead = note.deadLinks;
  if (!dead || dead.length === 0) return false;
  const targetKey = canonicalizeUrlKey(url);
  return dead.some((d) => d === url || canonicalizeUrlKey(d) === targetKey);
}

/**
 * Computes duplicate standalone-link note IDs and dead link note IDs chronologically.
 * Always keeps the earliest occurrence of each canonical URL clean as the original.
 */
export function analyzeNotepadLinks(notes: NoteItem[]): {
  duplicateNoteIds: Set<string>;
  deadNoteIds: Set<string>;
  seenCanonicalKeys: Set<string>;
} {
  const sorted = [...notes].sort((a, b) => a.createdAt - b.createdAt);
  const seenCanonicalKeys = new Set<string>();
  const duplicateNoteIds = new Set<string>();
  const deadNoteIds = new Set<string>();

  for (const note of sorted) {
    const info = isStandaloneLinkNote(note);
    if (info.isLinkOnly && info.url) {
      const key = canonicalizeUrlKey(info.url);
      if (seenCanonicalKeys.has(key)) {
        duplicateNoteIds.add(note.id);
      } else {
        seenCanonicalKeys.add(key);
      }
      if (isLinkFlaggedDead(note, info.url)) {
        deadNoteIds.add(note.id);
      }
    } else if (note.deadLinks && note.deadLinks.length > 0) {
      // Multi-link or mixed note with any flagged dead links
      deadNoteIds.add(note.id);
    }
  }

  return { duplicateNoteIds, deadNoteIds, seenCanonicalKeys };
}
