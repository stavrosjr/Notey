import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Quote,
  Strikethrough,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { CODE_LANGUAGE_OPTIONS, type MarkdownAction } from '../lib/markdown';

interface MarkdownToolbarProps {
  onFormat: (action: MarkdownAction, language?: string) => void;
  langMenuOpen: boolean;
  onToggleLangMenu: (open: boolean) => void;
  onOpenFullEditor?: () => void;
  compact?: boolean;
}

const TOOLBAR_ITEMS: {
  action: Exclude<MarkdownAction, 'codeBlock'>;
  label: string;
  Icon: typeof Bold;
}[] = [
  { action: 'bold', label: 'Bold', Icon: Bold },
  { action: 'italic', label: 'Italic', Icon: Italic },
  { action: 'strike', label: 'Strikethrough', Icon: Strikethrough },
  { action: 'heading', label: 'Heading', Icon: Heading2 },
  { action: 'bullet', label: 'Bullet list', Icon: List },
  { action: 'ordered', label: 'Numbered list', Icon: ListOrdered },
  { action: 'checklist', label: 'Checklist', Icon: CheckSquare },
  { action: 'quote', label: 'Quote', Icon: Quote },
  { action: 'link', label: 'Insert link', Icon: Link2 },
  { action: 'inlineCode', label: 'Inline code', Icon: Code },
];

export function MarkdownToolbar({
  onFormat,
  langMenuOpen,
  onToggleLangMenu,
  onOpenFullEditor,
  compact = false,
}: MarkdownToolbarProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onToggleLangMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onToggleLangMenu(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [langMenuOpen, onToggleLangMenu]);

  const btnSize = compact ? 'min-w-[36px] min-h-[36px]' : 'min-w-[40px] min-h-[40px]';

  return (
    <div className="relative flex items-center gap-1">
      <div className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar">
        {/* Code block button with language picker */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => onToggleLangMenu(!langMenuOpen)}
            aria-label="Insert code block"
            aria-expanded={langMenuOpen}
            aria-haspopup="menu"
            title="Code block"
            className={`${btnSize} px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              langMenuOpen
                ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                : 'bg-[#EFE9DC] dark:bg-[#2A2A2A] text-[#203151] dark:text-[#F4F0E8] hover:bg-[#E4DCCB] dark:hover:bg-[#363636]'
            }`}
          >
            <FileCode2 className="w-4 h-4 shrink-0" />
            <span>Code</span>
          </button>

          {langMenuOpen && (
            <div
              role="menu"
              aria-label="Choose code language"
              className={`absolute left-0 ${
                compact ? 'bottom-full mb-2' : 'top-full mt-1.5'
              } w-52 max-h-64 overflow-y-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 z-50 animate-fade-in`}
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#203151]/55 dark:text-[#F4F0E8]/55">
                Insert code block
              </div>
              <div className="grid grid-cols-1 gap-0.5">
                {CODE_LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id || 'auto'}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleLangMenu(false);
                      onFormat('codeBlock', opt.id);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-[#203151] dark:text-[#F4F0E8] hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="w-px h-5 bg-[#203151]/12 dark:bg-white/12 mx-1 shrink-0" />

        {TOOLBAR_ITEMS.map(({ action, label, Icon }) => (
          <button
            key={action}
            type="button"
            onClick={() => onFormat(action)}
            aria-label={label}
            title={label}
            className={`${btnSize} rounded-lg flex items-center justify-center shrink-0 text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] hover:text-[#203151] dark:hover:text-[#F4F0E8] transition-colors cursor-pointer`}
          >
            <Icon className="w-4 h-4" />
          </button>
        ))}
      </div>

      {onOpenFullEditor && (
        <button
          type="button"
          onClick={onOpenFullEditor}
          aria-label="Open full editor"
          title="Full editor"
          className={`${btnSize} px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 text-[#203151]/80 dark:text-[#F4F0E8]/85 hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer`}
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Editor</span>
        </button>
      )}
    </div>
  );
}
