export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'heading'
  | 'bullet'
  | 'ordered'
  | 'checklist'
  | 'quote'
  | 'link'
  | 'inlineCode'
  | 'codeBlock';

export interface CodeLanguageOption {
  id: string;
  label: string;
}

export const CODE_LANGUAGE_OPTIONS: CodeLanguageOption[] = [
  { id: '', label: 'Auto-detect' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'json', label: 'JSON' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'bash', label: 'Bash' },
  { id: 'sql', label: 'SQL' },
  { id: 'java', label: 'Java' },
  { id: 'kotlin', label: 'Kotlin' },
  { id: 'swift', label: 'Swift' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'yaml', label: 'YAML' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'diff', label: 'Diff' },
];

const LANGUAGE_LABELS: Record<string, string> = {
  js: 'JavaScript',
  jsx: 'JSX',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  javascript: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TSX',
  typescript: 'TypeScript',
  py: 'Python',
  python: 'Python',
  json: 'JSON',
  html: 'HTML',
  htm: 'HTML',
  xml: 'XML',
  svg: 'SVG',
  css: 'CSS',
  scss: 'SCSS',
  sh: 'Bash',
  shell: 'Shell',
  bash: 'Bash',
  zsh: 'Zsh',
  sql: 'SQL',
  java: 'Java',
  kt: 'Kotlin',
  kotlin: 'Kotlin',
  swift: 'Swift',
  go: 'Go',
  golang: 'Go',
  rs: 'Rust',
  rust: 'Rust',
  c: 'C',
  h: 'C',
  cpp: 'C++',
  cc: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  yml: 'YAML',
  yaml: 'YAML',
  md: 'Markdown',
  markdown: 'Markdown',
  diff: 'Diff',
  patch: 'Diff',
  text: 'Plain text',
  txt: 'Plain text',
  plaintext: 'Plain text',
};

export function formatLanguageLabel(lang?: string): string {
  const key = (lang || '').trim().toLowerCase();
  if (!key) return 'Code';
  return LANGUAGE_LABELS[key] || key.slice(0, 16);
}

/**
 * Returns true if text contains a fenced code block (``` or ~~~).
 * Used to avoid splitting code snippets that happen to contain multiple URLs.
 */
export function hasCodeBlock(text: string): boolean {
  if (!text) return false;
  return /(^|\n)[ \t]*(?:```|~~~)/.test(text);
}

export type MarkdownBlock =
  | { type: 'code'; language: string; code: string }
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'list'; ordered: boolean; items: { text: string; checked?: boolean }[] }
  | { type: 'paragraph'; text: string };

const FENCE_OPEN_RE = /^[ \t]*(`{3,}|~{3,})[ \t]*([a-zA-Z0-9_+-]*)[ \t]*$/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
const HR_RE = /^(?:[-*_]\s*){3,}$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const TASK_ITEM_RE = /^[-*+]\s+\[([ xX])\]\s+(.*)$/;
const BULLET_ITEM_RE = /^[-*+]\s+(.*)$/;
const ORDERED_ITEM_RE = /^\d+[.)]\s+(.*)$/;

/**
 * Parses a Markdown note into structured blocks without generating raw HTML.
 */
export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  if (!input) return [];
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines between blocks
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Fenced code block (supports ``` and ~~~; handles unclosed fence gracefully)
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const markerChar = marker[0];
      const minLen = marker.length;
      const language = fenceMatch[2] || '';
      const codeLines: string[] = [];
      const closeRe = new RegExp(`^[ \\t]*${markerChar}{${minLen},}[ \\t]*$`);
      i += 1;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // Consume closing fence
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Heading
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        text: headingMatch[2],
      });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line.trim())) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qm = BLOCKQUOTE_RE.exec(lines[i]);
        if (!qm) break;
        quoteLines.push(qm[1]);
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Task / Unordered list
    if (TASK_ITEM_RE.test(line) || BULLET_ITEM_RE.test(line)) {
      const items: { text: string; checked?: boolean }[] = [];
      while (i < lines.length) {
        const tm = TASK_ITEM_RE.exec(lines[i]);
        if (tm) {
          items.push({ text: tm[2], checked: tm[1].toLowerCase() === 'x' });
          i += 1;
          continue;
        }
        const bm = BULLET_ITEM_RE.exec(lines[i]);
        if (bm) {
          items.push({ text: bm[1] });
          i += 1;
          continue;
        }
        break;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (ORDERED_ITEM_RE.test(line)) {
      const items: { text: string }[] = [];
      while (i < lines.length) {
        const om = ORDERED_ITEM_RE.exec(lines[i]);
        if (!om) break;
        items.push({ text: om[1] });
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (stop before another block construct)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curr = lines[i];
      if (curr.trim() === '') break;
      if (
        FENCE_OPEN_RE.test(curr) ||
        HEADING_RE.test(curr) ||
        HR_RE.test(curr.trim()) ||
        BLOCKQUOTE_RE.test(curr) ||
        TASK_ITEM_RE.test(curr) ||
        BULLET_ITEM_RE.test(curr) ||
        ORDERED_ITEM_RE.test(curr)
      ) {
        break;
      }
      paraLines.push(curr);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export interface FormatResult {
  nextText: string;
  selectionStart: number;
  selectionEnd: number;
}

function wrapSelection(
  text: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string
): FormatResult {
  const selected = text.slice(start, end);
  const inner = selected || placeholder;
  const nextText = text.slice(0, start) + before + inner + after + text.slice(end);
  return {
    nextText,
    selectionStart: start + before.length,
    selectionEnd: start + before.length + inner.length,
  };
}

function prefixSelectedLines(
  text: string,
  start: number,
  end: number,
  makePrefix: (index: number) => string,
  placeholder: string
): FormatResult {
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndRaw = text.indexOf('\n', end);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  const block = text.slice(lineStart, lineEnd);

  if (!block) {
    const prefix = makePrefix(0);
    const nextText = text.slice(0, lineStart) + prefix + placeholder + text.slice(lineEnd);
    return {
      nextText,
      selectionStart: lineStart + prefix.length,
      selectionEnd: lineStart + prefix.length + placeholder.length,
    };
  }

  const lines = block.split('\n');
  const prefixed = lines.map((l, idx) => `${makePrefix(idx)}${l}`).join('\n');
  const nextText = text.slice(0, lineStart) + prefixed + text.slice(lineEnd);
  return {
    nextText,
    selectionStart: lineStart,
    selectionEnd: lineStart + prefixed.length,
  };
}

/**
 * Applies a Markdown formatting action to the current textarea selection.
 */
export function applyMarkdownFormat(
  text: string,
  start: number,
  end: number,
  action: MarkdownAction,
  language = ''
): FormatResult {
  switch (action) {
    case 'bold':
      return wrapSelection(text, start, end, '**', '**', 'bold text');
    case 'italic':
      return wrapSelection(text, start, end, '*', '*', 'italic text');
    case 'strike':
      return wrapSelection(text, start, end, '~~', '~~', 'strikethrough');
    case 'inlineCode':
      return wrapSelection(text, start, end, '`', '`', 'code');
    case 'heading':
      return prefixSelectedLines(text, start, end, () => '## ', 'Heading');
    case 'bullet':
      return prefixSelectedLines(text, start, end, () => '- ', 'List item');
    case 'ordered':
      return prefixSelectedLines(text, start, end, (idx) => `${idx + 1}. `, 'List item');
    case 'checklist':
      return prefixSelectedLines(text, start, end, () => '- [ ] ', 'Task');
    case 'quote':
      return prefixSelectedLines(text, start, end, () => '> ', 'Quote');
    case 'link': {
      const selected = text.slice(start, end);
      if (/^https?:\/\//i.test(selected.trim())) {
        const before = '[link text](';
        const after = ')';
        const nextText = text.slice(0, start) + before + selected + after + text.slice(end);
        return {
          nextText,
          selectionStart: start + 1,
          selectionEnd: start + 10,
        };
      }
      const label = selected || 'link text';
      const urlPlaceholder = 'https://example.com';
      const nextText =
        text.slice(0, start) + `[${label}](${urlPlaceholder})` + text.slice(end);
      const urlStart = start + label.length + 3;
      return {
        nextText,
        selectionStart: urlStart,
        selectionEnd: urlStart + urlPlaceholder.length,
      };
    }
    case 'codeBlock': {
      const selected = text.slice(start, end);
      const needsLeadingNewline = start > 0 && text[start - 1] !== '\n';
      const needsTrailingNewline = end < text.length && text[end] !== '\n';
      const lead = needsLeadingNewline ? '\n' : '';
      const trail = needsTrailingNewline ? '\n' : '';
      const openFence = `\`\`\`${language.trim()}\n`;
      const closeFence = `\n\`\`\``;
      const inner = selected || 'code here';
      const nextText =
        text.slice(0, start) + lead + openFence + inner + closeFence + trail + text.slice(end);
      const innerStart = start + lead.length + openFence.length;
      return {
        nextText,
        selectionStart: innerStart,
        selectionEnd: innerStart + inner.length,
      };
    }
  }
}

/**
 * Checks whether a cursor position sits inside an open fenced code block.
 */
export function isCursorInsideCodeFence(text: string, cursorPos: number): boolean {
  const before = text.slice(0, cursorPos).split('\n');
  let inside = false;
  let activeChar = '';
  let activeLen = 0;

  for (const line of before) {
    if (!inside) {
      const m = FENCE_OPEN_RE.exec(line);
      if (m) {
        inside = true;
        activeChar = m[1][0];
        activeLen = m[1].length;
      }
    } else {
      const closeRe = new RegExp(`^[ \\t]*${activeChar}{${activeLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        inside = false;
      }
    }
  }
  return inside;
}
