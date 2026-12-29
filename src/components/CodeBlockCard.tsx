import { Check, Copy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { highlightCodeLines } from '../lib/highlight';
import { formatLanguageLabel } from '../lib/markdown';

interface CodeBlockCardProps {
  code: string;
  language?: string;
}

export function CodeBlockCard({ code, language }: CodeBlockCardProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const { resolvedLanguage, lines } = useMemo(
    () => highlightCodeLines(code, language),
    [code, language]
  );

  const label = formatLanguageLabel(resolvedLanguage || language);
  const lineNumberWidth = String(Math.max(1, lines.length)).length;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Fallback for older WebViews where navigator.clipboard may be restricted.
      const area = document.createElement('textarea');
      area.value = code;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(area);
      }
    }
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="notey-code my-2 rounded-xl overflow-hidden bg-[#F3EFE6] dark:bg-[#141414] border border-[#203151]/10 dark:border-white/10">
      {/* Header bar: language label + one-tap Copy code button */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#E9E2D4]/80 dark:bg-[#222222] border-b border-[#203151]/8 dark:border-white/8">
        <span className="text-[11px] font-semibold tracking-wide text-[#203151]/75 dark:text-[#F4F0E8]/75 whitespace-nowrap truncate">
          {label}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          className="min-h-[30px] px-2.5 -mr-1 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#203151]/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#3A7D6B] dark:text-[#86C9A8]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>

      {/* Horizontally scrollable code grid with non-selectable tabular line numbers */}
      <div className="overflow-x-auto py-3">
        <pre className="m-0 text-[13px] leading-[1.6] font-mono text-[#203151] dark:text-[#ECE8DF]">
          <code className="block min-w-max">
            {lines.map((tokens, idx) => (
              <div key={idx} className="flex px-3">
                <span
                  aria-hidden="true"
                  className="select-none shrink-0 text-right pr-3.5 mr-0.5 text-[#203151]/35 dark:text-[#F4F0E8]/30 tabular-nums"
                  style={{ minWidth: `${Math.max(2, lineNumberWidth) + 0.9}ch` }}
                >
                  {idx + 1}
                </span>
                <span className="flex-1 whitespace-pre pr-3">
                  {tokens.length === 0
                    ? '\u200B'
                    : tokens.map((tok, tIdx) =>
                        tok.className ? (
                          <span key={tIdx} className={tok.className}>
                            {tok.text}
                          </span>
                        ) : (
                          tok.text
                        )
                      )}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
