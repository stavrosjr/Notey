import { Check } from 'lucide-react';
import { Fragment, useMemo, type ReactNode } from 'react';
import {
  findLinkMatches,
  guardLinkClickIfSelecting,
  isLinkFlaggedDead,
  tokenizeTextWithLinks,
  toSafeHref,
} from '../lib/links';
import { parseMarkdownBlocks } from '../lib/markdown';
import type { NoteItem } from '../types/notey';
import { CodeBlockCard } from './CodeBlockCard';

interface MarkdownContentProps {
  text: string;
  note?: NoteItem;
}

const INLINE_TOKEN_PATTERN =
  /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(<u>((?:(?!<\/u>)[\s\S])+?)<\/u>)|(\*\*(?!\s|\*)((?:[^*\n]|\*(?!\*))+)(?<!\s|\*)\*\*|(?<![\p{L}\p{N}_])__(?!\s|_)((?:[^_\n]|_(?!_))+)(?<!\s|_)__(?![\p{L}\p{N}_]))|(~~(?!\s)([^~\n]+)(?<!\s)~~)|(\*(?!\s)([^*\n]+)(?<!\s)\*|(?<![\p{L}\p{N}_])_(?!\s|_)((?:[^_\n]|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}]))+)(?<!\s|_)_(?![\p{L}\p{N}_]))/iu
    .source;

const MAX_INLINE_DEPTH = 8;

function renderLinkifiedText(raw: string, keyPrefix: string, note?: NoteItem): ReactNode[] {
  const segments = tokenizeTextWithLinks(raw);
  return segments.map((seg, idx) => {
    if (seg.type === 'link' && seg.href) {
      const dead = note ? isLinkFlaggedDead(note, seg.value) : false;
      return (
        <a
          key={`${keyPrefix}-l-${idx}`}
          href={seg.href}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          onClick={guardLinkClickIfSelecting}
          className={`underline underline-offset-2 break-all select-text ${
            dead
              ? 'line-through text-[#9E473E]/75 dark:text-[#F7A49B]/75'
              : 'text-[#2E5A88] dark:text-[#8BB8E8]'
          }`}
        >
          {seg.value}
        </a>
      );
    }
    return <Fragment key={`${keyPrefix}-t-${idx}`}>{seg.value}</Fragment>;
  });
}

function renderInlineMarkdown(
  input: string,
  keyPrefix: string,
  note?: NoteItem,
  depth = 0
): ReactNode[] {
  if (!input) return [];
  if (depth >= MAX_INLINE_DEPTH) {
    return renderLinkifiedText(input, `${keyPrefix}-cap`, note);
  }

  const linkMatches = findLinkMatches(input);
  const regex = new RegExp(INLINE_TOKEN_PATTERN, 'giu');
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let linkIdx = 0;
  let tokenIdx = 0;

  let nextMdMatch = regex.exec(input);

  while (cursor < input.length) {
    while (linkIdx < linkMatches.length && linkMatches[linkIdx].start < cursor) {
      linkIdx += 1;
    }
    while (nextMdMatch && nextMdMatch.index < cursor) {
      regex.lastIndex = cursor;
      nextMdMatch = regex.exec(input);
    }

    const nextLink = linkIdx < linkMatches.length ? linkMatches[linkIdx] : null;
    if (!nextLink && !nextMdMatch) break;

    const useLink =
      nextLink !== null && (nextMdMatch === null || nextLink.start < nextMdMatch.index);

    if (useLink && nextLink) {
      if (nextLink.start > cursor) {
        nodes.push(
          <Fragment key={`${keyPrefix}-t-${tokenIdx}`}>
            {input.slice(cursor, nextLink.start)}
          </Fragment>
        );
      }
      const dead = note ? isLinkFlaggedDead(note, nextLink.value) : false;
      nodes.push(
        <a
          key={`${keyPrefix}-l-${tokenIdx}`}
          href={nextLink.href}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          onClick={guardLinkClickIfSelecting}
          className={`underline underline-offset-2 break-all select-text ${
            dead
              ? 'line-through text-[#9E473E]/75 dark:text-[#F7A49B]/75'
              : 'text-[#2E5A88] dark:text-[#8BB8E8]'
          }`}
        >
          {nextLink.value}
        </a>
      );
      cursor = nextLink.end;
      linkIdx += 1;
      tokenIdx += 1;
      continue;
    }

    const match = nextMdMatch!;
    if (match[0].length === 0) {
      regex.lastIndex = match.index + 1;
      nextMdMatch = regex.exec(input);
      continue;
    }

    if (match.index > cursor) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${tokenIdx}`}>
          {input.slice(cursor, match.index)}
        </Fragment>
      );
    }

    const key = `${keyPrefix}-m-${tokenIdx}`;
    if (match[1]) {
      // Inline code — never linkify URLs inside code spans
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded-md bg-[#EFE9DC] dark:bg-[#2A2A2A] font-mono text-[0.86em] text-[#203151] dark:text-[#F4F0E8] break-words"
        >
          {match[1].slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      const label = match[3];
      const rawUrl = match[4];
      const href = toSafeHref(rawUrl);
      if (href) {
        const dead = note ? isLinkFlaggedDead(note, rawUrl) : false;
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            onClick={guardLinkClickIfSelecting}
            className={`underline underline-offset-2 break-words select-text ${
              dead
                ? 'line-through text-[#9E473E]/75 dark:text-[#F7A49B]/75'
                : 'text-[#2E5A88] dark:text-[#8BB8E8]'
            }`}
          >
            {label}
          </a>
        );
      } else {
        nodes.push(<Fragment key={key}>{match[2]}</Fragment>);
      }
    } else if (match[5]) {
      const inner = match[6] ?? '';
      nodes.push(
        <u key={key} className="underline underline-offset-2">
          {renderInlineMarkdown(inner, key, note, depth + 1)}
        </u>
      );
    } else if (match[7]) {
      const inner = match[8] ?? match[9] ?? '';
      nodes.push(
        <strong key={key} className="font-semibold">
          {renderInlineMarkdown(inner, key, note, depth + 1)}
        </strong>
      );
    } else if (match[10]) {
      const inner = match[11] ?? '';
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInlineMarkdown(inner, key, note, depth + 1)}
        </del>
      );
    } else if (match[12]) {
      const inner = match[13] ?? match[14] ?? '';
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(inner, key, note, depth + 1)}
        </em>
      );
    }

    cursor = match.index + match[0].length;
    nextMdMatch = regex.exec(input);
    tokenIdx += 1;
  }

  if (cursor < input.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-end-${tokenIdx}`}>{input.slice(cursor)}</Fragment>
    );
  }

  return nodes;
}

function renderMultilineInline(text: string, keyPrefix: string, note?: NoteItem): ReactNode[] {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) out.push(<br key={`${keyPrefix}-br-${i}`} />);
    out.push(...renderInlineMarkdown(lines[i], `${keyPrefix}-ln-${i}`, note));
  }
  return out;
}

export function MarkdownContent({ text, note }: MarkdownContentProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(text), [text]);
  if (blocks.length === 0) return null;

  return (
    <div className="space-y-2 text-[15px] leading-relaxed break-words">
      {blocks.map((block, idx) => {
        const key = `blk-${idx}`;
        switch (block.type) {
          case 'code':
            return (
              <CodeBlockCard key={key} code={block.code} language={block.language} />
            );

          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-xl font-bold tracking-tight pt-1'
                : block.level === 2
                  ? 'text-lg font-semibold tracking-tight pt-0.5'
                  : block.level === 3
                    ? 'text-base font-semibold pt-0.5'
                    : 'text-[15px] font-semibold';
            const content = renderInlineMarkdown(block.text, key, note);
            if (block.level === 1) return <h1 key={key} className={cls}>{content}</h1>;
            if (block.level === 2) return <h2 key={key} className={cls}>{content}</h2>;
            if (block.level === 3) return <h3 key={key} className={cls}>{content}</h3>;
            return <h4 key={key} className={cls}>{content}</h4>;
          }

          case 'hr':
            return (
              <hr
                key={key}
                className="my-2.5 border-0 border-t border-[#203151]/12 dark:border-white/12"
              />
            );

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="my-1 rounded-xl bg-[#EFE9DC]/55 dark:bg-[#262626]/70 border border-[#203151]/10 dark:border-white/10 px-3.5 py-2 text-[14px] text-[#203151]/85 dark:text-[#F4F0E8]/85 italic"
              >
                {renderMultilineInline(block.lines.join('\n'), key, note)}
              </blockquote>
            );

          case 'list': {
            const hasTaskItems = block.items.some((it) => typeof it.checked === 'boolean');
            if (block.ordered) {
              return (
                <ol key={key} className="list-decimal pl-5 space-y-1">
                  {block.items.map((item, iIdx) => (
                    <li key={`${key}-${iIdx}`} className="pl-0.5">
                      {renderInlineMarkdown(item.text, `${key}-${iIdx}`, note)}
                    </li>
                  ))}
                </ol>
              );
            }
            if (hasTaskItems) {
              return (
                <ul key={key} className="space-y-1.5">
                  {block.items.map((item, iIdx) => {
                    const isTask = typeof item.checked === 'boolean';
                    return (
                      <li key={`${key}-${iIdx}`} className="flex items-start gap-2">
                        {isTask ? (
                          <span
                            aria-hidden="true"
                            className={`mt-1 w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 border ${
                              item.checked
                                ? 'bg-[#203151] border-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:border-[#FFCB15] dark:text-[#121212]'
                                : 'border-[#203151]/30 dark:border-white/30'
                            }`}
                          >
                            {item.checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </span>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#203151]/45 dark:bg-[#F4F0E8]/45 shrink-0 ml-1 mr-1"
                          />
                        )}
                        <span className={item.checked ? 'line-through opacity-65' : ''}>
                          {renderInlineMarkdown(item.text, `${key}-${iIdx}`, note)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              );
            }
            return (
              <ul key={key} className="list-disc pl-5 space-y-1">
                {block.items.map((item, iIdx) => (
                  <li key={`${key}-${iIdx}`} className="pl-0.5">
                    {renderInlineMarkdown(item.text, `${key}-${iIdx}`, note)}
                  </li>
                ))}
              </ul>
            );
          }

          case 'paragraph':
            return (
              <p key={key} className="whitespace-pre-wrap">
                {renderMultilineInline(block.text, key, note)}
              </p>
            );
        }
      })}
    </div>
  );
}
