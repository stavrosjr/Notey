import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

// Register curated common languages once to keep web & APK bundles fast.
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('java', java);
hljs.registerLanguage('kotlin', kotlin);
hljs.registerLanguage('swift', swift);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('diff', diff);

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  kt: 'kotlin',
  rs: 'rust',
  h: 'c',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  yml: 'yaml',
  md: 'markdown',
  patch: 'diff',
  golang: 'go',
  scss: 'css',
};

const AUTO_DETECT_SUBSET = [
  'typescript',
  'javascript',
  'python',
  'json',
  'xml',
  'css',
  'bash',
  'sql',
  'java',
  'kotlin',
  'swift',
  'go',
  'rust',
  'cpp',
  'yaml',
  'markdown',
  'diff',
];

export interface HighlightToken {
  text: string;
  className?: string;
}

const ALLOWED_CLASS_RE = /^hljs-[a-z0-9_-]+$/;
const TAG_RE = /<(\/?)span(?:\s+class="([^"]*)")?\s*>/gi;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function sanitizeHljsClass(raw?: string): string | undefined {
  if (!raw) return undefined;
  const safe = raw
    .split(/\s+/)
    .filter((token) => ALLOWED_CLASS_RE.test(token))
    .join(' ');
  return safe || undefined;
}

/**
 * Safely converts highlight.js span markup into per-line React token arrays
 * without ever using dangerouslySetInnerHTML.
 */
function parseHighlightedLines(html: string): HighlightToken[][] {
  const lines: HighlightToken[][] = [[]];
  const classStack: (string | undefined)[] = [];
  let lastIndex = 0;

  const pushText = (rawText: string) => {
    if (!rawText) return;
    const decoded = decodeHtmlEntities(rawText);
    const activeClasses = classStack.filter(Boolean).join(' ') || undefined;
    const parts = decoded.split('\n');
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) lines.push([]);
      if (parts[i].length > 0) {
        lines[lines.length - 1].push({ text: parts[i], className: activeClasses });
      }
    }
  };

  TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_RE.exec(html)) !== null) {
    if (match.index > lastIndex) {
      pushText(html.slice(lastIndex, match.index));
    }
    const isClosing = match[1] === '/';
    if (isClosing) {
      classStack.pop();
    } else {
      classStack.push(sanitizeHljsClass(match[2]));
    }
    lastIndex = TAG_RE.lastIndex;
  }

  if (lastIndex < html.length) {
    pushText(html.slice(lastIndex));
  }

  return lines;
}

/**
 * Highlights a code snippet using highlight.js and returns safe per-line token arrays
 * ready for aligned line-number rendering in React.
 */
export function highlightCodeLines(
  code: string,
  requestedLanguage?: string
): { resolvedLanguage: string; lines: HighlightToken[][] } {
  const normalizedCode = code.replace(/\r\n?/g, '\n');
  const rawLang = (requestedLanguage || '').trim().toLowerCase();
  const mappedLang = LANGUAGE_ALIASES[rawLang] || rawLang;

  try {
    if (mappedLang && hljs.getLanguage(mappedLang)) {
      const result = hljs.highlight(normalizedCode, {
        language: mappedLang,
        ignoreIllegals: true,
      });
      return {
        resolvedLanguage: rawLang || mappedLang,
        lines: parseHighlightedLines(result.value),
      };
    }

    if (rawLang === 'text' || rawLang === 'txt' || rawLang === 'plaintext') {
      return {
        resolvedLanguage: 'text',
        lines: normalizedCode.split('\n').map((line) => (line ? [{ text: line }] : [])),
      };
    }

    // Auto-detect only when the snippet is non-trivial so short words stay clean.
    if (normalizedCode.trim().length >= 8) {
      const auto = hljs.highlightAuto(normalizedCode, AUTO_DETECT_SUBSET);
      if (auto.relevance >= 2 && auto.language) {
        return {
          resolvedLanguage: rawLang || auto.language,
          lines: parseHighlightedLines(auto.value),
        };
      }
    }
  } catch {
    // Graceful plain-text fallback on any unexpected grammar issue.
  }

  return {
    resolvedLanguage: rawLang,
    lines: normalizedCode.split('\n').map((line) => (line ? [{ text: line }] : [])),
  };
}
