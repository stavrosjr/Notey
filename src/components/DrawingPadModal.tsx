import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  BringToFront,
  Brush,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ClipboardPaste,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Grid3X3,
  Group,
  Hand,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  MoreVertical,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  PencilLine,
  PenTool,
  Pin,
  PinOff,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Send,
  SendToBack,
  SlidersHorizontal,
  Trash2,
  Type,
  Underline,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  generateSafeId,
  MAX_DESIGN_NOTES_LEN,
  MAX_DESIGN_TITLE_LEN,
} from '../lib/constants';
import {
  ARROW_HEAD_MODES,
  BUILD_SUBGROUPS,
  buildAssemblyPreviewSvgDataUrl,
  getDefaultStampSize,
  getPickerShapesForBuildSubgroup,
  getPickerShapesForCategory,
  getShapeDefinition,
  getShapeLabelPlaceholder,
  isArrowShapeTool,
  isFillableShapeTool,
  isLabelableShapeTool,
  isLineLikeShape,
  loadMyShapes,
  loadRecentShapes,
  persistRecentShape,
  renderArrowHeadModeGlyphSvg,
  renderShapeGlyphSvg,
  sanitizeAndNormalizeSvg,
  saveMyShapes,
  SHAPE_CATEGORIES,
  SHAPE_TOOL_SET,
  type BuildShapeSubgroup,
  type MyShapeItem,
  type ShapeCategory,
} from '../lib/drawingShapes';
import type {
  DesignArrowHeadMode,
  DesignDraftAsset,
  DesignDraftPayload,
  DesignLineStyle,
  DesignShapeFillMode,
  DesignShapeKind,
  NoteAttachment,
  SerializedDrawingOp,
} from '../types/notey';

type BrushKind = 'pen' | 'marker' | 'brush';
type ShapeKind = DesignShapeKind;
type ShapeFillMode = DesignShapeFillMode;
type LineStyle = DesignLineStyle;
type ArrowHeadMode = DesignArrowHeadMode;
type PointerGroupTool = 'select' | 'pan' | 'dimension';
type DrawingTool = PointerGroupTool | BrushKind | 'eraser' | ShapeKind | 'text' | 'crop';
type TextAlign = 'left' | 'center' | 'right';
type TextBgStyle = 'none' | 'solid' | 'translucent';
type TextFontKey = 'outfit' | 'roboto' | 'serif' | 'mono';
type CanvasBackground = 'plain' | 'grid' | 'lined';
type PaperTone = 'light' | 'dark';
type ActivePopover =
  | 'none'
  | 'pointer'
  | 'brush'
  | 'eraser'
  | 'shape'
  | 'color'
  | 'bg'
  | 'more'
  | 'layers'
  | 'style'
  | 'actions'
  | 'optLine'
  | 'optWeight'
  | 'optFill'
  | 'optArrow'
  | 'optTextSize';
type SidebarTab = 'style' | 'layers';
type SubPopover = 'none' | 'line' | 'weight' | 'fill' | 'arrow' | 'color' | 'text' | 'snap';

interface FloatingPopoverAnchor {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
}

const RAIL_PINNED_STORAGE_KEYS = {
  portrait: 'notey_draw_rail_pinned_portrait',
  studio: 'notey_draw_rail_pinned_studio',
} as const;

function readStoredRailPinned(isStudio: boolean): boolean {
  const fallback = isStudio;
  if (typeof window === 'undefined') return fallback;
  try {
    const key = isStudio ? RAIL_PINNED_STORAGE_KEYS.studio : RAIL_PINNED_STORAGE_KEYS.portrait;
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage access errors in private/restricted environments.
  }
  return fallback;
}

function writeStoredRailPinned(isStudio: boolean, pinned: boolean) {
  if (typeof window === 'undefined') return;
  try {
    const key = isStudio ? RAIL_PINNED_STORAGE_KEYS.studio : RAIL_PINNED_STORAGE_KEYS.portrait;
    window.localStorage.setItem(key, pinned ? 'true' : 'false');
  } catch {
    // Ignore storage access errors.
  }
}

interface LayoutMode {
  isStudioLayout: boolean;
  isWideStudio: boolean;
  isShortLandscape: boolean;
}

function readLayoutMode(): LayoutMode {
  if (typeof window === 'undefined') {
    return { isStudioLayout: false, isWideStudio: false, isShortLandscape: false };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isLandscape = w > h;
  return {
    isStudioLayout: isLandscape || w >= 768,
    isWideStudio: w >= 1024,
    isShortLandscape: isLandscape && h <= 500,
  };
}

interface Point {
  x: number;
  y: number;
  t: number;
}

interface DrawingLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0.1 - 1
}

type DrawingOp =
  | {
      kind: 'stroke';
      layerId: string;
      groupId?: string;
      tool: BrushKind | 'eraser';
      color: string;
      size: number;
      lineStyle?: LineStyle;
      opacity: number;
      points: Point[];
    }
  | {
      kind: 'shape';
      layerId: string;
      groupId?: string;
      rotation?: number;
      tool: ShapeKind;
      color: string;
      size: number;
      lineStyle?: LineStyle;
      opacity: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      filled: boolean;
      fillMode?: ShapeFillMode;
      arrowHeads?: ArrowHeadMode;
      label?: string;
    }
  | {
      kind: 'dimension';
      layerId: string;
      groupId?: string;
      color: string;
      size: number;
      lineStyle?: LineStyle;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      label: string;
    }
  | {
      kind: 'text';
      layerId: string;
      groupId?: string;
      rotation?: number;
      text: string;
      x: number;
      y: number;
      color: string;
      fontSize: number;
      bold: boolean;
      underline?: boolean;
      align?: TextAlign;
      bgStyle?: TextBgStyle;
      fontFamily?: TextFontKey;
      maxWidth?: number;
    }
  | {
      kind: 'image';
      layerId: string;
      groupId?: string;
      rotation?: number;
      assetId?: string;
      image: HTMLImageElement;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      kind: 'clear';
      layerId: string;
    };

interface TextDraft {
  x: number;
  y: number;
  text: string;
  maxWidth?: number;
  rotation?: number;
}

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawingInitialImage {
  noteId: string;
  attachment: NoteAttachment;
  blob: Blob;
  key: string;
}

interface DimensionDraft {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  groupWithIndices?: number[];
}

interface ShapeLabelDraft {
  opIndex: number;
  tool: ShapeKind;
  label: string;
}

interface PendingImage {
  assetId?: string;
  assetDataUrl?: string;
  assetMimeType?: string;
  image: HTMLImageElement;
  previewUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  aspect: number;
}

interface PasteMenuState {
  screenX: number;
  screenY: number;
  canvasX: number;
  canvasY: number;
}

interface MarqueeBox {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
type SelectionHandle = 'move' | ResizeCorner | 'p1' | 'p2' | 'rotate';

interface ObjectSnapAnchor {
  x: number;
  y: number;
  sourceBounds: NormalizedRect;
  kind: 'corner' | 'edge';
  isGroup: boolean;
}

interface EndpointSnapResult {
  x: number;
  y: number;
  snappedAnchor: ObjectSnapAnchor | null;
}

interface SelectionBounds {
  kind: 'box' | 'endpoints';
  x: number;
  y: number;
  width: number;
  height: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

interface DrawingPadModalProps {
  open: boolean;
  notepadName: string;
  mode?: 'note' | 'design';
  initialDraft?: DesignDraftPayload | null;
  initialImage?: DrawingInitialImage | null;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
  onSave?: (file: File, caption: string) => Promise<void>;
  onSaveOverImage?: (
    file: File,
    target: { noteId: string; attachment: NoteAttachment }
  ) => Promise<void>;
  onSaveAsNewImage?: (
    file: File,
    caption: string,
    target: { noteId: string; attachment: NoteAttachment }
  ) => Promise<void>;
  onSaveDraft?: (payload: DesignDraftPayload, previewBlob: Blob) => Promise<void>;
  onPublishDesign?: (payload: DesignDraftPayload, exportedPngFile: File) => Promise<void>;
  onClose: () => void;
}

const SWATCH_COLORS = [
  '#203151', // Navy
  '#121212', // Charcoal Ink
  '#F4F0E8', // Chalk
  '#9E473E', // Clay Red
  '#D97706', // Amber
  '#FFCB15', // Gold
  '#2B6353', // Forest Sage
  '#2E5A88', // Slate Blue
  '#5A4D7C', // Plum
  '#6B7280', // Cool Grey
] as const;

const FONT_SIZE_PRESETS = [
  { label: 'S', size: 28 },
  { label: 'M', size: 42 },
  { label: 'L', size: 60 },
  { label: 'XL', size: 84 },
] as const;

const TEXT_FONT_OPTIONS: ReadonlyArray<{ id: TextFontKey; label: string; css: string }> = [
  { id: 'outfit', label: 'Outfit', css: '"Outfit", ui-sans-serif, system-ui, sans-serif' },
  { id: 'roboto', label: 'Roboto', css: '"Roboto", Arial, ui-sans-serif, system-ui, sans-serif' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", ui-serif, serif' },
  { id: 'mono', label: 'Mono', css: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace' },
];

function getTextFontCss(fontKey?: TextFontKey): string {
  return (
    TEXT_FONT_OPTIONS.find((opt) => opt.id === fontKey)?.css ||
    TEXT_FONT_OPTIONS[0].css
  );
}

function getContrastingTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '#FFFFFF';
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#121212' : '#FFFFFF';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  fontSize: number,
  maxWidth?: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  if (!maxWidth || maxWidth <= 20) return paragraphs;
  const out: string[] = [];
  const measure = (s: string) => (ctx ? ctx.measureText(s).width : s.length * fontSize * 0.56);
  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const part of words) {
      const candidate = current + part;
      if (current.length > 0 && measure(candidate) > maxWidth) {
        out.push(current.trimEnd());
        current = part.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current.length > 0) out.push(current);
  }
  return out.length > 0 ? out : [''];
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const MAX_HISTORY_OPS = 120;

function formatDrawingFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `drawing-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
}

function getPaperColors(tone: PaperTone) {
  if (tone === 'dark') {
    return {
      fill: '#18181A',
      grid: 'rgba(244, 240, 232, 0.08)',
      gridMajor: 'rgba(244, 240, 232, 0.14)',
      line: 'rgba(244, 240, 232, 0.11)',
      margin: 'rgba(255, 203, 21, 0.18)',
    };
  }
  return {
    fill: '#FFFDF9',
    grid: 'rgba(32, 49, 81, 0.075)',
    gridMajor: 'rgba(32, 49, 81, 0.14)',
    line: 'rgba(32, 49, 81, 0.11)',
    margin: 'rgba(158, 71, 62, 0.22)',
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bg: CanvasBackground,
  tone: PaperTone,
  gridStep = 40
) {
  const palette = getPaperColors(tone);
  ctx.fillStyle = palette.fill;
  ctx.fillRect(0, 0, width, height);

  if (bg === 'grid') {
    const step = Math.max(16, Math.min(120, gridStep || 40));
    ctx.lineWidth = 1;
    for (let x = step; x < width; x += step) {
      ctx.strokeStyle = x % (step * 4) === 0 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.strokeStyle = y % (step * 4) === 0 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  } else if (bg === 'lined') {
    const step = 52;
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = palette.line;
    for (let y = step * 2; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = palette.margin;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(116.5, 0);
    ctx.lineTo(116.5, height);
    ctx.stroke();
  }
}

const GRID_SIZE_OPTIONS = [20, 40, 80] as const;
const BUILD_PRESET_LAYER_NAMES = [
  'Structure / Studs',
  'Cabling / AV',
  'Trim / Cabinetry',
  'Dimensions & Notes',
] as const;

function snapCoordToGrid(value: number, gridSize: number): number {
  const step = Math.max(10, gridSize);
  return Math.round(value / step) * step;
}

function snapEndpointToAngle(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: x2, y: y2 };
  const step = Math.PI / 12; // 15 deg increments (0, 15, 30, 45, 90, etc.)
  const snappedAngle = Math.round(Math.atan2(dy, dx) / step) * step;
  return {
    x: x1 + Math.cos(snappedAngle) * dist,
    y: y1 + Math.sin(snappedAngle) * dist,
  };
}

function rotatePoint(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angle: number
): { x: number; y: number } {
  if (Math.abs(angle) < 1e-6) return { x: px, y: py };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

function normalizeAngleRad(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a <= -Math.PI) a += Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  return Math.abs(a) < 1e-5 ? 0 : a;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not encode image asset.'));
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read image asset.'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load saved image layer.'));
    img.src = src;
  });
}

function renderStrokeOp(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawingOp, { kind: 'stroke' }>
) {
  if (op.points.length === 0) return;

  ctx.save();
  if (op.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  } else if (op.tool === 'marker') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = op.opacity;
    ctx.strokeStyle = op.color;
    ctx.fillStyle = op.color;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'round';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = op.opacity;
    ctx.strokeStyle = op.color;
    ctx.fillStyle = op.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  if (op.points.length === 1) {
    const p = op.points[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, op.size / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const strokeLineStyle: LineStyle = op.tool === 'eraser' ? 'solid' : op.lineStyle || 'solid';
  if (op.tool !== 'eraser') {
    applyLineStyleDash(ctx, strokeLineStyle, op.size);
  }

  if (op.tool === 'brush' && strokeLineStyle === 'solid') {
    // Velocity-sensitive tapered calligraphy/brush segments.
    let prevWidth = op.size;
    for (let i = 1; i < op.points.length; i++) {
      const p0 = op.points[i - 1];
      const p1 = op.points[i];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist = Math.hypot(dx, dy);
      const dt = Math.max(1, p1.t - p0.t);
      const velocity = dist / dt; // px per ms
      const targetWidth = Math.max(
        op.size * 0.28,
        Math.min(op.size * 1.25, op.size * (1.2 - velocity * 0.42))
      );
      const smoothWidth = prevWidth * 0.65 + targetWidth * 0.35;
      prevWidth = smoothWidth;
      ctx.lineWidth = smoothWidth;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.lineWidth = op.size;
  ctx.beginPath();
  ctx.moveTo(op.points[0].x, op.points[0].y);
  for (let i = 1; i < op.points.length - 1; i++) {
    const midX = (op.points[i].x + op.points[i + 1].x) / 2;
    const midY = (op.points[i].y + op.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(op.points[i].x, op.points[i].y, midX, midY);
  }
  const last = op.points[op.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

const LINE_STYLE_OPTIONS: ReadonlyArray<{ id: LineStyle; label: string; title: string }> = [
  { id: 'solid', label: 'Solid', title: 'Solid line' },
  { id: 'dashed', label: 'Dashed', title: 'Dashed line' },
  { id: 'dotted', label: 'Dotted', title: 'Dotted line' },
];

const PICKER_FILL_MODES: ReadonlyArray<{ id: ShapeFillMode; label: string; title: string }> = [
  { id: 'none', label: 'Clear', title: 'No fill' },
  { id: 'hatch', label: 'Hatch', title: 'Diagonal hatch fill' },
  { id: 'solid', label: 'Solid', title: 'Solid fill' },
];

const LINE_WEIGHT_PRESETS = [2, 4, 6, 10] as const;

const hatchPatternCache = new Map<string, CanvasPattern | null>();

function getOpLineStyle(op: { lineStyle?: LineStyle; tool?: string }): LineStyle {
  if (op.lineStyle === 'solid' || op.lineStyle === 'dashed' || op.lineStyle === 'dotted') {
    return op.lineStyle;
  }
  return op.tool === 'dashed_line' ? 'dashed' : 'solid';
}

function computeCornerResizeBounds(
  anchorX: number,
  anchorY: number,
  rawMoveX: number,
  rawMoveY: number,
  origW: number,
  origH: number,
  corner: ResizeCorner,
  minDim: number,
  keepAspect: boolean,
  maxW?: number
): { x: number; y: number; width: number; height: number } {
  const isLeft = corner === 'nw' || corner === 'sw';
  const isTop = corner === 'nw' || corner === 'ne';

  if (!keepAspect) {
    let x = isLeft ? Math.min(anchorX - minDim, rawMoveX) : anchorX;
    let width = isLeft ? Math.max(minDim, anchorX - x) : Math.max(minDim, rawMoveX - anchorX);
    if (maxW !== undefined && width > maxW) {
      width = maxW;
      x = isLeft ? anchorX - width : anchorX;
    }
    const y = isTop ? Math.min(anchorY - minDim, rawMoveY) : anchorY;
    const height = isTop ? Math.max(minDim, anchorY - y) : Math.max(minDim, rawMoveY - anchorY);
    return { x, y, width, height };
  }

  const rawW = isLeft ? anchorX - rawMoveX : rawMoveX - anchorX;
  const rawH = isTop ? anchorY - rawMoveY : rawMoveY - anchorY;
  const safeW = Math.max(1, origW);
  const safeH = Math.max(1, origH);
  const minScale = Math.max(minDim / safeW, minDim / safeH);
  const scaleX = rawW / safeW;
  const scaleY = rawH / safeH;
  const chosenScale = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
  let uniformScale = Math.max(minScale, chosenScale);
  if (maxW !== undefined && safeW * uniformScale > maxW) {
    uniformScale = Math.max(minScale, maxW / safeW);
  }
  const width = safeW * uniformScale;
  const height = safeH * uniformScale;
  const x = isLeft ? anchorX - width : anchorX;
  const y = isTop ? anchorY - height : anchorY;
  return { x, y, width, height };
}

function applyLineStyleDash(
  ctx: CanvasRenderingContext2D,
  style: LineStyle,
  lineWidth: number
) {
  const w = Math.max(1.5, lineWidth);
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(10, w * 2.8), Math.max(7, w * 1.8)]);
  } else if (style === 'dotted') {
    ctx.setLineDash([Math.max(0.5, w * 0.2), Math.max(6, w * 2.1)]);
  } else {
    ctx.setLineDash([]);
  }
}

function renderLineStyleGlyphSvg(style: LineStyle) {
  if (style === 'dashed') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <line x1="3" y1="12" x2="7.5" y2="12" />
        <line x1="10" y1="12" x2="14" y2="12" />
        <line x1="16.5" y1="12" x2="21" y2="12" />
      </svg>
    );
  }
  if (style === 'dotted') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="currentColor">
        <circle cx="4.5" cy="12" r="1.35" />
        <circle cx="9.5" cy="12" r="1.35" />
        <circle cx="14.5" cy="12" r="1.35" />
        <circle cx="19.5" cy="12" r="1.35" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <line x1="3.5" y1="12" x2="20.5" y2="12" />
    </svg>
  );
}

function getHatchPattern(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const cached = hatchPatternCache.get(color);
  if (cached !== undefined) return cached;
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.strokeStyle = color;
  tctx.lineWidth = 2;
  tctx.lineCap = 'square';
  tctx.beginPath();
  tctx.moveTo(-4, 16);
  tctx.lineTo(16, -4);
  tctx.moveTo(4, 24);
  tctx.lineTo(24, 4);
  tctx.stroke();
  const pat = ctx.createPattern(tile, 'repeat');
  if (hatchPatternCache.size > 40) hatchPatternCache.clear();
  hatchPatternCache.set(color, pat);
  return pat;
}

function getShapeFillMode(op: { filled: boolean; fillMode?: ShapeFillMode }): ShapeFillMode {
  if (
    op.fillMode === 'none' ||
    op.fillMode === 'soft' ||
    op.fillMode === 'hatch' ||
    op.fillMode === 'solid'
  ) {
    return op.fillMode;
  }
  return op.filled ? 'hatch' : 'none';
}

function getArrowHeadMode(op: {
  tool: ShapeKind;
  arrowHeads?: ArrowHeadMode;
}): ArrowHeadMode {
  if (op.arrowHeads === 'end' || op.arrowHeads === 'both' || op.arrowHeads === 'start') {
    return op.arrowHeads;
  }
  return op.tool === 'double_arrow' ? 'both' : 'end';
}

function nextShapeFillMode(mode: ShapeFillMode): ShapeFillMode {
  if (mode === 'none') return 'hatch';
  if (mode === 'hatch' || mode === 'soft') return 'solid';
  return 'none';
}

function formatShapeFillLabel(mode: ShapeFillMode): string {
  if (mode === 'hatch') return 'Hatch';
  if (mode === 'soft') return 'Soft';
  if (mode === 'solid') return 'Solid';
  return 'Clear';
}

function isHexColorLight(hex: string): boolean {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

function renderFillModeGlyphSvg(mode: ShapeFillMode) {
  if (mode === 'none') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <circle cx="12" cy="12" r="7.5" />
        <line x1="6.7" y1="17.3" x2="17.3" y2="6.7" />
      </svg>
    );
  }
  if (mode === 'solid') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="currentColor">
        <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
      <line x1="5.5" y1="11" x2="11" y2="5.5" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="5.5" y1="16" x2="16" y2="5.5" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="8" y1="18.5" x2="18.5" y2="8" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="13" y1="18.5" x2="18.5" y2="13" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angle: number,
  headLen: number
) {
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(
    tipX - headLen * Math.cos(angle - Math.PI / 6),
    tipY - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    tipX - headLen * Math.cos(angle + Math.PI / 6),
    tipY - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
}

function applyShapeFillPath(
  ctx: CanvasRenderingContext2D,
  fillMode: ShapeFillMode,
  softAlpha: number,
  baseOpacity: number,
  drawFill: () => void
) {
  if (fillMode === 'none') return;
  if (fillMode === 'hatch') {
    const prevFill = ctx.fillStyle;
    const strokeCol = typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '#203151';
    const pat = getHatchPattern(ctx, strokeCol);
    if (pat) {
      ctx.globalAlpha = Math.min(0.55, baseOpacity);
      ctx.fillStyle = pat;
      drawFill();
      ctx.fillStyle = prevFill;
      ctx.globalAlpha = baseOpacity;
      return;
    }
  }
  ctx.globalAlpha = fillMode === 'solid' ? baseOpacity : Math.min(softAlpha, baseOpacity);
  drawFill();
  ctx.globalAlpha = baseOpacity;
}

function renderShapeOp(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawingOp, { kind: 'shape' }>
) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = op.opacity;
  ctx.strokeStyle = op.color;
  ctx.fillStyle = op.color;
  ctx.lineWidth = op.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const resolvedLineStyle = getOpLineStyle(op);
  applyLineStyleDash(ctx, resolvedLineStyle, op.size);

  const fillMode = getShapeFillMode(op);
  const detailStroke =
    fillMode === 'solid'
      ? isHexColorLight(op.color)
        ? '#18181A'
        : '#FFFDF9'
      : op.color;

  const { x1, y1, x2, y2 } = op;
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const w = Math.abs(x2 - x1);
  const h = Math.abs(y2 - y1);

  if (op.tool === 'line' || op.tool === 'dashed_line') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (op.tool === 'arrow' || op.tool === 'double_arrow') {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(16, op.size * (op.tool === 'double_arrow' ? 3.6 : 3.8));
    const headMode = getArrowHeadMode(op);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (headMode === 'end' || headMode === 'both') {
      drawArrowHead(ctx, x2, y2, angle, headLen);
    }
    if (headMode === 'start' || headMode === 'both') {
      drawArrowHead(ctx, x1, y1, angle + Math.PI, headLen);
    }
  } else if (op.tool === 'rect') {
    applyShapeFillPath(ctx, fillMode, 0.24, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
  } else if (op.tool === 'rounded_rect') {
    const r = Math.min(28, w * 0.16, h * 0.16);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.24, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'circle') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = w / 2;
    const ry = h / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    applyShapeFillPath(ctx, fillMode, 0.24, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    applyShapeFillPath(ctx, fillMode, 0.24, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'stud_wall') {
    applyShapeFillPath(ctx, fillMode, 0.14, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    const studCount = Math.max(2, Math.min(8, Math.round(w / 90)));
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.5, op.size * 0.75);
    const topPlate = Math.min(h * 0.14, Math.max(8, op.size * 2.2));
    ctx.beginPath();
    if (h > 48) {
      ctx.moveTo(x, y + topPlate);
      ctx.lineTo(x + w, y + topPlate);
      ctx.moveTo(x, y + h - topPlate);
      ctx.lineTo(x + w, y + h - topPlate);
    }
    const yStart = h > 48 ? y + topPlate : y;
    const yEnd = h > 48 ? y + h - topPlate : y + h;
    for (let i = 1; i < studCount; i++) {
      const sx = x + (w * i) / studCount;
      ctx.moveTo(sx, yStart);
      ctx.lineTo(sx, yEnd);
    }
    ctx.stroke();
  } else if (op.tool === 'l_bracket') {
    const leg = Math.max(16, Math.min(w * 0.34, h * 0.34));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + leg, y);
    ctx.lineTo(x + leg, y + h - leg);
    ctx.lineTo(x + w, y + h - leg);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'shelf_unit') {
    applyShapeFillPath(ctx, fillMode, 0.16, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    const bays = Math.max(2, Math.min(6, Math.round(h / 70)));
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.5, op.size * 0.8);
    ctx.beginPath();
    for (let i = 1; i < bays; i++) {
      const sy = y + (h * i) / bays;
      ctx.moveTo(x, sy);
      ctx.lineTo(x + w, sy);
    }
    ctx.stroke();
  } else if (op.tool === 'cabinet_doors') {
    applyShapeFillPath(ctx, fillMode, 0.18, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = detailStroke;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w / 2, y + h);
    const handleH = Math.min(h * 0.28, 36);
    const handleOffset = Math.max(10, Math.min(24, w * 0.08));
    const hy1 = y + h * 0.5 - handleH / 2;
    const hy2 = hy1 + handleH;
    ctx.moveTo(x + w / 2 - handleOffset, hy1);
    ctx.lineTo(x + w / 2 - handleOffset, hy2);
    ctx.moveTo(x + w / 2 + handleOffset, hy1);
    ctx.lineTo(x + w / 2 + handleOffset, hy2);
    ctx.stroke();
  } else if (op.tool === 'tv_screen') {
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    const bezel = Math.max(8, Math.min(w * 0.06, h * 0.08));
    if (w > bezel * 4 && h > bezel * 4) {
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = Math.max(1.5, op.size * 0.6);
      ctx.strokeRect(x + bezel, y + bezel, w - bezel * 2, h - bezel * 2);
      ctx.globalAlpha = op.opacity * (fillMode === 'solid' ? 0.55 : 0.35);
      ctx.beginPath();
      ctx.moveTo(x + bezel, y + bezel);
      ctx.lineTo(x + w - bezel, y + h - bezel);
      ctx.moveTo(x + w - bezel, y + bezel);
      ctx.lineTo(x + bezel, y + h - bezel);
      ctx.stroke();
    }
  } else if (op.tool === 'soundbar') {
    const r = Math.min(h / 2, 24);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.strokeStyle = detailStroke;
    const dr = Math.max(3, Math.min(h * 0.24, w * 0.05));
    for (const frac of [0.22, 0.5, 0.78]) {
      ctx.beginPath();
      ctx.arc(x + w * frac, y + h / 2, dr, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (op.tool === 'speaker') {
    const r = Math.min(14, w * 0.12, h * 0.12);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.2, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.strokeStyle = detailStroke;
    const tweeterR = Math.max(4, Math.min(w * 0.18, h * 0.1));
    const wooferR = Math.max(8, Math.min(w * 0.32, h * 0.22));
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h * 0.3, tweeterR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h * 0.68, wooferR, 0, Math.PI * 2);
    ctx.stroke();
  } else if (op.tool === 'elbow_connector') {
    const midX = (x1 + x2) / 2;
    const cornerR = Math.min(20, Math.abs(x2 - x1) * 0.25, Math.abs(y2 - y1) * 0.35);
    const headLen = Math.max(15, op.size * 3.4);
    const headMode = getArrowHeadMode(op);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    if (cornerR > 2) {
      ctx.arcTo(midX, y1, midX, y2, cornerR);
      ctx.arcTo(midX, y2, x2, y2, cornerR);
    } else {
      ctx.lineTo(midX, y1);
      ctx.lineTo(midX, y2);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const isVerticalOnly = Math.abs(x2 - x1) < 1;
    const endAngle = isVerticalOnly
      ? y2 >= y1
        ? Math.PI / 2
        : -Math.PI / 2
      : x2 >= midX
        ? 0
        : Math.PI;
    const startAngle = isVerticalOnly
      ? y2 >= y1
        ? -Math.PI / 2
        : Math.PI / 2
      : x1 <= midX
        ? Math.PI
        : 0;
    if (headMode === 'end' || headMode === 'both') {
      drawArrowHead(ctx, x2, y2, endAngle, headLen);
    }
    if (headMode === 'start' || headMode === 'both') {
      drawArrowHead(ctx, x1, y1, startAngle, headLen);
    }
  } else if (op.tool === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'callout_bubble') {
    const tailH = Math.max(14, Math.min(34, h * 0.24));
    const bodyH = Math.max(24, h - tailH);
    const r = Math.min(18, w * 0.14, bodyH * 0.28);
    const tailX = x + Math.min(Math.max(r + 12, w * 0.24), w - r - 12);
    const tailW = Math.max(16, Math.min(32, w * 0.14));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + bodyH - r);
    ctx.quadraticCurveTo(x + w, y + bodyH, x + w - r, y + bodyH);
    ctx.lineTo(tailX + tailW * 0.55, y + bodyH);
    ctx.lineTo(tailX - tailW * 0.45, y + h);
    ctx.lineTo(tailX - tailW * 0.15, y + bodyH);
    ctx.lineTo(x + r, y + bodyH);
    ctx.quadraticCurveTo(x, y + bodyH, x, y + bodyH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fill());
    ctx.stroke();
  } else if (op.tool === 'post_pillar') {
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.4, op.size * 0.65);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
  } else if (op.tool === 'beam_rafter') {
    applyShapeFillPath(ctx, fillMode, 0.2, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    const flange = Math.max(6, Math.min(18, h * 0.22));
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.4, op.size * 0.65);
    ctx.beginPath();
    ctx.moveTo(x, y + flange);
    ctx.lineTo(x + w, y + flange);
    ctx.moveTo(x, y + h - flange);
    ctx.lineTo(x + w, y + h - flange);
    ctx.stroke();
  } else if (op.tool === 'diagonal_brace') {
    applyShapeFillPath(ctx, fillMode, 0.14, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(2, op.size * 1.15);
    ctx.beginPath();
    ctx.moveTo(x + 4, y + h - 4);
    ctx.lineTo(x + w - 4, y + 4);
    ctx.stroke();
  } else if (op.tool === 'sheet_panel') {
    applyShapeFillPath(ctx, fillMode, 0.18, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.save();
    ctx.strokeStyle = detailStroke;
    ctx.globalAlpha = op.opacity * 0.45;
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = Math.max(1.2, op.size * 0.5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.restore();
  } else if (op.tool === 'footing_anchor') {
    ctx.save();
    ctx.setLineDash([10, 7]);
    applyShapeFillPath(ctx, fillMode, 0.14, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    const padX = w * 0.25;
    const padY = h * 0.25;
    ctx.strokeStyle = detailStroke;
    ctx.strokeRect(x + padX, y + padY, w - padX * 2, h - padY * 2);
    ctx.fillStyle = detailStroke;
    const boltR = Math.max(2.5, Math.min(5, Math.min(w, h) * 0.035));
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, boltR, 0, Math.PI * 2);
    ctx.fill();
  } else if (op.tool === 'wall_segment') {
    // UK cavity/masonry wall convention
    applyShapeFillPath(ctx, fillMode, 0.24, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.save();
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.2, op.size * 0.45);
    ctx.globalAlpha = op.opacity * 0.55;
    if (w >= h) {
      ctx.beginPath();
      ctx.setLineDash([10, 8]);
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + w, y + h / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const step = Math.max(24, h * 0.75);
      ctx.beginPath();
      for (let hx = x + step * 0.5; hx < x + w - 4; hx += step) {
        ctx.moveTo(hx, y);
        ctx.lineTo(Math.max(x, hx - h * 0.42), y + h / 2);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.setLineDash([10, 8]);
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w / 2, y + h);
      ctx.stroke();
      ctx.setLineDash([]);
      const step = Math.max(24, w * 0.75);
      ctx.beginPath();
      for (let hy = y + step * 0.5; hy < y + h - 4; hy += step) {
        ctx.moveTo(x, hy);
        ctx.lineTo(x + w / 2, Math.max(y, hy - w * 0.42));
      }
      ctx.stroke();
    }
    ctx.restore();
  } else if (op.tool === 'archway_opening') {
    const lineW = Math.max(2, op.size);
    ctx.lineWidth = lineW;
    ctx.beginPath();
    if (w >= h) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + h);
      ctx.moveTo(x + w, y);
      ctx.lineTo(x + w, y + h);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = Math.max(1.5, op.size * 0.65);
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.2);
      ctx.lineTo(x + w, y + h * 0.2);
      ctx.moveTo(x, y + h * 0.8);
      ctx.lineTo(x + w, y + h * 0.8);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = Math.max(1.5, op.size * 0.65);
      ctx.beginPath();
      ctx.moveTo(x + w * 0.2, y);
      ctx.lineTo(x + w * 0.2, y + h);
      ctx.moveTo(x + w * 0.8, y);
      ctx.lineTo(x + w * 0.8, y + h);
      ctx.stroke();
      ctx.restore();
    }
  } else if (op.tool === 'steps_stairs') {
    applyShapeFillPath(ctx, fillMode, 0.14, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.3, op.size * 0.55);
    const horizontalRun = w > h * 1.25;
    if (horizontalRun) {
      const steps = Math.max(3, Math.min(16, Math.round(w / 34)));
      ctx.beginPath();
      for (let i = 1; i < steps; i++) {
        const tx = x + (w * i) / steps;
        ctx.moveTo(tx, y);
        ctx.lineTo(tx, y + h);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 14, y + h / 2);
      ctx.lineTo(x + w - 16, y + h / 2);
      ctx.stroke();
      drawArrowHead(ctx, x + w - 12, y + h / 2, 0, Math.max(12, Math.min(20, h * 0.2)));
    } else {
      const steps = Math.max(3, Math.min(16, Math.round(h / 34)));
      ctx.beginPath();
      for (let i = 1; i < steps; i++) {
        const ty = y + (h * i) / steps;
        ctx.moveTo(x, ty);
        ctx.lineTo(x + w, ty);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y + h - 14);
      ctx.lineTo(x + w / 2, y + 16);
      ctx.stroke();
      drawArrowHead(ctx, x + w / 2, y + 12, -Math.PI / 2, Math.max(12, Math.min(20, w * 0.2)));
    }
  } else if (op.tool === 'footprint_zone') {
    const r = Math.min(14, w * 0.08, h * 0.08);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.14, op.opacity, () => ctx.fill());
    ctx.save();
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.restore();
  } else if (op.tool === 'outlet') {
    // UK BS 1363 twin 3-pin switched socket faceplate
    const r = Math.min(14, w * 0.12, h * 0.18);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.18, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.strokeStyle = detailStroke;
    ctx.fillStyle = detailStroke;
    const isTwin = w >= h * 1.15;
    const socketCenters = isTwin
      ? [
          { cx: x + w * 0.27, cy: y + h * 0.56 },
          { cx: x + w * 0.73, cy: y + h * 0.56 },
        ]
      : [{ cx: x + w * 0.5, cy: y + h * 0.56 }];
    const unit = Math.max(6, Math.min(isTwin ? w * 0.14 : w * 0.26, h * 0.24));
    for (const { cx, cy } of socketCenters) {
      // Top vertical rectangular earth pin slot
      ctx.fillRect(cx - unit * 0.16, cy - unit * 1.02, unit * 0.32, unit * 0.68);
      // Lower left neutral & lower right live horizontal rectangular pin slots
      ctx.fillRect(cx - unit * 0.88, cy + unit * 0.22, unit * 0.58, unit * 0.28);
      ctx.fillRect(cx + unit * 0.3, cy + unit * 0.22, unit * 0.58, unit * 0.28);
    }
    // Rocker switch indicator(s)
    const swW = Math.max(5, Math.min(14, w * (isTwin ? 0.065 : 0.12)));
    const swH = Math.max(7, Math.min(18, h * 0.2));
    ctx.lineWidth = Math.max(1.2, op.size * 0.45);
    if (isTwin) {
      ctx.strokeRect(x + w * 0.43 - swW / 2, y + h * 0.22 - swH / 2, swW, swH);
      ctx.strokeRect(x + w * 0.57 - swW / 2, y + h * 0.22 - swH / 2, swW, swH);
    } else {
      ctx.strokeRect(x + w * 0.74 - swW / 2, y + h * 0.22 - swH / 2, swW, swH);
    }
  } else if (op.tool === 'cable_conduit') {
    // UK junction box & conduit stubs
    const boxSize = Math.max(24, Math.min(w * 0.5, h * 0.76));
    const bx = x + (w - boxSize) / 2;
    const by = y + (h - boxSize) / 2;
    ctx.beginPath();
    ctx.moveTo(x, y + h / 2);
    ctx.lineTo(bx, y + h / 2);
    ctx.moveTo(bx + boxSize, y + h / 2);
    ctx.lineTo(x + w, y + h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(bx, by, boxSize, boxSize, Math.min(10, boxSize * 0.16));
    applyShapeFillPath(ctx, fillMode, 0.2, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.fillStyle = detailStroke;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, Math.max(3, boxSize * 0.09), 0, Math.PI * 2);
    ctx.fill();
  } else if (op.tool === 'light_fixture') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = Math.max(10, Math.min(w, h) * 0.3);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    applyShapeFillPath(ctx, fillMode, 0.22, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.4, op.size * 0.65);
    const d = r * 0.7;
    ctx.beginPath();
    ctx.moveTo(cx - d, cy - d);
    ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d);
    ctx.lineTo(cx - d, cy + d);
    ctx.stroke();
    ctx.strokeStyle = op.color;
    const outerR = Math.min(w, h) * 0.48;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy - outerR);
    ctx.moveTo(cx, cy + r);
    ctx.lineTo(cx, cy + outerR);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx - outerR, cy);
    ctx.moveTo(cx + r, cy);
    ctx.lineTo(cx + outerR, cy);
    ctx.stroke();
  } else if (op.tool === 'mounting_plate') {
    const r = Math.min(12, w * 0.1, h * 0.1);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    applyShapeFillPath(ctx, fillMode, 0.18, op.opacity, () => ctx.fill());
    ctx.stroke();
    const insetX = Math.max(12, w * 0.14);
    const insetY = Math.max(12, h * 0.18);
    const holeR = Math.max(3, Math.min(8, Math.min(w, h) * 0.065));
    ctx.fillStyle = detailStroke;
    for (const [hx, hy] of [
      [x + insetX, y + insetY],
      [x + w - insetX, y + insetY],
      [x + insetX, y + h - insetY],
      [x + w - insetX, y + h - insetY],
    ]) {
      ctx.beginPath();
      ctx.arc(hx, hy, holeR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (op.tool === 'cutout_marker') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = Math.max(8, w * 0.36);
    const ry = Math.max(8, h * 0.36);
    ctx.save();
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    applyShapeFillPath(ctx, fillMode, 0.16, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.2, op.size * 0.5);
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + w, cy);
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + h);
    ctx.stroke();
  } else if (op.tool === 'router_hub') {
    const boxY = y + h * 0.35;
    const boxH = h * 0.65;
    ctx.beginPath();
    ctx.roundRect(x, boxY, w, boxH, Math.min(12, w * 0.08));
    applyShapeFillPath(ctx, fillMode, 0.2, op.opacity, () => ctx.fill());
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w * 0.24, boxY);
    ctx.lineTo(x + w * 0.24, y);
    ctx.moveTo(x + w * 0.76, boxY);
    ctx.lineTo(x + w * 0.76, y);
    ctx.stroke();
    ctx.fillStyle = detailStroke;
    const dotR = Math.max(2.5, Math.min(5, w * 0.025));
    for (const fx of [0.22, 0.38, 0.54]) {
      ctx.beginPath();
      ctx.arc(x + w * fx, boxY + boxH * 0.5, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (op.tool === 'door_swing') {
    const r = Math.max(16, Math.min(w, h));
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = Math.max(1.5, op.size * 0.65);
    ctx.beginPath();
    ctx.arc(x, y + r, r, -Math.PI / 2, 0);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = op.opacity * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.lineTo(x + r, y + r);
    ctx.stroke();
  } else if (op.tool === 'window_frame') {
    applyShapeFillPath(ctx, fillMode, 0.18, op.opacity, () => ctx.fillRect(x, y, w, h));
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = detailStroke;
    ctx.lineWidth = Math.max(1.5, op.size * 0.65);
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.5);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.moveTo(x + w * 0.5, y);
    ctx.lineTo(x + w * 0.5, y + h);
    ctx.stroke();
  }

  // Optional inline label for callout bubbles, zones, cutouts, beams, boards, walls & mounting plates
  if (op.label && op.label.trim()) {
    const text = op.label.trim();
    const isCallout = op.tool === 'callout_bubble';
    const labelCenterX = x + w / 2;
    const labelCenterY = isCallout ? y + Math.max(18, h - Math.max(14, Math.min(34, h * 0.24))) / 2 : y + h / 2;
    const fontSize = Math.max(14, Math.min(24, Math.round(Math.min(w * 0.11, h * 0.32))));
    ctx.save();
    ctx.font = `600 ${fontSize}px "Outfit", ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const padX = 10;
    const metrics = ctx.measureText(text);
    const pillW = Math.min(Math.max(metrics.width + padX * 2, 44), Math.max(60, w - 12));
    const pillH = fontSize + 12;
    const needsBadge = !isCallout && fillMode !== 'solid';
    if (needsBadge) {
      const lightInk = isHexColorLight(op.color);
      ctx.fillStyle = lightInk ? '#18181A' : '#FFFDF9';
      ctx.strokeStyle = op.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(labelCenterX - pillW / 2, labelCenterY - pillH / 2, pillW, pillH, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = op.color;
    } else {
      ctx.fillStyle = detailStroke;
    }
    ctx.fillText(text, labelCenterX, labelCenterY + 0.5, Math.max(36, pillW - 10));
    ctx.restore();
  }

  ctx.restore();
}

function renderTextOp(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawingOp, { kind: 'text' }>
) {
  if (!op.text.trim()) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.textBaseline = 'top';
  ctx.font = `${op.bold ? '700' : '500'} ${op.fontSize}px ${getTextFontCss(op.fontFamily)}`;
  const padX = op.bgStyle && op.bgStyle !== 'none' ? Math.max(10, op.fontSize * 0.3) : 0;
  const padY = op.bgStyle && op.bgStyle !== 'none' ? Math.max(4, op.fontSize * 0.14) : 0;
  const wrapWidth = op.maxWidth ? Math.max(40, op.maxWidth - padX * 2) : undefined;
  const lines = wrapTextLines(ctx, op.text, op.fontSize, wrapWidth);
  const lineHeight = op.fontSize * 1.28;
  const align = op.align || 'left';
  const measuredWidths = lines.map((line) => ctx.measureText(line).width);
  const maxLineW = measuredWidths.reduce((m, w) => Math.max(m, w), 0);
  const boxW = op.maxWidth ? Math.max(op.maxWidth, maxLineW + padX * 2) : maxLineW + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  if (op.bgStyle === 'solid' || op.bgStyle === 'translucent') {
    const r = Math.min(14, op.fontSize * 0.28);
    ctx.save();
    ctx.fillStyle = op.color;
    ctx.globalAlpha = op.bgStyle === 'solid' ? 1 : 0.32;
    ctx.beginPath();
    ctx.moveTo(op.x + r, op.y);
    ctx.lineTo(op.x + boxW - r, op.y);
    ctx.quadraticCurveTo(op.x + boxW, op.y, op.x + boxW, op.y + r);
    ctx.lineTo(op.x + boxW, op.y + boxH - r);
    ctx.quadraticCurveTo(op.x + boxW, op.y + boxH, op.x + boxW - r, op.y + boxH);
    ctx.lineTo(op.x + r, op.y + boxH);
    ctx.quadraticCurveTo(op.x, op.y + boxH, op.x, op.y + boxH - r);
    ctx.lineTo(op.x, op.y + r);
    ctx.quadraticCurveTo(op.x, op.y, op.x + r, op.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle =
    op.bgStyle === 'solid'
      ? getContrastingTextColor(op.color)
      : op.bgStyle === 'translucent'
        ? '#FFFFFF'
        : op.color;
  ctx.textAlign = align;
  const drawX =
    align === 'center'
      ? op.x + boxW / 2
      : align === 'right'
        ? op.x + boxW - padX
        : op.x + padX;
  lines.forEach((line, idx) => {
    const lineTop = op.y + padY + idx * lineHeight;
    ctx.fillText(line, drawX, lineTop);
    if (op.underline && line.trim().length > 0) {
      const lw = measuredWidths[idx];
      const startX =
        align === 'center' ? drawX - lw / 2 : align === 'right' ? drawX - lw : drawX;
      const uY = lineTop + op.fontSize * 1.04;
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = Math.max(1.5, op.fontSize * 0.065);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(startX, uY);
      ctx.lineTo(startX + lw, uY);
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.restore();
}

function renderDimensionOp(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawingOp, { kind: 'dimension' }>
) {
  const { x1, y1, x2, y2, label, color, size } = op;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const lineW = Math.max(2, Math.min(8, size * 0.65));
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Main dimension span line
  applyLineStyleDash(ctx, getOpLineStyle(op), lineW);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Perpendicular end-ticks (always crisp solid)
  ctx.setLineDash([]);
  const nx = -dy / dist;
  const ny = dx / dist;
  const tickHalf = Math.max(14, lineW * 3.5);
  ctx.beginPath();
  ctx.moveTo(x1 - nx * tickHalf, y1 - ny * tickHalf);
  ctx.lineTo(x1 + nx * tickHalf, y1 + ny * tickHalf);
  ctx.moveTo(x2 - nx * tickHalf, y2 - ny * tickHalf);
  ctx.lineTo(x2 + nx * tickHalf, y2 + ny * tickHalf);
  ctx.stroke();

  // End arrowheads inside span when long enough
  if (dist >= 44) {
    const angle = Math.atan2(dy, dx);
    const headLen = Math.max(10, lineW * 2.6);
    for (const [tipX, tipY, dir] of [
      [x1, y1, 1],
      [x2, y2, -1],
    ] as const) {
      const a = dir === 1 ? angle + Math.PI : angle;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(
        tipX - headLen * Math.cos(a - Math.PI / 7),
        tipY - headLen * Math.sin(a - Math.PI / 7)
      );
      ctx.lineTo(
        tipX - headLen * Math.cos(a + Math.PI / 7),
        tipY - headLen * Math.sin(a + Math.PI / 7)
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  const displayLabel = label.trim();
  if (displayLabel) {
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const fontSize = Math.max(22, Math.min(34, Math.round(size * 3.5)));
    ctx.font = `700 ${fontSize}px "Outfit", ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const metrics = ctx.measureText(displayLabel);
    const padX = 14;
    const padY = 8;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + padY * 2;

    // When a snapped measurement is shorter than its badge width, offset the badge
    // cleanly perpendicular to the span so the line, ticks, and shape edge remain readable.
    let badgeX = midX;
    let badgeY = midY;
    const needsOffset = dist < boxW + 28;
    if (needsOffset) {
      let offX = nx;
      let offY = ny;
      // Prefer placing horizontal/shallow span labels above the line, vertical spans to the right/left cleanly.
      if (Math.abs(offY) >= 0.25 && offY > 0) {
        offX = -offX;
        offY = -offY;
      } else if (Math.abs(offY) < 0.25 && offX < 0) {
        offX = -offX;
        offY = -offY;
      }
      const offsetDist = boxH * 0.72 + tickHalf * 0.45;
      badgeX = midX + offX * offsetDist;
      badgeY = midY + offY * offsetDist;

      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = Math.max(1.25, lineW * 0.45);
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(badgeX, badgeY);
      ctx.stroke();
      ctx.restore();
    }

    // Knockout badge for crisp legibility over grid/lines/shapes
    const isLightStroke = color.toLowerCase() === '#f4f0e8' || color.toLowerCase() === '#ffcb15';
    ctx.fillStyle = isLightStroke ? '#18181A' : '#FFFDF9';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, lineW * 0.6);
    ctx.beginPath();
    ctx.roundRect(badgeX - boxW / 2, badgeY - boxH / 2, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.fillText(displayLabel, badgeX, badgeY + 1);
  }

  ctx.restore();
}

function getOpRotation(op: DrawingOp): number {
  if (op.kind === 'image' || op.kind === 'text') {
    return op.rotation || 0;
  }
  if (op.kind === 'shape' && !isLineLikeShape(op.tool)) {
    return op.rotation || 0;
  }
  return 0;
}

function getOpLocalBox(
  op: DrawingOp,
  measureCtx: CanvasRenderingContext2D | null
): NormalizedRect | null {
  if (op.kind === 'clear') return null;
  if (op.kind === 'stroke') {
    if (op.tool === 'eraser' || op.points.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of op.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(8, op.size / 2 + 4);
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(24, maxX - minX + pad * 2),
      height: Math.max(24, maxY - minY + pad * 2),
    };
  }
  if (op.kind === 'image') {
    return {
      x: op.x,
      y: op.y,
      width: Math.max(24, op.width),
      height: Math.max(24, op.height),
    };
  }
  if (op.kind === 'text') {
    const padX = op.bgStyle && op.bgStyle !== 'none' ? Math.max(10, op.fontSize * 0.3) : 0;
    const padY = op.bgStyle && op.bgStyle !== 'none' ? Math.max(4, op.fontSize * 0.14) : 0;
    const lineHeight = op.fontSize * 1.28;
    let lines = op.text.split(/\r?\n/);
    let maxW = 80;
    if (measureCtx) {
      measureCtx.save();
      measureCtx.font = `${op.bold ? '700' : '500'} ${op.fontSize}px ${getTextFontCss(op.fontFamily)}`;
      const wrapWidth = op.maxWidth ? Math.max(40, op.maxWidth - padX * 2) : undefined;
      lines = wrapTextLines(measureCtx, op.text, op.fontSize, wrapWidth);
      for (const line of lines) {
        maxW = Math.max(maxW, measureCtx.measureText(line).width + padX * 2 + 8);
      }
      measureCtx.restore();
    } else {
      const wrapWidth = op.maxWidth ? Math.max(40, op.maxWidth - padX * 2) : undefined;
      lines = wrapTextLines(null, op.text, op.fontSize, wrapWidth);
      const longest = lines.reduce((m, l) => Math.max(m, l.length), 1);
      maxW = Math.max(80, longest * op.fontSize * 0.56 + padX * 2);
    }
    if (op.maxWidth) {
      maxW = Math.max(op.maxWidth, maxW);
    }
    return {
      x: op.x,
      y: op.y,
      width: maxW,
      height: Math.max(op.fontSize * 1.28, lines.length * lineHeight) + padY * 2,
    };
  }
  return {
    x: Math.min(op.x1, op.x2),
    y: Math.min(op.y1, op.y2),
    width: Math.max(16, Math.abs(op.x2 - op.x1)),
    height: Math.max(16, Math.abs(op.y2 - op.y1)),
  };
}

function getBoxAnchorPoints(
  box: NormalizedRect,
  rotation = 0
): {
  corners: Array<{ x: number; y: number }>;
  edges: Array<{ x: number; y: number }>;
} {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rawCorners = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
  const rawEdges = [
    { x: cx, y: box.y },
    { x: cx, y: box.y + box.height },
    { x: box.x, y: cy },
    { x: box.x + box.width, y: cy },
  ];
  if (Math.abs(rotation) <= 1e-6) {
    return { corners: rawCorners, edges: rawEdges };
  }
  return {
    corners: rawCorners.map((p) => rotatePoint(p.x, p.y, cx, cy, rotation)),
    edges: rawEdges.map((p) => rotatePoint(p.x, p.y, cx, cy, rotation)),
  };
}

function renderOp(
  ctx: CanvasRenderingContext2D,
  op: DrawingOp,
  width: number,
  height: number
) {
  if (op.kind === 'clear') {
    ctx.clearRect(0, 0, width, height);
    return;
  }
  if (op.kind === 'stroke') {
    renderStrokeOp(ctx, op);
    return;
  }
  if (op.kind === 'dimension') {
    renderDimensionOp(ctx, op);
    return;
  }

  const rot = getOpRotation(op);
  if (Math.abs(rot) > 1e-6) {
    const local = getOpLocalBox(op, ctx);
    if (local) {
      const cx = local.x + local.width / 2;
      const cy = local.y + local.height / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.translate(-cx, -cy);
      if (op.kind === 'shape') renderShapeOp(ctx, op);
      else if (op.kind === 'image') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(op.image, op.x, op.y, op.width, op.height);
      } else {
        renderTextOp(ctx, op);
      }
      ctx.restore();
      return;
    }
  }

  if (op.kind === 'shape') {
    renderShapeOp(ctx, op);
    return;
  }
  if (op.kind === 'image') {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(op.image, op.x, op.y, op.width, op.height);
    ctx.restore();
    return;
  }
  renderTextOp(ctx, op);
}

function isShapeTool(tool: DrawingTool): tool is ShapeKind {
  return SHAPE_TOOL_SET.has(tool);
}

function isBrushTool(tool: DrawingTool): tool is BrushKind {
  return tool === 'pen' || tool === 'marker' || tool === 'brush';
}

function isPointerGroupTool(tool: DrawingTool): tool is PointerGroupTool {
  return tool === 'select' || tool === 'pan' || tool === 'dimension';
}

function cloneOp(op: DrawingOp): DrawingOp {
  if (op.kind === 'stroke') {
    return { ...op, points: op.points.map((p) => ({ ...p })) };
  }
  return { ...op };
}

function cloneOpsList(ops: DrawingOp[]): DrawingOp[] {
  return ops.map(cloneOp);
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getOpBounds(
  op: DrawingOp,
  measureCtx: CanvasRenderingContext2D | null
): SelectionBounds | null {
  if (op.kind === 'clear') return null;
  if (op.kind === 'dimension' || (op.kind === 'shape' && isLineLikeShape(op.tool))) {
    const x = Math.min(op.x1, op.x2);
    const y = Math.min(op.y1, op.y2);
    return {
      kind: 'endpoints',
      x,
      y,
      width: Math.max(16, Math.abs(op.x2 - op.x1)),
      height: Math.max(16, Math.abs(op.y2 - op.y1)),
      x1: op.x1,
      y1: op.y1,
      x2: op.x2,
      y2: op.y2,
    };
  }
  const local = getOpLocalBox(op, measureCtx);
  if (!local) return null;
  const rot = getOpRotation(op);
  if (Math.abs(rot) <= 1e-6) {
    return {
      kind: 'box',
      x: local.x,
      y: local.y,
      width: local.width,
      height: local.height,
    };
  }
  const { corners } = getBoxAnchorPoints(local, rot);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  return {
    kind: 'box',
    x: minX,
    y: minY,
    width: Math.max(24, maxX - minX),
    height: Math.max(24, maxY - minY),
  };
}

function findTopmostOpAt(
  ops: DrawingOp[],
  cx: number,
  cy: number,
  layerId: string,
  zoom: number,
  measureCtx: CanvasRenderingContext2D | null
): number | null {
  const hitPad = 14 / Math.max(0.4, zoom);
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op.layerId !== layerId) continue;
    if (op.kind === 'clear') break;
    if (op.kind === 'stroke') {
      if (op.tool === 'eraser' || op.points.length === 0) continue;
      const bounds = getOpBounds(op, measureCtx);
      if (
        !bounds ||
        cx < bounds.x - hitPad ||
        cx > bounds.x + bounds.width + hitPad ||
        cy < bounds.y - hitPad ||
        cy > bounds.y + bounds.height + hitPad
      ) {
        continue;
      }
      const thresh = Math.max(16, op.size / 2 + hitPad);
      if (op.points.length === 1) {
        if (Math.hypot(cx - op.points[0].x, cy - op.points[0].y) <= thresh) return i;
      } else {
        for (let p = 1; p < op.points.length; p++) {
          if (
            distToSegment(
              cx,
              cy,
              op.points[p - 1].x,
              op.points[p - 1].y,
              op.points[p].x,
              op.points[p].y
            ) <= thresh
          ) {
            return i;
          }
        }
      }
      continue;
    }
    if (op.kind === 'dimension' || (op.kind === 'shape' && isLineLikeShape(op.tool))) {
      const thresh = Math.max(18, op.size + hitPad);
      if (op.kind === 'shape' && op.tool === 'elbow_connector') {
        const midX = (op.x1 + op.x2) / 2;
        if (
          distToSegment(cx, cy, op.x1, op.y1, midX, op.y1) <= thresh ||
          distToSegment(cx, cy, midX, op.y1, midX, op.y2) <= thresh ||
          distToSegment(cx, cy, midX, op.y2, op.x2, op.y2) <= thresh
        ) {
          return i;
        }
        continue;
      }
      if (distToSegment(cx, cy, op.x1, op.y1, op.x2, op.y2) <= thresh) {
        return i;
      }
      if (op.kind === 'dimension' && op.label.trim()) {
        const mx = (op.x1 + op.x2) / 2;
        const my = (op.y1 + op.y2) / 2;
        if (Math.abs(cx - mx) <= 90 && Math.abs(cy - my) <= 44) {
          return i;
        }
      }
      continue;
    }
    const local = getOpLocalBox(op, measureCtx);
    if (!local) continue;
    const rot = getOpRotation(op);
    let testX = cx;
    let testY = cy;
    if (Math.abs(rot) > 1e-6) {
      const localPt = rotatePoint(
        cx,
        cy,
        local.x + local.width / 2,
        local.y + local.height / 2,
        -rot
      );
      testX = localPt.x;
      testY = localPt.y;
    }
    if (
      testX >= local.x - hitPad &&
      testX <= local.x + local.width + hitPad &&
      testY >= local.y - hitPad &&
      testY <= local.y + local.height + hitPad
    ) {
      return i;
    }
  }
  return null;
}

function translateOp(op: DrawingOp, dx: number, dy: number): DrawingOp {
  if (op.kind === 'stroke') {
    return {
      ...op,
      points: op.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    };
  }
  if (op.kind === 'image' || op.kind === 'text') {
    return { ...op, x: op.x + dx, y: op.y + dy };
  }
  if (op.kind === 'shape' || op.kind === 'dimension') {
    return {
      ...op,
      x1: op.x1 + dx,
      y1: op.y1 + dy,
      x2: op.x2 + dx,
      y2: op.y2 + dy,
    };
  }
  return op;
}

function rotateOpAround(
  op: DrawingOp,
  cx: number,
  cy: number,
  deltaAngle: number,
  measureCtx: CanvasRenderingContext2D | null
): DrawingOp {
  if (op.kind === 'clear' || Math.abs(deltaAngle) < 1e-6) return op;
  if (op.kind === 'dimension' || (op.kind === 'shape' && isLineLikeShape(op.tool))) {
    const p1 = rotatePoint(op.x1, op.y1, cx, cy, deltaAngle);
    const p2 = rotatePoint(op.x2, op.y2, cx, cy, deltaAngle);
    return {
      ...op,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
    };
  }
  if (op.kind === 'stroke') {
    return {
      ...op,
      points: op.points.map((pt) => {
        const rp = rotatePoint(pt.x, pt.y, cx, cy, deltaAngle);
        return { ...pt, x: rp.x, y: rp.y };
      }),
    };
  }
  const local = getOpLocalBox(op, measureCtx);
  if (!local) return op;
  const ocx = local.x + local.width / 2;
  const ocy = local.y + local.height / 2;
  const nextCenter = rotatePoint(ocx, ocy, cx, cy, deltaAngle);
  const dx = nextCenter.x - ocx;
  const dy = nextCenter.y - ocy;
  const nextRot = normalizeAngleRad(getOpRotation(op) + deltaAngle);
  if (op.kind === 'image' || op.kind === 'text') {
    return {
      ...op,
      x: op.x + dx,
      y: op.y + dy,
      rotation: nextRot,
    };
  }
  return {
    ...op,
    x1: op.x1 + dx,
    y1: op.y1 + dy,
    x2: op.x2 + dx,
    y2: op.y2 + dy,
    rotation: nextRot,
  };
}

function getNormalizedRect(x1: number, y1: number, x2: number, y2: number): NormalizedRect {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return {
    x,
    y,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

function pointInRect(px: number, py: number, r: NormalizedRect): boolean {
  return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height;
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  const onSeg = (p1x: number, p1y: number, p2x: number, p2y: number, qx: number, qy: number) =>
    Math.min(p1x, p2x) - 1e-6 <= qx &&
    qx <= Math.max(p1x, p2x) + 1e-6 &&
    Math.min(p1y, p2y) - 1e-6 <= qy &&
    qy <= Math.max(p1y, p2y) + 1e-6;
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if (d1 === 0 && onSeg(ax, ay, bx, by, cx, cy)) return true;
  if (d2 === 0 && onSeg(ax, ay, bx, by, dx, dy)) return true;
  if (d3 === 0 && onSeg(cx, cy, dx, dy, ax, ay)) return true;
  if (d4 === 0 && onSeg(cx, cy, dx, dy, bx, by)) return true;
  return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: NormalizedRect
): boolean {
  if (pointInRect(x1, y1, r) || pointInRect(x2, y2, r)) return true;
  const rx2 = r.x + r.width;
  const ry2 = r.y + r.height;
  return (
    segmentsIntersect(x1, y1, x2, y2, r.x, r.y, rx2, r.y) ||
    segmentsIntersect(x1, y1, x2, y2, rx2, r.y, rx2, ry2) ||
    segmentsIntersect(x1, y1, x2, y2, rx2, ry2, r.x, ry2) ||
    segmentsIntersect(x1, y1, x2, y2, r.x, ry2, r.x, r.y)
  );
}

function opIntersectsRect(
  op: DrawingOp,
  rect: NormalizedRect,
  measureCtx: CanvasRenderingContext2D | null
): boolean {
  if (op.kind === 'clear') return false;
  if (op.kind === 'stroke') {
    if (op.tool === 'eraser' || op.points.length === 0) return false;
    const bounds = getOpBounds(op, measureCtx);
    if (!bounds || !rectsIntersect(bounds, rect)) return false;
    const pad = Math.max(4, op.size / 2);
    const expanded: NormalizedRect = {
      x: rect.x - pad,
      y: rect.y - pad,
      width: rect.width + pad * 2,
      height: rect.height + pad * 2,
    };
    if (op.points.length === 1) {
      return pointInRect(op.points[0].x, op.points[0].y, expanded);
    }
    for (let i = 1; i < op.points.length; i++) {
      if (
        segmentIntersectsRect(
          op.points[i - 1].x,
          op.points[i - 1].y,
          op.points[i].x,
          op.points[i].y,
          expanded
        )
      ) {
        return true;
      }
    }
    return false;
  }
  if (op.kind === 'dimension' || (op.kind === 'shape' && isLineLikeShape(op.tool))) {
    const pad = Math.max(6, op.size / 2);
    const expanded: NormalizedRect = {
      x: rect.x - pad,
      y: rect.y - pad,
      width: rect.width + pad * 2,
      height: rect.height + pad * 2,
    };
    if (op.kind === 'shape' && op.tool === 'elbow_connector') {
      const midX = (op.x1 + op.x2) / 2;
      return (
        segmentIntersectsRect(op.x1, op.y1, midX, op.y1, expanded) ||
        segmentIntersectsRect(midX, op.y1, midX, op.y2, expanded) ||
        segmentIntersectsRect(midX, op.y2, op.x2, op.y2, expanded)
      );
    }
    if (segmentIntersectsRect(op.x1, op.y1, op.x2, op.y2, expanded)) {
      return true;
    }
    if (op.kind === 'dimension' && op.label.trim()) {
      const mx = (op.x1 + op.x2) / 2;
      const my = (op.y1 + op.y2) / 2;
      if (rectsIntersect({ x: mx - 70, y: my - 36, width: 140, height: 72 }, rect)) {
        return true;
      }
    }
    return false;
  }
  const rot = getOpRotation(op);
  if (Math.abs(rot) > 1e-6) {
    const local = getOpLocalBox(op, measureCtx);
    if (!local) return false;
    const { corners } = getBoxAnchorPoints(local, rot);
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      if (segmentIntersectsRect(a.x, a.y, b.x, b.y, rect)) return true;
    }
    const rcx = rect.x + rect.width / 2;
    const rcy = rect.y + rect.height / 2;
    const localCenter = rotatePoint(rcx, rcy, local.x + local.width / 2, local.y + local.height / 2, -rot);
    return pointInRect(localCenter.x, localCenter.y, local);
  }
  const bounds = getOpBounds(op, measureCtx);
  return bounds ? rectsIntersect(bounds, rect) : false;
}

function findOpsInRect(
  ops: DrawingOp[],
  rect: NormalizedRect,
  layerId: string,
  measureCtx: CanvasRenderingContext2D | null
): number[] {
  const matched: number[] = [];
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op.layerId !== layerId) continue;
    if (op.kind === 'clear') break;
    if (opIntersectsRect(op, rect, measureCtx)) {
      matched.push(i);
    }
  }
  return matched.reverse();
}

function getActiveLayerSegmentStart(ops: DrawingOp[], layerId: string): number {
  for (let i = ops.length - 1; i >= 0; i--) {
    if (ops[i].layerId === layerId && ops[i].kind === 'clear') {
      return i + 1;
    }
  }
  return 0;
}

function expandSelectionWithGroups(
  ops: DrawingOp[],
  indices: number[],
  layerId: string
): number[] {
  if (indices.length === 0) return [];
  const groupIds = new Set<string>();
  for (const idx of indices) {
    const op = ops[idx];
    if (op && op.kind !== 'clear' && op.groupId) {
      groupIds.add(op.groupId);
    }
  }
  if (groupIds.size === 0) {
    return Array.from(new Set(indices)).sort((a, b) => a - b);
  }
  const expanded = new Set<number>(indices);
  const start = getActiveLayerSegmentStart(ops, layerId);
  for (let i = start; i < ops.length; i++) {
    const op = ops[i];
    if (op.layerId === layerId && op.kind !== 'clear' && op.groupId && groupIds.has(op.groupId)) {
      expanded.add(i);
    }
  }
  return Array.from(expanded).sort((a, b) => a - b);
}

function getMultiOpBounds(
  ops: DrawingOp[],
  indices: number[],
  measureCtx: CanvasRenderingContext2D | null
): SelectionBounds | null {
  if (indices.length === 0) return null;
  if (indices.length === 1) {
    const op = ops[indices[0]];
    return op ? getOpBounds(op, measureCtx) : null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const idx of indices) {
    const op = ops[idx];
    if (!op) continue;
    const b = getOpBounds(op, measureCtx);
    if (!b) continue;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX)) return null;
  return {
    kind: 'box',
    x: minX,
    y: minY,
    width: Math.max(24, maxX - minX),
    height: Math.max(24, maxY - minY),
  };
}

function collectObjectSnapAnchors(
  ops: DrawingOp[],
  layerId: string,
  excludeIndices: Set<number>,
  measureCtx: CanvasRenderingContext2D | null
): ObjectSnapAnchor[] {
  const anchors: ObjectSnapAnchor[] = [];
  const start = getActiveLayerSegmentStart(ops, layerId);
  const groupMembers = new Map<string, number[]>();

  for (let i = start; i < ops.length; i++) {
    if (excludeIndices.has(i)) continue;
    const op = ops[i];
    if (op.layerId !== layerId || op.kind === 'clear') continue;
    if (op.kind === 'stroke' && op.tool === 'eraser') continue;

    if (op.groupId) {
      const list = groupMembers.get(op.groupId);
      if (list) list.push(i);
      else groupMembers.set(op.groupId, [i]);
    }

    if (op.kind === 'dimension' || (op.kind === 'shape' && isLineLikeShape(op.tool))) {
      continue;
    }

    const local = getOpLocalBox(op, measureCtx);
    const aabb = getOpBounds(op, measureCtx);
    if (!local || !aabb) continue;
    const sourceBounds: NormalizedRect = {
      x: aabb.x,
      y: aabb.y,
      width: aabb.width,
      height: aabb.height,
    };
    const { corners, edges } = getBoxAnchorPoints(local, getOpRotation(op));
    for (const c of corners) {
      anchors.push({ x: c.x, y: c.y, sourceBounds, kind: 'corner', isGroup: false });
    }
    for (const e of edges) {
      anchors.push({ x: e.x, y: e.y, sourceBounds, kind: 'edge', isGroup: false });
    }
  }

  groupMembers.forEach((memberIndices) => {
    if (memberIndices.length < 2) return;
    const gb = getMultiOpBounds(ops, memberIndices, measureCtx);
    if (!gb) return;
    const sourceBounds: NormalizedRect = {
      x: gb.x,
      y: gb.y,
      width: gb.width,
      height: gb.height,
    };
    const { corners, edges } = getBoxAnchorPoints(sourceBounds, 0);
    for (const c of corners) {
      anchors.push({ x: c.x, y: c.y, sourceBounds, kind: 'corner', isGroup: true });
    }
    for (const e of edges) {
      anchors.push({ x: e.x, y: e.y, sourceBounds, kind: 'edge', isGroup: true });
    }
  });

  return anchors;
}

function findNearestAnchor(
  px: number,
  py: number,
  anchors: ObjectSnapAnchor[],
  maxDist: number
): ObjectSnapAnchor | null {
  let best: ObjectSnapAnchor | null = null;
  let bestDist = maxDist;
  for (const a of anchors) {
    const d = Math.hypot(px - a.x, py - a.y);
    if (d <= bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best;
}

function resolveEndpointSnap(
  rawX: number,
  rawY: number,
  anchors: ObjectSnapAnchor[],
  zoom: number,
  options: {
    snapToGrid: boolean;
    gridSize: number;
    angleSnap: boolean;
    anchorX?: number;
    anchorY?: number;
  }
): EndpointSnapResult {
  const maxDist = 18 / Math.max(0.45, zoom);
  const directMatch = findNearestAnchor(rawX, rawY, anchors, maxDist);

  if (options.angleSnap && options.anchorX !== undefined && options.anchorY !== undefined) {
    if (directMatch) {
      const distToRaw = Math.hypot(rawX - directMatch.x, rawY - directMatch.y);
      const dx = directMatch.x - options.anchorX;
      const dy = directMatch.y - options.anchorY;
      const step = Math.PI / 12;
      const angle = Math.atan2(dy, dx);
      const nearestRay = Math.round(angle / step) * step;
      const angleErr = Math.abs(normalizeAngleRad(angle - nearestRay));
      if (distToRaw <= maxDist * 0.85 || angleErr <= 0.06) {
        return { x: directMatch.x, y: directMatch.y, snappedAnchor: directMatch };
      }
    }

    const angled = snapEndpointToAngle(options.anchorX, options.anchorY, rawX, rawY);
    const angledMatch = findNearestAnchor(angled.x, angled.y, anchors, maxDist);
    if (angledMatch) {
      return { x: angledMatch.x, y: angledMatch.y, snappedAnchor: angledMatch };
    }
    return {
      x: options.snapToGrid ? snapCoordToGrid(angled.x, options.gridSize) : angled.x,
      y: options.snapToGrid ? snapCoordToGrid(angled.y, options.gridSize) : angled.y,
      snappedAnchor: null,
    };
  }

  if (directMatch) {
    return { x: directMatch.x, y: directMatch.y, snappedAnchor: directMatch };
  }

  return {
    x: options.snapToGrid ? snapCoordToGrid(rawX, options.gridSize) : rawX,
    y: options.snapToGrid ? snapCoordToGrid(rawY, options.gridSize) : rawY,
    snappedAnchor: null,
  };
}

function renderSnapGuide(
  ctx: CanvasRenderingContext2D,
  anchor: ObjectSnapAnchor,
  zoom: number,
  paperTone: PaperTone
) {
  const scale = 1 / Math.max(0.5, zoom);
  const accent = paperTone === 'dark' ? '#FFCB15' : '#2563EB';
  const contrast = paperTone === 'dark' ? '#18181A' : '#FFFDF9';

  ctx.save();
  // Highlight target shape / group bounds subtly
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.48;
  ctx.lineWidth = 1.5 * scale;
  ctx.setLineDash([6 * scale, 4 * scale]);
  ctx.strokeRect(
    anchor.sourceBounds.x,
    anchor.sourceBounds.y,
    anchor.sourceBounds.width,
    anchor.sourceBounds.height
  );

  // Subtle alignment crosshair ticks centered on the snapped anchor
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.25 * scale;
  const tick = 14 * scale;
  ctx.beginPath();
  ctx.moveTo(anchor.x - tick, anchor.y);
  ctx.lineTo(anchor.x + tick, anchor.y);
  ctx.moveTo(anchor.x, anchor.y - tick);
  ctx.lineTo(anchor.x, anchor.y + tick);
  ctx.stroke();

  // Crisp anchor snap ring & dot
  ctx.globalAlpha = 1;
  ctx.fillStyle = contrast;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5 * scale;
  ctx.beginPath();
  ctx.arc(anchor.x, anchor.y, 7 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(anchor.x, anchor.y, 3 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function scaleOpInBounds(
  op: DrawingOp,
  oldBounds: SelectionBounds,
  newX: number,
  newY: number,
  newW: number,
  newH: number,
  measureCtx: CanvasRenderingContext2D | null = null
): DrawingOp {
  const oldW = Math.max(1, oldBounds.width);
  const oldH = Math.max(1, oldBounds.height);
  const sx = newW / oldW;
  const sy = newH / oldH;
  const mapX = (px: number) => newX + (px - oldBounds.x) * sx;
  const mapY = (py: number) => newY + (py - oldBounds.y) * sy;

  if (op.kind === 'stroke') {
    return {
      ...op,
      points: op.points.map((pt) => ({ ...pt, x: mapX(pt.x), y: mapY(pt.y) })),
    };
  }
  if (op.kind === 'image') {
    const rot = getOpRotation(op);
    if (Math.abs(rot) > 1e-6) {
      const cx = op.x + op.width / 2;
      const cy = op.y + op.height / 2;
      const nextCx = mapX(cx);
      const nextCy = mapY(cy);
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const localSx = Math.hypot(sx * cos, sy * sin);
      const localSy = Math.hypot(-sx * sin, sy * cos);
      const nextImgW = Math.max(16, op.width * localSx);
      const nextImgH = Math.max(16, op.height * localSy);
      return {
        ...op,
        x: nextCx - nextImgW / 2,
        y: nextCy - nextImgH / 2,
        width: nextImgW,
        height: nextImgH,
      };
    }
    return {
      ...op,
      x: mapX(op.x),
      y: mapY(op.y),
      width: Math.max(16, op.width * sx),
      height: Math.max(16, op.height * sy),
    };
  }
  if (op.kind === 'text') {
    const local = getOpLocalBox(op, measureCtx);
    const uniformScale = Math.abs(sx - sy) < 1e-4 ? sx : Math.sqrt(Math.max(0.01, sx * sy));
    const nextFontSize = Math.max(10, Math.min(180, Math.round(op.fontSize * uniformScale)));
    const nextMaxWidth = op.maxWidth ? Math.max(80, Math.round(op.maxWidth * sx)) : undefined;
    if (local) {
      const cx = local.x + local.width / 2;
      const cy = local.y + local.height / 2;
      const nextCx = mapX(cx);
      const nextCy = mapY(cy);
      const fontRatio = nextFontSize / Math.max(1, op.fontSize);
      const nextTextW = local.width * fontRatio;
      const nextTextH = local.height * fontRatio;
      return {
        ...op,
        x: nextCx - nextTextW / 2,
        y: nextCy - nextTextH / 2,
        fontSize: nextFontSize,
        ...(nextMaxWidth ? { maxWidth: nextMaxWidth } : {}),
      };
    }
    return {
      ...op,
      x: mapX(op.x),
      y: mapY(op.y),
      fontSize: nextFontSize,
      ...(nextMaxWidth ? { maxWidth: nextMaxWidth } : {}),
    };
  }
  if (op.kind === 'shape' || op.kind === 'dimension') {
    const rot = getOpRotation(op);
    if (op.kind === 'shape' && !isLineLikeShape(op.tool) && Math.abs(rot) > 1e-6) {
      const cx = (op.x1 + op.x2) / 2;
      const cy = (op.y1 + op.y2) / 2;
      const nextCx = mapX(cx);
      const nextCy = mapY(cy);
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const localSx = Math.hypot(sx * cos, sy * sin);
      const localSy = Math.hypot(-sx * sin, sy * cos);
      const halfW = ((op.x2 - op.x1) / 2) * localSx;
      const halfH = ((op.y2 - op.y1) / 2) * localSy;
      return {
        ...op,
        x1: nextCx - halfW,
        y1: nextCy - halfH,
        x2: nextCx + halfW,
        y2: nextCy + halfH,
      };
    }
    return {
      ...op,
      x1: mapX(op.x1),
      y1: mapY(op.y1),
      x2: mapX(op.x2),
      y2: mapY(op.y2),
    };
  }
  return op;
}

export function DrawingPadModal({
  open,
  notepadName,
  mode = 'note',
  initialDraft = null,
  initialImage = null,
  backHandlerRef,
  onSave,
  onSaveOverImage,
  onSaveAsNewImage,
  onSaveDraft,
  onPublishDesign,
  onClose,
}: DrawingPadModalProps) {
  const isDarkUi =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const isLandscape =
    typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true;

  const isDesignMode = mode === 'design';
  const isEditingExistingImage = Boolean(initialImage);

  const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>(() => {
    if (initialDraft) {
      return { width: initialDraft.artboardWidth, height: initialDraft.artboardHeight };
    }
    return isLandscape ? { width: 1920, height: 1280 } : { width: 1280, height: 1600 };
  });

  const [designTitle, setDesignTitle] = useState<string>(
    () => initialDraft?.title || 'Untitled Design'
  );
  const [editingTitle, setEditingTitle] = useState(false);

  const [tool, setTool] = useState<DrawingTool>('pen');
  const [lastPointerTool, setLastPointerTool] = useState<PointerGroupTool>('select');
  const [lastBrush, setLastBrush] = useState<BrushKind>('pen');
  const [lastShape, setLastShape] = useState<ShapeKind>('rect');
  const [shapeCategory, setShapeCategory] = useState<ShapeCategory>('basics');
  const [recentShapes, setRecentShapes] = useState<ShapeKind[]>(() => loadRecentShapes());
  const [myShapes, setMyShapes] = useState<MyShapeItem[]>(() => loadMyShapes());
  const [saveMyShapeOpen, setSaveMyShapeOpen] = useState(false);
  const [saveMyShapeName, setSaveMyShapeName] = useState('');
  const [saveMyShapeError, setSaveMyShapeError] = useState<string | null>(null);
  const [svgImportOpen, setSvgImportOpen] = useState(false);
  const [svgImportName, setSvgImportName] = useState('');
  const [svgImportRaw, setSvgImportRaw] = useState('');
  const [svgImportError, setSvgImportError] = useState<string | null>(null);
  const [shapeFillMode, setShapeFillMode] = useState<ShapeFillMode>('none');
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');
  const [arrowHeadMode, setArrowHeadMode] = useState<ArrowHeadMode>('end');
  const [selectedOpIndices, setSelectedOpIndices] = useState<number[]>([]);
  const [, setSelectionTick] = useState(0);
  const [editingPlacedIndex, setEditingPlacedIndex] = useState<number | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<MarqueeBox | null>(null);
  const [rotateAngleBadge, setRotateAngleBadge] = useState<number | null>(null);

  const [paperTone, setPaperTone] = useState<PaperTone>(
    () => initialDraft?.paperTone || (isDarkUi ? 'dark' : 'light')
  );
  const [background, setBackground] = useState<CanvasBackground>(
    () => initialDraft?.background || (isDesignMode ? 'grid' : 'plain')
  );
  const [gridSize, setGridSize] = useState<number>(() => initialDraft?.gridSize || 40);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(
    () => initialDraft?.snapToGrid ?? isDesignMode
  );
  const [angleSnap, setAngleSnap] = useState<boolean>(
    () => initialDraft?.angleSnap ?? isDesignMode
  );
  const [shiftPressed, setShiftPressed] = useState(false);

  const [color, setColor] = useState<string>(isDarkUi ? '#F4F0E8' : '#203151');
  const [strokeSize, setStrokeSize] = useState<number>(6);
  const [eraserSize, setEraserSize] = useState<number>(28);
  const [markerOpacity, setMarkerOpacity] = useState<number>(0.38);
  const [textSize, setTextSize] = useState<number>(42);
  const [textBold, setTextBold] = useState<boolean>(false);
  const [textUnderline, setTextUnderline] = useState<boolean>(false);
  const [textAlign, setTextAlign] = useState<TextAlign>('left');
  const [textBgStyle, setTextBgStyle] = useState<TextBgStyle>('none');
  const [textFont, setTextFont] = useState<TextFontKey>('outfit');
  const [textColorOpen, setTextColorOpen] = useState(false);
  const [textSizeOpen, setTextSizeOpen] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [saveChoiceOpen, setSaveChoiceOpen] = useState(false);
  const [saveChoiceBusy, setSaveChoiceBusy] = useState<'overwrite' | 'new' | null>(null);

  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [sizeArrowPickerOpen, setSizeArrowPickerOpen] = useState(false);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [dimensionDraft, setDimensionDraft] = useState<DimensionDraft | null>(null);
  const [shapeLabelDraft, setShapeLabelDraft] = useState<ShapeLabelDraft | null>(null);
  const [caption, setCaption] = useState(() => initialDraft?.buildNotes || '');
  const [captionOpen, setCaptionOpen] = useState(false);

  const [historyLen, setHistoryLen] = useState(0);
  const [redoLen, setRedoLen] = useState(0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmSavePending, setConfirmSavePending] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => readLayoutMode());
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => readLayoutMode().isWideStudio);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('style');
  const [openStyleSections, setOpenStyleSections] = useState({
    color: true,
    stroke: true,
    paper: false,
  });
  const [openBuildGroups, setOpenBuildGroups] = useState<Record<BuildShapeSubgroup, boolean>>({
    structural: false,
    architectural: false,
    services: false,
  });
  const [railPinned, setRailPinned] = useState<boolean>(() =>
    readStoredRailPinned(readLayoutMode().isStudioLayout)
  );
  const [railExpanded, setRailExpanded] = useState<boolean>(() =>
    readStoredRailPinned(readLayoutMode().isStudioLayout)
  );
  const [subPopover, setSubPopover] = useState<SubPopover>('none');
  const [subPopoverAnchor, setSubPopoverAnchor] = useState<FloatingPopoverAnchor | null>(null);
  const [optionsPopoverAnchor, setOptionsPopoverAnchor] = useState<FloatingPopoverAnchor | null>(null);
  const [flyoutTop, setFlyoutTop] = useState<number>(8);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [lockAspectRatio, setLockAspectRatio] = useState(true);
  const [pasteMenu, setPasteMenu] = useState<PasteMenuState | null>(null);

  const [layers, setLayers] = useState<DrawingLayer[]>(() =>
    initialDraft?.layers?.length
      ? initialDraft.layers
      : [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, opacity: 1 }]
  );
  const [activeLayerId, setActiveLayerId] = useState<string>(
    () => initialDraft?.activeLayerId || initialDraft?.layers?.[0]?.id || 'layer-1'
  );
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const layerSeqRef = useRef(2);
  const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const assetsMapRef = useRef<Map<string, { asset: DesignDraftAsset; image: HTMLImageElement }>>(
    new Map()
  );
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const hydratedImageKeyRef = useRef<string | null>(null);
  const canvasDimsRef = useRef<{ width: number; height: number }>(canvasDims);
  canvasDimsRef.current = canvasDims;
  const snapshotDimsRef = useRef<WeakMap<DrawingOp[], { width: number; height: number }>>(
    new WeakMap()
  );
  const cropRectRef = useRef<CropRect | null>(cropRect);
  cropRectRef.current = cropRect;
  const cropDragRef = useRef<{
    handle: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
    startClientX: number;
    startClientY: number;
    orig: CropRect;
  } | null>(null);
  const textDragRef = useRef<{
    handle: 'move' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origFontSize: number;
  } | null>(null);
  const textPinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    startDist: number;
    startFontSize: number;
    startMaxWidth: number;
  }>({
    pointers: new Map(),
    startDist: 0,
    startFontSize: 42,
    startMaxWidth: 320,
  });
  const saveChoiceOpenRef = useRef(saveChoiceOpen);
  saveChoiceOpenRef.current = saveChoiceOpen;
  const dimensionInputRef = useRef<HTMLInputElement | null>(null);
  const shapeLabelInputRef = useRef<HTMLInputElement | null>(null);
  const svgFileInputRef = useRef<HTMLInputElement | null>(null);
  const saveMyShapeInputRef = useRef<HTMLInputElement | null>(null);
  const weightDragSnapshotRef = useRef<DrawingOp[] | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const railOuterRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const opsRef = useRef<DrawingOp[]>([]);
  const redoRef = useRef<DrawingOp[]>([]);
  const undoSnapshotsRef = useRef<DrawingOp[][]>([]);
  const redoSnapshotsRef = useRef<DrawingOp[][]>([]);
  const activeOpRef = useRef<DrawingOp | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const longPressRef = useRef<{
    timer: number | null;
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    canvasX: number;
    canvasY: number;
  }>({
    timer: null,
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    canvasX: 0,
    canvasY: 0,
  });
  const imageDragRef = useRef<{
    mode: 'move' | ResizeCorner;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    aspect: number;
  } | null>(null);
  const selectionDragRef = useRef<{
    items: Array<{
      opIndex: number;
      origOp: DrawingOp;
      origBounds: SelectionBounds;
      origLocalBox: NormalizedRect | null;
    }>;
    handle: SelectionHandle;
    startClientX: number;
    startClientY: number;
    origGroupBounds: SelectionBounds;
    snapAnchors: ObjectSnapAnchor[];
    origArrowMode?: ArrowHeadMode;
    fixedEndSnapped?: boolean;
    snapshotBefore: DrawingOp[];
    didMutate: boolean;
  } | null>(null);
  const drawSnapAnchorsRef = useRef<ObjectSnapAnchor[]>([]);
  const drawArrowSnapStateRef = useRef<{
    startSnapped: boolean;
    endSnapped: boolean;
    baseMode: ArrowHeadMode;
  }>({ startSnapped: false, endSnapped: false, baseMode: 'end' });
  const colorDragSnapshotRef = useRef<DrawingOp[] | null>(null);
  const marqueeAdditiveRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    mode: 'none' | 'draw' | 'pan' | 'pinch' | 'select_drag' | 'marquee';
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    startZoom: number;
    startDist: number;
    startMidX: number;
    startMidY: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    startZoom: 1,
    startDist: 0,
    startMidX: 0,
    startMidY: 0,
  });

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const textDraftRef = useRef<TextDraft | null>(textDraft);
  textDraftRef.current = textDraft;
  const dimensionDraftRef = useRef<DimensionDraft | null>(dimensionDraft);
  dimensionDraftRef.current = dimensionDraft;
  const dimensionPreviewActiveRef = useRef(false);
  const sizeArrowPickerOpenRef = useRef(sizeArrowPickerOpen);
  sizeArrowPickerOpenRef.current = sizeArrowPickerOpen;
  const shapeLabelDraftRef = useRef<ShapeLabelDraft | null>(shapeLabelDraft);
  shapeLabelDraftRef.current = shapeLabelDraft;
  const pendingImageRef = useRef<PendingImage | null>(pendingImage);
  pendingImageRef.current = pendingImage;
  const lockAspectRatioRef = useRef<boolean>(lockAspectRatio);
  lockAspectRatioRef.current = lockAspectRatio;
  const selectedOpIndicesRef = useRef<number[]>(selectedOpIndices);
  selectedOpIndicesRef.current = selectedOpIndices;
  const marqueeBoxRef = useRef<MarqueeBox | null>(marqueeBox);
  marqueeBoxRef.current = marqueeBox;
  const editingPlacedIndexRef = useRef<number | null>(editingPlacedIndex);
  editingPlacedIndexRef.current = editingPlacedIndex;
  const layersRef = useRef<DrawingLayer[]>(layers);
  layersRef.current = layers;
  const activeLayerIdRef = useRef<string>(activeLayerId);
  activeLayerIdRef.current = activeLayerId;
  const isFullScreenRef = useRef<boolean>(isFullScreen);
  isFullScreenRef.current = isFullScreen;

  const hasVisibleInk = useCallback((): boolean => {
    const ops = opsRef.current;
    if (ops.length === 0) return false;
    const visibleLayerIds = new Set(layersRef.current.filter((l) => l.visible).map((l) => l.id));
    const clearedLayers = new Set<string>();
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i];
      if (!visibleLayerIds.has(op.layerId)) continue;
      if (op.kind === 'clear') {
        clearedLayers.add(op.layerId);
        continue;
      }
      if (!clearedLayers.has(op.layerId)) return true;
    }
    return false;
  }, []);

  const [hasInk, setHasInk] = useState(false);

  const syncHistoryCounts = useCallback(() => {
    setHistoryLen(Math.max(undoSnapshotsRef.current.length, opsRef.current.length));
    setRedoLen(redoSnapshotsRef.current.length + redoRef.current.length);
    setHasInk(hasVisibleInk());
  }, [hasVisibleInk]);

  const commitColorDragSnapshot = useCallback(() => {
    if (colorDragSnapshotRef.current) {
      const snap = colorDragSnapshotRef.current;
      colorDragSnapshotRef.current = null;
      undoSnapshotsRef.current.push(snap);
      if (undoSnapshotsRef.current.length > MAX_HISTORY_OPS) {
        undoSnapshotsRef.current = undoSnapshotsRef.current.slice(
          undoSnapshotsRef.current.length - MAX_HISTORY_OPS
        );
      }
      redoSnapshotsRef.current = [];
      redoRef.current = [];
      setHistoryLen(Math.max(undoSnapshotsRef.current.length, opsRef.current.length));
      setRedoLen(0);
      setHasInk(hasVisibleInk());
      setHasUnsavedChanges(true);
    }
  }, [hasVisibleInk]);

  const clearSelection = useCallback(() => {
    commitColorDragSnapshot();
    setSizeArrowPickerOpen(false);
    setSelectedOpIndices([]);
    setMarqueeBox(null);
    setRotateAngleBadge(null);
  }, [commitColorDragSnapshot]);

  const getOrCreateLayerCanvas = useCallback(
    (layerId: string): HTMLCanvasElement => {
      let canvas = layerCanvasesRef.current.get(layerId);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = canvasDims.width;
        canvas.height = canvasDims.height;
        layerCanvasesRef.current.set(layerId, canvas);
      } else if (canvas.width !== canvasDims.width || canvas.height !== canvasDims.height) {
        canvas.width = canvasDims.width;
        canvas.height = canvasDims.height;
      }
      return canvas;
    },
    [canvasDims.width, canvasDims.height]
  );

  const compositeLayersToDisplay = useCallback(() => {
    const out = drawCanvasRef.current;
    if (!out) return;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasDims.width, canvasDims.height);
    for (const layer of layersRef.current) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const src = layerCanvasesRef.current.get(layer.id);
      if (!src) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    }
  }, [canvasDims.width, canvasDims.height]);

  const recordUndoSnapshot = useCallback((snapshot?: DrawingOp[]) => {
    if (!snapshot && colorDragSnapshotRef.current) {
      const pendingColorSnap = colorDragSnapshotRef.current;
      colorDragSnapshotRef.current = null;
      snapshotDimsRef.current.set(pendingColorSnap, { ...canvasDimsRef.current });
      undoSnapshotsRef.current.push(pendingColorSnap);
    }
    const snap = snapshot ?? cloneOpsList(opsRef.current);
    snapshotDimsRef.current.set(snap, { ...canvasDimsRef.current });
    undoSnapshotsRef.current.push(snap);
    if (undoSnapshotsRef.current.length > MAX_HISTORY_OPS) {
      undoSnapshotsRef.current = undoSnapshotsRef.current.slice(
        undoSnapshotsRef.current.length - MAX_HISTORY_OPS
      );
    }
    redoSnapshotsRef.current = [];
    redoRef.current = [];
  }, []);

  const replayDrawingLayer = useCallback(() => {
    // Clear existing offscreen layer canvases.
    layerCanvasesRef.current.forEach((canvas) => {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvasDims.width, canvasDims.height);
    });
    const validIds = new Set(layersRef.current.map((l) => l.id));
    for (const op of opsRef.current) {
      if (!validIds.has(op.layerId)) continue;
      const layerCanvas = getOrCreateLayerCanvas(op.layerId);
      const ctx = layerCanvas.getContext('2d');
      if (ctx) {
        renderOp(ctx, op, canvasDims.width, canvasDims.height);
      }
    }
    compositeLayersToDisplay();
  }, [canvasDims.height, canvasDims.width, compositeLayersToDisplay, getOrCreateLayerCanvas]);

  const clearPreviewLayer = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvasDims.width, canvasDims.height);
  }, [canvasDims.height, canvasDims.width]);

  // Fit artboard inside viewport: padded contain normally, edge-to-edge full fill in Full-Screen mode.
  const fitCanvasToViewport = useCallback(
    (fullScreenOverride?: boolean) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const full = fullScreenOverride ?? isFullScreenRef.current;
      if (full) {
        const coverScale = Math.max(rect.width / canvasDims.width, rect.height / canvasDims.height);
        const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, coverScale));
        const ox = (rect.width - canvasDims.width * clamped) / 2;
        const oy = (rect.height - canvasDims.height * clamped) / 2;
        setZoom(clamped);
        setOffset({ x: ox, y: oy });
        return;
      }
      const padX = rect.width < 640 ? 20 : 48;
      const padY = rect.height < 640 ? 20 : 48;
      const scaleX = (rect.width - padX) / canvasDims.width;
      const scaleY = (rect.height - padY) / canvasDims.height;
      const fitScale = Math.max(MIN_ZOOM, Math.min(1.15, Math.min(scaleX, scaleY)));
      const ox = (rect.width - canvasDims.width * fitScale) / 2;
      const oy = (rect.height - canvasDims.height * fitScale) / 2;
      setZoom(fitScale);
      setOffset({ x: ox, y: oy });
    },
    [canvasDims.height, canvasDims.width]
  );

  // Track live viewport orientation & breakpoints so rotating or resizing transitions seamlessly.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    let prevWide = readLayoutMode().isWideStudio;
    let prevStudio = readLayoutMode().isStudioLayout;
    const syncLayout = () => {
      const next = readLayoutMode();
      setLayoutMode((curr) =>
        curr.isStudioLayout === next.isStudioLayout &&
        curr.isWideStudio === next.isWideStudio &&
        curr.isShortLandscape === next.isShortLandscape
          ? curr
          : next
      );
      if (next.isWideStudio !== prevWide) {
        setSidebarOpen(next.isWideStudio);
        prevWide = next.isWideStudio;
      }
      if (next.isStudioLayout !== prevStudio) {
        const nextPinned = readStoredRailPinned(next.isStudioLayout);
        setRailPinned(nextPinned);
        setRailExpanded(nextPinned);
        setSubPopover('none');
        setActivePopover((p) => (p === 'color' || p === 'layers' ? 'none' : p));
        prevStudio = next.isStudioLayout;
      }
    };
    const mqlLandscape = window.matchMedia('(orientation: landscape)');
    const mqlTablet = window.matchMedia('(min-width: 768px)');
    const mqlWide = window.matchMedia('(min-width: 1024px)');
    const mqlShort = window.matchMedia('(max-height: 500px)');
    mqlLandscape.addEventListener('change', syncLayout);
    mqlTablet.addEventListener('change', syncLayout);
    mqlWide.addEventListener('change', syncLayout);
    mqlShort.addEventListener('change', syncLayout);
    window.addEventListener('resize', syncLayout);
    return () => {
      mqlLandscape.removeEventListener('change', syncLayout);
      mqlTablet.removeEventListener('change', syncLayout);
      mqlWide.removeEventListener('change', syncLayout);
      mqlShort.removeEventListener('change', syncLayout);
      window.removeEventListener('resize', syncLayout);
    };
  }, [open]);

  // Refit artboard whenever the viewport geometry changes (rotation, sidebar dock toggle, full-screen).
  useEffect(() => {
    if (!open) return;
    const vp = viewportRef.current;
    let frame = window.requestAnimationFrame(() => fitCanvasToViewport());
    const scheduleFit = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => fitCanvasToViewport());
    };
    let observer: ResizeObserver | null = null;
    if (vp && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(scheduleFit);
      observer.observe(vp);
    }
    window.addEventListener('resize', scheduleFit);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleFit);
    };
  }, [open, fitCanvasToViewport]);

  // Refit smoothly when toggling Full-Screen so the drawing area immediately fills the viewport.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => fitCanvasToViewport(isFullScreen));
    return () => window.cancelAnimationFrame(frame);
  }, [open, isFullScreen, fitCanvasToViewport]);

  // Recomposite whenever layer order, visibility, or opacity changes.
  useEffect(() => {
    if (!open) return;
    compositeLayersToDisplay();
    setHasInk(hasVisibleInk());
  }, [open, layers, compositeLayersToDisplay, hasVisibleInk]);

  // Redraw background whenever paper tone, grid size, or pattern changes (never touches drawing layer).
  useEffect(() => {
    if (!open) return;
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawBackground(ctx, canvasDims.width, canvasDims.height, background, paperTone, gridSize);
  }, [open, background, paperTone, gridSize, canvasDims.width, canvasDims.height]);

  // Focus text input when opened on canvas.
  useEffect(() => {
    if (textDraft) {
      window.setTimeout(() => textAreaRef.current?.focus(), 20);
    }
  }, [textDraft?.x, textDraft?.y]);

  // Focus dimension label input when opened (select existing text when editing).
  useEffect(() => {
    if (dimensionDraft) {
      window.setTimeout(() => {
        const input = dimensionInputRef.current;
        if (!input) return;
        input.focus();
        if (editingPlacedIndexRef.current !== null) {
          input.select();
        }
      }, 20);
    }
  }, [dimensionDraft?.x1, dimensionDraft?.y1, dimensionDraft?.x2, dimensionDraft?.y2, editingPlacedIndex]);

  // Close the sizing-arrow side picker whenever the selection changes or clears.
  useEffect(() => {
    setSizeArrowPickerOpen(false);
  }, [selectedOpIndices]);

  // Live preview of a new dimension arrow while entering its sizing label.
  useEffect(() => {
    if (!open) return;
    if (dimensionDraft && editingPlacedIndexRef.current === null) {
      const previewCanvas = previewCanvasRef.current;
      const ctx = previewCanvas?.getContext('2d');
      if (ctx) {
        dimensionPreviewActiveRef.current = true;
        ctx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        const fallbackDist = `${Math.round(
          Math.hypot(dimensionDraft.x2 - dimensionDraft.x1, dimensionDraft.y2 - dimensionDraft.y1)
        )}px`;
        renderDimensionOp(ctx, {
          kind: 'dimension',
          layerId: activeLayerIdRef.current,
          color,
          size: Math.max(2, strokeSize),
          lineStyle,
          x1: dimensionDraft.x1,
          y1: dimensionDraft.y1,
          x2: dimensionDraft.x2,
          y2: dimensionDraft.y2,
          label: dimensionDraft.label.trim() || fallbackDist,
        });
      }
      return;
    }
    if (dimensionPreviewActiveRef.current) {
      dimensionPreviewActiveRef.current = false;
      clearPreviewLayer();
    }
  }, [
    open,
    dimensionDraft,
    canvasDims.width,
    canvasDims.height,
    color,
    strokeSize,
    lineStyle,
    clearPreviewLayer,
  ]);

  // Focus inline shape label input when opened.
  useEffect(() => {
    if (shapeLabelDraft) {
      window.setTimeout(() => shapeLabelInputRef.current?.focus(), 20);
    }
  }, [shapeLabelDraft?.opIndex]);

  // Focus save-to-My-Shapes input when opened.
  useEffect(() => {
    if (saveMyShapeOpen) {
      window.setTimeout(() => saveMyShapeInputRef.current?.focus(), 20);
    }
  }, [saveMyShapeOpen]);

  // Re-render offscreen layer canvases and refit when artboard dimensions change (crop / undo / redo / image load).
  const prevCanvasDimsRef = useRef<{ width: number; height: number }>(canvasDims);
  useEffect(() => {
    const prev = prevCanvasDimsRef.current;
    if (prev.width === canvasDims.width && prev.height === canvasDims.height) return;
    prevCanvasDimsRef.current = canvasDims;
    layerCanvasesRef.current.clear();
    const rafId = window.requestAnimationFrame(() => {
      replayDrawingLayer();
      fitCanvasToViewport();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [canvasDims, replayDrawingLayer, fitCanvasToViewport]);

  // Hydrate initialImage when editing an existing image note in DrawingPadModal.
  useEffect(() => {
    if (!open) {
      hydratedImageKeyRef.current = null;
      setSaveChoiceOpen(false);
      setSaveChoiceBusy(null);
      setCropRect(null);
      return;
    }
    if (!initialImage) return;
    if (hydratedImageKeyRef.current === initialImage.key) return;
    hydratedImageKeyRef.current = initialImage.key;

    let cancelled = false;
    const objectUrl = URL.createObjectURL(initialImage.blob);

    const hydrateImage = async () => {
      try {
        const img = await loadHtmlImage(objectUrl);
        if (cancelled) return;
        const rawW = img.naturalWidth || initialImage.attachment.width || 1280;
        const rawH = img.naturalHeight || initialImage.attachment.height || 960;
        const maxSide = 2400;
        const scale = Math.max(rawW, rawH) > maxSide ? maxSide / Math.max(rawW, rawH) : 1;
        const w = Math.max(64, Math.round(rawW * scale));
        const h = Math.max(64, Math.round(rawH * scale));

        const baseLayer: DrawingLayer = {
          id: 'layer-1',
          name: 'Image',
          visible: true,
          locked: false,
          opacity: 1,
        };
        layerSeqRef.current = 2;
        layersRef.current = [baseLayer];
        setLayers([baseLayer]);
        activeLayerIdRef.current = baseLayer.id;
        setActiveLayerId(baseLayer.id);

        const assetId = generateSafeId('img');
        assetsMapRef.current.set(assetId, {
          asset: {
            id: assetId,
            mimeType: initialImage.blob.type || 'image/png',
            dataUrl: objectUrl,
            width: w,
            height: h,
          },
          image: img,
        });

        opsRef.current = [
          {
            kind: 'image',
            layerId: baseLayer.id,
            assetId,
            image: img,
            x: 0,
            y: 0,
            width: w,
            height: h,
          },
        ];
        redoRef.current = [];
        undoSnapshotsRef.current = [];
        redoSnapshotsRef.current = [];
        layerCanvasesRef.current.clear();
        setBackground('plain');
        setCropRect(null);
        setTextDraft(null);
        clearSelection();
        setHasUnsavedChanges(false);
        setCanvasDims({ width: w, height: h });

        window.requestAnimationFrame(() => {
          if (cancelled) return;
          replayDrawingLayer();
          syncHistoryCounts();
          fitCanvasToViewport();
        });
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Could not load image for editing.'
          );
        }
      }
    };

    void hydrateImage();
    return () => {
      cancelled = true;
      URL.revokeObjectURL(objectUrl);
    };
  }, [open, initialImage, clearSelection, replayDrawingLayer, syncHistoryCounts, fitCanvasToViewport]);

  // Hydrate initialDraft when opening in Design mode.
  useEffect(() => {
    if (!open) {
      hydratedDraftKeyRef.current = null;
      return;
    }
    if (!initialDraft) return;
    const key = `${initialDraft.id}:${initialDraft.updatedAt}`;
    if (hydratedDraftKeyRef.current === key) return;
    hydratedDraftKeyRef.current = key;

    let cancelled = false;
    const hydrate = async () => {
      setCanvasDims({ width: initialDraft.artboardWidth, height: initialDraft.artboardHeight });
      setDesignTitle(initialDraft.title || 'Untitled Design');
      setBackground(initialDraft.background || 'grid');
      setPaperTone(initialDraft.paperTone || 'light');
      setGridSize(initialDraft.gridSize || 40);
      setSnapToGrid(Boolean(initialDraft.snapToGrid));
      setAngleSnap(Boolean(initialDraft.angleSnap));
      setCaption(initialDraft.buildNotes || '');

      const nextLayers =
        initialDraft.layers && initialDraft.layers.length > 0
          ? initialDraft.layers
          : [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, opacity: 1 }];
      const maxSeq = nextLayers.reduce((m, l) => {
        const match = /^layer-(\d+)$/.exec(l.id);
        return match ? Math.max(m, Number(match[1]) + 1) : m;
      }, nextLayers.length + 1);
      layerSeqRef.current = Math.max(2, maxSeq);
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const nextActiveId = nextLayers.some((l) => l.id === initialDraft.activeLayerId)
        ? initialDraft.activeLayerId
        : nextLayers[nextLayers.length - 1].id;
      activeLayerIdRef.current = nextActiveId;
      setActiveLayerId(nextActiveId);

      // Rehydrate image assets into HTMLImageElements before replaying canvas ops.
      const nextAssetsMap = new Map<string, { asset: DesignDraftAsset; image: HTMLImageElement }>();
      const entries = Object.values(initialDraft.assets || {});
      await Promise.all(
        entries.map(async (asset) => {
          try {
            const img = await loadHtmlImage(asset.dataUrl);
            if (!cancelled) nextAssetsMap.set(asset.id, { asset, image: img });
          } catch {
            // Skip broken asset gracefully
          }
        })
      );
      if (cancelled) return;
      assetsMapRef.current = nextAssetsMap;

      const deserializeOp = (s: SerializedDrawingOp): DrawingOp | null => {
        if (s.kind === 'image') {
          const hit = nextAssetsMap.get(s.assetId);
          if (!hit) return null;
          return {
            kind: 'image',
            layerId: s.layerId,
            ...(s.groupId ? { groupId: s.groupId } : {}),
            ...(s.rotation ? { rotation: s.rotation } : {}),
            assetId: s.assetId,
            image: hit.image,
            x: s.x,
            y: s.y,
            width: s.width,
            height: s.height,
          };
        }
        return s as DrawingOp;
      };

      opsRef.current = (initialDraft.ops || [])
        .map(deserializeOp)
        .filter((x): x is DrawingOp => x !== null);
      redoRef.current = (initialDraft.redoOps || [])
        .map(deserializeOp)
        .filter((x): x is DrawingOp => x !== null);
      undoSnapshotsRef.current = [];
      redoSnapshotsRef.current = [];
      clearSelection();
      setEditingPlacedIndex(null);

      layerCanvasesRef.current.clear();
      setHasUnsavedChanges(false);
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        replayDrawingLayer();
        syncHistoryCounts();
        fitCanvasToViewport();
      });
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [open, initialDraft, fitCanvasToViewport, replayDrawingLayer, syncHistoryCounts, clearSelection]);

  const pushOp = useCallback(
    (op: DrawingOp): number => {
      recordUndoSnapshot();
      opsRef.current.push(op);
      if (opsRef.current.length > MAX_HISTORY_OPS) {
        opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
      }
      const layerCanvas = getOrCreateLayerCanvas(op.layerId);
      const ctx = layerCanvas.getContext('2d');
      if (ctx) {
        renderOp(ctx, op, canvasDims.width, canvasDims.height);
      }
      compositeLayersToDisplay();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      return opsRef.current.length - 1;
    },
    [
      canvasDims.width,
      canvasDims.height,
      compositeLayersToDisplay,
      getOrCreateLayerCanvas,
      recordUndoSnapshot,
      syncHistoryCounts,
    ]
  );

  const commitTextDraft = useCallback(
    (options?: { autoSelect?: boolean }) => {
      const autoSelect = options?.autoSelect ?? true;
      const current = textDraftRef.current;
      if (!current) return;
      textDraftRef.current = null;
      setTextDraft(null);
      setTextColorOpen(false);
      const editIdx = editingPlacedIndexRef.current;
      editingPlacedIndexRef.current = null;
      setEditingPlacedIndex(null);
      const trimmed = current.text.replace(/\s+$/, '');
      if (editIdx !== null && opsRef.current[editIdx]?.kind === 'text') {
        recordUndoSnapshot();
        if (trimmed.length > 0) {
          const prev = opsRef.current[editIdx] as Extract<DrawingOp, { kind: 'text' }>;
          opsRef.current[editIdx] = {
            ...prev,
            text: trimmed,
            x: current.x,
            y: current.y,
            color,
            fontSize: textSize,
            bold: textBold,
            underline: textUnderline,
            align: textAlign,
            bgStyle: textBgStyle,
            fontFamily: textFont,
            ...(current.maxWidth ? { maxWidth: Math.round(current.maxWidth) } : { maxWidth: undefined }),
            ...(typeof current.rotation === 'number' ? { rotation: current.rotation } : {}),
          };
          if (autoSelect) {
            setSelectedOpIndices([editIdx]);
            setTool('select');
            setActivePopover('none');
          }
        } else {
          opsRef.current.splice(editIdx, 1);
          clearSelection();
        }
        replayDrawingLayer();
        syncHistoryCounts();
        setHasUnsavedChanges(true);
        setSelectionTick((t) => t + 1);
        return;
      }
      if (trimmed.length > 0) {
        const newIdx = pushOp({
          kind: 'text',
          layerId: activeLayerIdRef.current,
          text: trimmed,
          x: current.x,
          y: current.y,
          color,
          fontSize: textSize,
          bold: textBold,
          underline: textUnderline,
          align: textAlign,
          bgStyle: textBgStyle,
          fontFamily: textFont,
          ...(current.maxWidth ? { maxWidth: Math.round(current.maxWidth) } : {}),
          ...(typeof current.rotation === 'number' ? { rotation: current.rotation } : {}),
        });
        if (autoSelect) {
          setSelectedOpIndices([newIdx]);
          setTool('select');
          setActivePopover('none');
        }
      }
    },
    [
      clearSelection,
      color,
      pushOp,
      recordUndoSnapshot,
      replayDrawingLayer,
      syncHistoryCounts,
      textAlign,
      textBgStyle,
      textBold,
      textFont,
      textSize,
      textUnderline,
    ]
  );

  const cancelTextDraft = useCallback(() => {
    textDraftRef.current = null;
    setTextDraft(null);
    setTextColorOpen(false);
    setTextSizeOpen(false);
    editingPlacedIndexRef.current = null;
    setEditingPlacedIndex(null);
  }, []);

  const commitDimensionDraft = useCallback(
    (options?: { autoSelect?: boolean }) => {
      const autoSelect = options?.autoSelect ?? true;
      const current = dimensionDraftRef.current;
      if (!current) return;
      dimensionDraftRef.current = null;
      setDimensionDraft(null);
      const editIdx = editingPlacedIndexRef.current;
      editingPlacedIndexRef.current = null;
      setEditingPlacedIndex(null);
      const trimmed = current.label.trim();
      const fallbackDist = `${Math.round(Math.hypot(current.x2 - current.x1, current.y2 - current.y1))}px`;
      if (editIdx !== null && opsRef.current[editIdx]?.kind === 'dimension') {
        recordUndoSnapshot();
        const prev = opsRef.current[editIdx] as Extract<DrawingOp, { kind: 'dimension' }>;
        opsRef.current[editIdx] = {
          ...prev,
          label: trimmed || fallbackDist,
        };
        replayDrawingLayer();
        syncHistoryCounts();
        setHasUnsavedChanges(true);
        if (autoSelect) {
          setSelectedOpIndices(
            expandSelectionWithGroups(opsRef.current, [editIdx], prev.layerId)
          );
          setTool('select');
          setActivePopover('none');
        }
        setSelectionTick((t) => t + 1);
        return;
      }
      const groupTargets = (current.groupWithIndices || []).filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind !== 'clear');
      });
      if (groupTargets.length > 0) {
        recordUndoSnapshot();
        const existingGroupIds = new Set(
          groupTargets
            .map((idx) => {
              const op = opsRef.current[idx];
              return op && op.kind !== 'clear' ? op.groupId : undefined;
            })
            .filter((id): id is string => Boolean(id))
        );
        const allShareSingleGroup =
          existingGroupIds.size === 1 &&
          groupTargets.every((idx) => {
            const op = opsRef.current[idx];
            return Boolean(op && op.kind !== 'clear' && op.groupId);
          });
        const targetGroupId = allShareSingleGroup
          ? Array.from(existingGroupIds)[0]
          : generateSafeId('grp');
        for (const idx of groupTargets) {
          const op = opsRef.current[idx];
          if (op && op.kind !== 'clear') {
            opsRef.current[idx] = { ...op, groupId: targetGroupId };
          }
        }
        const newOp: Extract<DrawingOp, { kind: 'dimension' }> = {
          kind: 'dimension',
          layerId: activeLayerIdRef.current,
          groupId: targetGroupId,
          color,
          size: Math.max(2, strokeSize),
          lineStyle,
          x1: current.x1,
          y1: current.y1,
          x2: current.x2,
          y2: current.y2,
          label: trimmed || fallbackDist,
        };
        opsRef.current.push(newOp);
        let trimOffset = 0;
        if (opsRef.current.length > MAX_HISTORY_OPS) {
          trimOffset = opsRef.current.length - MAX_HISTORY_OPS;
          opsRef.current = opsRef.current.slice(trimOffset);
        }
        const newIdx = opsRef.current.length - 1;
        const layerCanvas = getOrCreateLayerCanvas(newOp.layerId);
        const ctx = layerCanvas.getContext('2d');
        if (ctx) {
          renderOp(ctx, newOp, canvasDims.width, canvasDims.height);
        }
        compositeLayersToDisplay();
        syncHistoryCounts();
        setHasUnsavedChanges(true);
        if (autoSelect) {
          const nextSelected = Array.from(
            new Set([
              ...groupTargets.map((idx) => idx - trimOffset).filter((idx) => idx >= 0),
              newIdx,
            ])
          );
          setSelectedOpIndices(nextSelected);
          setTool('select');
          setActivePopover('none');
          setSizeArrowPickerOpen(false);
        }
        setSelectionTick((t) => t + 1);
        return;
      }
      const newIdx = pushOp({
        kind: 'dimension',
        layerId: activeLayerIdRef.current,
        color,
        size: Math.max(2, strokeSize),
        lineStyle,
        x1: current.x1,
        y1: current.y1,
        x2: current.x2,
        y2: current.y2,
        label: trimmed || fallbackDist,
      });
      if (autoSelect) {
        setSelectedOpIndices([newIdx]);
        setTool('select');
        setActivePopover('none');
      }
    },
    [
      canvasDims.height,
      canvasDims.width,
      color,
      compositeLayersToDisplay,
      getOrCreateLayerCanvas,
      lineStyle,
      pushOp,
      recordUndoSnapshot,
      replayDrawingLayer,
      strokeSize,
      syncHistoryCounts,
    ]
  );

  const openQuickDimensionSide = useCallback(
    (side: 'top' | 'bottom' | 'left' | 'right') => {
      const targetIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind !== 'clear');
      });
      if (targetIndices.length === 0) return;
      const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
      const bounds = getMultiOpBounds(opsRef.current, targetIndices, measureCtx);
      if (!bounds) return;

      const lineW = Math.max(2, Math.min(8, strokeSize * 0.65));
      const tickHalf = Math.max(14, lineW * 3.5);
      const offset = Math.max(40, tickHalf + 24);
      const edgePad = Math.max(16, tickHalf + 6);
      const clampX = (v: number) => Math.max(12, Math.min(canvasDims.width - 12, v));
      const clampY = (v: number) => Math.max(12, Math.min(canvasDims.height - 12, v));

      let x1 = bounds.x;
      let y1 = bounds.y;
      let x2 = bounds.x + bounds.width;
      let y2 = bounds.y + bounds.height;

      if (side === 'top') {
        const y = Math.max(edgePad, bounds.y - offset);
        x1 = clampX(bounds.x);
        x2 = clampX(bounds.x + bounds.width);
        y1 = y;
        y2 = y;
      } else if (side === 'bottom') {
        const y = Math.min(canvasDims.height - edgePad, bounds.y + bounds.height + offset);
        x1 = clampX(bounds.x);
        x2 = clampX(bounds.x + bounds.width);
        y1 = y;
        y2 = y;
      } else if (side === 'left') {
        const x = Math.max(edgePad, bounds.x - offset);
        x1 = x;
        x2 = x;
        y1 = clampY(bounds.y);
        y2 = clampY(bounds.y + bounds.height);
      } else {
        const x = Math.min(canvasDims.width - edgePad, bounds.x + bounds.width + offset);
        x1 = x;
        x2 = x;
        y1 = clampY(bounds.y);
        y2 = clampY(bounds.y + bounds.height);
      }

      if (Math.hypot(x2 - x1, y2 - y1) < 2) return;

      setSizeArrowPickerOpen(false);
      setActivePopover('none');
      setSubPopover('none');
      editingPlacedIndexRef.current = null;
      setEditingPlacedIndex(null);
      setDimensionDraft({
        x1,
        y1,
        x2,
        y2,
        label: '',
        groupWithIndices: targetIndices,
      });
    },
    [canvasDims.height, canvasDims.width, strokeSize]
  );

  const handleUndo = useCallback(() => {
    clearSelection();
    if (undoSnapshotsRef.current.length > 0) {
      const currentSnap = cloneOpsList(opsRef.current);
      snapshotDimsRef.current.set(currentSnap, { ...canvasDimsRef.current });
      redoSnapshotsRef.current.push(currentSnap);
      const prevSnap = undoSnapshotsRef.current.pop()!;
      const prevDims = snapshotDimsRef.current.get(prevSnap);
      opsRef.current = prevSnap;
      if (
        prevDims &&
        (prevDims.width !== canvasDimsRef.current.width ||
          prevDims.height !== canvasDimsRef.current.height)
      ) {
        layerCanvasesRef.current.clear();
        setCanvasDims(prevDims);
        syncHistoryCounts();
        setHasUnsavedChanges(true);
        return;
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      return;
    }
    if (opsRef.current.length === 0) return;
    const popped = opsRef.current.pop();
    if (popped) {
      redoRef.current.push(popped);
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
    }
  }, [clearSelection, replayDrawingLayer, syncHistoryCounts]);

  const handleRedo = useCallback(() => {
    clearSelection();
    if (redoSnapshotsRef.current.length > 0) {
      const currentSnap = cloneOpsList(opsRef.current);
      snapshotDimsRef.current.set(currentSnap, { ...canvasDimsRef.current });
      undoSnapshotsRef.current.push(currentSnap);
      const nextSnap = redoSnapshotsRef.current.pop()!;
      const nextDims = snapshotDimsRef.current.get(nextSnap);
      opsRef.current = nextSnap;
      if (
        nextDims &&
        (nextDims.width !== canvasDimsRef.current.width ||
          nextDims.height !== canvasDimsRef.current.height)
      ) {
        layerCanvasesRef.current.clear();
        setCanvasDims(nextDims);
        syncHistoryCounts();
        setHasUnsavedChanges(true);
        return;
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      return;
    }
    if (redoRef.current.length === 0) return;
    const next = redoRef.current.pop();
    if (next) {
      opsRef.current.push(next);
      const layerCanvas = getOrCreateLayerCanvas(next.layerId);
      const ctx = layerCanvas.getContext('2d');
      if (ctx) {
        renderOp(ctx, next, canvasDims.width, canvasDims.height);
      }
      compositeLayersToDisplay();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
    }
  }, [canvasDims.width, canvasDims.height, clearSelection, compositeLayersToDisplay, getOrCreateLayerCanvas, replayDrawingLayer, syncHistoryCounts]);

  const handleDeleteSelectedOps = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => Boolean(opsRef.current[idx]));
    if (indices.length === 0) return;
    const toRemove = new Set(indices);
    recordUndoSnapshot();
    opsRef.current = opsRef.current.filter((_, idx) => !toRemove.has(idx));
    clearSelection();
    replayDrawingLayer();
    syncHistoryCounts();
    setHasUnsavedChanges(true);
  }, [clearSelection, recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]);

  const handleDuplicateSelectedOps = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear');
    });
    if (indices.length === 0) return;
    const offsetStep = snapToGrid ? Math.max(20, gridSize) : 28;
    const groupRemap = new Map<string, string>();
    recordUndoSnapshot();
    const clonedList = indices.map((idx) => {
      const cloned = translateOp(cloneOp(opsRef.current[idx]), offsetStep, offsetStep);
      if (cloned.kind !== 'clear' && cloned.groupId) {
        let nextGid = groupRemap.get(cloned.groupId);
        if (!nextGid) {
          nextGid = generateSafeId('grp');
          groupRemap.set(cloned.groupId, nextGid);
        }
        cloned.groupId = nextGid;
      }
      return cloned;
    });
    opsRef.current.push(...clonedList);
    if (opsRef.current.length > MAX_HISTORY_OPS) {
      opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
    }
    const startIdx = Math.max(0, opsRef.current.length - clonedList.length);
    const newIndices = clonedList.map((_, i) => startIdx + i);
    replayDrawingLayer();
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectedOpIndices(newIndices);
    setSelectionTick((t) => t + 1);
  }, [gridSize, recordUndoSnapshot, replayDrawingLayer, snapToGrid, syncHistoryCounts]);

  const handleGroupSelectedOps = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear');
    });
    if (indices.length < 2) return;
    const gid = generateSafeId('grp');
    recordUndoSnapshot();
    for (const idx of indices) {
      const op = opsRef.current[idx];
      if (op && op.kind !== 'clear') {
        opsRef.current[idx] = { ...op, groupId: gid };
      }
    }
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectionTick((t) => t + 1);
  }, [recordUndoSnapshot, syncHistoryCounts]);

  const handleUngroupSelectedOps = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear' && op.groupId);
    });
    if (indices.length === 0) return;
    recordUndoSnapshot();
    for (const idx of selectedOpIndicesRef.current) {
      const op = opsRef.current[idx];
      if (op && op.kind !== 'clear' && op.groupId) {
        const copy = { ...op };
        delete copy.groupId;
        opsRef.current[idx] = copy;
      }
    }
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectionTick((t) => t + 1);
  }, [recordUndoSnapshot, syncHistoryCounts]);

  const handleBringToFront = useCallback(() => {
    const indices = Array.from(new Set(selectedOpIndicesRef.current))
      .filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind !== 'clear');
      })
      .sort((a, b) => a - b);
    if (indices.length === 0) return;
    const layerId = activeLayerIdRef.current;
    const selectedSet = new Set(indices);
    const hasFollowingOnLayer = opsRef.current.some(
      (op, idx) => idx > indices[0] && !selectedSet.has(idx) && op.layerId === layerId && op.kind !== 'clear'
    );
    if (!hasFollowingOnLayer) return;
    recordUndoSnapshot();
    const remaining = opsRef.current.filter((_, idx) => !selectedSet.has(idx));
    const moved = indices.map((idx) => opsRef.current[idx]);
    const startIdx = remaining.length;
    opsRef.current = [...remaining, ...moved];
    setSelectedOpIndices(moved.map((_, i) => startIdx + i));
    replayDrawingLayer();
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectionTick((t) => t + 1);
  }, [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]);

  const handleSendToBack = useCallback(() => {
    const indices = Array.from(new Set(selectedOpIndicesRef.current))
      .filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind !== 'clear');
      })
      .sort((a, b) => a - b);
    if (indices.length === 0) return;
    const layerId = activeLayerIdRef.current;
    const segStart = getActiveLayerSegmentStart(opsRef.current, layerId);
    const selectedSet = new Set(indices);
    const hasPrecedingOnLayer = opsRef.current.some(
      (op, idx) =>
        idx >= segStart &&
        idx < indices[indices.length - 1] &&
        !selectedSet.has(idx) &&
        op.layerId === layerId &&
        op.kind !== 'clear'
    );
    if (!hasPrecedingOnLayer) return;
    recordUndoSnapshot();
    const remaining = opsRef.current.filter((_, idx) => !selectedSet.has(idx));
    const moved = indices.map((idx) => opsRef.current[idx]);
    const insertAt = getActiveLayerSegmentStart(remaining, layerId);
    remaining.splice(insertAt, 0, ...moved);
    opsRef.current = remaining;
    setSelectedOpIndices(moved.map((_, i) => insertAt + i));
    replayDrawingLayer();
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectionTick((t) => t + 1);
  }, [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]);

  const handleRotateSelectedOps = useCallback(
    (angleDeg = 90) => {
      const indices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind !== 'clear');
      });
      if (indices.length === 0) return;
      const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
      const gb = getMultiOpBounds(opsRef.current, indices, measureCtx);
      if (!gb) return;
      const cx = gb.x + gb.width / 2;
      const cy = gb.y + gb.height / 2;
      const delta = (angleDeg * Math.PI) / 180;
      recordUndoSnapshot();
      for (const idx of indices) {
        opsRef.current[idx] = rotateOpAround(opsRef.current[idx], cx, cy, delta, measureCtx);
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const handleCycleShapeFill = useCallback(() => {
    const fillableIndices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind === 'shape' && isFillableShapeTool(op.tool));
    });
    if (fillableIndices.length > 0) {
      const firstOp = opsRef.current[fillableIndices[0]];
      const currentMode =
        firstOp && firstOp.kind === 'shape' ? getShapeFillMode(firstOp) : shapeFillMode;
      const nextMode = nextShapeFillMode(currentMode);
      recordUndoSnapshot();
      for (const idx of fillableIndices) {
        const op = opsRef.current[idx];
        if (op && op.kind === 'shape' && isFillableShapeTool(op.tool)) {
          opsRef.current[idx] = {
            ...op,
            fillMode: nextMode,
            filled: nextMode !== 'none',
          };
        }
      }
      setShapeFillMode(nextMode);
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
      return;
    }
    setShapeFillMode((prev) => nextShapeFillMode(prev));
  }, [recordUndoSnapshot, replayDrawingLayer, shapeFillMode, syncHistoryCounts]);

  const handleSetFillMode = useCallback(
    (nextMode: ShapeFillMode) => {
      setShapeFillMode(nextMode);
      const fillableIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind === 'shape' && isFillableShapeTool(op.tool));
      });
      if (fillableIndices.length === 0) return;
      const anyDifferent = fillableIndices.some((idx) => {
        const op = opsRef.current[idx];
        return op && op.kind === 'shape' && getShapeFillMode(op) !== nextMode;
      });
      if (!anyDifferent) return;
      recordUndoSnapshot();
      for (const idx of fillableIndices) {
        const op = opsRef.current[idx];
        if (op && op.kind === 'shape' && isFillableShapeTool(op.tool)) {
          opsRef.current[idx] = {
            ...op,
            fillMode: nextMode,
            filled: nextMode !== 'none',
          };
        }
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const handleSetLineStyle = useCallback(
    (nextStyle: LineStyle) => {
      setLineStyle(nextStyle);
      const styledIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image' || op.kind === 'text') return false;
        if (op.kind === 'stroke' && op.tool === 'eraser') return false;
        return true;
      });
      if (styledIndices.length === 0) return;
      const anyDifferent = styledIndices.some((idx) => {
        const op = opsRef.current[idx];
        return (
          op &&
          (op.kind === 'shape' || op.kind === 'dimension' || (op.kind === 'stroke' && op.tool !== 'eraser')) &&
          getOpLineStyle(op) !== nextStyle
        );
      });
      if (!anyDifferent) return;
      recordUndoSnapshot();
      for (const idx of styledIndices) {
        const op = opsRef.current[idx];
        if (!op) continue;
        if (op.kind === 'shape' || op.kind === 'dimension' || (op.kind === 'stroke' && op.tool !== 'eraser')) {
          opsRef.current[idx] = { ...op, lineStyle: nextStyle };
        }
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const commitWeightDragSnapshot = useCallback(() => {
    if (weightDragSnapshotRef.current) {
      undoSnapshotsRef.current.push(weightDragSnapshotRef.current);
      if (undoSnapshotsRef.current.length > MAX_HISTORY_OPS) {
        undoSnapshotsRef.current = undoSnapshotsRef.current.slice(
          undoSnapshotsRef.current.length - MAX_HISTORY_OPS
        );
      }
      redoSnapshotsRef.current = [];
      weightDragSnapshotRef.current = null;
      syncHistoryCounts();
    }
  }, [syncHistoryCounts]);

  const handleSetLineWeight = useCallback(
    (nextSize: number, liveDrag = false) => {
      const clamped = Math.max(2, Math.min(36, Math.round(nextSize)));
      setStrokeSize(clamped);
      const weightedIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image' || op.kind === 'text') return false;
        if (op.kind === 'stroke' && op.tool === 'eraser') return false;
        return true;
      });
      if (weightedIndices.length === 0) return;
      if (liveDrag) {
        if (!weightDragSnapshotRef.current) {
          weightDragSnapshotRef.current = cloneOpsList(opsRef.current);
        }
      } else {
        weightDragSnapshotRef.current = null;
        recordUndoSnapshot();
      }
      for (const idx of weightedIndices) {
        const op = opsRef.current[idx];
        if (!op) continue;
        if (op.kind === 'shape' || op.kind === 'dimension') {
          opsRef.current[idx] = { ...op, size: clamped };
        } else if (op.kind === 'stroke' && op.tool !== 'eraser') {
          opsRef.current[idx] = {
            ...op,
            size: op.tool === 'marker' ? Math.max(12, Math.round(clamped * 2.6)) : clamped,
          };
        }
      }
      replayDrawingLayer();
      if (!liveDrag) syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const handleSetArrowHeadMode = useCallback(
    (nextMode: ArrowHeadMode) => {
      setArrowHeadMode(nextMode);
      const arrowIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        return Boolean(op && op.kind === 'shape' && isArrowShapeTool(op.tool));
      });
      if (arrowIndices.length === 0) return;
      const anyDifferent = arrowIndices.some((idx) => {
        const op = opsRef.current[idx];
        return op && op.kind === 'shape' && getArrowHeadMode(op) !== nextMode;
      });
      if (!anyDifferent) return;
      recordUndoSnapshot();
      for (const idx of arrowIndices) {
        const op = opsRef.current[idx];
        if (op && op.kind === 'shape' && isArrowShapeTool(op.tool)) {
          opsRef.current[idx] = {
            ...op,
            arrowHeads: nextMode,
          };
        }
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const applySwatchColor = useCallback(
    (nextColor: string) => {
      setColor(nextColor);
      const colorableIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image') return false;
        if (op.kind === 'stroke' && op.tool === 'eraser') return false;
        return true;
      });
      if (colorableIndices.length === 0) return;
      colorDragSnapshotRef.current = null;
      recordUndoSnapshot();
      for (const idx of colorableIndices) {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image') continue;
        if (op.kind === 'stroke' && op.tool === 'eraser') continue;
        opsRef.current[idx] = { ...op, color: nextColor };
      }
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const applyLivePickerColor = useCallback(
    (nextColor: string) => {
      setColor(nextColor);
      const colorableIndices = selectedOpIndicesRef.current.filter((idx) => {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image') return false;
        if (op.kind === 'stroke' && op.tool === 'eraser') return false;
        return true;
      });
      if (colorableIndices.length === 0) return;
      if (!colorDragSnapshotRef.current) {
        colorDragSnapshotRef.current = cloneOpsList(opsRef.current);
      }
      for (const idx of colorableIndices) {
        const op = opsRef.current[idx];
        if (!op || op.kind === 'clear' || op.kind === 'image') continue;
        if (op.kind === 'stroke' && op.tool === 'eraser') continue;
        opsRef.current[idx] = { ...op, color: nextColor };
      }
      replayDrawingLayer();
      setHasUnsavedChanges(true);
      setSelectionTick((t) => t + 1);
    },
    [replayDrawingLayer]
  );

  const commitShapeLabelDraft = useCallback(() => {
    const current = shapeLabelDraftRef.current;
    if (!current) return;
    shapeLabelDraftRef.current = null;
    setShapeLabelDraft(null);
    const op = opsRef.current[current.opIndex];
    if (!op || op.kind !== 'shape') return;
    const trimmed = current.label.trim();
    const prevLabel = op.label?.trim() || '';
    if (trimmed === prevLabel) return;
    recordUndoSnapshot();
    opsRef.current[current.opIndex] = {
      ...op,
      ...(trimmed ? { label: trimmed } : { label: undefined }),
    };
    replayDrawingLayer();
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    setSelectionTick((t) => t + 1);
  }, [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]);

  const handleEditSelectedOp = useCallback(() => {
    const indices = selectedOpIndicesRef.current;
    if (indices.length === 0) return;
    if (indices.length === 1) {
      const idx = indices[0];
      const op = opsRef.current[idx];
      if (!op) return;
      if (op.kind === 'text') {
        setEditingPlacedIndex(idx);
        editingPlacedIndexRef.current = idx;
        setColor(op.color);
        setTextSize(op.fontSize);
        setTextBold(op.bold);
        setTextUnderline(Boolean(op.underline));
        setTextAlign(op.align || 'left');
        setTextBgStyle(op.bgStyle || 'none');
        setTextFont(op.fontFamily || 'outfit');
        setTextDraft({
          x: op.x,
          y: op.y,
          text: op.text,
          maxWidth: op.maxWidth,
          rotation: op.rotation || 0,
        });
      } else if (op.kind === 'dimension') {
        setEditingPlacedIndex(idx);
        editingPlacedIndexRef.current = idx;
        setDimensionDraft({
          x1: op.x1,
          y1: op.y1,
          x2: op.x2,
          y2: op.y2,
          label: op.label,
        });
      } else if (op.kind === 'shape' && isLabelableShapeTool(op.tool)) {
        setShapeLabelDraft({
          opIndex: idx,
          tool: op.tool,
          label: op.label || '',
        });
      }
      return;
    }
    const dimIdx = indices.find((i) => opsRef.current[i]?.kind === 'dimension');
    if (dimIdx === undefined) return;
    const dimOp = opsRef.current[dimIdx];
    if (!dimOp || dimOp.kind !== 'dimension') return;
    setEditingPlacedIndex(dimIdx);
    editingPlacedIndexRef.current = dimIdx;
    setDimensionDraft({
      x1: dimOp.x1,
      y1: dimOp.y1,
      x2: dimOp.x2,
      y2: dimOp.y2,
      label: dimOp.label,
    });
  }, []);

  const switchEditingDimension = useCallback(
    (nextIdx: number) => {
      const current = dimensionDraftRef.current;
      const prevIdx = editingPlacedIndexRef.current;
      if (prevIdx === nextIdx) return;
      if (current && prevIdx !== null && opsRef.current[prevIdx]?.kind === 'dimension') {
        const prevOp = opsRef.current[prevIdx] as Extract<DrawingOp, { kind: 'dimension' }>;
        const trimmed = current.label.trim();
        const fallbackDist = `${Math.round(Math.hypot(current.x2 - current.x1, current.y2 - current.y1))}px`;
        const nextLabel = trimmed || fallbackDist;
        if (nextLabel !== prevOp.label) {
          recordUndoSnapshot();
          opsRef.current[prevIdx] = { ...prevOp, label: nextLabel };
          replayDrawingLayer();
          syncHistoryCounts();
          setHasUnsavedChanges(true);
        }
      }
      const nextOp = opsRef.current[nextIdx];
      if (!nextOp || nextOp.kind !== 'dimension') return;
      editingPlacedIndexRef.current = nextIdx;
      setEditingPlacedIndex(nextIdx);
      setDimensionDraft({
        x1: nextOp.x1,
        y1: nextOp.y1,
        x2: nextOp.x2,
        y2: nextOp.y2,
        label: nextOp.label,
      });
      setSelectionTick((t) => t + 1);
    },
    [recordUndoSnapshot, replayDrawingLayer, syncHistoryCounts]
  );

  const handleClearCanvas = useCallback(() => {
    const targetId = activeLayerIdRef.current;
    clearSelection();
    pushOp({ kind: 'clear', layerId: targetId });
    setConfirmClear(false);
    setActivePopover('none');
  }, [clearSelection, pushOp]);

  const showNotice = useCallback((msg: string) => {
    setNoticeMsg(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeMsg(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  const openSaveMyShapeDialog = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear');
    });
    if (indices.length === 0) return;
    let suggested = indices.length > 1 ? 'Custom Group' : 'Custom Shape';
    if (indices.length === 1) {
      const op = opsRef.current[indices[0]];
      if (op?.kind === 'shape') {
        const def = getShapeDefinition(op.tool);
        suggested = op.label?.trim() || def?.label || 'Custom Shape';
      } else if (op?.kind === 'text' && op.text.trim()) {
        suggested = op.text.trim().slice(0, 24);
      }
    }
    setSaveMyShapeName(suggested);
    setSaveMyShapeError(null);
    setSaveMyShapeOpen(true);
  }, []);

  const handleConfirmSaveMyShape = useCallback(() => {
    const indices = selectedOpIndicesRef.current.filter((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear');
    });
    if (indices.length === 0) {
      setSaveMyShapeOpen(false);
      return;
    }
    const cleanName = saveMyShapeName.trim().slice(0, 32) || 'Custom Shape';
    const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
    const bounds = getMultiOpBounds(opsRef.current, indices, measureCtx);
    if (!bounds || bounds.width < 1 || bounds.height < 1) {
      setSaveMyShapeError('Could not measure selection bounds.');
      return;
    }

    const serializedOps: SerializedDrawingOp[] = [];
    const embeddedAssets: Record<string, DesignDraftAsset> = {};
    let skippedLargeImage = false;
    for (const idx of indices) {
      const orig = opsRef.current[idx];
      if (!orig || orig.kind === 'clear') continue;
      const shifted = translateOp(cloneOp(orig), -bounds.x, -bounds.y);
      if (shifted.kind === 'image') {
        const assetId = shifted.assetId;
        const hit = assetId ? assetsMapRef.current.get(assetId) : undefined;
        if (!hit || hit.asset.dataUrl.length > 120_000) {
          skippedLargeImage = true;
          continue;
        }
        embeddedAssets[hit.asset.id] = { ...hit.asset };
        serializedOps.push({
          kind: 'image',
          layerId: '',
          ...(shifted.groupId ? { groupId: shifted.groupId } : {}),
          ...(shifted.rotation ? { rotation: shifted.rotation } : {}),
          assetId: hit.asset.id,
          x: shifted.x,
          y: shifted.y,
          width: shifted.width,
          height: shifted.height,
        });
      } else {
        serializedOps.push({ ...(shifted as SerializedDrawingOp), layerId: '' } as SerializedDrawingOp);
      }
    }

    if (serializedOps.length === 0) {
      setSaveMyShapeError(
        skippedLargeImage
          ? 'Selected image is too large for local My Shapes storage.'
          : 'No savable items in selection.'
      );
      return;
    }

    const entry: MyShapeItem = {
      id: generateSafeId('myshp'),
      name: cleanName,
      kind: 'assembly',
      width: Math.max(24, Math.round(bounds.width)),
      height: Math.max(24, Math.round(bounds.height)),
      previewSvgDataUrl: buildAssemblyPreviewSvgDataUrl(
        serializedOps,
        bounds.width,
        bounds.height
      ),
      ops: serializedOps,
      ...(Object.keys(embeddedAssets).length > 0 ? { assets: embeddedAssets } : {}),
      createdAt: Date.now(),
    };

    const next = [entry, ...myShapes].slice(0, 30);
    const saved = saveMyShapes(next);
    if (!saved.ok) {
      setSaveMyShapeError(saved.error);
      return;
    }
    setMyShapes(next);
    setSaveMyShapeOpen(false);
    setSaveMyShapeError(null);
    setShapeCategory('my_shapes');
    showNotice(
      skippedLargeImage
        ? `Saved "${cleanName}" (skipped oversized image)`
        : `Saved "${cleanName}" to My Shapes`
    );
  }, [myShapes, saveMyShapeName, showNotice]);

  const handleOpenSvgImport = useCallback(() => {
    setSvgImportName('');
    setSvgImportRaw('');
    setSvgImportError(null);
    setSvgImportOpen(true);
  }, []);

  const handleSvgFileChange = useCallback(async (file: File | null) => {
    if (!file) return;
    setSvgImportError(null);
    try {
      const text = await file.text();
      setSvgImportRaw(text);
      setSvgImportName((prev) => {
        if (prev.trim()) return prev;
        return file.name.replace(/\.svg$/i, '').slice(0, 32) || 'Custom SVG';
      });
      const check = sanitizeAndNormalizeSvg(text);
      if (!check.ok) {
        setSvgImportError(check.error);
      }
    } catch {
      setSvgImportError('Could not read the selected SVG file.');
    }
  }, []);

  const handleSaveImportedSvg = useCallback(() => {
    const result = sanitizeAndNormalizeSvg(svgImportRaw);
    if (!result.ok) {
      setSvgImportError(result.error);
      return;
    }
    const cleanName = svgImportName.trim().slice(0, 32) || 'Custom SVG';
    const entry: MyShapeItem = {
      id: generateSafeId('mysvg'),
      name: cleanName,
      kind: 'svg',
      width: result.width,
      height: result.height,
      svgMarkup: result.svgMarkup,
      previewSvgDataUrl: result.dataUrl,
      createdAt: Date.now(),
    };
    const next = [entry, ...myShapes].slice(0, 30);
    const saved = saveMyShapes(next);
    if (!saved.ok) {
      setSvgImportError(saved.error);
      return;
    }
    setMyShapes(next);
    setSvgImportOpen(false);
    setSvgImportRaw('');
    setSvgImportName('');
    setSvgImportError(null);
    setShapeCategory('my_shapes');
    showNotice(`Added "${cleanName}" to My Shapes`);
  }, [myShapes, showNotice, svgImportName, svgImportRaw]);

  const handleDeleteMyShape = useCallback(
    (id: string) => {
      const next = myShapes.filter((item) => item.id !== id);
      saveMyShapes(next);
      setMyShapes(next);
    },
    [myShapes]
  );

  const handleStampMyShape = useCallback(
    async (item: MyShapeItem) => {
      const vp = viewportRef.current;
      let centerX = canvasDims.width / 2;
      let centerY = canvasDims.height / 2;
      if (vp) {
        const rect = vp.getBoundingClientRect();
        centerX = (rect.width / 2 - offsetRef.current.x) / Math.max(0.1, zoomRef.current);
        centerY = (rect.height / 2 - offsetRef.current.y) / Math.max(0.1, zoomRef.current);
      }
      const targetLayerId = activeLayerIdRef.current;

      if (item.kind === 'svg') {
        const verified = sanitizeAndNormalizeSvg(item.svgMarkup);
        if (!verified.ok) {
          showNotice('Could not stamp SVG: invalid markup');
          return;
        }
        try {
          const img = await loadHtmlImage(verified.dataUrl);
          const assetId = generateSafeId('svg');
          const asset: DesignDraftAsset = {
            id: assetId,
            mimeType: 'image/svg+xml',
            dataUrl: verified.dataUrl,
            width: verified.width,
            height: verified.height,
          };
          assetsMapRef.current.set(assetId, { asset, image: img });
          const x = Math.max(12, Math.min(canvasDims.width - verified.width - 12, centerX - verified.width / 2));
          const y = Math.max(12, Math.min(canvasDims.height - verified.height - 12, centerY - verified.height / 2));
          const op: DrawingOp = {
            kind: 'image',
            layerId: targetLayerId,
            assetId,
            image: img,
            x,
            y,
            width: verified.width,
            height: verified.height,
          };
          recordUndoSnapshot();
          opsRef.current.push(op);
          if (opsRef.current.length > MAX_HISTORY_OPS) {
            opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
          }
          const newIdx = opsRef.current.length - 1;
          replayDrawingLayer();
          syncHistoryCounts();
          setHasUnsavedChanges(true);
          setTool('select');
          setActivePopover('none');
          setSelectedOpIndices([newIdx]);
          setSelectionTick((t) => t + 1);
        } catch {
          showNotice('Could not render SVG onto canvas');
        }
        return;
      }

      // Stamp saved assembly (rehydrating any embedded images)
      const assetRemap = new Map<string, { assetId: string; image: HTMLImageElement }>();
      if (item.assets) {
        for (const [oldId, asset] of Object.entries(item.assets)) {
          try {
            const safeUrl =
              asset.mimeType === 'image/svg+xml'
                ? (() => {
                    try {
                      const raw = decodeURIComponent(
                        asset.dataUrl.replace(/^data:image\/svg\+xml;charset=utf-8,/, '')
                      );
                      const checked = sanitizeAndNormalizeSvg(raw);
                      return checked.ok ? checked.dataUrl : null;
                    } catch {
                      return null;
                    }
                  })()
                : asset.dataUrl.startsWith('data:image/png;base64,') ||
                  asset.dataUrl.startsWith('data:image/jpeg;base64,') ||
                  asset.dataUrl.startsWith('data:image/webp;base64,')
                ? asset.dataUrl
                : null;
            if (!safeUrl) continue;
            const img = await loadHtmlImage(safeUrl);
            const newId = generateSafeId('img');
            assetsMapRef.current.set(newId, {
              asset: { ...asset, id: newId, dataUrl: safeUrl },
              image: img,
            });
            assetRemap.set(oldId, { assetId: newId, image: img });
          } catch {
            // Skip unreadable embedded image
          }
        }
      }

      const xOffset = Math.max(12, Math.min(canvasDims.width - item.width - 12, centerX - item.width / 2));
      const yOffset = Math.max(12, Math.min(canvasDims.height - item.height - 12, centerY - item.height / 2));
      const defaultGroupId = item.ops.length > 1 ? generateSafeId('grp') : undefined;
      const groupRemap = new Map<string, string>();
      const stamped: DrawingOp[] = [];

      for (const s of item.ops) {
        if (s.kind === 'clear') continue;
        let nextGroupId = defaultGroupId;
        if (s.groupId) {
          let mapped = groupRemap.get(s.groupId);
          if (!mapped) {
            mapped = generateSafeId('grp');
            groupRemap.set(s.groupId, mapped);
          }
          nextGroupId = mapped;
        }
        if (s.kind === 'image') {
          const hit = assetRemap.get(s.assetId);
          if (!hit) continue;
          stamped.push({
            kind: 'image',
            layerId: targetLayerId,
            ...(nextGroupId ? { groupId: nextGroupId } : {}),
            ...(s.rotation ? { rotation: s.rotation } : {}),
            assetId: hit.assetId,
            image: hit.image,
            x: s.x + xOffset,
            y: s.y + yOffset,
            width: s.width,
            height: s.height,
          });
        } else {
          const cloned = cloneOp(s as DrawingOp);
          if (cloned.kind !== 'clear') {
            cloned.layerId = targetLayerId;
            if (nextGroupId) cloned.groupId = nextGroupId;
            else delete cloned.groupId;
            stamped.push(translateOp(cloned, xOffset, yOffset));
          }
        }
      }

      if (stamped.length === 0) {
        showNotice('Saved shape has no renderable items');
        return;
      }

      recordUndoSnapshot();
      opsRef.current.push(...stamped);
      if (opsRef.current.length > MAX_HISTORY_OPS) {
        opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
      }
      const startIdx = Math.max(0, opsRef.current.length - stamped.length);
      const newIndices = stamped.map((_, i) => startIdx + i);
      replayDrawingLayer();
      syncHistoryCounts();
      setHasUnsavedChanges(true);
      setTool('select');
      setActivePopover('none');
      setSelectedOpIndices(newIndices);
      setSelectionTick((t) => t + 1);
    },
    [canvasDims.height, canvasDims.width, recordUndoSnapshot, replayDrawingLayer, showNotice, syncHistoryCounts]
  );

  const cancelLongPress = useCallback(() => {
    if (longPressRef.current.timer !== null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
    longPressRef.current.pointerId = null;
  }, []);

  const discardPendingImage = useCallback(() => {
    const current = pendingImageRef.current;
    if (current) {
      URL.revokeObjectURL(current.previewUrl);
      pendingImageRef.current = null;
    }
    setPendingImage(null);
  }, []);

  useEffect(() => {
    return () => {
      cancelLongPress();
      if (pendingImageRef.current) {
        URL.revokeObjectURL(pendingImageRef.current.previewUrl);
        pendingImageRef.current = null;
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (document.fullscreenElement === rootRef.current) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [cancelLongPress]);

  // Sync full-screen toggle if user exits native fullscreen via browser Escape key.
  useEffect(() => {
    if (!open) return;
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullScreen) {
        setIsFullScreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [open, isFullScreen]);

  const toggleFullScreen = useCallback(() => {
    setActivePopover('none');
    setPasteMenu(null);
    setIsFullScreen((prev) => {
      const next = !prev;
      const el = rootRef.current;
      if (next) {
        if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
          void el.requestFullscreen().catch(() => {});
        }
      } else if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  }, []);

  const loadImageBlobIntoPlacement = useCallback(
    (blob: Blob, centerCanvasX?: number, centerCanvasY?: number) => {
      setErrorMsg(null);
      setPasteMenu(null);
      setActivePopover('none');
      if (textDraftRef.current) commitTextDraft({ autoSelect: false });
      if (pendingImageRef.current) {
        URL.revokeObjectURL(pendingImageRef.current.previewUrl);
        pendingImageRef.current = null;
      }

      const objectUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const natW = Math.max(1, img.naturalWidth);
        const natH = Math.max(1, img.naturalHeight);
        const maxW = canvasDims.width * 0.72;
        const maxH = canvasDims.height * 0.72;
        const scale = Math.min(1, maxW / natW, maxH / natH);
        const width = Math.max(64, Math.round(natW * scale));
        const height = Math.max(64, Math.round(natH * scale));
        const cx = centerCanvasX ?? canvasDims.width / 2;
        const cy = centerCanvasY ?? canvasDims.height / 2;
        const x = Math.max(0, Math.min(canvasDims.width - width, cx - width / 2));
        const y = Math.max(0, Math.min(canvasDims.height - height, cy - height / 2));
        const assetId = generateSafeId('img');
        setPendingImage({
          assetId,
          assetMimeType: blob.type || 'image/png',
          image: img,
          previewUrl: objectUrl,
          x,
          y,
          width,
          height,
          aspect: natW / natH,
        });
        void blobToDataUrl(blob)
          .then((dataUrl) => {
            assetsMapRef.current.set(assetId, {
              asset: {
                id: assetId,
                mimeType: blob.type || 'image/png',
                dataUrl,
                width: natW,
                height: natH,
              },
              image: img,
            });
            setPendingImage((curr) =>
              curr && curr.assetId === assetId ? { ...curr, assetDataUrl: dataUrl } : curr
            );
          })
          .catch(() => {});
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setErrorMsg('Could not load that image.');
      };
      img.src = objectUrl;
    },
    [canvasDims.width, canvasDims.height, commitTextDraft]
  );

  const ensureActiveLayerEditable = useCallback((): boolean => {
    const active = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!active) return false;
    if (active.locked) {
      showNotice(`"${active.name}" is locked. Unlock it in Layers to edit.`);
      return false;
    }
    if (!active.visible) {
      showNotice(`"${active.name}" is hidden. Show it in Layers to edit.`);
      return false;
    }
    return true;
  }, [showNotice]);

  const handleAddLayer = () => {
    const id = `layer-${layerSeqRef.current++}`;
    const nextNum = layerSeqRef.current - 1;
    const newLayer: DrawingLayer = {
      id,
      name: `Layer ${nextNum}`,
      visible: true,
      locked: false,
      opacity: 1,
    };
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === activeLayerIdRef.current);
      if (idx === -1) return [...prev, newLayer];
      const copy = [...prev];
      copy.splice(idx + 1, 0, newLayer);
      return copy;
    });
    setActiveLayerId(id);
    setHasUnsavedChanges(true);
  };

  const handleAddBuildLayers = () => {
    const existingNames = new Set(layersRef.current.map((l) => l.name.toLowerCase()));
    const toAdd: DrawingLayer[] = [];
    for (const presetName of BUILD_PRESET_LAYER_NAMES) {
      if (existingNames.has(presetName.toLowerCase())) continue;
      toAdd.push({
        id: `layer-${layerSeqRef.current++}`,
        name: presetName,
        visible: true,
        locked: false,
        opacity: 1,
      });
    }
    if (toAdd.length === 0) {
      showNotice('Build layers already present.');
      return;
    }
    setLayers((prev) => [...prev, ...toAdd]);
    setActiveLayerId(toAdd[toAdd.length - 1].id);
    setHasUnsavedChanges(true);
    showNotice(`Added ${toAdd.length} build layer${toAdd.length === 1 ? '' : 's'}`);
  };

  const handleDuplicateLayer = () => {
    const current = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!current) return;
    const newId = `layer-${layerSeqRef.current++}`;
    const dupLayer: DrawingLayer = {
      ...current,
      id: newId,
      name: `${current.name} copy`,
      locked: false,
    };
    const copiedOps = opsRef.current
      .filter((op) => op.layerId === current.id)
      .map((op) => ({ ...op, layerId: newId }));
    opsRef.current.push(...copiedOps);
    redoRef.current = [];
    undoSnapshotsRef.current = [];
    redoSnapshotsRef.current = [];
    clearSelection();
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === current.id);
      const copy = [...prev];
      copy.splice(idx + 1, 0, dupLayer);
      return copy;
    });
    setActiveLayerId(newId);
    window.requestAnimationFrame(() => {
      replayDrawingLayer();
      syncHistoryCounts();
    });
  };

  const handleDeleteLayer = () => {
    if (layersRef.current.length <= 1) return;
    const targetId = activeLayerIdRef.current;
    const idx = layersRef.current.findIndex((l) => l.id === targetId);
    const remaining = layersRef.current.filter((l) => l.id !== targetId);
    const nextActive = remaining[Math.max(0, idx - 1)] || remaining[0];
    opsRef.current = opsRef.current.filter((op) => op.layerId !== targetId);
    redoRef.current = redoRef.current.filter((op) => op.layerId !== targetId);
    undoSnapshotsRef.current = [];
    redoSnapshotsRef.current = [];
    clearSelection();
    layerCanvasesRef.current.delete(targetId);
    setLayers(remaining);
    setActiveLayerId(nextActive.id);
    window.requestAnimationFrame(() => {
      replayDrawingLayer();
      syncHistoryCounts();
    });
  };

  const handleMoveLayer = (layerId: string, dir: 'up' | 'down') => {
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === layerId);
      if (idx === -1) return prev;
      const targetIdx = dir === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  };

  const handleMergeDown = () => {
    const idx = layersRef.current.findIndex((l) => l.id === activeLayerIdRef.current);
    if (idx <= 0) return;
    const upper = layersRef.current[idx];
    const lower = layersRef.current[idx - 1];
    if (lower.locked) {
      showNotice(`"${lower.name}" is locked. Unlock it to merge down.`);
      return;
    }
    opsRef.current = opsRef.current.map((op) =>
      op.layerId === upper.id ? { ...op, layerId: lower.id } : op
    );
    redoRef.current = redoRef.current.map((op) =>
      op.layerId === upper.id ? { ...op, layerId: lower.id } : op
    );
    undoSnapshotsRef.current = [];
    redoSnapshotsRef.current = [];
    clearSelection();
    layerCanvasesRef.current.delete(upper.id);
    setLayers((prev) => prev.filter((l) => l.id !== upper.id));
    setActiveLayerId(lower.id);
    window.requestAnimationFrame(() => {
      replayDrawingLayer();
      syncHistoryCounts();
    });
  };

  const commitLayerRename = () => {
    if (!renamingLayerId) return;
    const nextName = renameDraft.trim();
    if (nextName) {
      setLayers((prev) =>
        prev.map((l) => (l.id === renamingLayerId ? { ...l, name: nextName.slice(0, 32) } : l))
      );
    }
    setRenamingLayerId(null);
    setRenameDraft('');
  };

  const commitPendingImage = useCallback(
    (options?: { autoSelect?: boolean }) => {
      const autoSelect = options?.autoSelect ?? true;
      const img = pendingImageRef.current;
      if (!img) return;
      if (!ensureActiveLayerEditable()) return;
      pendingImageRef.current = null;
      setPendingImage(null);
      const assetId = img.assetId || generateSafeId('img');
      if (img.assetDataUrl && !assetsMapRef.current.has(assetId)) {
        assetsMapRef.current.set(assetId, {
          asset: {
            id: assetId,
            mimeType: img.assetMimeType || 'image/png',
            dataUrl: img.assetDataUrl,
            width: img.image.naturalWidth || img.width,
            height: img.image.naturalHeight || img.height,
          },
          image: img.image,
        });
      }
      const newIdx = pushOp({
        kind: 'image',
        layerId: activeLayerIdRef.current,
        assetId,
        image: img.image,
        x: img.x,
        y: img.y,
        width: img.width,
        height: img.height,
      });
      if (autoSelect) {
        setSelectedOpIndices([newIdx]);
        setTool('select');
        setActivePopover('none');
      }
      window.setTimeout(() => URL.revokeObjectURL(img.previewUrl), 250);
    },
    [ensureActiveLayerEditable, pushOp]
  );

  const placePastedText = useCallback(
    (rawText: string, canvasX?: number, canvasY?: number) => {
      const cleaned = rawText.replace(/\r\n/g, '\n').trim();
      if (!cleaned) return false;
      setPasteMenu(null);
      setActivePopover('none');
      if (pendingImageRef.current) commitPendingImage({ autoSelect: false });
      const targetX = canvasX ?? canvasDims.width * 0.2;
      const targetY = canvasY ?? canvasDims.height * 0.3;
      const clampedX = Math.max(16, Math.min(canvasDims.width - 260, targetX));
      const clampedY = Math.max(16, Math.min(canvasDims.height - 96, targetY));
      setTextDraft({ x: clampedX, y: clampedY, text: cleaned });
      return true;
    },
    [canvasDims.width, canvasDims.height, commitPendingImage]
  );

  const handleClipboardPasteFromMenu = useCallback(
    async (canvasX: number, canvasY: number) => {
      setPasteMenu(null);
      setErrorMsg(null);
      if (!navigator.clipboard) {
        showNotice('Clipboard unavailable — use Ctrl+V or Import image.');
        return;
      }

      if (typeof navigator.clipboard.read === 'function') {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find((t) => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              loadImageBlobIntoPlacement(blob, canvasX, canvasY);
              return;
            }
          }
          for (const item of items) {
            if (item.types.includes('text/plain')) {
              const blob = await item.getType('text/plain');
              const text = await blob.text();
              if (placePastedText(text, canvasX, canvasY)) return;
            }
          }
          showNotice('Clipboard is empty.');
          return;
        } catch {
          // Fall back to readText() when full clipboard read permission isn't granted.
        }
      }

      if (typeof navigator.clipboard.readText === 'function') {
        try {
          const text = await navigator.clipboard.readText();
          if (placePastedText(text, canvasX, canvasY)) return;
          showNotice('Clipboard is empty — use Ctrl+V or Import image.');
          return;
        } catch {
          showNotice('Paste blocked by browser — use Ctrl+V or Import image.');
          return;
        }
      }

      showNotice('Use Ctrl+V or Import image to add clipboard content.');
    },
    [loadImageBlobIntoPlacement, placePastedText, showNotice]
  );

  // Desktop Ctrl+V / Cmd+V paste support (images & text) when not typing inside an input/textarea.
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        return;
      }
      const data = e.clipboardData;
      if (!data) return;

      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            loadImageBlobIntoPlacement(file);
            return;
          }
        }
      }

      const text = data.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        const vp = viewportRef.current;
        if (vp) {
          const rect = vp.getBoundingClientRect();
          const cx = (rect.width / 2 - offsetRef.current.x) / zoomRef.current;
          const cy = (rect.height / 2 - offsetRef.current.y) / zoomRef.current;
          placePastedText(text, cx - 120, cy - 30);
        } else {
          placePastedText(text);
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, loadImageBlobIntoPlacement, placePastedText]);

  const cancelCrop = useCallback(() => {
    setCropRect(null);
    setTool('select');
  }, []);

  const commitCrop = useCallback(() => {
    const rect = cropRectRef.current;
    if (!rect) return;
    const cx = Math.max(0, Math.round(rect.x));
    const cy = Math.max(0, Math.round(rect.y));
    const cw = Math.max(32, Math.min(canvasDimsRef.current.width - cx, Math.round(rect.width)));
    const ch = Math.max(32, Math.min(canvasDimsRef.current.height - cy, Math.round(rect.height)));

    if (
      cx === 0 &&
      cy === 0 &&
      cw === canvasDimsRef.current.width &&
      ch === canvasDimsRef.current.height
    ) {
      setCropRect(null);
      setTool('select');
      return;
    }

    recordUndoSnapshot();
    opsRef.current = opsRef.current.map((op) => translateOp(op, -cx, -cy));
    layerCanvasesRef.current.clear();
    setCropRect(null);
    setTool('select');
    setCanvasDims({ width: cw, height: ch });
    syncHistoryCounts();
    setHasUnsavedChanges(true);
    showNotice(`Cropped to ${cw}×${ch}`);
  }, [recordUndoSnapshot, showNotice, syncHistoryCounts]);

  const handleCropDragStart = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      handle: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
    ) => {
      const current = cropRectRef.current;
      if (!current) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      cropDragRef.current = {
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        orig: { ...current },
      };
    },
    []
  );

  const handleCropDragMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      e.stopPropagation();
      const dx = (e.clientX - drag.startClientX) / Math.max(0.1, zoom);
      const dy = (e.clientY - drag.startClientY) / Math.max(0.1, zoom);
      const cw = canvasDimsRef.current.width;
      const ch = canvasDimsRef.current.height;
      const minSize = 48;
      let { x, y, width, height } = drag.orig;

      if (drag.handle === 'move') {
        x = Math.max(0, Math.min(cw - width, x + dx));
        y = Math.max(0, Math.min(ch - height, y + dy));
      } else {
        let left = x;
        let top = y;
        let right = x + width;
        let bottom = y + height;

        if (drag.handle.includes('w')) {
          left = Math.max(0, Math.min(right - minSize, x + dx));
        }
        if (drag.handle.includes('e')) {
          right = Math.min(cw, Math.max(left + minSize, x + width + dx));
        }
        if (drag.handle.includes('n')) {
          top = Math.max(0, Math.min(bottom - minSize, y + dy));
        }
        if (drag.handle.includes('s')) {
          bottom = Math.min(ch, Math.max(top + minSize, y + height + dy));
        }
        x = left;
        y = top;
        width = right - left;
        height = bottom - top;
      }

      setCropRect({ x, y, width, height });
    },
    [zoom]
  );

  const handleCropDragEnd = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!cropDragRef.current) return;
    e.stopPropagation();
    cropDragRef.current = null;
  }, []);

  const handleTextBoxDragStart = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      handle: 'move' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se'
    ) => {
      const current = textDraftRef.current;
      if (!current) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const renderedW =
        current.maxWidth ||
        textAreaRef.current?.offsetWidth ||
        Math.max(260, Math.min(640, canvasDimsRef.current.width - current.x - 24));
      textDragRef.current = {
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: current.x,
        origY: current.y,
        origW: renderedW,
        origFontSize: textSize,
      };
    },
    [textSize]
  );

  const handleTextBoxDragMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = textDragRef.current;
      if (!drag) return;
      e.stopPropagation();
      const dx = (e.clientX - drag.startClientX) / Math.max(0.1, zoom);
      const dy = (e.clientY - drag.startClientY) / Math.max(0.1, zoom);
      const cw = canvasDimsRef.current.width;
      const ch = canvasDimsRef.current.height;
      const minW = 110;

      if (drag.handle === 'move') {
        const nextX = Math.max(0, Math.min(cw - 60, drag.origX + dx));
        const nextY = Math.max(0, Math.min(ch - 32, drag.origY + dy));
        setTextDraft((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
        return;
      }
      if (drag.handle === 'e') {
        const nextW = Math.max(minW, Math.min(cw - drag.origX, drag.origW + dx));
        setTextDraft((prev) => (prev ? { ...prev, maxWidth: nextW } : null));
        return;
      }
      if (drag.handle === 'w') {
        const clampedDx = Math.max(-drag.origX, Math.min(drag.origW - minW, dx));
        const nextX = drag.origX + clampedDx;
        const nextW = Math.max(minW, drag.origW - clampedDx);
        setTextDraft((prev) => (prev ? { ...prev, x: nextX, maxWidth: nextW } : null));
        return;
      }
      // Corner resize scales font size and width proportionally.
      const signX = drag.handle.includes('w') ? -1 : 1;
      const scale = Math.max(0.35, Math.min(3.5, (drag.origW + dx * signX) / Math.max(80, drag.origW)));
      const nextFont = Math.max(12, Math.min(180, Math.round(drag.origFontSize * scale)));
      const nextW = Math.max(minW, Math.min(cw, Math.round(drag.origW * scale)));
      setTextSize(nextFont);
      setTextDraft((prev) => {
        if (!prev) return null;
        const nextX = drag.handle.includes('w')
          ? Math.max(0, drag.origX + (drag.origW - nextW))
          : prev.x;
        return { ...prev, x: nextX, maxWidth: nextW };
      });
    },
    [zoom]
  );

  const handleTextBoxDragEnd = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!textDragRef.current) return;
    e.stopPropagation();
    textDragRef.current = null;
  }, []);

  const handleTextBoxPinchDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch') return;
      const pinch = textPinchRef.current;
      pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.pointers.size === 2) {
        const pts = Array.from(pinch.pointers.values());
        pinch.startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinch.startFontSize = textSize;
        pinch.startMaxWidth = textDraftRef.current?.maxWidth || textAreaRef.current?.offsetWidth || 280;
        e.stopPropagation();
      }
    },
    [textSize]
  );

  const handleTextBoxPinchMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const pinch = textPinchRef.current;
    if (!pinch.pointers.has(e.pointerId)) return;
    pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.pointers.size === 2 && pinch.startDist > 0) {
      e.stopPropagation();
      const pts = Array.from(pinch.pointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scale = Math.max(0.35, Math.min(3.5, dist / pinch.startDist));
      const nextFont = Math.max(12, Math.min(180, Math.round(pinch.startFontSize * scale)));
      const nextW = Math.max(110, Math.round(pinch.startMaxWidth * scale));
      setTextSize(nextFont);
      setTextDraft((prev) => (prev ? { ...prev, maxWidth: nextW } : null));
    }
  }, []);

  const handleTextBoxPinchUp = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    textPinchRef.current.pointers.delete(e.pointerId);
    if (textPinchRef.current.pointers.size < 2) {
      textPinchRef.current.startDist = 0;
    }
  }, []);

  const requestClose = useCallback(() => {
    if (saving || publishing || saveChoiceBusy) return;
    if (saveChoiceOpen) {
      setSaveChoiceOpen(false);
      return;
    }
    if (confirmSavePending) {
      setConfirmSavePending(false);
      return;
    }
    if (pasteMenu) {
      setPasteMenu(null);
      return;
    }
    if (confirmClear) {
      setConfirmClear(false);
      return;
    }
    if (isFullScreen) {
      setIsFullScreen(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      return;
    }
    const hasPendingEdits = Boolean(
      pendingImageRef.current ||
        dimensionDraftRef.current ||
        shapeLabelDraftRef.current ||
        textDraftRef.current ||
        cropRectRef.current
    );
    const shouldWarnDiscard = isDesignMode
      ? hasUnsavedChanges || hasPendingEdits
      : hasVisibleInk() || hasPendingEdits;
    if (shouldWarnDiscard && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [
    confirmClear,
    confirmDiscard,
    confirmSavePending,
    hasUnsavedChanges,
    hasVisibleInk,
    isDesignMode,
    isFullScreen,
    onClose,
    pasteMenu,
    publishing,
    saveChoiceBusy,
    saveChoiceOpen,
    saving,
  ]);

  const unwindOneLayer = useCallback((): boolean => {
    if (saveChoiceOpenRef.current) {
      if (!saveChoiceBusy) setSaveChoiceOpen(false);
      return true;
    }
    if (confirmSavePending) {
      setConfirmSavePending(false);
      return true;
    }
    if (svgImportOpen) {
      setSvgImportOpen(false);
      return true;
    }
    if (saveMyShapeOpen) {
      setSaveMyShapeOpen(false);
      return true;
    }
    if (confirmDiscard) {
      setConfirmDiscard(false);
      return true;
    }
    if (confirmClear) {
      setConfirmClear(false);
      return true;
    }
    if (pasteMenu) {
      setPasteMenu(null);
      return true;
    }
    if (pendingImage) {
      discardPendingImage();
      return true;
    }
    if (shapeLabelDraftRef.current) {
      setShapeLabelDraft(null);
      return true;
    }
    if (dimensionDraftRef.current) {
      setDimensionDraft(null);
      setEditingPlacedIndex(null);
      return true;
    }
    if (textDraftRef.current) {
      cancelTextDraft();
      return true;
    }
    if (cropRectRef.current) {
      cancelCrop();
      return true;
    }
    if (sizeArrowPickerOpenRef.current) {
      setSizeArrowPickerOpen(false);
      return true;
    }
    if (selectedOpIndicesRef.current.length > 0) {
      clearSelection();
      return true;
    }
    if (captionOpen) {
      setCaptionOpen(false);
      return true;
    }
    if (subPopover !== 'none') {
      setSubPopover('none');
      return true;
    }
    if (activePopover !== 'none') {
      setActivePopover('none');
      return true;
    }
    if (!railPinned && railExpanded) {
      setRailExpanded(false);
      return true;
    }
    if (!layoutMode.isWideStudio && sidebarOpen) {
      setSidebarOpen(false);
      return true;
    }
    if (isFullScreen) {
      setIsFullScreen(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      return true;
    }
    requestClose();
    return true;
  }, [
    activePopover,
    cancelCrop,
    cancelTextDraft,
    captionOpen,
    clearSelection,
    confirmClear,
    confirmDiscard,
    confirmSavePending,
    discardPendingImage,
    isFullScreen,
    layoutMode.isWideStudio,
    pasteMenu,
    pendingImage,
    railExpanded,
    railPinned,
    requestClose,
    saveChoiceBusy,
    saveMyShapeOpen,
    sidebarOpen,
    subPopover,
    svgImportOpen,
  ]);

  // Wire into Notey's Android/browser back button handler chain.
  useEffect(() => {
    if (!open || !backHandlerRef) return;
    const prevHandler = backHandlerRef.current;
    backHandlerRef.current = () => unwindOneLayer();
    return () => {
      backHandlerRef.current = prevHandler;
    };
  }, [backHandlerRef, open, unwindOneLayer]);

  // Keyboard shortcuts: Escape, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, Space to pan, Shift to snap angle.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftPressed(true);
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');

      if (e.key === 'Escape') {
        e.preventDefault();
        unwindOneLayer();
        return;
      }
      if (inInput) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedOpIndicesRef.current.length > 0) {
        e.preventDefault();
        handleDeleteSelectedOps();
        return;
      }
      if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setTool('select');
        setActivePopover('none');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [confirmDiscard, handleDeleteSelectedOps, handleRedo, handleUndo, open, requestClose]);

  const clientToCanvas = useCallback((clientX: number, clientY: number) => {
    const vp = viewportRef.current;
    if (!vp) return { x: 0, y: 0 };
    const rect = vp.getBoundingClientRect();
    const x = (clientX - rect.left - offsetRef.current.x) / zoomRef.current;
    const y = (clientY - rect.top - offsetRef.current.y) / zoomRef.current;
    return { x, y };
  }, []);

  const zoomAtPoint = useCallback((nextScale: number, anchorClientX?: number, anchorClientY?: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextScale));
    const ax = anchorClientX !== undefined ? anchorClientX - rect.left : rect.width / 2;
    const ay = anchorClientY !== undefined ? anchorClientY - rect.top : rect.height / 2;
    const ratio = clamped / zoomRef.current;
    setZoom(clamped);
    setOffset((prev) => ({
      x: ax - (ax - prev.x) * ratio,
      y: ay - (ay - prev.y) * ratio,
    }));
  }, []);

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoomAtPoint(zoomRef.current * factor, e.clientX, e.clientY);
  };

  const handleImageDragStart = (
    e: ReactPointerEvent<HTMLElement>,
    mode: 'move' | ResizeCorner
  ) => {
    e.stopPropagation();
    const img = pendingImageRef.current;
    if (!img) return;
    cancelLongPress();
    e.currentTarget.setPointerCapture(e.pointerId);
    imageDragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: img.x,
      startY: img.y,
      startW: img.width,
      startH: img.height,
      aspect: img.aspect,
    };
  };

  const handleImageDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = imageDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = (e.clientX - drag.startClientX) / zoomRef.current;
    const dy = (e.clientY - drag.startClientY) / zoomRef.current;

    if (drag.mode === 'move') {
      setPendingImage((prev) =>
        prev
          ? {
              ...prev,
              x: drag.startX + dx,
              y: drag.startY + dy,
            }
          : null
      );
      return;
    }

    const minSize = 48;
    const isLeft = drag.mode === 'nw' || drag.mode === 'sw';
    const isTop = drag.mode === 'nw' || drag.mode === 'ne';
    const anchorX = isLeft ? drag.startX + drag.startW : drag.startX;
    const anchorY = isTop ? drag.startY + drag.startH : drag.startY;
    const movingStartX = isLeft ? drag.startX : drag.startX + drag.startW;
    const movingStartY = isTop ? drag.startY : drag.startY + drag.startH;
    const keepAspect = e.shiftKey ? !lockAspectRatioRef.current : lockAspectRatioRef.current;
    const resized = computeCornerResizeBounds(
      anchorX,
      anchorY,
      movingStartX + dx,
      movingStartY + dy,
      drag.startW,
      drag.startH,
      drag.mode,
      minSize,
      keepAspect,
      canvasDims.width * 1.5
    );

    setPendingImage((prev) =>
      prev
        ? {
            ...prev,
            x: resized.x,
            y: resized.y,
            width: resized.width,
            height: resized.height,
          }
        : null
    );
  };

  const handleImageDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (!imageDragRef.current) return;
    e.stopPropagation();
    imageDragRef.current = null;
  };

  const beginSelectionDrag = (
    opIndices: number[],
    handle: SelectionHandle,
    clientX: number,
    clientY: number
  ): boolean => {
    const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
    const items: Array<{
      opIndex: number;
      origOp: DrawingOp;
      origBounds: SelectionBounds;
      origLocalBox: NormalizedRect | null;
    }> = [];
    for (const opIndex of opIndices) {
      const op = opsRef.current[opIndex];
      if (!op) continue;
      const origBounds = getOpBounds(op, measureCtx);
      if (!origBounds) continue;
      items.push({
        opIndex,
        origOp: cloneOp(op),
        origBounds,
        origLocalBox: getOpLocalBox(op, measureCtx),
      });
    }
    if (items.length === 0) return false;
    const origGroupBounds = getMultiOpBounds(
      opsRef.current,
      items.map((item) => item.opIndex),
      measureCtx
    );
    if (!origGroupBounds) return false;
    const excludeSet = new Set(items.map((item) => item.opIndex));
    const snapAnchors =
      handle === 'p1' || handle === 'p2'
        ? collectObjectSnapAnchors(
            opsRef.current,
            activeLayerIdRef.current,
            excludeSet,
            measureCtx
          )
        : [];
    const singleArrowOp =
      items.length === 1 &&
      items[0].origOp.kind === 'shape' &&
      isArrowShapeTool(items[0].origOp.tool)
        ? items[0].origOp
        : null;
    const origArrowMode = singleArrowOp ? getArrowHeadMode(singleArrowOp) : undefined;
    const fixedEndSnapped =
      singleArrowOp && (handle === 'p1' || handle === 'p2')
        ? snapAnchors.some((anchor) => {
            const fx = handle === 'p1' ? singleArrowOp.x2 : singleArrowOp.x1;
            const fy = handle === 'p1' ? singleArrowOp.y2 : singleArrowOp.y1;
            return Math.hypot(anchor.x - fx, anchor.y - fy) <= 3;
          })
        : false;
    gestureRef.current.mode = 'select_drag';
    selectionDragRef.current = {
      items,
      handle,
      startClientX: clientX,
      startClientY: clientY,
      origGroupBounds,
      snapAnchors,
      origArrowMode,
      fixedEndSnapped,
      snapshotBefore: cloneOpsList(opsRef.current),
      didMutate: false,
    };
    return true;
  };

  const startSelectionDrag = (
    e: ReactPointerEvent<HTMLElement>,
    opIndices: number[],
    handle: SelectionHandle
  ) => {
    cancelLongPress();
    e.stopPropagation();
    if (!beginSelectionDrag(opIndices, handle, e.clientX, e.clientY)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const applySelectionTransform = (
    clientX: number,
    clientY: number,
    shiftActive: boolean
  ) => {
    const drag = selectionDragRef.current;
    if (!drag) return;
    const rawDx = (clientX - drag.startClientX) / zoomRef.current;
    const rawDy = (clientY - drag.startClientY) / zoomRef.current;
    if (Math.hypot(rawDx, rawDy) < 1.5 && !drag.didMutate) return;

    const b = drag.origGroupBounds;
    const measureCtx = previewCanvasRef.current?.getContext('2d') || null;

    if (drag.handle === 'move') {
      let dx = rawDx;
      let dy = rawDy;
      if (snapToGrid) {
        const targetX = snapCoordToGrid(b.x + rawDx, gridSize);
        const targetY = snapCoordToGrid(b.y + rawDy, gridSize);
        dx = targetX - b.x;
        dy = targetY - b.y;
      }
      for (const item of drag.items) {
        opsRef.current[item.opIndex] = translateOp(item.origOp, dx, dy);
      }
      drag.didMutate = true;
      replayDrawingLayer();
      setSelectionTick((t) => t + 1);
      return;
    }

    if (drag.handle === 'rotate') {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const startPt = clientToCanvas(drag.startClientX, drag.startClientY);
      const currPt = clientToCanvas(clientX, clientY);
      const startAngle = Math.atan2(startPt.y - cy, startPt.x - cx);
      const currAngle = Math.atan2(currPt.y - cy, currPt.x - cx);
      let deltaAngle = currAngle - startAngle;
      const shouldAngleSnap = angleSnap || shiftPressed || shiftActive;
      const singleOrigRot = drag.items.length === 1 ? getOpRotation(drag.items[0].origOp) : 0;
      let badgeDeg: number;
      if (shouldAngleSnap) {
        const step = Math.PI / 12; // 15 deg snap
        if (drag.items.length === 1 && drag.items[0].origOp.kind !== 'stroke') {
          const snappedTotal = Math.round((singleOrigRot + deltaAngle) / step) * step;
          deltaAngle = snappedTotal - singleOrigRot;
          badgeDeg = ((Math.round((snappedTotal * 180) / Math.PI) % 360) + 360) % 360;
        } else {
          deltaAngle = Math.round(deltaAngle / step) * step;
          badgeDeg = ((Math.round((deltaAngle * 180) / Math.PI) % 360) + 360) % 360;
        }
      } else {
        const refAngle = drag.items.length === 1 ? singleOrigRot + deltaAngle : deltaAngle;
        badgeDeg = ((Math.round((refAngle * 180) / Math.PI) % 360) + 360) % 360;
      }

      for (const item of drag.items) {
        opsRef.current[item.opIndex] = rotateOpAround(
          item.origOp,
          cx,
          cy,
          deltaAngle,
          measureCtx
        );
      }
      setRotateAngleBadge(badgeDeg);
      drag.didMutate = true;
      replayDrawingLayer();
      setSelectionTick((t) => t + 1);
      return;
    }

    if (drag.items.length === 1) {
      const item = drag.items[0];
      const orig = item.origOp;
      const singleB = item.origBounds;
      let nextOp: DrawingOp | null = null;

      if (
        (drag.handle === 'p1' || drag.handle === 'p2') &&
        (orig.kind === 'dimension' || (orig.kind === 'shape' && isLineLikeShape(orig.tool)))
      ) {
        const anchorX = drag.handle === 'p1' ? orig.x2 : orig.x1;
        const anchorY = drag.handle === 'p1' ? orig.y2 : orig.y1;
        const baseMovingX = drag.handle === 'p1' ? orig.x1 : orig.x2;
        const baseMovingY = drag.handle === 'p1' ? orig.y1 : orig.y2;
        const snapped = resolveEndpointSnap(
          baseMovingX + rawDx,
          baseMovingY + rawDy,
          drag.snapAnchors,
          zoomRef.current,
          {
            snapToGrid,
            gridSize,
            angleSnap: angleSnap || shiftPressed || shiftActive,
            anchorX,
            anchorY,
          }
        );
        const previewCtx = previewCanvasRef.current?.getContext('2d');
        if (previewCtx) {
          previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
          if (snapped.snappedAnchor) {
            renderSnapGuide(previewCtx, snapped.snappedAnchor, zoomRef.current, paperTone);
          }
        }
        const nextCoords =
          drag.handle === 'p1'
            ? { x1: snapped.x, y1: snapped.y }
            : { x2: snapped.x, y2: snapped.y };
        if (orig.kind === 'shape' && isArrowShapeTool(orig.tool)) {
          const autoBoth = Boolean(drag.fixedEndSnapped && snapped.snappedAnchor);
          nextOp = {
            ...orig,
            ...nextCoords,
            arrowHeads: autoBoth ? 'both' : drag.origArrowMode ?? getArrowHeadMode(orig),
          };
        } else {
          nextOp = { ...orig, ...nextCoords };
        }
      } else {
        const corner = drag.handle as ResizeCorner;
        const rot = getOpRotation(orig);
        const keepAspect = shiftPressed || shiftActive ? !lockAspectRatioRef.current : lockAspectRatioRef.current;
        if (Math.abs(rot) > 1e-6 && item.origLocalBox) {
          const localB = item.origLocalBox;
          const localDelta = rotatePoint(rawDx, rawDy, 0, 0, -rot);
          const anchorX = corner === 'nw' || corner === 'sw' ? localB.x + localB.width : localB.x;
          const anchorY = corner === 'nw' || corner === 'ne' ? localB.y + localB.height : localB.y;
          const movingStartX = corner === 'nw' || corner === 'sw' ? localB.x : localB.x + localB.width;
          const movingStartY = corner === 'nw' || corner === 'ne' ? localB.y : localB.y + localB.height;
          const rawMoveX = movingStartX + localDelta.x;
          const rawMoveY = movingStartY + localDelta.y;
          const minDim = 24;
          const resized = computeCornerResizeBounds(
            anchorX,
            anchorY,
            rawMoveX,
            rawMoveY,
            orig.kind === 'image' ? orig.width : localB.width,
            orig.kind === 'image' ? orig.height : localB.height,
            corner,
            minDim,
            keepAspect
          );
          const { x: nextLocalX, y: nextLocalY, width: nextW, height: nextH } = resized;

          const oldCenterX = localB.x + localB.width / 2;
          const oldCenterY = localB.y + localB.height / 2;

          if (orig.kind === 'image') {
            const dcx = nextLocalX + nextW / 2 - oldCenterX;
            const dcy = nextLocalY + nextH / 2 - oldCenterY;
            const worldShift = rotatePoint(dcx, dcy, 0, 0, rot);
            const finalX = oldCenterX + worldShift.x - nextW / 2;
            const finalY = oldCenterY + worldShift.y - nextH / 2;
            nextOp = { ...orig, x: finalX, y: finalY, width: nextW, height: nextH };
          } else if (orig.kind === 'text') {
            const scale = Math.max(0.25, nextH / Math.max(1, localB.height));
            const nextFontSize = Math.max(14, Math.min(140, Math.round(orig.fontSize * scale)));
            const fontRatio = nextFontSize / orig.fontSize;
            const scaledW = localB.width * fontRatio;
            const scaledH = localB.height * fontRatio;
            const fx = corner === 'nw' || corner === 'sw' ? anchorX - scaledW : anchorX;
            const fy = corner === 'nw' || corner === 'ne' ? anchorY - scaledH : anchorY;
            const dcx = fx + scaledW / 2 - oldCenterX;
            const dcy = fy + scaledH / 2 - oldCenterY;
            const worldShift = rotatePoint(dcx, dcy, 0, 0, rot);
            const finalX = oldCenterX + worldShift.x - scaledW / 2;
            const finalY = oldCenterY + worldShift.y - scaledH / 2;
            nextOp = { ...orig, x: finalX, y: finalY, fontSize: nextFontSize };
          } else if (orig.kind === 'shape') {
            const dcx = nextLocalX + nextW / 2 - oldCenterX;
            const dcy = nextLocalY + nextH / 2 - oldCenterY;
            const worldShift = rotatePoint(dcx, dcy, 0, 0, rot);
            const finalX = oldCenterX + worldShift.x - nextW / 2;
            const finalY = oldCenterY + worldShift.y - nextH / 2;
            nextOp = {
              ...orig,
              x1: finalX,
              y1: finalY,
              x2: finalX + nextW,
              y2: finalY + nextH,
            };
          }
        } else {
          const anchorX = corner === 'nw' || corner === 'sw' ? singleB.x + singleB.width : singleB.x;
          const anchorY = corner === 'nw' || corner === 'ne' ? singleB.y + singleB.height : singleB.y;
          const movingStartX = corner === 'nw' || corner === 'sw' ? singleB.x : singleB.x + singleB.width;
          const movingStartY = corner === 'nw' || corner === 'ne' ? singleB.y : singleB.y + singleB.height;
          const rawMoveX = snapToGrid
            ? snapCoordToGrid(movingStartX + rawDx, gridSize)
            : movingStartX + rawDx;
          const rawMoveY = snapToGrid
            ? snapCoordToGrid(movingStartY + rawDy, gridSize)
            : movingStartY + rawDy;

          const minDim = 24;
          const resized = computeCornerResizeBounds(
            anchorX,
            anchorY,
            rawMoveX,
            rawMoveY,
            orig.kind === 'image' ? orig.width : singleB.width,
            orig.kind === 'image' ? orig.height : singleB.height,
            corner,
            minDim,
            keepAspect
          );
          const { x: nextX, y: nextY, width: nextW, height: nextH } = resized;

          if (orig.kind === 'image') {
            nextOp = { ...orig, x: nextX, y: nextY, width: nextW, height: nextH };
          } else if (orig.kind === 'text') {
            const scale = Math.max(0.25, nextH / Math.max(1, singleB.height));
            const nextFontSize = Math.max(14, Math.min(140, Math.round(orig.fontSize * scale)));
            const fontRatio = nextFontSize / orig.fontSize;
            const scaledW = singleB.width * fontRatio;
            const scaledH = singleB.height * fontRatio;
            const fx = corner === 'nw' || corner === 'sw' ? anchorX - scaledW : anchorX;
            const fy = corner === 'nw' || corner === 'ne' ? anchorY - scaledH : anchorY;
            nextOp = { ...orig, x: fx, y: fy, fontSize: nextFontSize };
          } else if (orig.kind === 'shape') {
            nextOp = {
              ...orig,
              x1: nextX,
              y1: nextY,
              x2: nextX + nextW,
              y2: nextY + nextH,
            };
          } else if (orig.kind === 'stroke') {
            const oldPad = Math.max(8, orig.size / 2 + 4);
            const oldInnerX = singleB.x + oldPad;
            const oldInnerY = singleB.y + oldPad;
            const oldInnerW = Math.max(1, singleB.width - oldPad * 2);
            const oldInnerH = Math.max(1, singleB.height - oldPad * 2);
            const newInnerX = nextX + oldPad;
            const newInnerY = nextY + oldPad;
            const newInnerW = Math.max(8, nextW - oldPad * 2);
            const newInnerH = Math.max(8, nextH - oldPad * 2);
            nextOp = {
              ...orig,
              points: orig.points.map((pt) => ({
                ...pt,
                x: newInnerX + ((pt.x - oldInnerX) / oldInnerW) * newInnerW,
                y: newInnerY + ((pt.y - oldInnerY) / oldInnerH) * newInnerH,
              })),
            };
          }
        }
      }

      if (nextOp) {
        drag.didMutate = true;
        opsRef.current[item.opIndex] = nextOp;
        replayDrawingLayer();
        setSelectionTick((t) => t + 1);
      }
      return;
    }

    // Multi-item group corner resize (aspect ratio locked by default; padlock toggle or Shift unlocks)
    const corner = drag.handle as ResizeCorner;
    const anchorX = corner === 'nw' || corner === 'sw' ? b.x + b.width : b.x;
    const anchorY = corner === 'nw' || corner === 'ne' ? b.y + b.height : b.y;
    const movingStartX = corner === 'nw' || corner === 'sw' ? b.x : b.x + b.width;
    const movingStartY = corner === 'nw' || corner === 'ne' ? b.y : b.y + b.height;
    const rawMoveX = snapToGrid
      ? snapCoordToGrid(movingStartX + rawDx, gridSize)
      : movingStartX + rawDx;
    const rawMoveY = snapToGrid
      ? snapCoordToGrid(movingStartY + rawDy, gridSize)
      : movingStartY + rawDy;

    const minDim = 32;
    const keepAspect = shiftPressed || shiftActive ? !lockAspectRatioRef.current : lockAspectRatioRef.current;
    const resizedGroup = computeCornerResizeBounds(
      anchorX,
      anchorY,
      rawMoveX,
      rawMoveY,
      b.width,
      b.height,
      corner,
      minDim,
      keepAspect
    );
    const { x: nextX, y: nextY, width: nextW, height: nextH } = resizedGroup;

    for (const item of drag.items) {
      opsRef.current[item.opIndex] = scaleOpInBounds(
        item.origOp,
        b,
        nextX,
        nextY,
        nextW,
        nextH,
        measureCtx
      );
    }
    drag.didMutate = true;
    replayDrawingLayer();
    setSelectionTick((t) => t + 1);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (saving || publishing) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-drawing-paste-menu="true"]')) return;
    if (target.closest('[data-drawing-image-overlay="true"]')) return;
    if (target.closest('[data-drawing-selection-overlay="true"]')) return;
    if (target.closest('[data-drawing-dimension-editor="true"]')) return;
    if (target.closest('[data-drawing-sidebar-backdrop="true"]')) return;
    if (target.closest('[data-drawing-right-sidebar="true"]')) return;

    if (pasteMenu) {
      setPasteMenu(null);
      return;
    }
    if (pendingImage) {
      return;
    }
    if (shapeLabelDraft) {
      if (target.closest('[data-drawing-shape-label-editor="true"]')) return;
      commitShapeLabelDraft();
      return;
    }
    if (dimensionDraft) {
      if (target.closest('[data-drawing-dimension-editor="true"]')) return;
      commitDimensionDraft();
      return;
    }
    if (textDraft) {
      if (target.closest('[data-drawing-text-editor="true"]')) return;
      commitTextDraft();
      return;
    }
    if (sizeArrowPickerOpen) {
      setSizeArrowPickerOpen(false);
      return;
    }

    if (subPopover !== 'none') {
      setSubPopover('none');
    }
    if (subPopover !== 'none') {
      setSubPopover('none');
    }
    if (activePopover !== 'none') {
      setActivePopover('none');
    }
    if (!railPinned && railExpanded) {
      setRailExpanded(false);
    }
    if (!railPinned && railExpanded) {
      setRailExpanded(false);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch/pan takes over cleanly and cancels any accidental dot or long-press.
    if (activePointersRef.current.size === 2) {
      cancelLongPress();
      selectionDragRef.current = null;
      drawSnapAnchorsRef.current = [];
      setMarqueeBox(null);
      setRotateAngleBadge(null);
      const wasEraser = activeOpRef.current?.kind === 'stroke' && activeOpRef.current.tool === 'eraser';
      activeOpRef.current = null;
      clearPreviewLayer();
      if (wasEraser) replayDrawingLayer();
      const pts = Array.from(activePointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      gestureRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        startOffsetX: offsetRef.current.x,
        startOffsetY: offsetRef.current.y,
        startZoom: zoomRef.current,
        startDist: Math.max(10, Math.hypot(dx, dy)),
        startMidX: (pts[0].x + pts[1].x) / 2,
        startMidY: (pts[0].y + pts[1].y) / 2,
      };
      return;
    }

    if (activePointersRef.current.size > 2) {
      cancelLongPress();
      return;
    }

    const rawPt = clientToCanvas(e.clientX, e.clientY);
    const snappedPt = snapToGrid
      ? { x: snapCoordToGrid(rawPt.x, gridSize), y: snapCoordToGrid(rawPt.y, gridSize) }
      : rawPt;

    // Start stationary long-press timer (~500ms) to open Paste popover.
    if (!spacePressed && e.button !== 1 && tool !== 'select') {
      cancelLongPress();
      const vpRect = viewportRef.current?.getBoundingClientRect();
      const screenX = vpRect ? e.clientX - vpRect.left : e.clientX;
      const screenY = vpRect ? e.clientY - vpRect.top : e.clientY;
      longPressRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        canvasX: rawPt.x,
        canvasY: rawPt.y,
        timer: window.setTimeout(() => {
          longPressRef.current.timer = null;
          const wasEraser =
            activeOpRef.current?.kind === 'stroke' && activeOpRef.current.tool === 'eraser';
          activeOpRef.current = null;
          gestureRef.current.mode = 'none';
          clearPreviewLayer();
          if (wasEraser) replayDrawingLayer();
          const rect = viewportRef.current?.getBoundingClientRect();
          const clampedX = rect
            ? Math.max(16, Math.min(rect.width - 140, screenX))
            : screenX;
          const clampedY = rect
            ? Math.max(16, Math.min(rect.height - 64, screenY - 56))
            : screenY;
          setPasteMenu({
            screenX: clampedX,
            screenY: clampedY,
            canvasX: Math.max(16, Math.min(canvasDims.width - 80, rawPt.x)),
            canvasY: Math.max(16, Math.min(canvasDims.height - 80, rawPt.y)),
          });
        }, 500),
      };
    }

    const wantsPan = tool === 'pan' || spacePressed || e.button === 1;
    if (wantsPan) {
      gestureRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startOffsetX: offsetRef.current.x,
        startOffsetY: offsetRef.current.y,
        startZoom: zoomRef.current,
        startDist: 0,
        startMidX: 0,
        startMidY: 0,
      };
      return;
    }

    if (tool === 'select') {
      if (!ensureActiveLayerEditable()) return;
      const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
      const hitIdx = findTopmostOpAt(
        opsRef.current,
        rawPt.x,
        rawPt.y,
        activeLayerIdRef.current,
        zoomRef.current,
        measureCtx
      );
      if (hitIdx !== null) {
        const hitGroup = expandSelectionWithGroups(
          opsRef.current,
          [hitIdx],
          activeLayerIdRef.current
        );
        if (e.shiftKey) {
          const prev = selectedOpIndicesRef.current;
          const allSelected = hitGroup.every((idx) => prev.includes(idx));
          const hitGroupSet = new Set(hitGroup);
          const next = allSelected
            ? prev.filter((idx) => !hitGroupSet.has(idx))
            : Array.from(new Set([...prev, ...hitGroup])).sort((a, b) => a - b);
          setSelectedOpIndices(next);
          return;
        }
        const currentSelected = selectedOpIndicesRef.current;
        if (currentSelected.includes(hitIdx) && currentSelected.length > 1) {
          beginSelectionDrag(currentSelected, 'move', e.clientX, e.clientY);
          return;
        }
        setSelectedOpIndices(hitGroup);
        beginSelectionDrag(hitGroup, 'move', e.clientX, e.clientY);
      } else {
        marqueeAdditiveRef.current = e.shiftKey;
        if (!e.shiftKey) {
          setSelectedOpIndices([]);
        }
        gestureRef.current.mode = 'marquee';
        setMarqueeBox({
          startX: rawPt.x,
          startY: rawPt.y,
          currentX: rawPt.x,
          currentY: rawPt.y,
        });
      }
      return;
    }

    if (tool === 'crop') {
      return;
    }

    if (tool === 'text') {
      if (!ensureActiveLayerEditable()) return;
      const clampedX = Math.max(16, Math.min(canvasDims.width - 120, snappedPt.x));
      const clampedY = Math.max(16, Math.min(canvasDims.height - 80, snappedPt.y));
      setEditingPlacedIndex(null);
      setTextDraft({ x: clampedX, y: clampedY, text: '', maxWidth: Math.min(480, Math.max(260, canvasDims.width - clampedX - 24)), rotation: 0 });
      return;
    }

    if (!ensureActiveLayerEditable()) return;
    const layerId = activeLayerIdRef.current;
    gestureRef.current.mode = 'draw';
    const previewCtx = previewCanvasRef.current?.getContext('2d');
    if (tool === 'eraser') {
      drawSnapAnchorsRef.current = [];
      const op: DrawingOp = {
        kind: 'stroke',
        layerId,
        tool: 'eraser',
        color: '#000000',
        size: eraserSize,
        opacity: 1,
        points: [{ x: rawPt.x, y: rawPt.y, t: performance.now() }],
      };
      activeOpRef.current = op;
      const layerCtx = getOrCreateLayerCanvas(layerId).getContext('2d');
      if (layerCtx) renderStrokeOp(layerCtx, op);
      compositeLayersToDisplay();
    } else if (isBrushTool(tool)) {
      drawSnapAnchorsRef.current = [];
      const effectiveSize = tool === 'marker' ? Math.max(12, strokeSize * 2.6) : strokeSize;
      const op: DrawingOp = {
        kind: 'stroke',
        layerId,
        tool,
        color,
        size: effectiveSize,
        lineStyle,
        opacity: tool === 'marker' ? markerOpacity : 1,
        points: [{ x: rawPt.x, y: rawPt.y, t: performance.now() }],
      };
      activeOpRef.current = op;
      if (previewCtx) {
        previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        renderStrokeOp(previewCtx, op);
      }
    } else if (tool === 'dimension') {
      const anchors = collectObjectSnapAnchors(
        opsRef.current,
        layerId,
        new Set(),
        previewCtx || null
      );
      drawSnapAnchorsRef.current = anchors;
      const startSnap = resolveEndpointSnap(rawPt.x, rawPt.y, anchors, zoomRef.current, {
        snapToGrid,
        gridSize,
        angleSnap: false,
      });
      const op: DrawingOp = {
        kind: 'dimension',
        layerId,
        color,
        size: Math.max(2, strokeSize),
        lineStyle,
        x1: startSnap.x,
        y1: startSnap.y,
        x2: startSnap.x,
        y2: startSnap.y,
        label: '',
      };
      activeOpRef.current = op;
      if (previewCtx) {
        previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        renderDimensionOp(previewCtx, op);
        if (startSnap.snappedAnchor) {
          renderSnapGuide(previewCtx, startSnap.snappedAnchor, zoomRef.current, paperTone);
        }
      }
    } else if (isShapeTool(tool)) {
      const isLine = isLineLikeShape(tool);
      const anchors = isLine
        ? collectObjectSnapAnchors(opsRef.current, layerId, new Set(), previewCtx || null)
        : [];
      drawSnapAnchorsRef.current = anchors;
      const startSnap = isLine
        ? resolveEndpointSnap(rawPt.x, rawPt.y, anchors, zoomRef.current, {
            snapToGrid,
            gridSize,
            angleSnap: false,
          })
        : { x: snappedPt.x, y: snappedPt.y, snappedAnchor: null };
      const baseArrowMode: ArrowHeadMode =
        tool === 'double_arrow' ? 'both' : arrowHeadMode;
      if (isArrowShapeTool(tool)) {
        drawArrowSnapStateRef.current = {
          startSnapped: Boolean(startSnap.snappedAnchor),
          endSnapped: false,
          baseMode: baseArrowMode,
        };
      } else {
        drawArrowSnapStateRef.current = {
          startSnapped: false,
          endSnapped: false,
          baseMode: arrowHeadMode,
        };
      }
      const op: DrawingOp = {
        kind: 'shape',
        layerId,
        tool,
        color,
        size: Math.max(2, strokeSize),
        lineStyle: tool === 'dashed_line' && lineStyle === 'solid' ? 'dashed' : lineStyle,
        opacity: 1,
        x1: startSnap.x,
        y1: startSnap.y,
        x2: startSnap.x,
        y2: startSnap.y,
        filled: shapeFillMode !== 'none',
        fillMode: shapeFillMode,
        ...(isArrowShapeTool(tool) ? { arrowHeads: baseArrowMode } : {}),
      };
      activeOpRef.current = op;
      if (previewCtx) {
        previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        renderShapeOp(previewCtx, op);
        if (startSnap.snappedAnchor) {
          renderSnapGuide(previewCtx, startSnap.snappedAnchor, zoomRef.current, paperTone);
        }
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (
      longPressRef.current.timer !== null &&
      longPressRef.current.pointerId === e.pointerId &&
      Math.hypot(
        e.clientX - longPressRef.current.startClientX,
        e.clientY - longPressRef.current.startClientY
      ) > 8
    ) {
      cancelLongPress();
    }

    const g = gestureRef.current;
    if (g.mode === 'pinch' && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, g.startZoom * (dist / g.startDist)));
      const ratio = nextZoom / g.startZoom;
      const startLocalMidX = g.startMidX - rect.left;
      const startLocalMidY = g.startMidY - rect.top;
      const panDx = midX - g.startMidX;
      const panDy = midY - g.startMidY;
      setZoom(nextZoom);
      setOffset({
        x: startLocalMidX - (startLocalMidX - g.startOffsetX) * ratio + panDx,
        y: startLocalMidY - (startLocalMidY - g.startOffsetY) * ratio + panDy,
      });
      return;
    }

    if (g.mode === 'pan') {
      setOffset({
        x: g.startOffsetX + (e.clientX - g.startX),
        y: g.startOffsetY + (e.clientY - g.startY),
      });
      return;
    }

    if (g.mode === 'select_drag') {
      applySelectionTransform(e.clientX, e.clientY, e.shiftKey);
      return;
    }

    if (g.mode === 'marquee') {
      const pt = clientToCanvas(e.clientX, e.clientY);
      setMarqueeBox((prev) => (prev ? { ...prev, currentX: pt.x, currentY: pt.y } : null));
      return;
    }

    if (g.mode === 'draw' && activeOpRef.current) {
      const pt = clientToCanvas(e.clientX, e.clientY);
      const op = activeOpRef.current;
      if (op.kind === 'stroke') {
        const last = op.points[op.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) < 1.2) return;
        op.points.push({ x: pt.x, y: pt.y, t: performance.now() });
        if (op.tool === 'eraser') {
          const layerCtx = getOrCreateLayerCanvas(op.layerId).getContext('2d');
          if (layerCtx) {
            layerCtx.save();
            layerCtx.globalCompositeOperation = 'destination-out';
            layerCtx.strokeStyle = '#000000';
            layerCtx.lineCap = 'round';
            layerCtx.lineJoin = 'round';
            layerCtx.lineWidth = op.size;
            layerCtx.beginPath();
            layerCtx.moveTo(last.x, last.y);
            layerCtx.lineTo(pt.x, pt.y);
            layerCtx.stroke();
            layerCtx.restore();
            compositeLayersToDisplay();
          }
        } else {
          const previewCtx = previewCanvasRef.current?.getContext('2d');
          if (previewCtx) {
            previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
            renderStrokeOp(previewCtx, op);
          }
        }
      } else if (op.kind === 'shape' || op.kind === 'dimension') {
        const isEndpointOp = op.kind === 'dimension' || isLineLikeShape(op.tool);
        let snappedGuide: ObjectSnapAnchor | null = null;
        if (isEndpointOp) {
          const snapped = resolveEndpointSnap(
            pt.x,
            pt.y,
            drawSnapAnchorsRef.current,
            zoomRef.current,
            {
              snapToGrid,
              gridSize,
              angleSnap: angleSnap || shiftPressed || e.shiftKey,
              anchorX: op.x1,
              anchorY: op.y1,
            }
          );
          op.x2 = snapped.x;
          op.y2 = snapped.y;
          snappedGuide = snapped.snappedAnchor;
          if (op.kind === 'shape' && isArrowShapeTool(op.tool)) {
            const snapState = drawArrowSnapStateRef.current;
            snapState.endSnapped = Boolean(snapped.snappedAnchor);
            op.arrowHeads =
              snapState.startSnapped && snapState.endSnapped ? 'both' : snapState.baseMode;
          }
        } else {
          op.x2 = snapToGrid ? snapCoordToGrid(pt.x, gridSize) : pt.x;
          op.y2 = snapToGrid ? snapCoordToGrid(pt.y, gridSize) : pt.y;
        }
        const previewCtx = previewCanvasRef.current?.getContext('2d');
        if (previewCtx) {
          previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
          if (op.kind === 'dimension') {
            const distPx = Math.round(Math.hypot(op.x2 - op.x1, op.y2 - op.y1));
            renderDimensionOp(previewCtx, {
              ...op,
              label: distPx > 12 ? `${distPx}px` : '',
            });
          } else {
            renderShapeOp(previewCtx, op);
          }
          if (snappedGuide) {
            renderSnapGuide(previewCtx, snappedGuide, zoomRef.current, paperTone);
          }
        }
      }
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (longPressRef.current.pointerId === e.pointerId) {
      cancelLongPress();
    }
    activePointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;

    if (g.mode === 'select_drag') {
      const drag = selectionDragRef.current;
      selectionDragRef.current = null;
      g.mode = 'none';
      clearPreviewLayer();
      setRotateAngleBadge(null);
      if (drag?.didMutate) {
        recordUndoSnapshot(drag.snapshotBefore);
        syncHistoryCounts();
        setHasUnsavedChanges(true);
      }
      return;
    }

    if (g.mode === 'marquee') {
      g.mode = 'none';
      const box = marqueeBoxRef.current;
      setMarqueeBox(null);
      if (box) {
        const rect = getNormalizedRect(box.startX, box.startY, box.currentX, box.currentY);
        if (rect.width >= 6 || rect.height >= 6) {
          const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
          const rawHits = findOpsInRect(opsRef.current, rect, activeLayerIdRef.current, measureCtx);
          const hits = expandSelectionWithGroups(
            opsRef.current,
            rawHits,
            activeLayerIdRef.current
          );
          if (marqueeAdditiveRef.current) {
            const combined = new Set([...selectedOpIndicesRef.current, ...hits]);
            setSelectedOpIndices(Array.from(combined).sort((a, b) => a - b));
          } else {
            setSelectedOpIndices(hits);
          }
        } else if (!marqueeAdditiveRef.current) {
          setSelectedOpIndices([]);
        }
      }
      return;
    }

    if (g.mode === 'draw' && activeOpRef.current && activePointersRef.current.size === 0) {
      const committed = activeOpRef.current;
      activeOpRef.current = null;
      drawSnapAnchorsRef.current = [];
      drawArrowSnapStateRef.current = {
        startSnapped: false,
        endSnapped: false,
        baseMode: arrowHeadMode,
      };
      g.mode = 'none';
      clearPreviewLayer();

      if (committed.kind === 'dimension') {
        if (Math.hypot(committed.x2 - committed.x1, committed.y2 - committed.y1) > 12) {
          setEditingPlacedIndex(null);
          setDimensionDraft({
            x1: committed.x1,
            y1: committed.y1,
            x2: committed.x2,
            y2: committed.y2,
            label: '',
          });
        }
        return;
      }

      if (committed.kind === 'shape') {
        const dragDist = Math.hypot(committed.x2 - committed.x1, committed.y2 - committed.y1);
        if (dragDist <= 10) {
          if (isLineLikeShape(committed.tool)) {
            return;
          }
          // Single-tap stamp for build & box shapes centered at tap point
          const { w, h } = getDefaultStampSize(committed.tool);
          const halfW = w / 2;
          const halfH = h / 2;
          const sx = snapToGrid
            ? snapCoordToGrid(committed.x1 - halfW, gridSize)
            : committed.x1 - halfW;
          const sy = snapToGrid
            ? snapCoordToGrid(committed.y1 - halfH, gridSize)
            : committed.y1 - halfH;
          committed.x1 = Math.max(16, Math.min(canvasDims.width - w - 16, sx));
          committed.y1 = Math.max(16, Math.min(canvasDims.height - h - 16, sy));
          committed.x2 = committed.x1 + w;
          committed.y2 = committed.y1 + h;
        }
      }

      if (committed.kind === 'stroke' && committed.tool === 'eraser') {
        recordUndoSnapshot();
        opsRef.current.push(committed);
        if (opsRef.current.length > MAX_HISTORY_OPS) {
          opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
        }
        syncHistoryCounts();
        setHasUnsavedChanges(true);
      } else {
        const newIdx = pushOp(committed);
        if (committed.kind === 'shape') {
          setRecentShapes((prev) => persistRecentShape(prev, committed.tool));
          setSelectedOpIndices([newIdx]);
          setTool('select');
          setActivePopover('none');
        }
      }
      return;
    }

    if (activePointersRef.current.size === 0) {
      g.mode = 'none';
    }
  };

  const exportCompositeBlob = useCallback(async (): Promise<Blob> => {
    const out = document.createElement('canvas');
    out.width = canvasDims.width;
    out.height = canvasDims.height;
    const ctx = out.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas export.');
    }
    drawBackground(ctx, canvasDims.width, canvasDims.height, background, paperTone, gridSize);
    for (const layer of layersRef.current) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const src = layerCanvasesRef.current.get(layer.id);
      if (!src) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    }
    return new Promise((resolve, reject) => {
      out.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Could not export drawing as PNG.'));
        },
        'image/png',
        1
      );
    });
  }, [background, canvasDims.height, canvasDims.width, gridSize, paperTone]);

  const buildSerializedPayload = useCallback((): DesignDraftPayload => {
    const usedAssetIds = new Set<string>();
    const serializeOp = (op: DrawingOp): SerializedDrawingOp => {
      if (op.kind === 'image') {
        const assetId = op.assetId || generateSafeId('img');
        usedAssetIds.add(assetId);
        return {
          kind: 'image',
          layerId: op.layerId,
          ...(op.groupId ? { groupId: op.groupId } : {}),
          ...(op.rotation ? { rotation: op.rotation } : {}),
          assetId,
          x: op.x,
          y: op.y,
          width: op.width,
          height: op.height,
        };
      }
      return op as SerializedDrawingOp;
    };

    const serializedOps = opsRef.current.map(serializeOp);
    const serializedRedo = redoRef.current.map(serializeOp);
    const assets: Record<string, DesignDraftAsset> = {};
    usedAssetIds.forEach((assetId) => {
      const hit = assetsMapRef.current.get(assetId);
      if (hit) {
        assets[assetId] = hit.asset;
      }
    });

    return {
      id: initialDraft?.id || generateSafeId('dsg'),
      ownerUid: initialDraft?.ownerUid || '',
      title: designTitle.trim().slice(0, MAX_DESIGN_TITLE_LEN) || 'Untitled Design',
      artboardWidth: (canvasDims.width === 1280 ? 1280 : 1920),
      artboardHeight: (canvasDims.height === 1600 ? 1600 : 1280),
      background,
      paperTone,
      gridSize,
      snapToGrid,
      angleSnap,
      buildNotes: caption.slice(0, MAX_DESIGN_NOTES_LEN),
      layers: layersRef.current,
      activeLayerId: activeLayerIdRef.current,
      ops: serializedOps,
      redoOps: serializedRedo,
      assets,
      updatedAt: Date.now(),
    };
  }, [
    angleSnap,
    background,
    canvasDims.height,
    canvasDims.width,
    caption,
    designTitle,
    gridSize,
    initialDraft?.id,
    initialDraft?.ownerUid,
    paperTone,
    snapToGrid,
  ]);

  const flushPendingPlacements = async () => {
    if (pendingImageRef.current) {
      commitPendingImage({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (dimensionDraftRef.current) {
      commitDimensionDraft({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (textDraftRef.current) {
      commitTextDraft({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
  };

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setActivePopover('none');
    try {
      await flushPendingPlacements();
      const blob = await exportCompositeBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = formatDrawingFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not download PNG.');
    }
  };

  const getHasPendingDraftRefs = () =>
    Boolean(
      cropRectRef.current ||
        textDraftRef.current ||
        pendingImageRef.current ||
        dimensionDraftRef.current ||
        shapeLabelDraftRef.current
    );

  const discardAllPendingDrafts = () => {
    if (pendingImageRef.current) discardPendingImage();
    if (dimensionDraftRef.current) {
      editingPlacedIndexRef.current = null;
      setEditingPlacedIndex(null);
      setDimensionDraft(null);
    }
    if (shapeLabelDraftRef.current) {
      setShapeLabelDraft(null);
    }
    if (textDraftRef.current) cancelTextDraft();
    if (cropRectRef.current) cancelCrop();
  };

  const applyAllPendingDrafts = async () => {
    if (pendingImageRef.current) {
      commitPendingImage({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (dimensionDraftRef.current) {
      commitDimensionDraft({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (shapeLabelDraftRef.current) {
      commitShapeLabelDraft();
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (textDraftRef.current) {
      commitTextDraft({ autoSelect: false });
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (cropRectRef.current) {
      commitCrop();
      await new Promise((r) => window.setTimeout(r, 50));
    }
  };

  const executeSave = async () => {
    if (isDesignMode && onSaveDraft) {
      setSaving(true);
      setErrorMsg(null);
      setActivePopover('none');
      try {
        const blob = await exportCompositeBlob();
        const payload = buildSerializedPayload();
        await onSaveDraft(payload, blob);
        setHasUnsavedChanges(false);
        showNotice('Draft saved');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not save design draft.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isEditingExistingImage && initialImage) {
      setActivePopover('none');
      setErrorMsg(null);
      setSaveChoiceOpen(true);
      return;
    }

    if (!hasVisibleInk() || !onSave) return;
    setSaving(true);
    setErrorMsg(null);
    setActivePopover('none');
    try {
      const blob = await exportCompositeBlob();
      const file = new File([blob], formatDrawingFilename(), { type: 'image/png' });
      await onSave(file, caption.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save drawing. Please try again.');
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (saving || publishing || saveChoiceBusy) return;
    if (getHasPendingDraftRefs()) {
      setActivePopover('none');
      setConfirmSavePending(true);
      return;
    }
    await executeSave();
  };

  const handleApplyAndSave = async () => {
    setConfirmSavePending(false);
    await applyAllPendingDrafts();
    await executeSave();
  };

  const handleDiscardAndSave = async () => {
    setConfirmSavePending(false);
    discardAllPendingDrafts();
    await new Promise((r) => window.setTimeout(r, 20));
    await executeSave();
  };

  const handleSaveChoice = async (choice: 'overwrite' | 'new') => {
    if (!initialImage || saveChoiceBusy) return;
    setSaveChoiceBusy(choice);
    setErrorMsg(null);
    try {
      const blob = await exportCompositeBlob();
      const baseName = initialImage.attachment.name.replace(/\.[^.]+$/, '') || 'edited-image';
      const filename =
        choice === 'overwrite'
          ? `${baseName}-edited.png`
          : `${baseName}-copy-${Date.now().toString().slice(-4)}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      const target = { noteId: initialImage.noteId, attachment: initialImage.attachment };
      if (choice === 'overwrite' && onSaveOverImage) {
        await onSaveOverImage(file, target);
      } else if (choice === 'new' && onSaveAsNewImage) {
        await onSaveAsNewImage(file, caption.trim(), target);
      } else if (onSave) {
        await onSave(file, caption.trim());
      }
      setSaveChoiceOpen(false);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save image. Please try again.');
      setSaveChoiceBusy(null);
    }
  };

  const handlePublishClick = async () => {
    if (!isDesignMode || !onPublishDesign || saving || publishing) return;
    await flushPendingPlacements();
    setPublishing(true);
    setErrorMsg(null);
    setActivePopover('none');
    try {
      const blob = await exportCompositeBlob();
      const payload = buildSerializedPayload();
      const safeSlug =
        (payload.title || 'design')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || 'design';
      const file = new File([blob], `${safeSlug}.png`, { type: 'image/png' });
      await onPublishDesign(payload, file);
      setHasUnsavedChanges(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not prepare design for notebook.');
    } finally {
      setPublishing(false);
    }
  };

  const handleSwitchPaperTone = (nextTone: PaperTone) => {
    setPaperTone(nextTone);
    // Keep default ink readable when switching paper before drawing.
    if (!hasVisibleInk()) {
      if (nextTone === 'dark' && color === '#203151') setColor('#F4F0E8');
      if (nextTone === 'light' && color === '#F4F0E8') setColor('#203151');
    }
  };

  const activeSize = tool === 'eraser' ? eraserSize : strokeSize;
  const setActiveSize = (value: number) => {
    if (tool === 'eraser') setEraserSize(value);
    else setStrokeSize(value);
  };

  const selectPointerTool = (kind: PointerGroupTool) => {
    if (kind !== 'select') {
      clearSelection();
    }
    setLastPointerTool(kind);
    setTool(kind);
    setActivePopover('none');
    if (!railPinned) setRailExpanded(false);
  };

  const selectBrush = (kind: BrushKind) => {
    clearSelection();
    setLastBrush(kind);
    setTool(kind);
    setActivePopover('none');
    if (!railPinned) setRailExpanded(false);
  };

  const selectShape = (kind: ShapeKind) => {
    clearSelection();
    setLastShape(kind);
    setRecentShapes((prev) => persistRecentShape(prev, kind));
    setTool(kind);
    setActivePopover('none');
    if (!railPinned) setRailExpanded(false);
  };

  const selectTool = (nextTool: DrawingTool) => {
    if (nextTool !== 'select') {
      clearSelection();
    }
    if (nextTool === 'crop') {
      if (textDraftRef.current) {
        commitTextDraft({ autoSelect: false });
      }
      setCropRect({
        x: 0,
        y: 0,
        width: canvasDimsRef.current.width,
        height: canvasDimsRef.current.height,
      });
    } else if (cropRectRef.current) {
      setCropRect(null);
    }
    if (isPointerGroupTool(nextTool)) {
      setLastPointerTool(nextTool);
    }
    setTool(nextTool);
    setActivePopover('none');
    if (!railPinned) setRailExpanded(false);
  };

  useEffect(() => {
    if (isPointerGroupTool(tool)) {
      setLastPointerTool(tool);
    } else if (isBrushTool(tool)) {
      setLastBrush(tool);
    }
  }, [tool]);

  useEffect(() => {
    const colorPanelVisible =
      activePopover === 'color' ||
      activePopover === 'style' ||
      subPopover === 'color' ||
      (sidebarOpen && sidebarTab === 'style');
    if (!colorPanelVisible) {
      commitColorDragSnapshot();
    }
  }, [activePopover, commitColorDragSnapshot, sidebarOpen, sidebarTab, subPopover]);

  useEffect(() => {
    setSubPopover('none');
    if (
      activePopover !== 'optLine' &&
      activePopover !== 'optWeight' &&
      activePopover !== 'optFill' &&
      activePopover !== 'optArrow' &&
      activePopover !== 'optTextSize' &&
      activePopover !== 'actions'
    ) {
      setOptionsPopoverAnchor(null);
    }
  }, [activePopover]);

  if (!open) return null;

  const ActivePointerIcon =
    lastPointerTool === 'pan' ? Hand : lastPointerTool === 'dimension' ? Ruler : MousePointer2;
  const ActiveBrushIcon =
    lastBrush === 'marker' ? Highlighter : lastBrush === 'brush' ? Brush : PenTool;
  const measureCtx = previewCanvasRef.current?.getContext('2d') || null;
  const validSelectedIndices = selectedOpIndices.filter((idx) => Boolean(opsRef.current[idx]));
  const singleSelectedOp =
    validSelectedIndices.length === 1 ? opsRef.current[validSelectedIndices[0]] : null;
  const selectedBounds = getMultiOpBounds(opsRef.current, validSelectedIndices, measureCtx);
  const selectedFillableShapeIndices = validSelectedIndices.filter((idx) => {
    const op = opsRef.current[idx];
    return Boolean(op && op.kind === 'shape' && isFillableShapeTool(op.tool));
  });
  const activeFillMode: ShapeFillMode = (() => {
    if (selectedFillableShapeIndices.length > 0) {
      const first = opsRef.current[selectedFillableShapeIndices[0]];
      if (first && first.kind === 'shape') return getShapeFillMode(first);
    }
    return shapeFillMode;
  })();
  const selectedArrowShapeIndices = validSelectedIndices.filter((idx) => {
    const op = opsRef.current[idx];
    return Boolean(op && op.kind === 'shape' && isArrowShapeTool(op.tool));
  });
  const activeArrowHeadMode: ArrowHeadMode = (() => {
    if (selectedArrowShapeIndices.length > 0) {
      const first = opsRef.current[selectedArrowShapeIndices[0]];
      if (first && first.kind === 'shape') return getArrowHeadMode(first);
    }
    return arrowHeadMode;
  })();
  const selectedLineStyledIndices = validSelectedIndices.filter((idx) => {
    const op = opsRef.current[idx];
    if (!op || op.kind === 'clear' || op.kind === 'image' || op.kind === 'text') return false;
    if (op.kind === 'stroke' && op.tool === 'eraser') return false;
    return true;
  });
  const activeLineStyle: LineStyle = (() => {
    if (selectedLineStyledIndices.length > 0) {
      const first = opsRef.current[selectedLineStyledIndices[0]];
      if (
        first &&
        (first.kind === 'shape' ||
          first.kind === 'dimension' ||
          (first.kind === 'stroke' && first.tool !== 'eraser'))
      ) {
        return getOpLineStyle(first);
      }
    }
    return lineStyle;
  })();
  const activeLineWeight: number = (() => {
    if (selectedLineStyledIndices.length > 0) {
      const first = opsRef.current[selectedLineStyledIndices[0]];
      if (first && (first.kind === 'shape' || first.kind === 'dimension')) {
        return first.size;
      }
      if (first && first.kind === 'stroke' && first.tool !== 'eraser') {
        return first.tool === 'marker' ? Math.max(2, Math.round(first.size / 2.6)) : first.size;
      }
    }
    return strokeSize;
  })();
  const firstSelectedColorOp = validSelectedIndices
    .map((idx) => opsRef.current[idx])
    .find(
      (op): op is Exclude<DrawingOp, { kind: 'clear' | 'image' }> =>
        Boolean(
          op &&
            op.kind !== 'clear' &&
            op.kind !== 'image' &&
            !(op.kind === 'stroke' && op.tool === 'eraser')
        )
    );
  const activeDisplayColor = firstSelectedColorOp ? firstSelectedColorOp.color : color;
  const marqueeRect = marqueeBox
    ? getNormalizedRect(marqueeBox.startX, marqueeBox.startY, marqueeBox.currentX, marqueeBox.currentY)
    : null;
  const marqueePreviewIndices =
    marqueeRect && (marqueeRect.width >= 6 || marqueeRect.height >= 6)
      ? findOpsInRect(opsRef.current, marqueeRect, activeLayerId, measureCtx)
      : [];
  const memberHighlightIndices =
    marqueeBox !== null
      ? Array.from(
          new Set([
            ...(marqueeAdditiveRef.current ? validSelectedIndices : []),
            ...marqueePreviewIndices,
          ])
        )
      : validSelectedIndices.length > 1
        ? validSelectedIndices
        : [];
  const selectedGroupIds = new Set(
    validSelectedIndices
      .map((idx) => {
        const op = opsRef.current[idx];
        return op && op.kind !== 'clear' ? op.groupId : undefined;
      })
      .filter((id): id is string => Boolean(id))
  );
  const canUngroup = selectedGroupIds.size > 0;
  const allInSingleGroup =
    selectedGroupIds.size === 1 &&
    validSelectedIndices.every((idx) => {
      const op = opsRef.current[idx];
      return Boolean(op && op.kind !== 'clear' && op.groupId);
    });
  const canGroup = validSelectedIndices.length >= 2 && !allInSingleGroup;
  const validSelectedSet = new Set(validSelectedIndices);
  const activeSegStart = getActiveLayerSegmentStart(opsRef.current, activeLayerId);
  const canBringToFront =
    validSelectedIndices.length > 0 &&
    opsRef.current.some(
      (op, idx) =>
        idx > validSelectedIndices[0] &&
        !validSelectedSet.has(idx) &&
        op.layerId === activeLayerId &&
        op.kind !== 'clear'
    );
  const canSendToBack =
    validSelectedIndices.length > 0 &&
    opsRef.current.some(
      (op, idx) =>
        idx >= activeSegStart &&
        idx < validSelectedIndices[validSelectedIndices.length - 1] &&
        !validSelectedSet.has(idx) &&
        op.layerId === activeLayerId &&
        op.kind !== 'clear'
    );
  const singleRotation =
    singleSelectedOp && validSelectedIndices.length === 1 ? getOpRotation(singleSelectedOp) : 0;
  const singleOverlayLocalBox =
    singleSelectedOp &&
    validSelectedIndices.length === 1 &&
    selectedBounds?.kind === 'box' &&
    Math.abs(singleRotation) > 1e-6
      ? getOpLocalBox(singleSelectedOp, measureCtx)
      : null;
  const activeOverlayBox = singleOverlayLocalBox ?? selectedBounds;

  const cursorClass =
    tool === 'pan' || spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'select' || tool === 'crop'
        ? 'cursor-default'
        : tool === 'text'
          ? 'cursor-text'
          : 'cursor-crosshair';

  const { isStudioLayout, isWideStudio, isShortLandscape } = layoutMode;
  const isOverlaySidebar = !isWideStudio;

  const toolBtnBase =
    'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] dark:focus-visible:ring-[#3B82F6]';
  const toolBtnActive =
    'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white shadow-sm';
  const toolBtnIdle =
    'text-slate-700 dark:text-[#C5CAD3] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]';

  const selectedDimensionIndices = validSelectedIndices.filter(
    (idx) => opsRef.current[idx]?.kind === 'dimension'
  );
  const editingGroupDimensionIndices = (() => {
    if (editingPlacedIndex === null) return [];
    const editingOp = opsRef.current[editingPlacedIndex];
    if (!editingOp || editingOp.kind !== 'dimension' || !editingOp.groupId) return [];
    return expandSelectionWithGroups(opsRef.current, [editingPlacedIndex], editingOp.layerId).filter(
      (idx) => opsRef.current[idx]?.kind === 'dimension'
    );
  })();
  const canEditSelectedOp = Boolean(
    (singleSelectedOp &&
      (singleSelectedOp.kind === 'text' ||
        singleSelectedOp.kind === 'dimension' ||
        (singleSelectedOp.kind === 'shape' && isLabelableShapeTool(singleSelectedOp.tool)))) ||
      selectedDimensionIndices.length > 0
  );

  const activeToolLabel = (() => {
    if (tool === 'select') return 'Select';
    if (tool === 'pan') return 'Move';
    if (tool === 'dimension') return 'Measure';
    if (tool === 'pen') return 'Pen';
    if (tool === 'marker') return 'Marker';
    if (tool === 'brush') return 'Brush';
    if (tool === 'eraser') return 'Eraser';
    if (tool === 'text') return 'Text';
    if (tool === 'crop') return 'Crop';
    return getShapeDefinition(tool)?.label || 'Shape';
  })();

  const showStrokeControls =
    validSelectedIndices.length > 0
      ? selectedLineStyledIndices.length > 0
      : tool !== 'eraser' && tool !== 'text' && tool !== 'pan' && tool !== 'crop';
  const showFillControls =
    selectedFillableShapeIndices.length > 0 ||
    (validSelectedIndices.length === 0 && isShapeTool(tool) && isFillableShapeTool(tool));
  const showArrowControls =
    selectedArrowShapeIndices.length > 0 ||
    (validSelectedIndices.length === 0 && isShapeTool(tool) && isArrowShapeTool(tool));
  const showColorControls =
    validSelectedIndices.length > 0
      ? Boolean(firstSelectedColorOp)
      : tool !== 'eraser' && tool !== 'pan' && tool !== 'crop';

  const toggleRailPinned = () => {
    const next = !railPinned;
    setRailPinned(next);
    writeStoredRailPinned(isStudioLayout, next);
    if (next) {
      setRailExpanded(true);
    }
  };

  const collapseRail = () => {
    setActivePopover('none');
    setSubPopover('none');
    if (railPinned) {
      setRailPinned(false);
      writeStoredRailPinned(isStudioLayout, false);
    }
    setRailExpanded(false);
  };

  const toggleSubPopover = (
    target: Exclude<SubPopover, 'none'>,
    buttonEl: HTMLButtonElement
  ) => {
    if (subPopover === target) {
      setSubPopover('none');
      return;
    }
    const rect = buttonEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(
      vw - 16,
      target === 'weight' ? 236 : target === 'color' ? 248 : target === 'snap' ? 232 : 206
    );
    const estH = target === 'color' ? 196 : target === 'snap' ? 156 : 88;
    const left = Math.max(8, Math.min(vw - cardW - 8, rect.left));
    const spaceAbove = rect.top - 8;
    const spaceBelow = vh - rect.bottom - 8;
    if (spaceAbove >= estH || spaceAbove >= spaceBelow) {
      setSubPopoverAnchor({
        left,
        bottom: Math.max(8, vh - rect.top + 6),
        width: cardW,
      });
    } else {
      setSubPopoverAnchor({
        left,
        top: Math.max(8, Math.min(vh - estH - 8, rect.bottom + 6)),
        width: cardW,
      });
    }
    setSubPopover(target);
  };

  const toggleOptionsPopover = (
    target: 'optLine' | 'optWeight' | 'optFill' | 'optArrow' | 'optTextSize' | 'actions',
    buttonEl: HTMLButtonElement
  ) => {
    if (activePopover === target) {
      setActivePopover('none');
      setOptionsPopoverAnchor(null);
      return;
    }
    const rect = buttonEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(
      vw - 16,
      target === 'optLine'
        ? 180
        : target === 'optWeight' || target === 'optTextSize'
          ? 240
          : target === 'actions'
            ? 248
            : 224
    );
    const left = Math.max(8, Math.min(vw - cardW - 8, rect.left));
    const top = Math.max(8, Math.min(vh - 140, rect.bottom + 6));
    setOptionsPopoverAnchor({ left, top, width: cardW });
    setActivePopover(target);
  };

  const openSidebarTab = (tab: SidebarTab) => {
    setActivePopover('none');
    setSubPopover('none');
    if (!railPinned) setRailExpanded(false);
    if (isOverlaySidebar && sidebarOpen && sidebarTab === tab) {
      setSidebarOpen(false);
      return;
    }
    setSidebarTab(tab);
    setSidebarOpen(true);
  };

  const toggleRailFlyout = (
    target: 'pointer' | 'brush' | 'eraser' | 'shape',
    buttonEl: HTMLButtonElement
  ) => {
    const outerRect = railOuterRef.current?.getBoundingClientRect();
    const btnRect = buttonEl.getBoundingClientRect();
    if (outerRect) {
      const approxHeight =
        target === 'shape' ? 280 : target === 'brush' ? 128 : target === 'eraser' ? 120 : 88;
      const rawTop = btnRect.top - outerRect.top;
      const maxTop = Math.max(8, outerRect.height - approxHeight - 8);
      setFlyoutTop(Math.max(8, Math.min(maxTop, rawTop)));
    }
    setSubPopover('none');
    if (target === 'pointer') {
      if (lastPointerTool !== 'select') {
        clearSelection();
      }
      if (isPointerGroupTool(tool)) {
        setActivePopover((p) => (p === 'pointer' ? 'none' : 'pointer'));
      } else {
        setTool(lastPointerTool);
        setActivePopover('pointer');
      }
      return;
    }
    clearSelection();
    if (target === 'brush') {
      if (isBrushTool(tool)) {
        setActivePopover((p) => (p === 'brush' ? 'none' : 'brush'));
      } else {
        setTool(lastBrush);
        setActivePopover('brush');
      }
    } else if (target === 'eraser') {
      if (tool === 'eraser') {
        setActivePopover((p) => (p === 'eraser' ? 'none' : 'eraser'));
      } else {
        setTool('eraser');
        setActivePopover('eraser');
      }
    } else {
      if (isShapeTool(tool)) {
        setActivePopover((p) => (p === 'shape' ? 'none' : 'shape'));
      } else {
        setTool(lastShape);
        setActivePopover('shape');
      }
    }
  };

  const pointerOptionsContent = (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-slate-700 dark:text-[#ECEEF2] px-0.5">Pointer</p>
      <div className="grid grid-cols-3 gap-1">
        {[
          { id: 'select' as PointerGroupTool, label: 'Select', Icon: MousePointer2, hint: 'Select & highlight' },
          { id: 'pan' as PointerGroupTool, label: 'Pan', Icon: Hand, hint: 'Pan canvas' },
          { id: 'dimension' as PointerGroupTool, label: 'Measure', Icon: Ruler, hint: 'Dimension callout' },
        ].map(({ id, label, Icon, hint }) => (
          <button
            key={id}
            type="button"
            onClick={() => selectPointerTool(id)}
            title={hint}
            className={`min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
              tool === id
                ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-200 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Icon className="w-[16px] h-[16px]" strokeWidth={1.75} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderLineStyleRow = (compact = false) => (
    <div
      role="group"
      aria-label="Line style"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] ${compact ? '' : 'w-full grid grid-cols-3'}`}
    >
      {LINE_STYLE_OPTIONS.map((opt) => (
        <button
          key={`line-style-${opt.id}`}
          type="button"
          title={opt.title}
          aria-label={opt.title}
          aria-pressed={activeLineStyle === opt.id}
          onClick={() => handleSetLineStyle(opt.id)}
          className={`${compact ? 'min-w-[32px] h-7' : 'h-8 w-full'} px-1.5 rounded-md inline-flex items-center justify-center transition-colors ${
            activeLineStyle === opt.id
              ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-[#A8B0BD] hover:bg-black/5 dark:hover:bg-white/[0.08]'
          }`}
        >
          {renderLineStyleGlyphSvg(opt.id)}
        </button>
      ))}
    </div>
  );

  const renderFillModeRow = (compact = false) => (
    <div
      role="group"
      aria-label="Shape fill style"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] ${compact ? '' : 'w-full grid grid-cols-3'}`}
    >
      {PICKER_FILL_MODES.map((mode) => {
        const isActive =
          activeFillMode === mode.id || (mode.id === 'hatch' && activeFillMode === 'soft');
        return (
          <button
            key={`fill-mode-${mode.id}`}
            type="button"
            title={mode.title}
            aria-label={mode.title}
            aria-pressed={isActive}
            onClick={() => handleSetFillMode(mode.id)}
            className={`${compact ? 'min-w-[30px] h-7' : 'h-8 w-full'} px-1.5 rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
              isActive
                ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#A8B0BD] hover:bg-black/5 dark:hover:bg-white/[0.08]'
            }`}
          >
            {renderFillModeGlyphSvg(mode.id)}
            {!compact && <span className="text-[11px] font-medium">{mode.label}</span>}
          </button>
        );
      })}
    </div>
  );

  const renderArrowHeadRow = (compact = false) => (
    <div
      role="group"
      aria-label="Arrowhead direction"
      className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] ${compact ? '' : 'w-full grid grid-cols-3'}`}
    >
      {ARROW_HEAD_MODES.map((mode) => (
        <button
          key={`arrow-mode-${mode.id}`}
          type="button"
          title={mode.title}
          aria-label={mode.title}
          aria-pressed={activeArrowHeadMode === mode.id}
          onClick={() => handleSetArrowHeadMode(mode.id)}
          className={`${compact ? 'min-w-[30px] h-7' : 'h-8 w-full'} px-1.5 rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
            activeArrowHeadMode === mode.id
              ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-[#A8B0BD] hover:bg-black/5 dark:hover:bg-white/[0.08]'
          }`}
        >
          {renderArrowHeadModeGlyphSvg(mode.id)}
          {!compact && <span className="text-[11px] font-medium">{mode.label}</span>}
        </button>
      ))}
    </div>
  );

  const renderLineWeightControl = (compact = false) => (
    <div className={compact ? 'flex items-center gap-2' : 'space-y-2'}>
      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] shrink-0">
        {LINE_WEIGHT_PRESETS.map((w) => {
          const isActive = Math.abs(activeLineWeight - w) <= (w >= 10 ? 1 : 0);
          return (
            <button
              key={`lw-${w}`}
              type="button"
              title={`Line weight ${w}px`}
              aria-label={`Line weight ${w} pixels`}
              aria-pressed={isActive}
              onClick={() => handleSetLineWeight(w, false)}
              className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors ${
                isActive
                  ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                  : 'text-slate-600 dark:text-[#A8B0BD] hover:bg-black/5 dark:hover:bg-white/[0.08]'
              }`}
            >
              <span
                className="w-3.5 rounded-full bg-current"
                style={{ height: Math.max(1.5, Math.min(6, w * 0.55)) }}
              />
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <input
          type="range"
          min={2}
          max={36}
          step={1}
          aria-label="Line weight"
          value={Math.max(2, Math.min(36, activeLineWeight))}
          onChange={(e) => handleSetLineWeight(Number(e.target.value), true)}
          onPointerUp={commitWeightDragSnapshot}
          onBlur={commitWeightDragSnapshot}
          className="flex-1 min-w-[56px] accent-[#2563EB] dark:accent-[#3B82F6]"
        />
        <span className="text-[11px] font-medium tabular-nums text-slate-600 dark:text-[#9AA1AE] w-7 text-right shrink-0">
          {activeLineWeight}px
        </span>
      </div>
    </div>
  );

  const brushOptionsContent = (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-[11px] font-semibold text-slate-700 dark:text-[#ECEEF2]">Brushes</p>
        <span className="text-[10px] tabular-nums text-slate-500 dark:text-[#9AA1AE]">
          {activeLineWeight}px
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {[
          { id: 'pen' as BrushKind, label: 'Pen', Icon: PenTool },
          { id: 'marker' as BrushKind, label: 'Marker', Icon: Highlighter },
          { id: 'brush' as BrushKind, label: 'Brush', Icon: Brush },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => selectBrush(id)}
            className={`min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
              tool === id
                ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-200 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Icon className="w-[16px] h-[16px]" strokeWidth={1.75} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Line style"
            aria-label="Line style"
            aria-pressed={subPopover === 'line'}
            onClick={(e) => toggleSubPopover('line', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'line'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {renderLineStyleGlyphSvg(activeLineStyle)}
          </button>
          <button
            type="button"
            title={`Line weight (${activeLineWeight}px)`}
            aria-label="Line weight"
            aria-pressed={subPopover === 'weight'}
            onClick={(e) => toggleSubPopover('weight', e.currentTarget)}
            className={`h-8 px-2 rounded-lg border inline-flex items-center justify-center text-[10px] font-semibold tabular-nums transition-colors ${
              subPopover === 'weight'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {activeLineWeight}px
          </button>
          <button
            type="button"
            title="Color"
            aria-label="Brush color"
            aria-pressed={subPopover === 'color'}
            onClick={(e) => toggleSubPopover('color', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'color'
                ? 'border-[#2563EB] bg-[#2563EB]/12 dark:border-[#3B82F6] dark:bg-[#3B82F6]/20'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20]'
            }`}
          >
            <span
              className="w-4 h-4 rounded-full border border-slate-900/20 dark:border-white/30"
              style={{ backgroundColor: activeDisplayColor }}
            />
          </button>
        </div>
        <button
          type="button"
          title="Grid, paper & snap settings"
          aria-label="Grid, paper and snap settings"
          aria-pressed={subPopover === 'snap'}
          onClick={(e) => toggleSubPopover('snap', e.currentTarget)}
          className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
            subPopover === 'snap'
              ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
              : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );

  const eraserOptionsContent = (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] px-0.5">
        <span className="font-semibold text-slate-700 dark:text-[#ECEEF2]">Eraser</span>
        <span className="tabular-nums text-slate-500 dark:text-[#9AA1AE]">{eraserSize}px</span>
      </div>
      <div className="h-9 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] flex items-center justify-center">
        <div
          className="rounded-full border border-slate-500/45 dark:border-white/40"
          style={{
            width: Math.max(8, Math.min(30, eraserSize * 0.65)),
            height: Math.max(8, Math.min(30, eraserSize * 0.65)),
          }}
        />
      </div>
      <input
        type="range"
        min={10}
        max={96}
        step={1}
        value={eraserSize}
        onChange={(e) => setEraserSize(Number(e.target.value))}
        className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
      />
    </div>
  );

  const basicShapeItems = getPickerShapesForCategory('basics');

  const shapeOptionsContent = (
    <div className="space-y-2 relative">
      {!isStudioLayout && (
        <div className="flex justify-center" aria-hidden="true">
          <div className="w-8 h-1 rounded-full bg-slate-900/15 dark:bg-white/20" />
        </div>
      )}

      {recentShapes.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-medium text-slate-400 dark:text-[#8E96A4] shrink-0 pr-0.5">
            Recent
          </span>
          {recentShapes.slice(0, 6).map((id) => {
            const def = getShapeDefinition(id);
            if (!def) return null;
            return (
              <button
                key={`recent-${id}`}
                type="button"
                title={def.title}
                aria-label={def.title}
                onClick={() => selectShape(id)}
                className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  tool === id
                    ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]/25 dark:text-[#60A5FA]'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:border-slate-900/20 dark:hover:border-white/20'
                }`}
              >
                {renderShapeGlyphSvg(id, 'w-3.5 h-3.5')}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-1">
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.06] dark:border-white/[0.06] flex-1 min-w-0">
          {SHAPE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setShapeCategory(cat.id);
                setSubPopover('none');
              }}
              className={`flex-1 min-h-[26px] px-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                shapeCategory === cat.id
                  ? 'bg-white dark:bg-[#2B2F37] text-slate-900 dark:text-[#ECEEF2] shadow-sm'
                  : 'text-slate-500 dark:text-[#9AA1AE] hover:text-slate-800 dark:hover:text-[#DCE0E8]'
              }`}
            >
              <span className="truncate">{cat.id === 'my_shapes' ? 'Saved' : cat.label}</span>
              {cat.id === 'my_shapes' && myShapes.length > 0 && (
                <span className="text-[10px] tabular-nums opacity-70">{myShapes.length}</span>
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleOpenSvgImport}
          title="Import SVG into Saved shapes"
          aria-label="Import SVG"
          className="w-[30px] h-[30px] rounded-lg border border-slate-900/[0.08] dark:border-white/[0.08] text-slate-600 dark:text-[#C5CAD3] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center justify-center shrink-0"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {shapeCategory === 'basics' && (
        <div className="grid grid-cols-5 gap-1 max-h-[160px] overflow-y-auto pr-0.5">
          {basicShapeItems.map(({ id, label, title }) => (
            <button
              key={id}
              type="button"
              title={title}
              aria-label={title}
              onClick={() => selectShape(id)}
              className={`min-h-[46px] px-0.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                tool === id
                  ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                  : 'border-slate-900/[0.07] dark:border-white/[0.07] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:border-slate-900/20 dark:hover:border-white/20'
              }`}
            >
              {renderShapeGlyphSvg(id, 'w-[17px] h-[17px]')}
              <span className="truncate max-w-full leading-tight">{label}</span>
            </button>
          ))}
          <button
            type="button"
            title="Dimension line (mm / m)"
            aria-label="Dimension line"
            onClick={() => selectTool('dimension')}
            className={`min-h-[46px] px-0.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
              tool === 'dimension'
                ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.07] dark:border-white/[0.07] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:border-slate-900/20 dark:hover:border-white/20'
            }`}
          >
            <Ruler className="w-[17px] h-[17px]" strokeWidth={1.75} />
            <span className="truncate max-w-full leading-tight">Dim</span>
          </button>
        </div>
      )}

      {shapeCategory === 'builds' && (
        <div className="max-h-[210px] overflow-y-auto pr-0.5 divide-y divide-slate-900/[0.07] dark:divide-white/[0.07] border border-slate-900/[0.07] dark:border-white/[0.07] rounded-lg bg-[#F5F6F8] dark:bg-[#1A1C20]">
          {BUILD_SUBGROUPS.map((group) => {
            const items = getPickerShapesForBuildSubgroup(group.id);
            if (items.length === 0) return null;
            const isOpen = openBuildGroups[group.id];
            return (
              <div key={group.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenBuildGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                  }
                  className="w-full h-9 px-2.5 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#DCE0E8] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E96A4] shrink-0" strokeWidth={1.75} />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E96A4] shrink-0" strokeWidth={1.75} />
                    )}
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span className="text-[10px] font-normal tabular-nums text-slate-400 dark:text-[#8E96A4] shrink-0">
                    {items.length}
                  </span>
                </button>
                {isOpen && (
                  <div className="grid grid-cols-5 gap-1 px-2 pb-2 pt-0.5">
                    {items.map(({ id, label, title }) => (
                      <button
                        key={id}
                        type="button"
                        title={title}
                        aria-label={title}
                        onClick={() => selectShape(id)}
                        className={`min-h-[46px] px-0.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                          tool === id
                            ? 'border-[#2563EB] bg-[#2563EB] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                            : 'border-slate-900/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#22252B] text-slate-700 dark:text-[#D5DAE2] hover:border-slate-900/20 dark:hover:border-white/20'
                        }`}
                      >
                        {renderShapeGlyphSvg(id, 'w-[17px] h-[17px]')}
                        <span className="truncate max-w-full leading-tight">{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {shapeCategory === 'my_shapes' && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleOpenSvgImport}
              className="min-h-[32px] px-2 rounded-lg border border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>Import SVG</span>
            </button>
            <button
              type="button"
              onClick={openSaveMyShapeDialog}
              disabled={validSelectedIndices.length === 0}
              title={
                validSelectedIndices.length === 0
                  ? 'Select a shape or group on canvas first'
                  : 'Save selected items to Saved shapes'
              }
              className="min-h-[32px] px-2 rounded-lg border border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>Save selected</span>
            </button>
          </div>

          {myShapes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-900/15 dark:border-white/15 px-3 py-3 text-center space-y-0.5">
              <p className="text-[11px] font-medium text-slate-700 dark:text-[#D5DAE2]">
                No saved shapes yet
              </p>
              <p className="text-[10px] text-slate-500 dark:text-[#9AA1AE]">
                Import SVG or save a selection locally.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-1 max-h-[150px] overflow-y-auto pr-0.5">
              {myShapes.map((item) => (
                <div
                  key={item.id}
                  className="group relative rounded-lg border border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] overflow-hidden"
                >
                  <button
                    type="button"
                    title={`Stamp ${item.name}`}
                    onClick={() => void handleStampMyShape(item)}
                    className="w-full min-h-[50px] p-1 flex flex-col items-center justify-center gap-0.5 hover:opacity-90"
                  >
                    <div className="w-8 h-6 rounded bg-white/85 dark:bg-[#12151B] border border-slate-900/10 dark:border-white/10 flex items-center justify-center overflow-hidden p-0.5">
                      <img
                        src={item.previewSvgDataUrl}
                        alt={item.name}
                        className="max-w-full max-h-full object-contain pointer-events-none"
                      />
                    </div>
                    <span className="text-[9px] font-medium truncate max-w-full leading-tight">
                      {item.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMyShape(item.id)}
                    aria-label={`Delete ${item.name}`}
                    title={`Delete ${item.name}`}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  >
                    <X className="w-2.5 h-2.5" strokeWidth={2} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Slim Icon-Only Footer Strip — opens overlapping floating sub-popovers without resizing parent */}
      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Line style"
            aria-label="Line style"
            aria-pressed={subPopover === 'line'}
            onClick={(e) => toggleSubPopover('line', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'line'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {renderLineStyleGlyphSvg(activeLineStyle)}
          </button>
          <button
            type="button"
            title={`Line weight (${activeLineWeight}px)`}
            aria-label="Line weight"
            aria-pressed={subPopover === 'weight'}
            onClick={(e) => toggleSubPopover('weight', e.currentTarget)}
            className={`h-8 px-2 rounded-lg border inline-flex items-center justify-center text-[10px] font-semibold tabular-nums transition-colors ${
              subPopover === 'weight'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {activeLineWeight}px
          </button>
          <button
            type="button"
            title={`Fill: ${formatShapeFillLabel(activeFillMode)}`}
            aria-label="Shape fill"
            aria-pressed={subPopover === 'fill'}
            onClick={(e) => toggleSubPopover('fill', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'fill'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {renderFillModeGlyphSvg(activeFillMode)}
          </button>
          <button
            type="button"
            title="Arrowheads"
            aria-label="Arrowheads"
            aria-pressed={subPopover === 'arrow'}
            onClick={(e) => toggleSubPopover('arrow', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'arrow'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {renderArrowHeadModeGlyphSvg(activeArrowHeadMode)}
          </button>
        </div>

        <button
          type="button"
          title="Grid, paper & snap settings"
          aria-label="Grid, paper and snap settings"
          aria-pressed={subPopover === 'snap'}
          onClick={(e) => toggleSubPopover('snap', e.currentTarget)}
          className={`h-8 px-2 rounded-lg border text-[10px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
            subPopover === 'snap'
              ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
              : snapToGrid
                ? 'border-[#2563EB]/30 text-[#2563EB] dark:text-[#60A5FA] bg-[#2563EB]/10 dark:bg-[#3B82F6]/15'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-500 dark:text-[#9AA1AE]'
          }`}
        >
          <Magnet className="w-3 h-3 shrink-0" strokeWidth={1.75} />
          <span>{snapToGrid ? 'On' : 'Off'}</span>
        </button>
      </div>
    </div>
  );

  const colorControlsContent = (closeOnPick: boolean, compact = false) => (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {validSelectedIndices.length > 0 && (
        <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">
          Recolor {validSelectedIndices.length === 1 ? 'selected item' : `${validSelectedIndices.length} selected items`}
        </p>
      )}
      <div className={`grid grid-cols-5 ${compact ? 'gap-1.5' : 'gap-2'} justify-items-center`}>
        {SWATCH_COLORS.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => {
              applySwatchColor(swatch);
              if (closeOnPick) {
                setSubPopover('none');
                setActivePopover('none');
              }
            }}
            aria-label={`Color ${swatch}`}
            style={{ backgroundColor: swatch }}
            className={`${compact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full border transition-transform ${
              activeDisplayColor.toLowerCase() === swatch.toLowerCase()
                ? 'scale-105 ring-2 ring-offset-2 ring-[#2563EB] dark:ring-[#3B82F6] ring-offset-[#FFFFFF] dark:ring-offset-[#2B2F37] border-transparent'
                : 'border-slate-900/20 dark:border-white/25'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer text-slate-700 dark:text-[#D5DAE2]">
          <span>Custom</span>
          <input
            type="color"
            value={activeDisplayColor}
            onChange={(e) => applyLivePickerColor(e.target.value)}
            onBlur={commitColorDragSnapshot}
            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-[#9AA1AE] uppercase">
          {activeDisplayColor}
        </span>
      </div>
      {lastBrush === 'marker' && tool === 'marker' && (
        <div className="space-y-1 pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
          <div className="flex justify-between text-[10px] font-medium">
            <span className="text-slate-600 dark:text-[#C5CAD3]">Marker opacity</span>
            <span className="tabular-nums text-slate-500 dark:text-[#9AA1AE]">{Math.round(markerOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={0.85}
            step={0.05}
            value={markerOpacity}
            onChange={(e) => setMarkerOpacity(Number(e.target.value))}
            className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
          />
        </div>
      )}
    </div>
  );

  const unifiedStylePopoverContent = (
    <div className="space-y-2">
      <div className="flex items-center justify-between pb-1.5 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <span className="text-[11px] font-semibold text-slate-700 dark:text-[#ECEEF2]">
          {validSelectedIndices.length > 1
            ? `Style · ${validSelectedIndices.length} items`
            : 'Style'}
        </span>
        {validSelectedIndices.length > 0 && selectedBounds && (
          <span className="text-[10px] tabular-nums text-slate-500 dark:text-[#9AA1AE]">
            {Math.round(selectedBounds.width)} × {Math.round(selectedBounds.height)}
          </span>
        )}
      </div>

      {tool === 'eraser' && validSelectedIndices.length === 0 ? (
        eraserOptionsContent
      ) : (
        <div className="flex items-center justify-between gap-1 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {showStrokeControls && (
              <>
                <button
                  type="button"
                  title="Line style"
                  aria-label="Line style"
                  aria-pressed={subPopover === 'line'}
                  onClick={(e) => toggleSubPopover('line', e.currentTarget)}
                  className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                    subPopover === 'line'
                      ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                      : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                  }`}
                >
                  {renderLineStyleGlyphSvg(activeLineStyle)}
                </button>
                <button
                  type="button"
                  title={`Line weight (${activeLineWeight}px)`}
                  aria-label="Line weight"
                  aria-pressed={subPopover === 'weight'}
                  onClick={(e) => toggleSubPopover('weight', e.currentTarget)}
                  className={`h-8 px-2 rounded-lg border inline-flex items-center justify-center text-[10px] font-semibold tabular-nums transition-colors ${
                    subPopover === 'weight'
                      ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                      : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                  }`}
                >
                  {activeLineWeight}px
                </button>
              </>
            )}

            {showFillControls && (
              <button
                type="button"
                title={`Fill: ${formatShapeFillLabel(activeFillMode)}`}
                aria-label="Shape fill"
                aria-pressed={subPopover === 'fill'}
                onClick={(e) => toggleSubPopover('fill', e.currentTarget)}
                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                  subPopover === 'fill'
                    ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                }`}
              >
                {renderFillModeGlyphSvg(activeFillMode)}
              </button>
            )}

            {showArrowControls && (
              <button
                type="button"
                title="Arrowheads"
                aria-label="Arrowheads"
                aria-pressed={subPopover === 'arrow'}
                onClick={(e) => toggleSubPopover('arrow', e.currentTarget)}
                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                  subPopover === 'arrow'
                    ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                }`}
              >
                {renderArrowHeadModeGlyphSvg(activeArrowHeadMode)}
              </button>
            )}

            {(tool === 'text' || textDraft !== null) && validSelectedIndices.length === 0 && (
              <button
                type="button"
                title="Text format"
                aria-label="Text format"
                aria-pressed={subPopover === 'text'}
                onClick={(e) => toggleSubPopover('text', e.currentTarget)}
                className={`h-8 px-2 rounded-lg border inline-flex items-center justify-center text-[11px] font-semibold transition-colors ${
                  subPopover === 'text'
                    ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                }`}
              >
                Aa
              </button>
            )}

            {showColorControls && (
              <button
                type="button"
                title="Color"
                aria-label="Color"
                aria-pressed={subPopover === 'color'}
                onClick={(e) => toggleSubPopover('color', e.currentTarget)}
                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
                  subPopover === 'color'
                    ? 'border-[#2563EB] bg-[#2563EB]/12 dark:border-[#3B82F6] dark:bg-[#3B82F6]/20'
                    : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20]'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-slate-900/20 dark:border-white/30"
                  style={{ backgroundColor: activeDisplayColor }}
                />
              </button>
            )}
          </div>

          <button
            type="button"
            title="Grid, paper & snap settings"
            aria-label="Grid, paper and snap settings"
            aria-pressed={subPopover === 'snap'}
            onClick={(e) => toggleSubPopover('snap', e.currentTarget)}
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors ${
              subPopover === 'snap'
                ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:border-[#3B82F6] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}
    </div>
  );

  const selectionActionsPopoverContent = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5 pb-1 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <span className="text-[11px] font-semibold text-slate-700 dark:text-[#ECEEF2]">
          {validSelectedIndices.length > 1 ? `Actions · ${validSelectedIndices.length}` : 'Actions'}
        </span>
        {selectedBounds && (
          <span className="text-[10px] tabular-nums text-slate-500 dark:text-[#9AA1AE]">
            {Math.round(selectedBounds.width)} × {Math.round(selectedBounds.height)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {(!singleSelectedOp || singleSelectedOp.kind !== 'dimension') && (
          <button
            type="button"
            onClick={() => setLockAspectRatio((prev) => !prev)}
            title={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
            className={`min-h-[42px] px-0.5 rounded-lg text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 transition-colors ${
              lockAspectRatio
                ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
            }`}
          >
            {lockAspectRatio ? (
              <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            ) : (
              <Unlock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            )}
            <span className="truncate max-w-full">{lockAspectRatio ? 'Lock' : 'Free'}</span>
          </button>
        )}
        {canEditSelectedOp && (
          <button
            type="button"
            onClick={() => {
              setActivePopover('none');
              handleEditSelectedOp();
            }}
            className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
          >
            <PencilLine className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate max-w-full">Edit</span>
          </button>
        )}
        {canGroup && (
          <button
            type="button"
            onClick={() => {
              setActivePopover('none');
              handleGroupSelectedOps();
            }}
            className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
          >
            <Group className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Group</span>
          </button>
        )}
        {canUngroup && (
          <button
            type="button"
            onClick={() => {
              setActivePopover('none');
              handleUngroupSelectedOps();
            }}
            className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
          >
            <Ungroup className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>Ungrp</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setActivePopover('none');
            openSaveMyShapeDialog();
          }}
          className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
        >
          <BookmarkPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span className="truncate max-w-full">Save</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActivePopover('none');
            handleBringToFront();
          }}
          disabled={!canBringToFront}
          className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 disabled:opacity-35 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
        >
          <BringToFront className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Front</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActivePopover('none');
            handleSendToBack();
          }}
          disabled={!canSendToBack}
          className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 disabled:opacity-35 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
        >
          <SendToBack className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Back</span>
        </button>
        <button
          type="button"
          onClick={() => handleRotateSelectedOps(90)}
          className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
        >
          <RotateCw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Rotate</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActivePopover('none');
            handleDuplicateSelectedOps();
          }}
          className="min-h-[42px] px-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
        >
          <Copy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Copy</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActivePopover('none');
            handleDeleteSelectedOps();
          }}
          className="min-h-[42px] px-0.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 text-[9px] font-medium flex flex-col items-center justify-center gap-0.5 hover:bg-red-500/20"
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );

  const sizeControlsContent = (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-medium">
          <span className="text-slate-600 dark:text-[#C5CAD3]">{tool === 'eraser' ? 'Eraser size' : 'Line weight'}</span>
          {tool === 'eraser' && <span className="tabular-nums text-slate-500 dark:text-[#9AA1AE]">{activeSize}px</span>}
        </div>
        {tool === 'eraser' ? (
          <>
            <div className="h-12 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] flex items-center justify-center">
              <div
                className="rounded-full border border-slate-500/35 dark:border-white/30"
                style={{
                  width: Math.max(4, Math.min(44, activeSize)),
                  height: Math.max(4, Math.min(44, activeSize)),
                  backgroundColor: 'transparent',
                }}
              />
            </div>
            <input
              type="range"
              min={10}
              max={96}
              step={1}
              value={activeSize}
              onChange={(e) => setActiveSize(Number(e.target.value))}
              className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
            />
          </>
        ) : (
          renderLineWeightControl(true)
        )}
      </div>
      {tool !== 'eraser' && (
        <div className="space-y-1.5 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
          <p className="text-[11px] font-medium text-slate-600 dark:text-[#C5CAD3]">Line style</p>
          {renderLineStyleRow(false)}
        </div>
      )}
    </div>
  );

  const paperControlsContent = (
    <div className="space-y-2">
      <div className="space-y-1">
        <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">Pattern</p>
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20]">
          {(['plain', 'grid', 'lined'] as CanvasBackground[]).map((bg) => (
            <button
              key={bg}
              type="button"
              onClick={() => setBackground(bg)}
              className={`min-h-[26px] rounded-md text-[10.5px] font-medium capitalize transition-colors whitespace-nowrap ${
                background === bg
                  ? 'bg-white dark:bg-[#2E323B] text-[#2563EB] dark:text-[#60A5FA] shadow-sm'
                  : 'text-slate-600 dark:text-[#9AA1AE]'
              }`}
            >
              {bg}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">Paper</p>
        <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20]">
          {(['light', 'dark'] as PaperTone[]).map((tone) => (
            <button
              key={tone}
              type="button"
              onClick={() => handleSwitchPaperTone(tone)}
              className={`min-h-[26px] rounded-md text-[10.5px] font-medium capitalize transition-colors whitespace-nowrap ${
                paperTone === tone
                  ? 'bg-white dark:bg-[#2E323B] text-[#2563EB] dark:text-[#60A5FA] shadow-sm'
                  : 'text-slate-600 dark:text-[#9AA1AE]'
              }`}
            >
              {tone}
            </button>
          ))}
        </div>
      </div>
      {background === 'grid' && (
        <div className="space-y-1">
          <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">Grid spacing</p>
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20]">
            {GRID_SIZE_OPTIONS.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setGridSize(sz)}
                className={`min-h-[24px] rounded-md text-[10.5px] font-medium tabular-nums transition-colors ${
                  gridSize === sz
                    ? 'bg-white dark:bg-[#2E323B] text-[#2563EB] dark:text-[#60A5FA] shadow-sm'
                    : 'text-slate-600 dark:text-[#9AA1AE]'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="space-y-1 pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <label className="flex items-center justify-between text-[10.5px] font-medium cursor-pointer py-0.5 text-slate-700 dark:text-[#C5CAD3]">
          <span>Snap to grid</span>
          <input
            type="checkbox"
            checked={snapToGrid}
            onChange={(e) => setSnapToGrid(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#2563EB] dark:accent-[#3B82F6]"
          />
        </label>
        <label className="flex items-center justify-between text-[10.5px] font-medium cursor-pointer py-0.5 text-slate-700 dark:text-[#C5CAD3]">
          <span>15° angle snap</span>
          <input
            type="checkbox"
            checked={angleSnap}
            onChange={(e) => setAngleSnap(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#2563EB] dark:accent-[#3B82F6]"
          />
        </label>
      </div>
    </div>
  );

  const renderLayersContent = (maxHeightClass: string) => {
    const activeLayerIdx = layers.findIndex((l) => l.id === activeLayerId);
    const activeLayer = layers[activeLayerIdx] || layers[0];
    const displayLayers = [...layers].reverse();
    return (
      <div className="flex flex-col gap-2 min-h-0 flex-1">
        <div className="flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span>Layers</span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-[#9AA1AE] tabular-nums">
              · {layers.length}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleAddBuildLayers}
              title="Add Structure, Cabling, Trim & Notes layers"
              className="min-h-[30px] px-2 rounded-md bg-[#ECEEF2] dark:bg-[#1A1C20] text-[11px] font-medium hover:opacity-90 whitespace-nowrap"
            >
              Build set
            </button>
            <button
              type="button"
              onClick={handleAddLayer}
              className="min-h-[30px] px-2.5 rounded-md bg-[#2563EB] dark:bg-[#3B82F6] text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {activeLayer && (
          <div className="space-y-1 pb-2 border-b border-slate-900/[0.08] dark:border-white/[0.08] shrink-0">
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#9AA1AE] gap-2">
              <span className="truncate">Opacity · {activeLayer.name}</span>
              <span className="tabular-nums shrink-0">{Math.round(activeLayer.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={activeLayer.opacity}
              onChange={(e) => {
                const val = Number(e.target.value);
                setLayers((prev) =>
                  prev.map((l) => (l.id === activeLayer.id ? { ...l, opacity: val } : l))
                );
              }}
              className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
            />
          </div>
        )}

        <div className={`${maxHeightClass} overflow-y-auto space-y-1 pr-0.5 min-h-0 flex-1`}>
          {displayLayers.map((layer) => {
            const stackIndex = layers.findIndex((l) => l.id === layer.id);
            const isActive = layer.id === activeLayerId;
            const canMoveUp = stackIndex < layers.length - 1;
            const canMoveDown = stackIndex > 0;
            return (
              <div
                key={layer.id}
                onClick={() => {
                  clearSelection();
                  setActiveLayerId(layer.id);
                }}
                className={`min-h-[34px] px-1 rounded-lg flex items-center gap-0.5 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 ring-1 ring-[#2563EB]/35 dark:ring-[#3B82F6]/50'
                    : 'hover:bg-[#ECEEF2] dark:hover:bg-white/[0.05]'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLayers((prev) =>
                      prev.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l))
                    );
                  }}
                  aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  className="min-w-[30px] min-h-[30px] rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                >
                  {layer.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 opacity-40" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLayers((prev) =>
                      prev.map((l) => (l.id === layer.id ? { ...l, locked: !l.locked } : l))
                    );
                  }}
                  aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                  className="min-w-[30px] min-h-[30px] rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                >
                  {layer.locked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 opacity-35" />
                  )}
                </button>

                <div className="flex-1 min-w-0 px-1">
                  {renamingLayerId === layer.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      maxLength={32}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitLayerRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitLayerRename();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setRenamingLayerId(null);
                        }
                      }}
                      className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-[#1A1C20] border border-[#2563EB]/40 dark:border-[#3B82F6]/60 text-xs font-medium focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setRenamingLayerId(layer.id);
                        setRenameDraft(layer.name);
                      }}
                      onClick={(e) => {
                        if (isActive) {
                          e.stopPropagation();
                          setRenamingLayerId(layer.id);
                          setRenameDraft(layer.name);
                        }
                      }}
                      title={isActive ? 'Tap to rename' : layer.name}
                      className="w-full text-left text-xs font-medium truncate"
                    >
                      {layer.name}
                    </button>
                  )}
                </div>

                <div className="flex items-center shrink-0">
                  <button
                    type="button"
                    disabled={!canMoveUp}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveLayer(layer.id, 'up');
                    }}
                    aria-label={`Move ${layer.name} up`}
                    className="min-w-[26px] min-h-[28px] rounded flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canMoveDown}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveLayer(layer.id, 'down');
                    }}
                    aria-label={`Move ${layer.name} down`}
                    className="min-w-[26px] min-h-[28px] rounded flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={handleDuplicateLayer}
            className="min-h-[32px] px-2 rounded-md text-[11px] font-medium bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90 flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3 shrink-0" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            disabled={activeLayerIdx <= 0}
            onClick={handleMergeDown}
            className="min-h-[32px] px-2 rounded-md text-[11px] font-medium bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90 disabled:opacity-35 whitespace-nowrap"
          >
            Merge
          </button>
          <button
            type="button"
            disabled={layers.length <= 1}
            onClick={handleDeleteLayer}
            className="min-h-[32px] px-2 rounded-md text-[11px] font-medium text-red-600 dark:text-red-400 bg-[#ECEEF2] dark:bg-[#1A1C20] hover:bg-red-500/10 disabled:opacity-35 flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3 shrink-0" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[70] flex flex-col bg-[#E5E7EB] dark:bg-[#181A1E] text-slate-900 dark:text-[#ECEEF2] animate-fade-in select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`New drawing in ${notepadName}`}
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            loadImageBlobIntoPlacement(file);
          }
          e.target.value = '';
        }}
      />

      {/* Minimal Floating Exit Full-Screen Button */}
      {isFullScreen && (
        <button
          type="button"
          onClick={toggleFullScreen}
          aria-label="Exit full screen"
          title="Exit full screen (Esc)"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] z-50 min-w-[42px] min-h-[42px] px-3 rounded-lg bg-white/90 dark:bg-[#22252B]/90 backdrop-blur-md border border-slate-900/12 dark:border-white/15 shadow-lg flex items-center gap-1.5 text-xs font-medium hover:opacity-95"
        >
          <Minimize2 className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>
      )}

      {/* Top App Bar */}
      {!isFullScreen && (
        <header
          className={`shrink-0 pt-safe pl-safe pr-safe bg-[#F8F9FB] dark:bg-[#22252B] border-b border-slate-900/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-1.5 z-40 ${
            isShortLandscape ? 'h-10' : isStudioLayout ? 'h-11' : 'h-12'
          }`}
        >
          <div className="flex items-center gap-0.5 pl-1 sm:pl-2 min-w-0">
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close drawing pad"
              title="Close"
              className="min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
            >
              <X className="w-[17px] h-[17px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              disabled={historyLen === 0 || saving || publishing}
              onClick={handleUndo}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              className="min-w-[36px] min-h-[38px] rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 shrink-0"
            >
              <Undo2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              disabled={redoLen === 0 || saving || publishing}
              onClick={handleRedo}
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              className="min-w-[36px] min-h-[38px] rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 shrink-0"
            >
              <Redo2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
            </button>
            {isDesignMode && isStudioLayout && (
              <div className="flex items-center min-w-0 pl-1">
                {editingTitle ? (
                  <input
                    type="text"
                    autoFocus
                    maxLength={MAX_DESIGN_TITLE_LEN}
                    value={designTitle}
                    onChange={(e) => {
                      setDesignTitle(e.target.value);
                      setHasUnsavedChanges(true);
                    }}
                    onBlur={() => setEditingTitle(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        e.preventDefault();
                        setEditingTitle(false);
                      }
                    }}
                    className="w-40 lg:w-48 h-7 px-2 rounded-md bg-[#ECEEF2] dark:bg-[#1A1C20] border border-[#2563EB] dark:border-[#3B82F6] text-xs font-semibold focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Rename design"
                    className="max-w-[160px] lg:max-w-[200px] h-7 px-2 rounded-md text-xs font-semibold truncate hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] text-left"
                  >
                    {designTitle || 'Untitled Design'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Center Zoom Controls (Studio Only; Mobile accesses Zoom via More popover) */}
          {isStudioLayout && (
            <div className="flex items-center gap-0.5 text-[11px] bg-[#ECEEF2] dark:bg-[#1A1C20] p-0.5 rounded-md border border-slate-900/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom - 0.2)}
                aria-label="Zoom out"
                title="Zoom out"
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => fitCanvasToViewport()}
                title="Fit to screen"
                className="min-w-[46px] h-7 px-1 rounded font-medium tabular-nums hover:bg-black/5 dark:hover:bg-white/10"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom + 0.2)}
                aria-label="Zoom in"
                title="Zoom in"
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Right Header Controls (Icon-only on portrait phone) */}
          <div className="flex items-center gap-0.5 sm:gap-1 pr-1.5 sm:pr-2 shrink-0 relative">
            {isDesignMode && (
              <button
                type="button"
                onClick={() => setCaptionOpen((v) => !v)}
                aria-pressed={captionOpen}
                aria-label="Build notes and dimensions"
                title="Build notes & specs"
                className={`min-w-[36px] min-h-[38px] rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  captionOpen || caption.trim().length > 0
                    ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                }`}
              >
                <FileText className="w-[17px] h-[17px]" strokeWidth={1.75} />
              </button>
            )}
            {isStudioLayout && (
              <>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Import image"
                  title="Import image"
                  className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  <ImagePlus className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePopover((p) => (p === 'bg' ? 'none' : 'bg'))}
                  aria-label="Canvas background and snap"
                  title="Grid, paper & snap"
                  className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center shrink-0 ${
                    activePopover === 'bg'
                      ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                      : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Grid3X3 className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  aria-label="Download PNG"
                  title="Download PNG"
                  className="hidden lg:flex min-w-[34px] min-h-[34px] rounded-lg items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  <Download className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  disabled={!hasInk || saving || publishing}
                  onClick={() => setConfirmClear(true)}
                  aria-label="Clear canvas"
                  title="Clear layer"
                  className="hidden lg:flex min-w-[34px] min-h-[34px] rounded-lg items-center justify-center hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30 shrink-0"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={toggleFullScreen}
              aria-label="Full screen"
              title="Full screen"
              className="min-w-[36px] min-h-[38px] rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
            >
              <Maximize2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'more' ? 'none' : 'more'))}
              aria-label="More drawing options"
              title="More options"
              className={`min-w-[36px] min-h-[38px] rounded-lg flex items-center justify-center shrink-0 ${
                activePopover === 'more'
                  ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                  : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <MoreVertical className="w-[17px] h-[17px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => {
                setActivePopover('none');
                setSubPopover('none');
                if (!railPinned) setRailExpanded(false);
                setSidebarOpen((v) => !v);
              }}
              aria-label={sidebarOpen ? 'Hide Style and Layers panel' : 'Show Style and Layers panel'}
              title={sidebarOpen ? 'Hide inspector' : 'Show inspector'}
              className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                sidebarOpen
                  ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                  : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              {sidebarOpen ? (
                <PanelRightClose className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <PanelRightOpen className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>

            <div className="w-px h-5 bg-slate-900/[0.1] dark:bg-white/[0.1] mx-0.5 shrink-0" />

            {isDesignMode ? (
              <>
                <button
                  type="button"
                  disabled={saving || publishing}
                  onClick={() => void handleSave()}
                  aria-label={saving ? 'Saving draft' : 'Save draft'}
                  title="Save editable draft"
                  className={`${
                    isStudioLayout ? 'min-h-[30px] px-2.5' : 'min-w-[36px] min-h-[36px]'
                  } rounded-lg bg-[#ECEEF2] dark:bg-[#2E323B] text-slate-800 dark:text-[#ECEEF2] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 hover:opacity-90 whitespace-nowrap shrink-0`}
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-[16px] h-[16px]" strokeWidth={1.75} />}
                  {isStudioLayout && <span>{saving ? 'Saving…' : 'Save'}</span>}
                </button>
                <button
                  type="button"
                  disabled={saving || publishing}
                  onClick={() => void handlePublishClick()}
                  aria-label="Send to Notebook"
                  title="Send flattened PNG & build summary to a notebook"
                  className={`${
                    isStudioLayout ? 'min-h-[30px] px-3' : 'min-w-[36px] min-h-[36px]'
                  } rounded-lg bg-[#2563EB] dark:bg-[#3B82F6] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 hover:opacity-95 whitespace-nowrap shrink-0`}
                >
                  {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-[15px] h-[15px]" strokeWidth={1.75} />}
                  {isStudioLayout && <span>Send</span>}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={
                  (!hasInk &&
                    !isEditingExistingImage &&
                    !pendingImage &&
                    !dimensionDraft &&
                    !shapeLabelDraft &&
                    !textDraft &&
                    !cropRect) ||
                  saving ||
                  Boolean(saveChoiceBusy)
                }
                onClick={() => void handleSave()}
                aria-label={saving ? 'Saving drawing' : 'Save drawing'}
                title="Save drawing"
                className={`${
                  isStudioLayout ? 'min-h-[30px] px-3' : 'min-w-[36px] min-h-[36px]'
                } rounded-lg bg-[#2563EB] dark:bg-[#3B82F6] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 hover:opacity-95 whitespace-nowrap shrink-0`}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-[16px] h-[16px]" strokeWidth={1.75} />
                )}
                {isStudioLayout && <span>{saving ? 'Saving…' : 'Save'}</span>}
              </button>
            )}

            {/* More Menu Popover */}
            {activePopover === 'more' && (
              <div className="absolute right-1 top-[calc(100%+6px)] w-60 rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-1.5 z-50">
                {isDesignMode && !isStudioLayout && (
                  <div className="px-2 py-1.5 border-b border-slate-900/[0.08] dark:border-white/[0.08] mb-1">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-[#9AA1AE] mb-1">
                      Design title
                    </label>
                    <input
                      type="text"
                      maxLength={MAX_DESIGN_TITLE_LEN}
                      value={designTitle}
                      onChange={(e) => {
                        setDesignTitle(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                      className="w-full h-8 px-2 rounded-md bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] text-xs font-semibold focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
                    />
                  </div>
                )}
                {!isStudioLayout && (
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-900/[0.08] dark:border-white/[0.08] mb-1">
                    <span className="text-xs text-slate-500 dark:text-[#9AA1AE]">Zoom</span>
                    <div className="flex items-center gap-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => zoomAtPoint(zoom - 0.2)}
                        className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                        aria-label="Zoom out"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => fitCanvasToViewport()}
                        className="min-w-[44px] h-7 rounded-md font-medium tabular-nums hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                      >
                        {Math.round(zoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => zoomAtPoint(zoom + 0.2)}
                        className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                        aria-label="Zoom in"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSnapToGrid((v) => !v);
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <span className="flex items-center gap-2">
                    <Magnet className="w-4 h-4 shrink-0" />
                    <span>Snap to grid</span>
                  </span>
                  <span className={`text-[11px] font-semibold ${snapToGrid ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'opacity-55'}`}>
                    {snapToGrid ? 'On' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover('none');
                    imageInputRef.current?.click();
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" />
                  <span>Import image</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover('none');
                    fitCanvasToViewport();
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Fit canvas to screen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActivePopover('bg')}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <Grid3X3 className="w-4 h-4 shrink-0" />
                  <span>Grid, paper &amp; snap</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover('none');
                    setCaptionOpen((v) => !v);
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>
                    {isDesignMode
                      ? captionOpen || caption.trim()
                        ? 'Edit build notes'
                        : 'Add build notes'
                      : captionOpen || caption.trim()
                        ? 'Edit note caption'
                        : 'Add note caption'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  disabled={!hasInk}
                  onClick={() => {
                    setActivePopover('none');
                    setConfirmClear(true);
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-35"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Clear layer</span>
                </button>
              </div>
            )}

            {/* Background Popover */}
            {activePopover === 'bg' && (
              <div className="absolute right-1 top-[calc(100%+6px)] w-64 rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-3 z-50">
                {paperControlsContent}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Photoshop-style Contextual Top Options Bar (Portrait, Tablet & Desktop) */}
      {!isFullScreen && (
        <div
          aria-label="Tool and selection options"
          className="relative shrink-0 h-[38px] pl-safe pr-safe bg-[#F2F4F7] dark:bg-[#1D2026] border-b border-slate-900/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-1.5 px-2 z-30"
        >
          {validSelectedIndices.length > 0 && selectedBounds && !pendingImage && !textDraft && !dimensionDraft && !shapeLabelDraft && !marqueeBox ? (
            <>
              <div className="flex-1 flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-medium text-slate-600 dark:text-[#C5CAD3] tabular-nums whitespace-nowrap shrink-0 px-1">
                  {validSelectedIndices.length > 1 ? `${validSelectedIndices.length} sel · ` : ''}
                  {Math.round(selectedBounds.width)}×{Math.round(selectedBounds.height)}
                </span>

                {(!singleSelectedOp || singleSelectedOp.kind !== 'dimension') && (
                  <button
                    type="button"
                    onClick={() => setLockAspectRatio((prev) => !prev)}
                    aria-pressed={lockAspectRatio}
                    aria-label={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                    title={lockAspectRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                    className={`w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 transition-colors ${
                      lockAspectRatio
                        ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#3B82F6]/22 dark:text-[#60A5FA]'
                        : 'text-slate-600 dark:text-[#A8B0BD] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {lockAspectRatio ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                )}

                {canEditSelectedOp && (
                  <button
                    type="button"
                    onClick={handleEditSelectedOp}
                    aria-label={singleSelectedOp?.kind === 'text' ? 'Edit text' : 'Edit label'}
                    title={singleSelectedOp?.kind === 'text' ? 'Edit text' : 'Edit label'}
                    className="w-7 h-7 rounded-md bg-white dark:bg-[#2B2F37] border border-slate-900/[0.08] dark:border-white/[0.08] inline-flex items-center justify-center shrink-0 hover:opacity-90"
                  >
                    <PencilLine className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}

                <div className="w-px h-4 bg-slate-900/[0.1] dark:bg-white/[0.1] mx-0.5 shrink-0" />

                {selectedLineStyledIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optLine', e.currentTarget)}
                    aria-label="Line style"
                    title="Line style"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                      activePopover === 'optLine'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    {renderLineStyleGlyphSvg(activeLineStyle)}
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {selectedLineStyledIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optWeight', e.currentTarget)}
                    aria-label="Line weight"
                    title="Line weight"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border text-[11px] font-medium tabular-nums shrink-0 transition-colors ${
                      activePopover === 'optWeight'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    <span>{activeLineWeight}px</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {selectedFillableShapeIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optFill', e.currentTarget)}
                    aria-label={`Fill: ${formatShapeFillLabel(activeFillMode)}`}
                    title="Fill style"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                      activePopover === 'optFill'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    {renderFillModeGlyphSvg(activeFillMode)}
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {selectedArrowShapeIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optArrow', e.currentTarget)}
                    aria-label="Arrowheads"
                    title="Arrowheads"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                      activePopover === 'optArrow'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    {renderArrowHeadModeGlyphSvg(activeArrowHeadMode)}
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {firstSelectedColorOp && (
                  <button
                    type="button"
                    onClick={() => openSidebarTab('style')}
                    aria-label="Recolor selected items"
                    title="Color & style inspector"
                    className="w-7 h-7 rounded-md bg-white dark:bg-[#2B2F37] border border-slate-900/[0.08] dark:border-white/[0.08] flex items-center justify-center shrink-0 hover:border-slate-900/20 dark:hover:border-white/20"
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-slate-900/20 dark:border-white/30"
                      style={{ backgroundColor: activeDisplayColor }}
                    />
                  </button>
                )}

                <div className="w-px h-4 bg-slate-900/[0.1] dark:bg-white/[0.1] mx-0.5 shrink-0" />

                {isWideStudio ? (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {canGroup && (
                      <button
                        type="button"
                        onClick={handleGroupSelectedOps}
                        aria-label="Group selected items"
                        title="Group"
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                      >
                        <Group className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canUngroup && (
                      <button
                        type="button"
                        onClick={handleUngroupSelectedOps}
                        aria-label="Ungroup selected items"
                        title="Ungroup"
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                      >
                        <Ungroup className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openSaveMyShapeDialog}
                      aria-label="Save selection to My Shapes"
                      title="Save to My Shapes"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleBringToFront}
                      disabled={!canBringToFront}
                      aria-label="Bring to front"
                      title="Bring to front"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30"
                    >
                      <BringToFront className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSendToBack}
                      disabled={!canSendToBack}
                      aria-label="Send to back"
                      title="Send to back"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30"
                    >
                      <SendToBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotateSelectedOps(90)}
                      aria-label="Rotate 90 degrees"
                      title="Rotate 90°"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateSelectedOps}
                      aria-label="Duplicate selected"
                      title="Duplicate"
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('actions', e.currentTarget)}
                    aria-label="Selection actions"
                    title="Actions"
                    className={`w-7 h-7 rounded-md inline-flex items-center justify-center border shrink-0 transition-colors ${
                      activePopover === 'actions'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08]'
                    }`}
                  >
                    <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleDeleteSelectedOps}
                  aria-label="Delete selected"
                  title="Delete (Del)"
                  className="w-7 h-7 rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  aria-label="Finish selection"
                  title="Done"
                  className="w-7 h-7 rounded-md bg-[#2563EB] dark:bg-[#3B82F6] text-white inline-flex items-center justify-center shrink-0 hover:opacity-95"
                >
                  <Check className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex-1 flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-slate-800 dark:text-[#ECEEF2] whitespace-nowrap shrink-0 px-1">
                  {activeToolLabel}
                </span>

                <div className="w-px h-4 bg-slate-900/[0.1] dark:bg-white/[0.1] mx-0.5 shrink-0" />

                {showStrokeControls && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => toggleOptionsPopover('optLine', e.currentTarget)}
                      aria-label="Line style"
                      title="Line style"
                      className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                        activePopover === 'optLine'
                          ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                          : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                      }`}
                    >
                      {renderLineStyleGlyphSvg(activeLineStyle)}
                      <ChevronDown className="w-3 h-3 opacity-60" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => toggleOptionsPopover('optWeight', e.currentTarget)}
                      aria-label="Line weight"
                      title="Line weight"
                      className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border text-[11px] font-medium tabular-nums shrink-0 transition-colors ${
                        activePopover === 'optWeight'
                          ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                          : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                      }`}
                    >
                      <span>{activeLineWeight}px</span>
                      <ChevronDown className="w-3 h-3 opacity-60" />
                    </button>
                  </>
                )}

                {showFillControls && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optFill', e.currentTarget)}
                    aria-label={`Fill: ${formatShapeFillLabel(activeFillMode)}`}
                    title="Fill style"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                      activePopover === 'optFill'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    {renderFillModeGlyphSvg(activeFillMode)}
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {showArrowControls && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optArrow', e.currentTarget)}
                    aria-label="Arrowheads"
                    title="Arrowheads"
                    className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border shrink-0 transition-colors ${
                      activePopover === 'optArrow'
                        ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                        : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    {renderArrowHeadModeGlyphSvg(activeArrowHeadMode)}
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {tool === 'eraser' && (
                  <button
                    type="button"
                    onClick={(e) => toggleOptionsPopover('optWeight', e.currentTarget)}
                    className="h-7 px-2 rounded-md inline-flex items-center gap-1 border bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] text-[11px] font-medium tabular-nums shrink-0"
                  >
                    <span>{eraserSize}px</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </button>
                )}

                {tool === 'text' && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => toggleOptionsPopover('optTextSize', e.currentTarget)}
                      aria-label="Text size"
                      title="Text size"
                      className={`h-7 px-1.5 rounded-md inline-flex items-center gap-0.5 border text-[11px] font-medium tabular-nums shrink-0 transition-colors ${
                        activePopover === 'optTextSize'
                          ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                          : 'bg-white dark:bg-[#2B2F37] border-slate-900/[0.08] dark:border-white/[0.08] hover:border-slate-900/20 dark:hover:border-white/20'
                      }`}
                    >
                      <span>{textSize}px</span>
                      <ChevronDown className="w-3 h-3 opacity-60" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextBold((v) => !v)}
                      aria-pressed={textBold}
                      aria-label="Toggle bold text"
                      title="Bold"
                      className={`w-7 h-7 rounded-md text-[11px] font-bold transition-colors ${
                        textBold
                          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                          : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextUnderline((v) => !v)}
                      aria-pressed={textUnderline}
                      aria-label="Toggle underline text"
                      title="Underline"
                      className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors ${
                        textUnderline
                          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                          : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <Underline className="w-3.5 h-3.5" strokeWidth={2.25} />
                    </button>
                  </div>
                )}

                {showColorControls && (
                  <button
                    type="button"
                    onClick={() => openSidebarTab('style')}
                    aria-label="Color and style"
                    title="Open Color & Style inspector"
                    className="w-7 h-7 rounded-md bg-white dark:bg-[#2B2F37] border border-slate-900/[0.08] dark:border-white/[0.08] flex items-center justify-center shrink-0 hover:border-slate-900/20 dark:hover:border-white/20"
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-slate-900/20 dark:border-white/30"
                      style={{ backgroundColor: activeDisplayColor }}
                    />
                  </button>
                )}

                {tool === 'marker' && (
                  <div className="hidden md:flex items-center gap-1.5 pl-1 text-[11px] text-slate-500 dark:text-[#9AA1AE] shrink-0">
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0.15}
                      max={0.85}
                      step={0.05}
                      value={markerOpacity}
                      onChange={(e) => setMarkerOpacity(Number(e.target.value))}
                      className="w-16 accent-[#2563EB] dark:accent-[#3B82F6]"
                    />
                    <span className="tabular-nums w-7">{Math.round(markerOpacity * 100)}%</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {(() => {
                  const pendingAction = pendingImage
                    ? {
                        label: 'image placement',
                        onCancel: discardPendingImage,
                        onApply: () => commitPendingImage(),
                      }
                    : dimensionDraft
                      ? {
                          label: 'measurement',
                          onCancel: () => {
                            editingPlacedIndexRef.current = null;
                            setEditingPlacedIndex(null);
                            setDimensionDraft(null);
                          },
                          onApply: () => commitDimensionDraft(),
                        }
                      : shapeLabelDraft
                        ? {
                            label: 'label',
                            onCancel: () => setShapeLabelDraft(null),
                            onApply: () => commitShapeLabelDraft(),
                          }
                        : textDraft
                          ? {
                              label: 'text',
                              onCancel: cancelTextDraft,
                              onApply: () => commitTextDraft(),
                            }
                          : cropRect
                            ? {
                                label: 'crop',
                                onCancel: cancelCrop,
                                onApply: commitCrop,
                              }
                            : null;

                  if (pendingAction) {
                    return (
                      <>
                        <button
                          type="button"
                          onClick={pendingAction.onCancel}
                          aria-label={`Cancel ${pendingAction.label}`}
                          title={`Cancel ${pendingAction.label}`}
                          className="w-8 h-7 rounded-md inline-flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                        >
                          <X className="w-[18px] h-[18px]" strokeWidth={2.5} />
                        </button>
                        <button
                          type="button"
                          onClick={pendingAction.onApply}
                          aria-label={`Apply ${pendingAction.label}`}
                          title={`Apply ${pendingAction.label}`}
                          className="w-8 h-7 rounded-md inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors shrink-0"
                        >
                          <Check className="w-[18px] h-[18px]" strokeWidth={2.5} />
                        </button>
                      </>
                    );
                  }

                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setSnapToGrid((v) => !v);
                          setHasUnsavedChanges(true);
                        }}
                      aria-pressed={snapToGrid}
                      title={`Snap to ${gridSize}px grid (${snapToGrid ? 'On' : 'Off'})`}
                      className={`h-7 px-1.5 sm:px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 border transition-colors whitespace-nowrap shrink-0 ${
                        snapToGrid
                          ? 'bg-[#2563EB]/12 border-[#2563EB]/35 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/45 dark:text-[#60A5FA]'
                          : 'border-transparent text-slate-600 dark:text-[#9AA1AE] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <Magnet className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Grid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAngleSnap((v) => !v);
                        setHasUnsavedChanges(true);
                      }}
                      aria-pressed={angleSnap}
                      title={`15° angle snap (${angleSnap ? 'On' : 'Off'})`}
                      className={`h-7 px-1.5 sm:px-2 rounded-md text-[11px] font-medium tabular-nums border transition-colors whitespace-nowrap shrink-0 ${
                        angleSnap
                          ? 'bg-[#2563EB]/12 border-[#2563EB]/35 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/45 dark:text-[#60A5FA]'
                          : 'border-transparent text-slate-600 dark:text-[#9AA1AE] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                        15°
                      </button>
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {/* Fixed viewport-clamped dropdown popovers (rendered outside the horizontal scroll strip to prevent clipping) */}
          {optionsPopoverAnchor &&
            (activePopover === 'optLine' ||
              activePopover === 'optWeight' ||
              activePopover === 'optFill' ||
              activePopover === 'optArrow' ||
              activePopover === 'optTextSize' ||
              activePopover === 'actions') && (
              <>
                <div
                  className="fixed inset-0 z-[52]"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setActivePopover('none');
                  }}
                />
                <div
                  style={{
                    left: optionsPopoverAnchor.left,
                    top: optionsPopoverAnchor.top,
                    width: optionsPopoverAnchor.width,
                  }}
                  className="fixed max-h-[65vh] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2 z-[55] animate-fade-in"
                >
                  {activePopover === 'optLine' && (
                    <>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE] mb-1.5 px-0.5">
                        Line style
                      </p>
                      {renderLineStyleRow(false)}
                    </>
                  )}
                  {activePopover === 'optWeight' &&
                    (tool === 'eraser' && validSelectedIndices.length === 0 ? (
                      eraserOptionsContent
                    ) : (
                      <>
                        <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE] mb-1.5">
                          Line weight
                        </p>
                        {renderLineWeightControl(false)}
                      </>
                    ))}
                  {activePopover === 'optFill' && (
                    <>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE] mb-1.5 px-0.5">
                        Shape fill
                      </p>
                      {renderFillModeRow(false)}
                    </>
                  )}
                  {activePopover === 'optArrow' && (
                    <>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE] mb-1.5 px-0.5">
                        Arrowheads
                      </p>
                      {renderArrowHeadRow(false)}
                    </>
                  )}
                  {activePopover === 'optTextSize' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">
                          Text size
                        </span>
                        <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-[#ECEEF2]">
                          {textSize}px
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {FONT_SIZE_PRESETS.map((preset) => (
                          <button
                            key={`pop-txt-${preset.label}`}
                            type="button"
                            onClick={() => setTextSize(preset.size)}
                            className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                              textSize === preset.size
                                ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                                : 'bg-[#ECEEF2] dark:bg-[#1A1C20] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.1]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={14}
                        max={140}
                        step={1}
                        value={textSize}
                        onChange={(e) => setTextSize(Number(e.target.value))}
                        aria-label="Custom text size"
                        className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
                      />
                    </div>
                  )}
                  {activePopover === 'actions' && selectionActionsPopoverContent}
                </div>
              </>
            )}
        </div>
      )}

      {/* Optional inline error banner */}
      {errorMsg && (
        <div className="shrink-0 px-3 py-1.5 bg-red-600 text-white text-xs font-medium flex items-center justify-between gap-2 z-20">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-1 hover:opacity-80"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Optional quiet notice banner */}
      {noticeMsg && !errorMsg && (
        <div className="shrink-0 px-3 py-1.5 bg-[#2B2F37] text-[#ECEEF2] text-xs font-medium flex items-center justify-between gap-2 z-20">
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="p-1 hover:opacity-80"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Optional Caption / Build Notes Strip */}
      {!isFullScreen && captionOpen && (
        <div className="shrink-0 px-3 py-2 bg-[#F8F9FB] dark:bg-[#22252B] border-b border-slate-900/[0.08] dark:border-white/[0.08] flex items-start gap-2 z-20">
          {isDesignMode ? (
            <textarea
              rows={2}
              value={caption}
              maxLength={MAX_DESIGN_NOTES_LEN}
              onChange={(e) => {
                setCaption(e.target.value);
                setHasUnsavedChanges(true);
              }}
              placeholder="Build notes, dimensions, materials, cable runs…"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] text-xs resize-none focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
            />
          ) : (
            <input
              type="text"
              value={caption}
              maxLength={500}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Optional note caption…"
              className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] text-xs focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
            />
          )}
          <button
            type="button"
            onClick={() => setCaptionOpen(false)}
            className="min-h-[34px] px-3 rounded-lg text-xs font-semibold bg-[#2563EB] dark:bg-[#3B82F6] text-white whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      )}

      {/* Main Workspace Row */}
      <div className="relative flex-1 min-h-0 flex flex-row overflow-hidden">
        {/* Universal Collapsible & Pinnable Left Vertical Tool Rail (Photoshop-style) */}
        {!isFullScreen && !railPinned && !railExpanded && (
          <button
            type="button"
            data-drawing-rail-handle="true"
            onClick={() => setRailExpanded(true)}
            aria-label="Open tools toolbar"
            title="Open tools"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-[35] ml-safe w-7 min-h-[60px] rounded-r-xl bg-[#F8F9FB]/95 dark:bg-[#22252B]/95 backdrop-blur-md border-y border-r border-slate-900/[0.12] dark:border-white/[0.14] shadow-lg flex items-center justify-center text-slate-700 dark:text-[#D5DAE2] hover:bg-white dark:hover:bg-[#2B2F37] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] dark:focus-visible:ring-[#3B82F6]"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={2} />
          </button>
        )}

        {!isFullScreen && !railPinned && railExpanded && (
          <button
            type="button"
            aria-label="Collapse tools toolbar"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setSubPopover('none');
              setActivePopover('none');
              setRailExpanded(false);
            }}
            className="absolute inset-0 z-[34] bg-black/15 dark:bg-black/35 cursor-default animate-fade-in"
          />
        )}

        {!isFullScreen && (railPinned || railExpanded) && (
          <div
            key="left-rail"
            ref={railOuterRef}
            data-drawing-left-rail="true"
            className={`flex flex-col bg-[#F8F9FB] dark:bg-[#22252B] border-r border-slate-900/[0.08] dark:border-white/[0.08] pl-safe ${
              railPinned
                ? 'relative shrink-0 z-30'
                : 'absolute inset-y-0 left-0 z-[38] shadow-2xl animate-fade-in'
            }`}
          >
            <aside
              aria-label="Drawing tools"
              className="w-[46px] flex-1 min-h-0 py-1 pb-safe flex flex-col items-center gap-1 overflow-y-auto no-scrollbar"
            >
              {/* Collapse arrow (Photoshop << style) */}
              <button
                type="button"
                onClick={collapseRail}
                aria-label="Collapse toolbar"
                title="Collapse toolbar"
                className="w-9 h-7 rounded-md flex items-center justify-center shrink-0 text-slate-500 dark:text-[#9AA1AE] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors"
              >
                <ChevronsLeft className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <div className="h-px w-6 bg-slate-900/[0.08] dark:bg-white/[0.08] shrink-0" />

              <button
                type="button"
                onClick={(e) => toggleRailFlyout('pointer', e.currentTarget)}
                aria-label="Pointer, Move, and Measure tools"
                title="Pointer, Move, or Measure (V)"
                className={`${toolBtnBase} relative ${isPointerGroupTool(tool) ? toolBtnActive : toolBtnIdle}`}
              >
                <ActivePointerIcon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 w-0 h-0 border-l-[3.5px] border-l-transparent border-b-[3.5px] border-b-current opacity-55"
                />
              </button>

              <button
                type="button"
                onClick={(e) => toggleRailFlyout('brush', e.currentTarget)}
                aria-label="Brush and stroke size selector"
                title={`Brushes & Stroke size (${strokeSize}px)`}
                className={`${toolBtnBase} relative ${isBrushTool(tool) ? toolBtnActive : toolBtnIdle}`}
              >
                <ActiveBrushIcon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 w-0 h-0 border-l-[3.5px] border-l-transparent border-b-[3.5px] border-b-current opacity-55"
                />
              </button>

              <button
                type="button"
                onClick={(e) => toggleRailFlyout('eraser', e.currentTarget)}
                aria-label="Eraser and size"
                title={`Eraser (${eraserSize}px)`}
                className={`${toolBtnBase} relative ${tool === 'eraser' ? toolBtnActive : toolBtnIdle}`}
              >
                <Eraser className="w-[18px] h-[18px]" strokeWidth={1.75} />
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 w-0 h-0 border-l-[3.5px] border-l-transparent border-b-[3.5px] border-b-current opacity-55"
                />
              </button>

              <button
                type="button"
                onClick={(e) => toggleRailFlyout('shape', e.currentTarget)}
                aria-label="Shapes"
                title="Shapes"
                className={`${toolBtnBase} relative ${isShapeTool(tool) ? toolBtnActive : toolBtnIdle}`}
              >
                {renderShapeGlyphSvg(lastShape, 'w-[18px] h-[18px]')}
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 w-0 h-0 border-l-[3.5px] border-l-transparent border-b-[3.5px] border-b-current opacity-55"
                />
              </button>

              <button
                type="button"
                onClick={() => selectTool('text')}
                aria-label="Text tool"
                title="Add text"
                className={`${toolBtnBase} ${tool === 'text' ? toolBtnActive : toolBtnIdle}`}
              >
                <Type className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => selectTool('crop')}
                aria-label="Crop canvas"
                title="Crop image / canvas (freeform)"
                className={`${toolBtnBase} ${tool === 'crop' ? toolBtnActive : toolBtnIdle}`}
              >
                <Crop className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </button>

              <div className="h-px w-6 bg-slate-900/[0.1] dark:bg-white/[0.1] my-0.5 shrink-0" />

              <button
                type="button"
                onClick={handleCycleShapeFill}
                aria-label={`Shape fill: ${formatShapeFillLabel(activeFillMode)}. Click to cycle`}
                title={`Shape fill: ${formatShapeFillLabel(activeFillMode)} (click to cycle)`}
                className={`${toolBtnBase} ${
                  activeFillMode !== 'none'
                    ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : toolBtnIdle
                }`}
              >
                {renderFillModeGlyphSvg(activeFillMode)}
              </button>

              <button
                type="button"
                onClick={() => openSidebarTab('style')}
                aria-label="Color and style"
                title={validSelectedIndices.length > 0 ? 'Recolor selected items & style' : 'Color & style'}
                className={`${toolBtnBase} ${
                  sidebarOpen && sidebarTab === 'style'
                    ? 'bg-[#2563EB]/12 dark:bg-[#3B82F6]/20'
                    : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                }`}
              >
                <span
                  className="w-[18px] h-[18px] rounded-full border-2 border-slate-900/20 dark:border-white/35"
                  style={{ backgroundColor: activeDisplayColor }}
                />
              </button>

              <button
                type="button"
                onClick={() => openSidebarTab('layers')}
                aria-label="Layers"
                title={`Layers (${layers.length})`}
                className={`${toolBtnBase} ${
                  sidebarOpen && sidebarTab === 'layers'
                    ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                    : toolBtnIdle
                }`}
              >
                <Layers className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </button>

              {/* Optional Pin / Unpin toggle */}
              <div className="mt-auto pt-1.5 border-t border-slate-900/[0.08] dark:border-white/[0.08] w-full flex flex-col items-center shrink-0">
                <button
                  type="button"
                  onClick={toggleRailPinned}
                  aria-pressed={railPinned}
                  aria-label={railPinned ? 'Unpin toolbar' : 'Pin toolbar open'}
                  title={railPinned ? 'Unpin toolbar (auto-collapse)' : 'Pin toolbar open'}
                  className={`w-9 h-8 rounded-md flex items-center justify-center transition-colors ${
                    railPinned
                      ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:text-[#60A5FA]'
                      : 'text-slate-500 dark:text-[#9AA1AE] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {railPinned ? (
                    <Pin className="w-3.5 h-3.5" strokeWidth={1.9} />
                  ) : (
                    <PinOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </aside>

            {/* Right-anchored viewport-clamped flyout popovers */}
            {activePopover === 'pointer' && (
              <div
                style={{ top: flyoutTop }}
                className="absolute left-[calc(100%+6px)] w-[min(220px,calc(100vw-60px))] max-h-[calc(100%-16px)] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2 z-50 animate-fade-in"
              >
                {pointerOptionsContent}
              </div>
            )}
            {activePopover === 'brush' && (
              <div
                style={{ top: flyoutTop }}
                className="absolute left-[calc(100%+6px)] w-[min(232px,calc(100vw-60px))] max-h-[calc(100%-16px)] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2 z-50 animate-fade-in"
              >
                {brushOptionsContent}
              </div>
            )}
            {activePopover === 'eraser' && (
              <div
                style={{ top: flyoutTop }}
                className="absolute left-[calc(100%+6px)] w-[min(224px,calc(100vw-60px))] max-h-[calc(100%-16px)] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2.5 z-50 animate-fade-in"
              >
                {eraserOptionsContent}
              </div>
            )}
            {activePopover === 'shape' && (
              <div
                style={{ top: flyoutTop }}
                className="absolute left-[calc(100%+6px)] w-[min(310px,calc(100vw-60px))] max-h-[calc(100%-16px)] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2.5 z-50 animate-fade-in"
              >
                {shapeOptionsContent}
              </div>
            )}
          </div>
        )}

        {/* Canvas Viewport */}
        <div
          key="canvas-viewport"
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative flex-1 min-w-0 min-h-0 overflow-hidden touch-none ${cursorClass}`}
        >
          <div
            className={`absolute top-0 left-0 origin-top-left overflow-hidden will-change-transform ${
              isFullScreen ? '' : 'shadow-2xl ring-1 ring-black/10 dark:ring-white/[0.06]'
            }`}
            style={{
              width: canvasDims.width,
              height: canvasDims.height,
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
            }}
          >
            <canvas
              ref={bgCanvasRef}
              width={canvasDims.width}
              height={canvasDims.height}
              className="block absolute inset-0 pointer-events-none"
            />
            <canvas
              ref={drawCanvasRef}
              width={canvasDims.width}
              height={canvasDims.height}
              className="block absolute inset-0 pointer-events-none"
            />
            <canvas
              ref={previewCanvasRef}
              width={canvasDims.width}
              height={canvasDims.height}
              className="block absolute inset-0 pointer-events-none"
            />

            {/* Inline floating text editor anchored in canvas space with move, side wrap & corner/pinch resize */}
            {textDraft && (() => {
              const handleScale = Math.min(2.6, Math.max(0.75, 1 / Math.max(0.25, zoom)));
              const boxWidth = textDraft.maxWidth || Math.min(480, Math.max(260, canvasDims.width - textDraft.x - 24));
              const rotDeg = Math.round(((textDraft.rotation || 0) * 180) / Math.PI);
              const padX = textBgStyle !== 'none' ? Math.max(10, textSize * 0.3) : 6;
              const padY = textBgStyle !== 'none' ? Math.max(4, textSize * 0.14) : 4;
              const previewTextColor =
                textBgStyle === 'solid'
                  ? getContrastingTextColor(color)
                  : textBgStyle === 'translucent'
                    ? '#FFFFFF'
                    : color;
              const previewBgColor =
                textBgStyle === 'solid'
                  ? color
                  : textBgStyle === 'translucent'
                    ? `${color}55`
                    : 'transparent';
              const handleSize = Math.round(14 * handleScale);
              const sideHandleH = Math.round(28 * handleScale);
              const sideHandleW = Math.round(8 * handleScale);

              return (
                <div
                  data-drawing-text-editor="true"
                  onPointerDown={handleTextBoxPinchDown}
                  onPointerMove={handleTextBoxPinchMove}
                  onPointerUp={handleTextBoxPinchUp}
                  onPointerCancel={handleTextBoxPinchUp}
                  className="absolute z-30 touch-none"
                  style={{
                    left: textDraft.x,
                    top: textDraft.y,
                    width: boxWidth,
                    transform: rotDeg !== 0 ? `rotate(${rotDeg}deg)` : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  {/* Top drag-to-move bar */}
                  <div
                    onPointerDown={(e) => handleTextBoxDragStart(e, 'move')}
                    onPointerMove={handleTextBoxDragMove}
                    onPointerUp={handleTextBoxDragEnd}
                    onPointerCancel={handleTextBoxDragEnd}
                    title="Drag to move text"
                    className="absolute inset-x-0 cursor-move flex items-center justify-center touch-none"
                    style={{
                      top: -Math.round(20 * handleScale),
                      height: Math.round(20 * handleScale),
                    }}
                  >
                    <span
                      className="rounded-full bg-[#2563EB] dark:bg-[#3B82F6] shadow-sm"
                      style={{
                        width: Math.round(40 * handleScale),
                        height: Math.round(5 * handleScale),
                      }}
                    />
                  </div>

                  {/* Dashed selection frame */}
                  <div
                    className="relative border-2 border-dashed border-[#2563EB] dark:border-[#3B82F6] rounded-md"
                    style={{
                      backgroundColor: previewBgColor,
                      borderRadius: textBgStyle !== 'none' ? Math.min(14, textSize * 0.28) : 6,
                    }}
                  >
                    <textarea
                      ref={textAreaRef}
                      value={textDraft.text}
                      rows={Math.max(1, textDraft.text.split(/\r?\n/).length)}
                      onChange={(e) =>
                        setTextDraft((prev) => (prev ? { ...prev, text: e.target.value } : null))
                      }
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          commitTextDraft();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelTextDraft();
                        }
                      }}
                      placeholder="Type text…"
                      style={{
                        color: previewTextColor,
                        fontSize: textSize,
                        fontWeight: textBold ? 700 : 500,
                        textDecoration: textUnderline ? 'underline' : 'none',
                        fontFamily: getTextFontCss(textFont),
                        textAlign,
                        lineHeight: 1.28,
                        padding: `${padY}px ${padX}px`,
                      }}
                      className="w-full bg-transparent resize-none focus:outline-none placeholder:opacity-45 overflow-hidden block"
                    />

                    {/* Side handles for wrapping / reflowing text width */}
                    {(['w', 'e'] as const).map((side) => (
                      <button
                        key={`txt-side-${side}`}
                        type="button"
                        aria-label={side === 'w' ? 'Resize text width from left' : 'Resize text width from right'}
                        onPointerDown={(e) => handleTextBoxDragStart(e, side)}
                        onPointerMove={handleTextBoxDragMove}
                        onPointerUp={handleTextBoxDragEnd}
                        onPointerCancel={handleTextBoxDragEnd}
                        style={{
                          width: sideHandleW,
                          height: sideHandleH,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          left: side === 'w' ? -sideHandleW / 2 - 1 : undefined,
                          right: side === 'e' ? -sideHandleW / 2 - 1 : undefined,
                        }}
                        className="absolute rounded-full bg-white dark:bg-[#22252B] border-2 border-[#2563EB] dark:border-[#3B82F6] shadow-md cursor-ew-resize touch-none"
                      />
                    ))}

                    {/* Corner handles for proportional font + box resize */}
                    {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                      <button
                        key={`txt-corner-${corner}`}
                        type="button"
                        aria-label={`Resize text ${corner}`}
                        onPointerDown={(e) => handleTextBoxDragStart(e, corner)}
                        onPointerMove={handleTextBoxDragMove}
                        onPointerUp={handleTextBoxDragEnd}
                        onPointerCancel={handleTextBoxDragEnd}
                        style={{
                          width: handleSize,
                          height: handleSize,
                          top: corner.includes('n') ? -handleSize / 2 : undefined,
                          bottom: corner.includes('s') ? -handleSize / 2 : undefined,
                          left: corner.includes('w') ? -handleSize / 2 : undefined,
                          right: corner.includes('e') ? -handleSize / 2 : undefined,
                        }}
                        className={`absolute rounded-full bg-white dark:bg-[#22252B] border-2 border-[#2563EB] dark:border-[#3B82F6] shadow-md touch-none ${
                          corner === 'nw' || corner === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Freeform Image Crop Overlay */}
            {cropRect && (() => {
              const handleScale = Math.min(2.8, Math.max(0.75, 1 / Math.max(0.25, zoom)));
              const cornerSz = Math.round(18 * handleScale);
              const edgeThick = Math.round(7 * handleScale);
              const edgeLen = Math.round(34 * handleScale);
              return (
                <div
                  data-drawing-crop-overlay="true"
                  className="absolute inset-0 z-30 select-none touch-none"
                >
                  {/* Outside scrim strips */}
                  <div
                    className="absolute bg-black/55 pointer-events-none"
                    style={{ left: 0, top: 0, right: 0, height: cropRect.y }}
                  />
                  <div
                    className="absolute bg-black/55 pointer-events-none"
                    style={{
                      left: 0,
                      top: cropRect.y + cropRect.height,
                      right: 0,
                      bottom: 0,
                    }}
                  />
                  <div
                    className="absolute bg-black/55 pointer-events-none"
                    style={{ left: 0, top: cropRect.y, width: cropRect.x, height: cropRect.height }}
                  />
                  <div
                    className="absolute bg-black/55 pointer-events-none"
                    style={{
                      left: cropRect.x + cropRect.width,
                      top: cropRect.y,
                      right: 0,
                      height: cropRect.height,
                    }}
                  />

                  {/* Active crop rectangle */}
                  <div
                    onPointerDown={(e) => handleCropDragStart(e, 'move')}
                    onPointerMove={handleCropDragMove}
                    onPointerUp={handleCropDragEnd}
                    onPointerCancel={handleCropDragEnd}
                    style={{
                      left: cropRect.x,
                      top: cropRect.y,
                      width: cropRect.width,
                      height: cropRect.height,
                    }}
                    className="absolute border-2 border-dashed border-white shadow-[0_0_0_1px_rgba(37,99,235,0.9)] cursor-move touch-none"
                  >
                    {/* Live tabular dimensions readout */}
                    <div
                      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-black/65 text-white font-medium tabular-nums whitespace-nowrap"
                      style={{ fontSize: Math.max(11, Math.round(13 * handleScale)) }}
                    >
                      {Math.round(cropRect.width)} × {Math.round(cropRect.height)}
                    </div>

                    {/* 4 corner handles */}
                    {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                      <button
                        key={`crop-${corner}`}
                        type="button"
                        aria-label={`Crop corner ${corner}`}
                        onPointerDown={(e) => handleCropDragStart(e, corner)}
                        onPointerMove={handleCropDragMove}
                        onPointerUp={handleCropDragEnd}
                        onPointerCancel={handleCropDragEnd}
                        style={{
                          width: cornerSz,
                          height: cornerSz,
                          top: corner.includes('n') ? -cornerSz / 2 : undefined,
                          bottom: corner.includes('s') ? -cornerSz / 2 : undefined,
                          left: corner.includes('w') ? -cornerSz / 2 : undefined,
                          right: corner.includes('e') ? -cornerSz / 2 : undefined,
                        }}
                        className={`absolute rounded-sm bg-white border-2 border-[#2563EB] shadow-md touch-none ${
                          corner === 'nw' || corner === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'
                        }`}
                      />
                    ))}

                    {/* 4 edge handles */}
                    {(['n', 's', 'w', 'e'] as const).map((edge) => {
                      const isHoriz = edge === 'n' || edge === 's';
                      return (
                        <button
                          key={`crop-${edge}`}
                          type="button"
                          aria-label={`Crop edge ${edge}`}
                          onPointerDown={(e) => handleCropDragStart(e, edge)}
                          onPointerMove={handleCropDragMove}
                          onPointerUp={handleCropDragEnd}
                          onPointerCancel={handleCropDragEnd}
                          style={{
                            width: isHoriz ? edgeLen : edgeThick,
                            height: isHoriz ? edgeThick : edgeLen,
                            left: isHoriz ? '50%' : edge === 'w' ? -edgeThick / 2 : undefined,
                            right: edge === 'e' ? -edgeThick / 2 : undefined,
                            top: !isHoriz ? '50%' : edge === 'n' ? -edgeThick / 2 : undefined,
                            bottom: edge === 's' ? -edgeThick / 2 : undefined,
                            transform: isHoriz ? 'translateX(-50%)' : 'translateY(-50%)',
                          }}
                          className={`absolute rounded-full bg-white border border-[#2563EB] shadow-md touch-none ${
                            isHoriz ? 'cursor-ns-resize' : 'cursor-ew-resize'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Pending Imported/Pasted Image Move & Resize Overlay */}
            {pendingImage && (
              <div
                data-drawing-image-overlay="true"
                onPointerDown={(e) => handleImageDragStart(e, 'move')}
                onPointerMove={handleImageDragMove}
                onPointerUp={handleImageDragEnd}
                onPointerCancel={handleImageDragEnd}
                className="absolute z-30 cursor-move border-2 border-dashed border-[#2563EB] dark:border-[#3B82F6] touch-none"
                style={{
                  left: pendingImage.x,
                  top: pendingImage.y,
                  width: pendingImage.width,
                  height: pendingImage.height,
                }}
              >
                <img
                  src={pendingImage.previewUrl}
                  alt="Pending image placement"
                  draggable={false}
                  className="w-full h-full object-fill pointer-events-none select-none opacity-95"
                />
                {(
                  [
                    { corner: 'nw' as ResizeCorner, pos: '-top-5 -left-5 cursor-nwse-resize' },
                    { corner: 'ne' as ResizeCorner, pos: '-top-5 -right-5 cursor-nesw-resize' },
                    { corner: 'sw' as ResizeCorner, pos: '-bottom-5 -left-5 cursor-nesw-resize' },
                    { corner: 'se' as ResizeCorner, pos: '-bottom-5 -right-5 cursor-nwse-resize' },
                  ] as const
                ).map(({ corner, pos }) => (
                  <div
                    key={corner}
                    onPointerDown={(e) => handleImageDragStart(e, corner)}
                    onPointerMove={handleImageDragMove}
                    onPointerUp={handleImageDragEnd}
                    onPointerCancel={handleImageDragEnd}
                    style={{ transform: `scale(${1 / Math.max(0.35, zoom)})` }}
                    className={`absolute ${pos} w-10 h-10 flex items-center justify-center touch-none`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white dark:bg-[#1E2025] border-2 border-[#2563EB] dark:border-[#3B82F6] shadow" />
                  </div>
                ))}
              </div>
            )}

            {/* Marquee Highlight Area Overlay & Member Item Outlines */}
            {memberHighlightIndices.map((idx) => {
              const op = opsRef.current[idx];
              if (!op) return null;
              const rot = getOpRotation(op);
              const b = Math.abs(rot) > 1e-6 ? getOpLocalBox(op, measureCtx) : getOpBounds(op, measureCtx);
              if (!b) return null;
              return (
                <div
                  key={`sel-member-${idx}`}
                  className="absolute z-20 pointer-events-none border border-dashed border-[#2563EB]/60 dark:border-[#3B82F6]/70 bg-[#2563EB]/5 dark:bg-[#3B82F6]/8"
                  style={{
                    left: b.x,
                    top: b.y,
                    width: b.width,
                    height: b.height,
                    ...(Math.abs(rot) > 1e-6
                      ? { transform: `rotate(${rot}rad)`, transformOrigin: 'center center' }
                      : {}),
                  }}
                />
              );
            })}
            {marqueeRect && (
              <div
                className="absolute z-30 pointer-events-none border-2 border-dashed border-[#2563EB] dark:border-[#3B82F6] bg-[#2563EB]/12 dark:bg-[#3B82F6]/15"
                style={{
                  left: marqueeRect.x,
                  top: marqueeRect.y,
                  width: marqueeRect.width,
                  height: marqueeRect.height,
                }}
              />
            )}

            {/* Selected Placed Item(s) Move, Resize & Rotate Handles Overlay */}
            {validSelectedIndices.length > 0 && selectedBounds && activeOverlayBox && !textDraft && !dimensionDraft && !shapeLabelDraft && !marqueeBox && (
              validSelectedIndices.length === 1 &&
              selectedBounds.kind === 'endpoints' &&
              selectedBounds.x1 !== undefined &&
              selectedBounds.y1 !== undefined &&
              selectedBounds.x2 !== undefined &&
              selectedBounds.y2 !== undefined ? (
                <div data-drawing-selection-overlay="true" className="contents">
                  <div
                    onPointerDown={(e) => startSelectionDrag(e, validSelectedIndices, 'move')}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishPointer}
                    onPointerCancel={finishPointer}
                    style={{
                      left: selectedBounds.x - 10,
                      top: selectedBounds.y - 10,
                      width: selectedBounds.width + 20,
                      height: selectedBounds.height + 20,
                    }}
                    className="absolute z-30 cursor-move border border-dashed border-[#2563EB]/65 dark:border-[#3B82F6]/75 touch-none"
                  />
                  {(
                    [
                      { handle: 'p1' as SelectionHandle, x: selectedBounds.x1, y: selectedBounds.y1 },
                      { handle: 'p2' as SelectionHandle, x: selectedBounds.x2, y: selectedBounds.y2 },
                    ] as const
                  ).map(({ handle, x, y }) => (
                    <div
                      key={handle}
                      onPointerDown={(e) => startSelectionDrag(e, validSelectedIndices, handle)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={finishPointer}
                      onPointerCancel={finishPointer}
                      style={{
                        left: x - 20,
                        top: y - 20,
                        transform: `scale(${1 / Math.max(0.35, zoom)})`,
                      }}
                      className="absolute z-30 w-10 h-10 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
                    >
                      <span className="w-4 h-4 rounded-full bg-white dark:bg-[#1E2025] border-2 border-[#2563EB] dark:border-[#3B82F6] shadow" />
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  data-drawing-selection-overlay="true"
                  onPointerDown={(e) => startSelectionDrag(e, validSelectedIndices, 'move')}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishPointer}
                  onPointerCancel={finishPointer}
                  className="absolute z-30 cursor-move border-2 border-dashed border-[#2563EB] dark:border-[#3B82F6] touch-none"
                  style={{
                    left: activeOverlayBox.x,
                    top: activeOverlayBox.y,
                    width: activeOverlayBox.width,
                    height: activeOverlayBox.height,
                    ...(Math.abs(singleRotation) > 1e-6
                      ? {
                          transform: `rotate(${singleRotation}rad)`,
                          transformOrigin: 'center center',
                        }
                      : {}),
                  }}
                >
                  {/* Center-pivot Rotate Handle */}
                  <div
                    onPointerDown={(e) => startSelectionDrag(e, validSelectedIndices, 'rotate')}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishPointer}
                    onPointerCancel={finishPointer}
                    style={{
                      transform: `translateX(-50%) scale(${1 / Math.max(0.35, zoom)})`,
                      transformOrigin: 'center bottom',
                    }}
                    title="Drag to rotate (Shift or Angle Snap for 15° steps)"
                    aria-label="Rotate selection"
                    className="absolute -top-11 left-1/2 w-10 h-11 flex flex-col items-center justify-end cursor-grab active:cursor-grabbing touch-none"
                  >
                    {rotateAngleBadge !== null && (
                      <span className="mb-1 px-1.5 py-0.5 rounded bg-[#2563EB] dark:bg-[#3B82F6] text-white text-[10px] font-bold tabular-nums shadow whitespace-nowrap">
                        {rotateAngleBadge}°
                      </span>
                    )}
                    <span className="w-6 h-6 rounded-full bg-white dark:bg-[#1E2025] border-2 border-[#2563EB] dark:border-[#3B82F6] text-[#2563EB] dark:text-[#60A5FA] shadow flex items-center justify-center">
                      <RotateCw className="w-3 h-3" />
                    </span>
                    <span className="w-0.5 h-3 bg-[#2563EB] dark:bg-[#3B82F6]" />
                  </div>
                  {(
                    [
                      { corner: 'nw' as ResizeCorner, pos: '-top-5 -left-5 cursor-nwse-resize' },
                      { corner: 'ne' as ResizeCorner, pos: '-top-5 -right-5 cursor-nesw-resize' },
                      { corner: 'sw' as ResizeCorner, pos: '-bottom-5 -left-5 cursor-nesw-resize' },
                      { corner: 'se' as ResizeCorner, pos: '-bottom-5 -right-5 cursor-nwse-resize' },
                    ] as const
                  ).map(({ corner, pos }) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => startSelectionDrag(e, validSelectedIndices, corner)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={finishPointer}
                      onPointerCancel={finishPointer}
                      style={{ transform: `scale(${1 / Math.max(0.35, zoom)})` }}
                      className={`absolute ${pos} w-10 h-10 flex items-center justify-center touch-none`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white dark:bg-[#1E2025] border-2 border-[#2563EB] dark:border-[#3B82F6] shadow" />
                    </div>
                  ))}
                  {(!singleSelectedOp || singleSelectedOp.kind !== 'dimension') && (
                    <div
                      data-drawing-size-arrow="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        transform: `translateX(-50%) scale(${1 / Math.max(0.35, zoom)})${
                          Math.abs(singleRotation) > 1e-6 ? ` rotate(${-singleRotation}rad)` : ''
                        }`,
                        transformOrigin: 'center top',
                      }}
                      className="absolute -bottom-11 left-1/2 flex flex-col items-center z-40 touch-none"
                    >
                      <span className="w-0.5 h-2.5 bg-[#2563EB] dark:bg-[#3B82F6]" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSizeArrowPickerOpen((prev) => !prev);
                        }}
                        aria-expanded={sizeArrowPickerOpen}
                        aria-label="Add sizing arrow"
                        title="Add sizing arrow (Top, Bottom, Left, or Right)"
                        className={`w-8 h-8 rounded-full border-2 shadow flex items-center justify-center transition-colors ${
                          sizeArrowPickerOpen
                            ? 'bg-[#2563EB] dark:bg-[#3B82F6] border-[#2563EB] dark:border-[#3B82F6] text-white'
                            : 'bg-white dark:bg-[#1E2025] border-[#2563EB] dark:border-[#3B82F6] text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB] hover:text-white dark:hover:bg-[#3B82F6] dark:hover:text-white'
                        }`}
                      >
                        <Ruler className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                      {sizeArrowPickerOpen && (
                        <div className="mt-1.5 flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl animate-fade-in">
                          {(
                            [
                              { id: 'top' as const, label: 'Top', Icon: ArrowUp },
                              { id: 'bottom' as const, label: 'Bottom', Icon: ArrowDown },
                              { id: 'left' as const, label: 'Left', Icon: ArrowLeft },
                              { id: 'right' as const, label: 'Right', Icon: ArrowRight },
                            ] as const
                          ).map(({ id, label, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openQuickDimensionSide(id);
                              }}
                              className="min-h-[36px] px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-800 dark:text-[#ECEEF2] hover:bg-[#2563EB] hover:text-white dark:hover:bg-[#3B82F6] transition-colors"
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Compact Floating Selection Bar — FULL-SCREEN MODE ONLY */}
          {isFullScreen && validSelectedIndices.length > 0 && selectedBounds && !pendingImage && !textDraft && !dimensionDraft && !shapeLabelDraft && !marqueeBox && (
            <div
              data-drawing-selection-overlay="true"
              className="fixed left-2 right-2 mx-auto w-fit max-w-[calc(100vw-16px)] bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] z-40 flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-white/95 dark:bg-[#22252B]/95 backdrop-blur-md border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl"
            >
              {activePopover === 'style' && (
                <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-2 right-2 mx-auto max-w-[340px] max-h-[60vh] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-3 z-50">
                  {unifiedStylePopoverContent}
                </div>
              )}
              {activePopover === 'actions' && (
                <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-2 right-2 mx-auto max-w-[340px] max-h-[60vh] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-2.5 z-50">
                  {selectionActionsPopoverContent}
                </div>
              )}
              {(!singleSelectedOp || singleSelectedOp.kind !== 'dimension') && (
                <button
                  type="button"
                  onClick={() => setLockAspectRatio((prev) => !prev)}
                  aria-label={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                  title={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                  className={`min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center shrink-0 ${
                    lockAspectRatio
                      ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#3B82F6]/22 dark:text-[#60A5FA]'
                      : 'bg-[#ECEEF2] dark:bg-[#1A1C20]'
                  }`}
                >
                  {lockAspectRatio ? (
                    <Lock className="w-[17px] h-[17px]" strokeWidth={1.75} />
                  ) : (
                    <Unlock className="w-[17px] h-[17px]" strokeWidth={1.75} />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePopover((p) => (p === 'style' ? 'none' : 'style'))}
                aria-label="Style"
                title="Style"
                className={`min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center shrink-0 relative ${
                  activePopover === 'style'
                    ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                    : 'bg-[#ECEEF2] dark:bg-[#1A1C20]'
                }`}
              >
                <SlidersHorizontal className="w-[17px] h-[17px]" strokeWidth={1.75} />
                <span
                  className="absolute bottom-1 right-1 w-2 h-2 rounded-full border border-white dark:border-[#1A1C20]"
                  style={{ backgroundColor: activeDisplayColor }}
                />
              </button>
              {canEditSelectedOp && (
                <button
                  type="button"
                  onClick={handleEditSelectedOp}
                  aria-label={singleSelectedOp?.kind === 'text' ? 'Edit text' : 'Edit label'}
                  title={singleSelectedOp?.kind === 'text' ? 'Edit text' : 'Edit label'}
                  className="min-w-[38px] min-h-[38px] rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] flex items-center justify-center shrink-0"
                >
                  <PencilLine className="w-[17px] h-[17px]" strokeWidth={1.75} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePopover((p) => (p === 'actions' ? 'none' : 'actions'))}
                aria-label="Actions"
                title="Actions"
                className={`min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center shrink-0 ${
                  activePopover === 'actions'
                    ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                    : 'bg-[#ECEEF2] dark:bg-[#1A1C20]'
                }`}
              >
                <MoreHorizontal className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelectedOps}
                aria-label="Delete selected"
                title="Delete"
                className="min-w-[38px] min-h-[38px] rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={clearSelection}
                aria-label="Done"
                title="Done"
                className="min-w-[38px] min-h-[38px] rounded-lg bg-[#2563EB] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0"
              >
                <Check className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            </div>
          )}

          {/* Long-Press Paste Popover */}
          {pasteMenu && (
            <div
              data-drawing-paste-menu="true"
              className="absolute z-40 rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl p-1 animate-fade-in"
              style={{
                left: pasteMenu.screenX,
                top: pasteMenu.screenY,
              }}
            >
              <button
                type="button"
                onClick={() => void handleClipboardPasteFromMenu(pasteMenu.canvasX, pasteMenu.canvasY)}
                className="min-h-[38px] px-3 rounded-lg flex items-center gap-2 text-xs font-medium hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] whitespace-nowrap"
              >
                <ClipboardPaste className="w-4 h-4 shrink-0" />
                <span>Paste</span>
              </button>
            </div>
          )}

          {/* Floating Image Placement Controls (confirm/cancel via second top bar X and ✓) */}
          {pendingImage && (
            <div
              data-drawing-image-overlay="true"
              className={`absolute left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl max-w-[calc(100%-16px)] ${
                isFullScreen
                  ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))]'
                  : 'bottom-3'
              }`}
            >
              <span className="text-xs text-slate-500 dark:text-[#9AA1AE] whitespace-nowrap">
                Drag to move · Corner to resize
              </span>
              <button
                type="button"
                onClick={() => setLockAspectRatio((prev) => !prev)}
                aria-pressed={lockAspectRatio}
                aria-label={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                className={`min-w-[36px] min-h-[36px] px-2 rounded-lg inline-flex items-center justify-center shrink-0 transition-colors ${
                  lockAspectRatio
                    ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#3B82F6]/22 dark:text-[#60A5FA]'
                    : 'bg-[#ECEEF2] dark:bg-[#1A1C20]'
                }`}
              >
                {lockAspectRatio ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              </button>
            </div>
          )}

          {/* Floating Dimension Label Controls */}
          {dimensionDraft && (
            <div
              data-drawing-dimension-editor="true"
              className={`absolute left-1/2 -translate-x-1/2 z-40 flex flex-col gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl max-w-[calc(100%-16px)] ${
                isFullScreen
                  ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))]'
                  : 'bottom-3'
              }`}
            >
              {editingGroupDimensionIndices.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
                  {editingGroupDimensionIndices.map((idx, i) => {
                    const dim = opsRef.current[idx];
                    if (!dim || dim.kind !== 'dimension') return null;
                    const active = idx === editingPlacedIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => switchEditingDimension(idx)}
                        className={`min-h-[26px] px-2 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                            : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-200 dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        {dim.label.trim() || `Size ${i + 1}`}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <input
                  ref={dimensionInputRef}
                  type="text"
                  maxLength={40}
                  value={dimensionDraft.label}
                  onChange={(e) =>
                    setDimensionDraft((prev) => (prev ? { ...prev, label: e.target.value } : null))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitDimensionDraft();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      editingPlacedIndexRef.current = null;
                      setEditingPlacedIndex(null);
                      setDimensionDraft(null);
                    }
                  }}
                  placeholder={
                    dimensionDraft.groupWithIndices
                      ? `Sizing label (default ${Math.round(
                          Math.hypot(
                            dimensionDraft.x2 - dimensionDraft.x1,
                            dimensionDraft.y2 - dimensionDraft.y1
                          )
                        )}px)`
                      : 'e.g. 2400 mm · Studs 400 OC'
                  }
                  className="w-52 sm:w-64 min-h-[34px] px-2.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] text-xs font-medium focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
                />
              </div>
            </div>
          )}

          {/* Floating Inline Shape Label Editor */}
          {shapeLabelDraft && (
            <div
              data-drawing-shape-label-editor="true"
              className={`absolute left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl max-w-[calc(100%-16px)] ${
                isFullScreen
                  ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))]'
                  : 'bottom-3'
              }`}
            >
              <input
                ref={shapeLabelInputRef}
                type="text"
                maxLength={48}
                value={shapeLabelDraft.label}
                onChange={(e) =>
                  setShapeLabelDraft((prev) => (prev ? { ...prev, label: e.target.value } : null))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitShapeLabelDraft();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setShapeLabelDraft(null);
                  }
                }}
                placeholder={getShapeLabelPlaceholder(shapeLabelDraft.tool)}
                className="w-52 sm:w-64 min-h-[34px] px-2.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08] text-xs font-medium focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
              />
            </div>
          )}

          {/* Floating Text Controls while typing/editing text (reuses top-bar X and ✓) */}
          {textDraft && (
            <div
              data-drawing-text-editor="true"
              className={`absolute left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-1.5 max-w-[calc(100%-16px)] ${
                isFullScreen
                  ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))]'
                  : 'bottom-3'
              }`}
            >
              {textColorOpen && (
                <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl">
                  {SWATCH_COLORS.map((swatch) => (
                    <button
                      key={`txt-swatch-${swatch}`}
                      type="button"
                      aria-label={`Set text color ${swatch}`}
                      onClick={() => {
                        setColor(swatch);
                        setTextColorOpen(false);
                      }}
                      className={`w-6 h-6 rounded-full border transition-transform ${
                        color.toLowerCase() === swatch.toLowerCase()
                          ? 'border-[#2563EB] scale-110 ring-2 ring-[#2563EB]/30'
                          : 'border-slate-900/20 dark:border-white/25'
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </div>
              )}

              {textSizeOpen && (
                <div className="w-[232px] p-2.5 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-[#9AA1AE]">
                      Text size
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-[#ECEEF2]">
                      {textSize}px
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {FONT_SIZE_PRESETS.map((preset) => (
                      <button
                        key={`flt-txt-${preset.label}`}
                        type="button"
                        onClick={() => setTextSize(preset.size)}
                        className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                          textSize === preset.size
                            ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                            : 'bg-[#ECEEF2] dark:bg-[#1A1C20] hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.1]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={140}
                    step={1}
                    value={textSize}
                    onChange={(e) => setTextSize(Number(e.target.value))}
                    aria-label="Custom text size"
                    className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
                  />
                </div>
              )}

              <div className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white dark:bg-[#22252B] border border-slate-900/[0.12] dark:border-white/[0.12] shadow-2xl overflow-x-auto max-w-full">
                {/* Text size popover trigger, Bold, Underline */}
                <button
                  type="button"
                  onClick={() => {
                    setTextColorOpen(false);
                    setTextSizeOpen((v) => !v);
                  }}
                  aria-expanded={textSizeOpen}
                  aria-label="Text size"
                  title="Text size"
                  className={`h-[34px] px-2 rounded-md inline-flex items-center gap-0.5 border text-xs font-semibold tabular-nums shrink-0 transition-colors ${
                    textSizeOpen
                      ? 'bg-[#2563EB]/12 border-[#2563EB]/40 text-[#2563EB] dark:bg-[#3B82F6]/20 dark:border-[#3B82F6]/50 dark:text-[#60A5FA]'
                      : 'bg-[#ECEEF2] dark:bg-[#1A1C20] border-slate-900/[0.08] dark:border-white/[0.1] hover:border-slate-900/20 dark:hover:border-white/20'
                  }`}
                >
                  <span>{textSize}px</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
                <button
                  type="button"
                  onClick={() => setTextBold((v) => !v)}
                  aria-pressed={textBold}
                  className={`min-w-[32px] min-h-[34px] rounded-md text-xs font-bold shrink-0 ${
                    textBold
                      ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                      : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                  aria-label="Toggle bold text"
                  title="Bold"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => setTextUnderline((v) => !v)}
                  aria-pressed={textUnderline}
                  className={`min-w-[32px] min-h-[34px] rounded-md inline-flex items-center justify-center shrink-0 ${
                    textUnderline
                      ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                      : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                  aria-label="Toggle underline text"
                  title="Underline"
                >
                  <Underline className="w-4 h-4" strokeWidth={2.25} />
                </button>

                <div className="w-px h-5 bg-slate-900/[0.1] dark:bg-white/[0.1] mx-0.5 shrink-0" />

                {/* Text colour swatch dot */}
                <button
                  type="button"
                  onClick={() => {
                    setTextSizeOpen(false);
                    setTextColorOpen((v) => !v);
                  }}
                  aria-label="Text color"
                  title="Text color"
                  className={`min-w-[34px] min-h-[34px] rounded-md flex items-center justify-center shrink-0 ${
                    textColorOpen
                      ? 'bg-[#2563EB]/12 dark:bg-[#3B82F6]/20'
                      : 'hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-full border border-slate-900/25 dark:border-white/35"
                    style={{ backgroundColor: color }}
                  />
                </button>

                {/* Alignment toggle (Left / Center / Right) */}
                <button
                  type="button"
                  onClick={() =>
                    setTextAlign((prev) =>
                      prev === 'left' ? 'center' : prev === 'center' ? 'right' : 'left'
                    )
                  }
                  aria-label={`Text alignment: ${textAlign}`}
                  title={`Align: ${textAlign} (tap to cycle)`}
                  className="min-w-[34px] min-h-[34px] rounded-md flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  {textAlign === 'center' ? (
                    <AlignCenter className="w-4 h-4" />
                  ) : textAlign === 'right' ? (
                    <AlignRight className="w-4 h-4" />
                  ) : (
                    <AlignLeft className="w-4 h-4" />
                  )}
                </button>

                {/* Background / highlight style toggle (A: plain / solid pill / translucent pill) */}
                <button
                  type="button"
                  onClick={() =>
                    setTextBgStyle((prev) =>
                      prev === 'none' ? 'solid' : prev === 'solid' ? 'translucent' : 'none'
                    )
                  }
                  aria-label={`Text background style: ${textBgStyle}`}
                  title={`Background style: ${textBgStyle === 'none' ? 'Plain' : textBgStyle === 'solid' ? 'Solid pill' : 'Translucent pill'}`}
                  className="min-w-[34px] min-h-[34px] px-1.5 rounded-md flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  <span
                    className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center ${
                      textBgStyle === 'none'
                        ? 'border border-slate-900/20 dark:border-white/25'
                        : ''
                    }`}
                    style={{
                      backgroundColor:
                        textBgStyle === 'solid'
                          ? color
                          : textBgStyle === 'translucent'
                            ? `${color}55`
                            : 'transparent',
                      color:
                        textBgStyle === 'solid'
                          ? getContrastingTextColor(color)
                          : textBgStyle === 'translucent'
                            ? '#FFFFFF'
                            : 'inherit',
                    }}
                  >
                    A
                  </span>
                </button>

                {/* Font selector dropdown (safe bundled/system fonts only) */}
                <select
                  aria-label="Text font"
                  value={textFont}
                  onChange={(e) => setTextFont(e.target.value as TextFontKey)}
                  className="h-[34px] px-2 rounded-md bg-[#ECEEF2] dark:bg-[#1A1C20] text-xs font-medium border border-slate-900/[0.08] dark:border-white/[0.1] focus:outline-none shrink-0"
                >
                  {TEXT_FONT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {/* 15° rotation / snap control */}
                <button
                  type="button"
                  onClick={() => {
                    const step = (15 * Math.PI) / 180;
                    setTextDraft((prev) => {
                      if (!prev) return null;
                      const current = prev.rotation || 0;
                      const snapped = Math.round(current / step) * step;
                      const next = snapped + step >= Math.PI * 2 ? 0 : snapped + step;
                      return { ...prev, rotation: next };
                    });
                  }}
                  aria-label="Rotate text by 15 degrees"
                  title="Rotate 15° step"
                  className="min-h-[34px] px-2 rounded-md flex items-center gap-1 text-[11px] font-medium tabular-nums hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>
                    {Math.round((((textDraft.rotation || 0) * 180) / Math.PI + 360) % 360)}°
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Clickable backdrop when the right sidebar overlays narrower landscape screens */}
          {isOverlaySidebar && !isFullScreen && sidebarOpen && (
            <button
              type="button"
              data-drawing-sidebar-backdrop="true"
              aria-label="Close Style and Layers panel"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setSidebarOpen(false)}
              className="absolute inset-0 z-20 bg-black/20 dark:bg-black/45 cursor-default animate-fade-in"
            />
          )}
        </div>

        {/* Collapsible Studio Right Inspector Panel (Docked >=1024px, Drawer <1024px including Portrait) */}
        {!isFullScreen && sidebarOpen && (
          <aside
            key="right-sidebar"
            data-drawing-right-sidebar="true"
            aria-label="Style and Layers inspector"
            className={`flex flex-col bg-[#F8F9FB] dark:bg-[#22252B] border-l border-slate-900/[0.08] dark:border-white/[0.08] pr-safe pb-safe min-h-0 overflow-hidden ${
              isWideStudio
                ? 'relative w-[256px] shrink-0 z-20'
                : 'absolute inset-y-0 right-0 w-[min(264px,calc(100vw-58px))] shadow-2xl z-30 animate-fade-in'
            }`}
          >
            <div className="shrink-0 p-2 border-b border-slate-900/[0.08] dark:border-white/[0.08] flex items-center gap-1.5">
              <div className="flex-1 grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20]">
                <button
                  type="button"
                  onClick={() => setSidebarTab('style')}
                  className={`min-h-[28px] rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    sidebarTab === 'style'
                      ? 'bg-white dark:bg-[#2E323B] text-[#2563EB] dark:text-[#60A5FA] shadow-sm'
                      : 'text-slate-600 dark:text-[#9AA1AE] hover:text-slate-900 dark:hover:text-[#ECEEF2]'
                  }`}
                >
                  Style
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('layers')}
                  className={`min-h-[28px] rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    sidebarTab === 'layers'
                      ? 'bg-white dark:bg-[#2E323B] text-[#2563EB] dark:text-[#60A5FA] shadow-sm'
                      : 'text-slate-600 dark:text-[#9AA1AE] hover:text-slate-900 dark:hover:text-[#ECEEF2]'
                  }`}
                >
                  Layers · {layers.length}
                </button>
              </div>
              {isOverlaySidebar && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close panel"
                  className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
              {sidebarTab === 'style' ? (
                <div className="divide-y divide-slate-900/[0.08] dark:divide-white/[0.08]">
                  {/* Collapsible Color Section */}
                  <section>
                    <button
                      type="button"
                      onClick={() => setOpenStyleSections((s) => ({ ...s, color: !s.color }))}
                      aria-expanded={openStyleSections.color}
                      className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]"
                    >
                      <span className="flex items-center gap-1.5">
                        {openStyleSections.color ? (
                          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        )}
                        <span>Color</span>
                      </span>
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-900/20 dark:border-white/25"
                        style={{ backgroundColor: activeDisplayColor }}
                      />
                    </button>
                    {openStyleSections.color && (
                      <div className="px-3 pb-3 pt-1">
                        {colorControlsContent(false)}
                      </div>
                    )}
                  </section>

                  {/* Collapsible Stroke & Fill Section */}
                  <section>
                    <button
                      type="button"
                      onClick={() => setOpenStyleSections((s) => ({ ...s, stroke: !s.stroke }))}
                      aria-expanded={openStyleSections.stroke}
                      className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]"
                    >
                      <span className="flex items-center gap-1.5">
                        {openStyleSections.stroke ? (
                          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        )}
                        <span>Stroke &amp; Fill</span>
                      </span>
                      <span className="text-[10px] font-normal tabular-nums text-slate-500 dark:text-[#9AA1AE]">
                        {tool === 'eraser' ? `${activeSize}px` : `${activeLineWeight}px`}
                      </span>
                    </button>
                    {openStyleSections.stroke && (
                      <div className="px-3 pb-3 pt-1 space-y-3">
                        {sizeControlsContent}
                        {(isShapeTool(tool) || selectedFillableShapeIndices.length > 0) && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-[#9AA1AE]">Shape fill</p>
                            {renderFillModeRow(false)}
                          </div>
                        )}
                        {(isArrowShapeTool(lastShape) || selectedArrowShapeIndices.length > 0) && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-[#9AA1AE]">Arrowheads</p>
                            {renderArrowHeadRow(false)}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Contextual Text Format Section */}
                  {(tool === 'text' || textDraft !== null) && (
                    <section className="px-3 py-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-[#D5DAE2]">
                          Text format
                        </p>
                        <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-[#9AA1AE]">
                          {textSize}px
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {FONT_SIZE_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setTextSize(preset.size)}
                            className={`flex-1 min-h-[30px] rounded-md text-[11px] font-semibold transition-colors ${
                              textSize === preset.size
                                ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                                : 'bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setTextBold((v) => !v)}
                          aria-pressed={textBold}
                          aria-label="Toggle bold text"
                          title="Bold"
                          className={`min-w-[30px] min-h-[30px] rounded-md text-[11px] font-bold transition-colors ${
                            textBold
                              ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                              : 'bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => setTextUnderline((v) => !v)}
                          aria-pressed={textUnderline}
                          aria-label="Toggle underline text"
                          title="Underline"
                          className={`min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center transition-colors ${
                            textUnderline
                              ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white'
                              : 'bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90'
                          }`}
                        >
                          <Underline className="w-3.5 h-3.5" strokeWidth={2.25} />
                        </button>
                      </div>
                      <input
                        type="range"
                        min={14}
                        max={140}
                        step={1}
                        value={textSize}
                        onChange={(e) => setTextSize(Number(e.target.value))}
                        aria-label="Custom text size"
                        className="w-full accent-[#2563EB] dark:accent-[#3B82F6]"
                      />
                    </section>
                  )}

                  {/* Collapsible Paper & Grid Section */}
                  <section>
                    <button
                      type="button"
                      onClick={() => setOpenStyleSections((s) => ({ ...s, paper: !s.paper }))}
                      aria-expanded={openStyleSections.paper}
                      className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DAE2] hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]"
                    >
                      <span className="flex items-center gap-1.5">
                        {openStyleSections.paper ? (
                          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        )}
                        <span>Paper &amp; Grid</span>
                      </span>
                      <span className="text-[10px] font-normal capitalize text-slate-500 dark:text-[#9AA1AE]">
                        {background} · {paperTone}
                      </span>
                    </button>
                    {openStyleSections.paper && (
                      <div className="px-3 pb-3 pt-1">
                        {paperControlsContent}
                      </div>
                    )}
                  </section>
                </div>
              ) : (
                <div className="p-2.5 flex flex-col flex-1 min-h-0">
                  {renderLayersContent('max-h-none')}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Overlapping Floating Sub-Popover Card (floats above/beside parent popover without resizing it) */}
      {subPopover !== 'none' && subPopoverAnchor && (
        <>
          <div
            className="fixed inset-0 z-[60]"
            onPointerDown={(e) => {
              e.stopPropagation();
              setSubPopover('none');
            }}
          />
          <div
            role="dialog"
            aria-label={
              subPopover === 'line'
                ? 'Line style'
                : subPopover === 'weight'
                  ? 'Line weight'
                  : subPopover === 'fill'
                    ? 'Shape fill'
                    : subPopover === 'arrow'
                      ? 'Arrowheads'
                      : subPopover === 'color'
                        ? 'Color'
                        : subPopover === 'text'
                          ? 'Text format'
                          : 'Grid, paper and snap settings'
            }
            style={{
              left: subPopoverAnchor.left,
              width: subPopoverAnchor.width,
              ...(subPopoverAnchor.bottom !== undefined
                ? { bottom: subPopoverAnchor.bottom }
                : { top: subPopoverAnchor.top }),
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-[65] max-h-[65vh] overflow-y-auto rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.14] dark:border-white/[0.14] shadow-2xl p-2.5 space-y-2 animate-fade-in"
          >
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-[#ECEEF2]">
                {subPopover === 'line'
                  ? 'Line style'
                  : subPopover === 'weight'
                    ? 'Line weight'
                    : subPopover === 'fill'
                      ? 'Shape fill'
                      : subPopover === 'arrow'
                        ? 'Arrowheads'
                        : subPopover === 'color'
                          ? 'Color'
                          : subPopover === 'text'
                            ? 'Text format'
                            : 'Paper & Snap'}
              </span>
              <button
                type="button"
                onClick={() => setSubPopover('none')}
                aria-label="Close options"
                className="w-5 h-5 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3 h-3" strokeWidth={1.75} />
              </button>
            </div>
            {subPopover === 'line' && renderLineStyleRow(false)}
            {subPopover === 'weight' && renderLineWeightControl(false)}
            {subPopover === 'fill' && renderFillModeRow(false)}
            {subPopover === 'arrow' && renderArrowHeadRow(false)}
            {subPopover === 'color' && colorControlsContent(false, true)}
            {subPopover === 'text' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1">
                  {FONT_SIZE_PRESETS.map((preset) => (
                    <button
                      key={`sub-txt-${preset.label}`}
                      type="button"
                      onClick={() => setTextSize(preset.size)}
                      className={`flex-1 min-h-[30px] rounded-md text-xs font-semibold transition-colors ${
                        textSize === preset.size
                          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                          : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTextBold((v) => !v)}
                    aria-pressed={textBold}
                    aria-label="Toggle bold text"
                    title="Bold"
                    className={`min-w-[30px] min-h-[30px] rounded-md text-xs font-bold transition-colors ${
                      textBold
                        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                        : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextUnderline((v) => !v)}
                    aria-pressed={textUnderline}
                    aria-label="Toggle underline text"
                    title="Underline"
                    className={`min-w-[30px] min-h-[30px] rounded-md inline-flex items-center justify-center transition-colors ${
                      textUnderline
                        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white'
                        : 'bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-700 dark:text-[#D5DAE2]'
                    }`}
                  >
                    <Underline className="w-3.5 h-3.5" strokeWidth={2.25} />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={14}
                    max={140}
                    step={1}
                    value={textSize}
                    onChange={(e) => setTextSize(Number(e.target.value))}
                    aria-label="Custom text size"
                    className="flex-1 accent-[#2563EB] dark:accent-[#3B82F6]"
                  />
                  <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-[#D5DAE2] w-9 text-right">
                    {textSize}px
                  </span>
                </div>
              </div>
            )}
            {subPopover === 'snap' && paperControlsContent}
          </div>
        </>
      )}

      {/* Save Selection to My Shapes Dialog */}
      {saveMyShapeOpen && (
        <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Save to My Shapes</h2>
              <p className="text-xs text-slate-500 dark:text-[#9AA1AE]">
                Save {validSelectedIndices.length === 1 ? 'this item' : `${validSelectedIndices.length} selected items`} locally for quick reuse.
              </p>
            </div>
            <div className="space-y-2">
              <input
                ref={saveMyShapeInputRef}
                type="text"
                maxLength={32}
                value={saveMyShapeName}
                onChange={(e) => {
                  setSaveMyShapeName(e.target.value);
                  setSaveMyShapeError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmSaveMyShape();
                  }
                }}
                placeholder="e.g. Stud Wall Bay"
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.1] dark:border-white/[0.1] text-sm focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
              />
              {saveMyShapeError && (
                <p className="text-xs text-red-600 dark:text-red-400">{saveMyShapeError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveMyShapeOpen(false)}
                className="min-h-[38px] px-4 rounded-lg text-sm font-medium bg-[#ECEEF2] dark:bg-[#1A1C20]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveMyShape}
                className="min-h-[38px] px-4 rounded-lg text-sm font-semibold bg-[#2563EB] dark:bg-[#3B82F6] text-white"
              >
                Save shape
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import / Paste SVG Dialog */}
      {svgImportOpen && (
        <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold">Import SVG Shape</h2>
                <p className="text-xs text-slate-500 dark:text-[#9AA1AE]">
                  Upload a .svg file or paste &lt;svg&gt; markup. Unsafe tags are automatically stripped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSvgImportOpen(false)}
                aria-label="Close SVG import"
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={32}
                value={svgImportName}
                onChange={(e) => setSvgImportName(e.target.value)}
                placeholder="Shape name (e.g. RSJ Section)"
                className="flex-1 min-w-0 min-h-[36px] px-3 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.1] dark:border-white/[0.1] text-sm focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={() => svgFileInputRef.current?.click()}
                className="min-h-[36px] px-3 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>.svg file</span>
              </button>
              <input
                ref={svgFileInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  e.target.value = '';
                  void handleSvgFileChange(f);
                }}
              />
            </div>

            <textarea
              rows={5}
              value={svgImportRaw}
              onChange={(e) => {
                setSvgImportRaw(e.target.value);
                setSvgImportError(null);
              }}
              placeholder='<svg viewBox="0 0 100 100">...</svg>'
              className="w-full rounded-lg p-2.5 bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.1] dark:border-white/[0.1] font-mono text-[11px] leading-relaxed focus:outline-none focus:border-[#2563EB] dark:focus:border-[#3B82F6] resize-none"
            />

            {(() => {
              if (!svgImportRaw.trim()) return null;
              const preview = sanitizeAndNormalizeSvg(svgImportRaw);
              if (!preview.ok) {
                return (
                  <p className="text-xs text-red-600 dark:text-red-400">{preview.error}</p>
                );
              }
              return (
                <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#ECEEF2] dark:bg-[#1A1C20] border border-slate-900/[0.08] dark:border-white/[0.08]">
                  <div className="w-16 h-16 rounded-md bg-white border border-slate-900/10 flex items-center justify-center p-1 shrink-0">
                    <img
                      src={preview.dataUrl}
                      alt="Sanitized SVG preview"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#C5CAD3] space-y-0.5 min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-[#ECEEF2]">Ready to add</p>
                    <p className="tabular-nums truncate">viewBox: {preview.viewBox}</p>
                    <p className="tabular-nums">Stamp size: {preview.width} × {preview.height} px</p>
                  </div>
                </div>
              );
            })()}

            {svgImportError && (
              <p className="text-xs text-red-600 dark:text-red-400">{svgImportError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSvgImportOpen(false)}
                className="min-h-[38px] px-4 rounded-lg text-sm font-medium bg-[#ECEEF2] dark:bg-[#1A1C20]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveImportedSvg}
                disabled={!svgImportRaw.trim()}
                className="min-h-[38px] px-4 rounded-lg text-sm font-semibold bg-[#2563EB] dark:bg-[#3B82F6] text-white disabled:opacity-40"
              >
                Add to My Shapes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unapplied Edits Before Saving Dialog */}
      {confirmSavePending && (() => {
        const items = [
          cropRect ? 'Unapplied crop' : null,
          textDraft ? 'Unapplied text' : null,
          pendingImage ? 'Unplaced image' : null,
          dimensionDraft ? 'Unapplied measurement label' : null,
          shapeLabelDraft ? 'Unapplied shape label' : null,
        ].filter((v): v is string => Boolean(v));
        return (
          <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-4 shadow-2xl">
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold">Unapplied edits</h2>
                <p className="text-xs text-slate-500 dark:text-[#9AA1AE]">
                  You still have edits waiting to be applied before saving:
                </p>
                {items.length > 0 && (
                  <ul className="pt-1 space-y-1 text-xs font-medium text-slate-700 dark:text-[#ECEEF2]">
                    {items.map((item) => (
                      <li key={item} className="flex items-center gap-1.5">
                        <span className="text-slate-400" aria-hidden="true">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyAndSave()}
                  className="w-full min-h-[38px] px-4 rounded-lg text-sm font-semibold bg-[#2563EB] dark:bg-[#3B82F6] text-white hover:opacity-95"
                >
                  Apply &amp; Save
                </button>
                <button
                  type="button"
                  onClick={() => void handleDiscardAndSave()}
                  className="w-full min-h-[38px] px-4 rounded-lg text-sm font-medium bg-[#ECEEF2] dark:bg-[#1A1C20] hover:opacity-90"
                >
                  Discard &amp; Save
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSavePending(false)}
                  className="w-full min-h-[34px] px-4 rounded-lg text-xs font-medium text-slate-500 dark:text-[#9AA1AE] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]"
                >
                  Keep editing
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Discard Confirmation Dialog */}
      {confirmDiscard && (() => {
        const items = [
          cropRect ? 'Unapplied crop' : null,
          textDraft ? 'Unapplied text' : null,
          pendingImage ? 'Unplaced image' : null,
          dimensionDraft ? 'Unapplied measurement label' : null,
          shapeLabelDraft ? 'Unapplied shape label' : null,
        ].filter((v): v is string => Boolean(v));
        const hasPending = items.length > 0;
        return (
          <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-4 shadow-2xl">
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold">
                  {hasPending ? 'Unapplied changes' : 'Discard drawing?'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#9AA1AE]">
                  {hasPending
                    ? 'The following edits have not been applied yet. Use the green tick on the options bar to apply them, or discard and close.'
                    : 'Your unsaved sketch will be lost if you close now.'}
                </p>
                {hasPending && (
                  <ul className="pt-1 space-y-1 text-xs font-medium text-slate-700 dark:text-[#ECEEF2]">
                    {items.map((item) => (
                      <li key={item} className="flex items-center gap-1.5">
                        <span className="text-slate-400" aria-hidden="true">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="min-h-[38px] px-4 rounded-lg text-sm font-medium bg-[#ECEEF2] dark:bg-[#1A1C20]"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] px-4 rounded-lg text-sm font-semibold bg-red-600 text-white"
                >
                  {hasPending ? 'Discard & close' : 'Discard'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Clear Canvas Confirmation Dialog */}
      {confirmClear && (
        <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                Clear {layers.find((l) => l.id === activeLayerId)?.name || 'layer'}?
              </h2>
              <p className="text-sm text-slate-500 dark:text-[#9AA1AE]">
                Only the active layer will be cleared. You can undo right after.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-4 rounded-lg text-sm font-medium bg-[#ECEEF2] dark:bg-[#1A1C20]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="min-h-[38px] px-4 rounded-lg text-sm font-semibold bg-red-600 text-white"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Over vs. Save as New Note Dialog (when editing an existing image note) */}
      {saveChoiceOpen && initialImage && (
        <div className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawing-save-choice-title"
            className="w-full max-w-xs rounded-xl bg-white dark:bg-[#2B2F37] border border-slate-900/[0.12] dark:border-white/[0.12] p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h2 id="drawing-save-choice-title" className="text-base font-semibold">
                Save edited image
              </h2>
              <p className="text-sm text-slate-500 dark:text-[#9AA1AE]">
                Update the existing note or save a copy as a new note. The previous Drive file is kept.
              </p>
            </div>
            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={Boolean(saveChoiceBusy)}
                onClick={() => void handleSaveChoice('overwrite')}
                className="min-h-[42px] w-full px-4 rounded-lg text-sm font-semibold bg-[#2563EB] dark:bg-[#3B82F6] text-white flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saveChoiceBusy === 'overwrite' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save Over</span>
              </button>
              <button
                type="button"
                disabled={Boolean(saveChoiceBusy)}
                onClick={() => void handleSaveChoice('new')}
                className="min-h-[42px] w-full px-4 rounded-lg text-sm font-semibold bg-[#ECEEF2] dark:bg-[#1A1C20] text-slate-800 dark:text-[#ECEEF2] flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saveChoiceBusy === 'new' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save as New Note</span>
              </button>
              <button
                type="button"
                disabled={Boolean(saveChoiceBusy)}
                onClick={() => setSaveChoiceOpen(false)}
                className="min-h-[38px] w-full px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-[#9AA1AE] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
