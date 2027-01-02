import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Quote,
  Strikethrough,
  Underline,
  Unlink,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from 'react';
import { toSafeHref } from '../lib/links';
import { CODE_LANGUAGE_OPTIONS } from '../lib/markdown';

type ActivePopover = 'none' | 'code' | 'list' | 'link';

export interface WysiwygNoteEditorHandle {
  focus: () => void;
  getMarkdown: () => string;
  closePopovers: () => boolean;
}

interface WysiwygNoteEditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  variant: 'composer' | 'modal';
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onSubmit?: () => void;
  onOpenFullEditor?: () => void;
  closePopoversRef?: MutableRefObject<(() => boolean) | null>;
}

const MAILTO_RE = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function normalizeSafeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (MAILTO_RE.test(trimmed)) return trimmed;
  return toSafeHref(trimmed);
}

export const WysiwygNoteEditor = forwardRef<WysiwygNoteEditorHandle, WysiwygNoteEditorProps>(
  function WysiwygNoteEditor(
    {
      value,
      onChange,
      variant,
      placeholder = 'Write your note…',
      disabled = false,
      autoFocus = false,
      onSubmit,
      onOpenFullEditor,
      closePopoversRef,
    },
    ref
  ) {
    const isComposer = variant === 'composer';
    const lastEmittedRef = useRef<string>(value);
    const onSubmitRef = useRef(onSubmit);
    const disabledRef = useRef(disabled);
    const onChangeRef = useRef(onChange);

    const [, setSelectionTick] = useState(0);
    const [openPopover, setOpenPopover] = useState<ActivePopover>('none');
    const [popoverStyle, setPopoverStyle] = useState<CSSProperties | null>(null);

    const [linkUrlInput, setLinkUrlInput] = useState('');
    const [linkTextInput, setLinkTextInput] = useState('');
    const [linkError, setLinkError] = useState<string | null>(null);
    const [linkHadSelection, setLinkHadSelection] = useState(false);
    const [linkIsEditingExisting, setLinkIsEditingExisting] = useState(false);

    const codeTriggerRef = useRef<HTMLButtonElement | null>(null);
    const listTriggerRef = useRef<HTMLButtonElement | null>(null);
    const linkTriggerRef = useRef<HTMLButtonElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);
    const linkInputRef = useRef<HTMLInputElement | null>(null);

    onSubmitRef.current = onSubmit;
    disabledRef.current = disabled;
    onChangeRef.current = onChange;

    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4] },
          link: {
            openOnClick: false,
            autolink: true,
            linkOnPaste: true,
            HTMLAttributes: {
              rel: 'noopener noreferrer nofollow',
              target: '_blank',
              draggable: 'false',
            },
            isAllowedUri: (url) => normalizeSafeLinkUrl(url) !== null,
          },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder }),
        Markdown.configure({
          indentation: { style: 'space', size: 2 },
          markedOptions: { gfm: true, breaks: true },
        }),
      ],
      content: value || '',
      contentType: 'markdown',
      editable: !disabled,
      immediatelyRender: true,
      editorProps: {
        attributes: {
          class: isComposer
            ? 'min-h-[92px] max-h-56 overflow-y-auto px-3 sm:px-3.5 py-2.5 focus:outline-none'
            : 'min-h-[260px] h-full px-4 sm:px-6 py-4 sm:py-5 focus:outline-none',
          'aria-label': isComposer ? 'Rich note editor' : 'Note editor',
        },
        handleKeyDown: (view, event) => {
          if (disabledRef.current) return false;
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            if (onSubmitRef.current) {
              event.preventDefault();
              onSubmitRef.current();
              return true;
            }
          }
          if (event.key === 'Tab') {
            const { $from } = view.state.selection;
            if ($from.parent.type.name === 'codeBlock') {
              event.preventDefault();
              view.dispatch(view.state.tr.insertText('  '));
              return true;
            }
          }
          return false;
        },
      },
      onUpdate: ({ editor: instance }) => {
        const nextMd = instance.getMarkdown();
        lastEmittedRef.current = nextMd;
        onChangeRef.current(nextMd);
        setSelectionTick((t) => t + 1);
      },
      onSelectionUpdate: () => {
        setSelectionTick((t) => t + 1);
      },
      onTransaction: () => {
        setSelectionTick((t) => t + 1);
      },
    });

    // Sync editable state when busy/disabled toggles.
    useEffect(() => {
      if (editor && editor.isEditable === disabled) {
        editor.setEditable(!disabled);
      }
    }, [editor, disabled]);

    // Sync external value updates (e.g., clearing after send or opening a different note).
    useEffect(() => {
      if (!editor) return;
      if (value === lastEmittedRef.current) return;
      lastEmittedRef.current = value;
      editor.commands.setContent(value || '', {
        emitUpdate: false,
        contentType: 'markdown',
      });
      setSelectionTick((t) => t + 1);
    }, [editor, value]);

    // Optional initial focus on mount.
    useEffect(() => {
      if (!autoFocus) return;
      const timer = window.setTimeout(() => {
        editor?.commands.focus('end');
      }, 60);
      return () => window.clearTimeout(timer);
    }, [autoFocus, editor]);

    const closePopovers = useCallback((): boolean => {
      if (openPopover !== 'none') {
        setOpenPopover('none');
        setLinkError(null);
        return true;
      }
      return false;
    }, [openPopover]);

    useEffect(() => {
      if (!closePopoversRef) return;
      closePopoversRef.current = closePopovers;
      return () => {
        if (closePopoversRef.current === closePopovers) {
          closePopoversRef.current = null;
        }
      };
    }, [closePopoversRef, closePopovers]);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          editor?.commands.focus();
        },
        getMarkdown: () => (editor ? editor.getMarkdown() : value),
        closePopovers,
      }),
      [editor, value, closePopovers]
    );

    // Viewport-clamped popover positioning for Code, List, and Link menus.
    useLayoutEffect(() => {
      if (openPopover === 'none') {
        setPopoverStyle(null);
        return;
      }

      const update = () => {
        const trigger =
          openPopover === 'code'
            ? codeTriggerRef.current
            : openPopover === 'list'
              ? listTriggerRef.current
              : linkTriggerRef.current;
        if (!trigger) return;

        const desiredWidth = openPopover === 'link' ? 292 : openPopover === 'list' ? 176 : 208;
        const preferredHeight = openPopover === 'link' ? 220 : openPopover === 'list' ? 116 : 284;

        const rect = trigger.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const margin = 12;
        const width = Math.min(desiredWidth, Math.max(160, vw - margin * 2));
        const left = Math.min(Math.max(margin, rect.left), vw - width - margin);
        const spaceAbove = rect.top - margin - 8;
        const spaceBelow = vh - rect.bottom - margin - 8;
        const openAbove = isComposer
          ? spaceAbove >= preferredHeight || spaceAbove > spaceBelow
          : spaceBelow < preferredHeight && spaceAbove > spaceBelow;
        const maxHeight = Math.max(
          96,
          Math.min(preferredHeight, openAbove ? spaceAbove : spaceBelow)
        );

        if (openAbove) {
          setPopoverStyle({
            position: 'fixed',
            left,
            bottom: vh - rect.top + 6,
            width,
            maxHeight,
            zIndex: 70,
          });
        } else {
          setPopoverStyle({
            position: 'fixed',
            left,
            top: rect.bottom + 6,
            width,
            maxHeight,
            zIndex: 70,
          });
        }
      };

      update();
      window.addEventListener('resize', update);
      window.addEventListener('scroll', update, true);
      return () => {
        window.removeEventListener('resize', update);
        window.removeEventListener('scroll', update, true);
      };
    }, [openPopover, isComposer]);

    useEffect(() => {
      if (openPopover === 'none') return;
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as Node;
        const insidePopover = popoverRef.current?.contains(target);
        const insideTrigger =
          codeTriggerRef.current?.contains(target) ||
          listTriggerRef.current?.contains(target) ||
          linkTriggerRef.current?.contains(target);
        if (!insidePopover && !insideTrigger) {
          setOpenPopover('none');
          setLinkError(null);
        }
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpenPopover('none');
          setLinkError(null);
        }
      };
      document.addEventListener('pointerdown', onPointerDown);
      document.addEventListener('keydown', onKeyDown, true);
      return () => {
        document.removeEventListener('pointerdown', onPointerDown);
        document.removeEventListener('keydown', onKeyDown, true);
      };
    }, [openPopover]);

    const openLinkPopover = () => {
      if (!editor || disabled) return;
      if (openPopover === 'link') {
        setOpenPopover('none');
        setLinkError(null);
        return;
      }
      const existingHref = String(editor.getAttributes('link').href || '');
      const { from, to } = editor.state.selection;
      const hasSelection = from !== to;
      setLinkUrlInput(existingHref);
      setLinkTextInput('');
      setLinkError(null);
      setLinkHadSelection(hasSelection);
      setLinkIsEditingExisting(Boolean(existingHref));
      setOpenPopover('link');
      window.setTimeout(() => linkInputRef.current?.focus(), 20);
    };

    const handleApplyLink = () => {
      if (!editor) return;
      const rawUrl = linkUrlInput.trim();
      if (!rawUrl) {
        if (linkIsEditingExisting) {
          editor.chain().focus().extendMarkRange('link').unsetLink().run();
          setOpenPopover('none');
          setLinkError(null);
          return;
        }
        setLinkError('Enter a valid URL (e.g. https://example.com)');
        return;
      }
      const safeHref = normalizeSafeLinkUrl(rawUrl);
      if (!safeHref) {
        setLinkError('Use a valid http, https, or mailto link');
        return;
      }
      if (linkIsEditingExisting || linkHadSelection) {
        editor.chain().focus().extendMarkRange('link').setLink({ href: safeHref }).run();
      } else {
        const label = linkTextInput.trim() || rawUrl;
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'text',
            text: label,
            marks: [{ type: 'link', attrs: { href: safeHref } }],
          })
          .run();
      }
      setOpenPopover('none');
      setLinkError(null);
    };

    const handleRemoveLink = () => {
      if (!editor) return;
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setOpenPopover('none');
      setLinkError(null);
    };

    const handleInlineCode = () => {
      setOpenPopover('none');
      if (!editor || disabled) return;
      editor.chain().focus().toggleCode().run();
    };

    const handleSelectCodeLanguage = (langId: string) => {
      setOpenPopover('none');
      if (!editor || disabled) return;
      if (editor.isActive('codeBlock')) {
        editor.chain().focus().updateAttributes('codeBlock', { language: langId || null }).run();
      } else {
        editor
          .chain()
          .focus()
          .setCodeBlock(langId ? { language: langId } : undefined)
          .run();
      }
    };

    const handleSelectList = (kind: 'bullet' | 'ordered') => {
      setOpenPopover('none');
      if (!editor || disabled) return;
      const chain = editor.chain().focus();
      if (kind === 'bullet') {
        chain.toggleBulletList().run();
      } else {
        chain.toggleOrderedList().run();
      }
    };

    const boldActive = Boolean(editor?.isActive('bold'));
    const italicActive = Boolean(editor?.isActive('italic'));
    const underlineActive = Boolean(editor?.isActive('underline'));
    const strikeActive = Boolean(editor?.isActive('strike'));
    const headingActive = Boolean(editor?.isActive('heading'));
    const bulletActive = Boolean(editor?.isActive('bulletList'));
    const orderedActive = Boolean(editor?.isActive('orderedList'));
    const listActive = bulletActive || orderedActive;
    const checklistActive = Boolean(editor?.isActive('taskList'));
    const quoteActive = Boolean(editor?.isActive('blockquote'));
    const linkActive = Boolean(editor?.isActive('link'));
    const inlineCodeActive = Boolean(editor?.isActive('code'));
    const codeBlockActive = Boolean(editor?.isActive('codeBlock'));
    const codeActive = inlineCodeActive || codeBlockActive;
    const activeCodeLang = codeBlockActive
      ? String(editor?.getAttributes('codeBlock').language || '')
      : null;

    const btnSize = isComposer ? 'w-8 h-8' : 'w-9 h-9';
    const btnClass = (active: boolean) =>
      `${btnSize} rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
        active
          ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
          : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[var(--pad-pill-bg)] hover:text-[#203151] dark:hover:text-[#F4F0E8]'
      }`;

    const keepSelection = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
    };

    return (
      <div className={isComposer ? 'flex flex-col gap-1.5 min-w-0' : 'flex-1 min-h-0 flex flex-col'}>
        {/* Compact Formatting Toolbar */}
        <div
          className={
            isComposer
              ? 'relative flex items-center gap-1 min-w-0 py-1 border-b border-[var(--pad-border)]'
              : 'shrink-0 relative flex items-center gap-1 px-3 sm:px-5 py-1.5 border-b border-[#203151]/8 dark:border-white/8 bg-[#F7F3EB]/60 dark:bg-[#181818]'
          }
        >
          <div className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar">
            {/* Unified <> Code Button (inline code + code block languages) */}
            <button
              ref={codeTriggerRef}
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => {
                setLinkError(null);
                setOpenPopover((p) => (p === 'code' ? 'none' : 'code'));
              }}
              aria-label="Code formatting"
              aria-expanded={openPopover === 'code'}
              aria-haspopup="menu"
              title="Code & language"
              className={`${isComposer ? 'h-8 px-1.5' : 'h-9 px-2'} rounded-lg inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                openPopover === 'code' || codeActive
                  ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                  : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[var(--pad-pill-bg)] hover:text-[#203151] dark:hover:text-[#F4F0E8]'
              }`}
            >
              <Code className="w-4 h-4 shrink-0" />
              <ChevronDown className="w-2.5 h-2.5 opacity-70 shrink-0" />
            </button>

            <div className="w-px h-4 bg-[var(--pad-border)] mx-0.5 shrink-0" />

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              aria-label="Bold"
              aria-pressed={boldActive}
              title="Bold"
              className={btnClass(boldActive)}
            >
              <Bold className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              aria-label="Italic"
              aria-pressed={italicActive}
              title="Italic"
              className={btnClass(italicActive)}
            >
              <Italic className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              aria-label="Underline"
              aria-pressed={underlineActive}
              title="Underline"
              className={btnClass(underlineActive)}
            >
              <Underline className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              aria-label="Strikethrough"
              aria-pressed={strikeActive}
              title="Strikethrough"
              className={btnClass(strikeActive)}
            >
              <Strikethrough className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
              aria-label="Heading"
              aria-pressed={headingActive}
              title="Heading"
              className={btnClass(headingActive)}
            >
              <Heading2 className="w-4 h-4" />
            </button>

            {/* Combined Bullet / Numbered List Popover Button */}
            <button
              ref={listTriggerRef}
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => {
                setLinkError(null);
                setOpenPopover((p) => (p === 'list' ? 'none' : 'list'));
              }}
              aria-label="List style"
              aria-expanded={openPopover === 'list'}
              aria-haspopup="menu"
              title="Lists"
              className={`${isComposer ? 'h-8 px-1.5' : 'h-9 px-2'} rounded-lg inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                openPopover === 'list' || listActive
                  ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                  : 'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[var(--pad-pill-bg)] hover:text-[#203151] dark:hover:text-[#F4F0E8]'
              }`}
            >
              {orderedActive ? (
                <ListOrdered className="w-4 h-4 shrink-0" />
              ) : (
                <List className="w-4 h-4 shrink-0" />
              )}
              <ChevronDown className="w-2.5 h-2.5 opacity-70 shrink-0" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
              aria-label="Checklist"
              aria-pressed={checklistActive}
              title="Checklist"
              className={btnClass(checklistActive)}
            >
              <CheckSquare className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onMouseDown={keepSelection}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              aria-label="Quote"
              aria-pressed={quoteActive}
              title="Quote"
              className={btnClass(quoteActive)}
            >
              <Quote className="w-4 h-4" />
            </button>

            <button
              ref={linkTriggerRef}
              type="button"
              disabled={disabled}
              onClick={openLinkPopover}
              aria-label="Insert link"
              aria-pressed={linkActive}
              aria-expanded={openPopover === 'link'}
              title="Insert link"
              className={btnClass(openPopover === 'link' || linkActive)}
            >
              <Link2 className="w-4 h-4" />
            </button>
          </div>

          {onOpenFullEditor && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpenPopover('none');
                onOpenFullEditor();
              }}
              aria-label="Open full editor"
              title="Full editor"
              className={`${btnSize} rounded-lg inline-flex items-center justify-center shrink-0 text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[var(--pad-pill-bg)] transition-colors cursor-pointer`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Editing Surface */}
        <div
          className={
            isComposer
              ? 'notey-wysiwyg w-full rounded-xl bg-[var(--pad-input-bg)] border border-[var(--pad-border)] focus-within:ring-2 focus-within:ring-[var(--pad-accent-btn)] transition-shadow'
              : 'notey-wysiwyg flex-1 min-h-0 overflow-y-auto bg-[#FFFDF9] dark:bg-[#1E1E1E]'
          }
          onClick={() => {
            if (editor && !editor.isFocused && !disabled) {
              editor.commands.focus();
            }
          }}
        >
          <EditorContent editor={editor} />
        </div>

        {/* Unified Code Popover (Inline code + Code block languages) */}
        {openPopover === 'code' && popoverStyle && (
          <div
            ref={popoverRef}
            role="menu"
            aria-label="Code formatting options"
            style={popoverStyle}
            className="overflow-y-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 animate-fade-in"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleInlineCode}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                inlineCodeActive
                  ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                  : 'text-[#203151] dark:text-[#F4F0E8] hover:bg-[var(--pad-pill-bg)]'
              }`}
            >
              <Code className="w-3.5 h-3.5 shrink-0" />
              <span>Inline code</span>
            </button>

            <div className="my-1 border-t border-[#203151]/10 dark:border-white/10" />

            <div className="px-2.5 py-1 text-[11px] font-medium text-[#203151]/55 dark:text-[#F4F0E8]/55">
              {codeBlockActive ? 'Code block language' : 'Code block'}
            </div>
            <div className="grid grid-cols-1 gap-0.5">
              {CODE_LANGUAGE_OPTIONS.map((opt) => {
                const isSelected = codeBlockActive && activeCodeLang === opt.id;
                return (
                  <button
                    key={opt.id || 'auto'}
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectCodeLanguage(opt.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                        : 'text-[#203151] dark:text-[#F4F0E8] hover:bg-[var(--pad-pill-bg)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Combined Bullet / Numbered List Popover */}
        {openPopover === 'list' && popoverStyle && (
          <div
            ref={popoverRef}
            role="menu"
            aria-label="Choose list style"
            style={popoverStyle}
            className="overflow-y-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 space-y-0.5 animate-fade-in"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelectList('bullet')}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                bulletActive
                  ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                  : 'text-[#203151] dark:text-[#F4F0E8] hover:bg-[var(--pad-pill-bg)]'
              }`}
            >
              <List className="w-4 h-4 shrink-0" />
              <span>Bullet list</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelectList('ordered')}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                orderedActive
                  ? 'bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)]'
                  : 'text-[#203151] dark:text-[#F4F0E8] hover:bg-[var(--pad-pill-bg)]'
              }`}
            >
              <ListOrdered className="w-4 h-4 shrink-0" />
              <span>Numbered list</span>
            </button>
          </div>
        )}

        {/* Inline Link Popover */}
        {openPopover === 'link' && popoverStyle && (
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Edit link"
            style={popoverStyle}
            className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-3 space-y-2.5 animate-fade-in"
          >
            <div className="text-xs font-semibold text-[#203151] dark:text-[#F4F0E8]">
              {linkIsEditingExisting ? 'Edit link' : 'Insert link'}
            </div>
            <div className="space-y-2">
              <input
                ref={linkInputRef}
                type="url"
                value={linkUrlInput}
                onChange={(e) => {
                  setLinkUrlInput(e.target.value);
                  if (linkError) setLinkError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyLink();
                  }
                }}
                placeholder="https://example.com"
                className="w-full min-h-[38px] rounded-lg bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/15 dark:border-white/15 px-3 text-sm text-[#203151] dark:text-[#F4F0E8] focus:outline-none focus:ring-2 focus:ring-[var(--pad-accent-btn)]"
              />
              {!linkHadSelection && !linkIsEditingExisting && (
                <input
                  type="text"
                  value={linkTextInput}
                  onChange={(e) => setLinkTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyLink();
                    }
                  }}
                  placeholder="Link text (optional)"
                  className="w-full min-h-[38px] rounded-lg bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/15 dark:border-white/15 px-3 text-sm text-[#203151] dark:text-[#F4F0E8] focus:outline-none focus:ring-2 focus:ring-[var(--pad-accent-btn)]"
                />
              )}
              {linkError && (
                <p className="text-xs text-[#9E473E] dark:text-[#F7A49B]">{linkError}</p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              {linkIsEditingExisting ? (
                <button
                  type="button"
                  onClick={handleRemoveLink}
                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[#9E473E] dark:text-[#F7A49B] hover:bg-[#9E473E]/10 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setLinkError(null);
                    editor?.commands.focus();
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#EFE9DC] dark:bg-[#2A2A2A] text-xs font-medium text-[#203151] dark:text-[#F4F0E8] whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyLink}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--pad-accent-btn)] text-[var(--pad-accent-btn-fg)] text-xs font-semibold whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
