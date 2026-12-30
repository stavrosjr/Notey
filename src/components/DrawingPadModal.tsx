import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Brush,
  Check,
  Circle,
  ClipboardPaste,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Grid3X3,
  Hand,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MoreVertical,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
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

type BrushKind = 'pen' | 'marker' | 'brush';
type ShapeKind = 'line' | 'arrow' | 'rect' | 'circle';
type DrawingTool = BrushKind | 'eraser' | ShapeKind | 'text' | 'pan';
type CanvasBackground = 'plain' | 'grid' | 'lined';
type PaperTone = 'light' | 'dark';
type ActivePopover = 'none' | 'brush' | 'shape' | 'color' | 'size' | 'bg' | 'more' | 'layers';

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
      tool: BrushKind | 'eraser';
      color: string;
      size: number;
      opacity: number;
      points: Point[];
    }
  | {
      kind: 'shape';
      layerId: string;
      tool: ShapeKind;
      color: string;
      size: number;
      opacity: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      filled: boolean;
    }
  | {
      kind: 'text';
      layerId: string;
      text: string;
      x: number;
      y: number;
      color: string;
      fontSize: number;
      bold: boolean;
    }
  | {
      kind: 'image';
      layerId: string;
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
}

interface PendingImage {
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

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface DrawingPadModalProps {
  open: boolean;
  notepadName: string;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
  onSave: (file: File, caption: string) => Promise<void>;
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
  tone: PaperTone
) {
  const palette = getPaperColors(tone);
  ctx.fillStyle = palette.fill;
  ctx.fillRect(0, 0, width, height);

  if (bg === 'grid') {
    const step = 40;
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

  if (op.tool === 'brush') {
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

  const { x1, y1, x2, y2 } = op;

  if (op.tool === 'line') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (op.tool === 'arrow') {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(16, op.size * 3.8);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  } else if (op.tool === 'rect') {
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);
    if (op.filled) {
      ctx.globalAlpha = Math.min(0.28, op.opacity);
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = op.opacity;
    }
    ctx.strokeRect(x, y, w, h);
  } else if (op.tool === 'circle') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    if (op.filled) {
      ctx.globalAlpha = Math.min(0.28, op.opacity);
      ctx.fill();
      ctx.globalAlpha = op.opacity;
    }
    ctx.stroke();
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
  ctx.fillStyle = op.color;
  ctx.textBaseline = 'top';
  ctx.font = `${op.bold ? '700' : '500'} ${op.fontSize}px "Outfit", ui-sans-serif, system-ui, sans-serif`;
  const lines = op.text.split(/\r?\n/);
  const lineHeight = op.fontSize * 1.28;
  lines.forEach((line, idx) => {
    ctx.fillText(line, op.x, op.y + idx * lineHeight);
  });
  ctx.restore();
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
  return tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'circle';
}

function isBrushTool(tool: DrawingTool): tool is BrushKind {
  return tool === 'pen' || tool === 'marker' || tool === 'brush';
}

export function DrawingPadModal({
  open,
  notepadName,
  backHandlerRef,
  onSave,
  onClose,
}: DrawingPadModalProps) {
  const isDarkUi =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const isLandscape =
    typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true;

  const [canvasDims] = useState(() =>
    isLandscape ? { width: 1920, height: 1280 } : { width: 1280, height: 1600 }
  );

  const [tool, setTool] = useState<DrawingTool>('pen');
  const [lastBrush, setLastBrush] = useState<BrushKind>('pen');
  const [lastShape, setLastShape] = useState<ShapeKind>('arrow');
  const [shapeFilled, setShapeFilled] = useState(false);

  const [paperTone, setPaperTone] = useState<PaperTone>(isDarkUi ? 'dark' : 'light');
  const [background, setBackground] = useState<CanvasBackground>('plain');
  const [color, setColor] = useState<string>(isDarkUi ? '#F4F0E8' : '#203151');
  const [strokeSize, setStrokeSize] = useState<number>(6);
  const [eraserSize, setEraserSize] = useState<number>(28);
  const [markerOpacity, setMarkerOpacity] = useState<number>(0.38);
  const [textSize, setTextSize] = useState<number>(42);
  const [textBold, setTextBold] = useState<boolean>(false);

  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [caption, setCaption] = useState('');
  const [captionOpen, setCaptionOpen] = useState(false);

  const [historyLen, setHistoryLen] = useState(0);
  const [redoLen, setRedoLen] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [pasteMenu, setPasteMenu] = useState<PasteMenuState | null>(null);

  const [layers, setLayers] = useState<DrawingLayer[]>([
    { id: 'layer-1', name: 'Layer 1', visible: true, locked: false, opacity: 1 },
  ]);
  const [activeLayerId, setActiveLayerId] = useState<string>('layer-1');
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const layerSeqRef = useRef(2);
  const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  const rootRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const opsRef = useRef<DrawingOp[]>([]);
  const redoRef = useRef<DrawingOp[]>([]);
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
  const noticeTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    mode: 'none' | 'draw' | 'pan' | 'pinch';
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
  const pendingImageRef = useRef<PendingImage | null>(pendingImage);
  pendingImageRef.current = pendingImage;
  const layersRef = useRef<DrawingLayer[]>(layers);
  layersRef.current = layers;
  const activeLayerIdRef = useRef<string>(activeLayerId);
  activeLayerIdRef.current = activeLayerId;
  const isFullScreenRef = useRef<boolean>(isFullScreen);
  isFullScreenRef.current = isFullScreen;

  const getOrCreateLayerCanvas = useCallback(
    (layerId: string): HTMLCanvasElement => {
      let canvas = layerCanvasesRef.current.get(layerId);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = canvasDims.width;
        canvas.height = canvasDims.height;
        layerCanvasesRef.current.set(layerId, canvas);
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
    setHistoryLen(opsRef.current.length);
    setRedoLen(redoRef.current.length);
    setHasInk(hasVisibleInk());
  }, [hasVisibleInk]);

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

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => fitCanvasToViewport());
    const onResize = () => fitCanvasToViewport();
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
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

  // Redraw background whenever paper tone or pattern changes (never touches drawing layer).
  useEffect(() => {
    if (!open) return;
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawBackground(ctx, canvasDims.width, canvasDims.height, background, paperTone);
  }, [open, background, paperTone, canvasDims.width, canvasDims.height]);

  // Focus text input when opened on canvas.
  useEffect(() => {
    if (textDraft) {
      window.setTimeout(() => textAreaRef.current?.focus(), 20);
    }
  }, [textDraft?.x, textDraft?.y]);

  const pushOp = useCallback(
    (op: DrawingOp) => {
      opsRef.current.push(op);
      if (opsRef.current.length > MAX_HISTORY_OPS) {
        opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
      }
      redoRef.current = [];
      const layerCanvas = getOrCreateLayerCanvas(op.layerId);
      const ctx = layerCanvas.getContext('2d');
      if (ctx) {
        renderOp(ctx, op, canvasDims.width, canvasDims.height);
      }
      compositeLayersToDisplay();
      syncHistoryCounts();
    },
    [canvasDims.width, canvasDims.height, compositeLayersToDisplay, getOrCreateLayerCanvas, syncHistoryCounts]
  );

  const commitTextDraft = useCallback(() => {
    const current = textDraftRef.current;
    if (!current) return;
    textDraftRef.current = null;
    setTextDraft(null);
    const trimmed = current.text.replace(/\s+$/, '');
    if (trimmed.length > 0) {
      pushOp({
        kind: 'text',
        layerId: activeLayerIdRef.current,
        text: trimmed,
        x: current.x,
        y: current.y,
        color,
        fontSize: textSize,
        bold: textBold,
      });
    }
  }, [color, pushOp, textBold, textSize]);

  const handleUndo = useCallback(() => {
    if (opsRef.current.length === 0) return;
    const popped = opsRef.current.pop();
    if (popped) {
      redoRef.current.push(popped);
      replayDrawingLayer();
      syncHistoryCounts();
    }
  }, [replayDrawingLayer, syncHistoryCounts]);

  const handleRedo = useCallback(() => {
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
    }
  }, [canvasDims.width, canvasDims.height, compositeLayersToDisplay, getOrCreateLayerCanvas, syncHistoryCounts]);

  const handleClearCanvas = useCallback(() => {
    const targetId = activeLayerIdRef.current;
    pushOp({ kind: 'clear', layerId: targetId });
    setConfirmClear(false);
    setActivePopover('none');
  }, [pushOp]);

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
      if (textDraftRef.current) commitTextDraft();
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
        setPendingImage({
          image: img,
          previewUrl: objectUrl,
          x,
          y,
          width,
          height,
          aspect: natW / natH,
        });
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

  const commitPendingImage = useCallback(() => {
    const img = pendingImageRef.current;
    if (!img) return;
    if (!ensureActiveLayerEditable()) return;
    pendingImageRef.current = null;
    setPendingImage(null);
    pushOp({
      kind: 'image',
      layerId: activeLayerIdRef.current,
      image: img.image,
      x: img.x,
      y: img.y,
      width: img.width,
      height: img.height,
    });
    window.setTimeout(() => URL.revokeObjectURL(img.previewUrl), 250);
  }, [ensureActiveLayerEditable, pushOp]);

  const placePastedText = useCallback(
    (rawText: string, canvasX?: number, canvasY?: number) => {
      const cleaned = rawText.replace(/\r\n/g, '\n').trim();
      if (!cleaned) return false;
      setPasteMenu(null);
      setActivePopover('none');
      if (pendingImageRef.current) commitPendingImage();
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

  const requestClose = useCallback(() => {
    if (saving) return;
    if (pasteMenu) {
      setPasteMenu(null);
      return;
    }
    if (pendingImage) {
      discardPendingImage();
      return;
    }
    if (textDraft) {
      commitTextDraft();
      return;
    }
    if (activePopover !== 'none') {
      setActivePopover('none');
      return;
    }
    if (confirmClear) {
      setConfirmClear(false);
      return;
    }
    if (captionOpen) {
      setCaptionOpen(false);
      return;
    }
    if (isFullScreen) {
      setIsFullScreen(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      return;
    }
    if (hasVisibleInk() && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [
    activePopover,
    captionOpen,
    commitTextDraft,
    confirmClear,
    confirmDiscard,
    discardPendingImage,
    hasVisibleInk,
    isFullScreen,
    onClose,
    pasteMenu,
    pendingImage,
    saving,
    textDraft,
  ]);

  // Wire into Notey's Android/browser back button handler chain.
  useEffect(() => {
    if (!open || !backHandlerRef) return;
    const prevHandler = backHandlerRef.current;
    backHandlerRef.current = () => {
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
      if (textDraft) {
        commitTextDraft();
        return true;
      }
      if (captionOpen) {
        setCaptionOpen(false);
        return true;
      }
      if (activePopover !== 'none') {
        setActivePopover('none');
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
    };
    return () => {
      backHandlerRef.current = prevHandler;
    };
  });

  // Keyboard shortcuts: Escape, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, Space to pan.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');

      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else {
          requestClose();
        }
        return;
      }
      if (inInput) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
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
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [confirmDiscard, handleRedo, handleUndo, open, requestClose]);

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
    const signX = drag.mode === 'ne' || drag.mode === 'se' ? 1 : -1;
    const nextW = Math.max(minSize, Math.min(canvasDims.width * 1.5, drag.startW + dx * signX));
    const nextH = Math.max(minSize, nextW / drag.aspect);
    const fixedRight = drag.startX + drag.startW;
    const fixedBottom = drag.startY + drag.startH;
    const nextX = signX === 1 ? drag.startX : fixedRight - nextW;
    const nextY = drag.mode === 'sw' || drag.mode === 'se' ? drag.startY : fixedBottom - nextH;

    setPendingImage((prev) =>
      prev
        ? {
            ...prev,
            x: nextX,
            y: nextY,
            width: nextW,
            height: nextH,
          }
        : null
    );
  };

  const handleImageDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (!imageDragRef.current) return;
    e.stopPropagation();
    imageDragRef.current = null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (saving) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-drawing-paste-menu="true"]')) return;
    if (target.closest('[data-drawing-image-overlay="true"]')) return;

    if (pasteMenu) {
      setPasteMenu(null);
      return;
    }
    if (pendingImage) {
      return;
    }
    if (textDraft) {
      if (target.closest('[data-drawing-text-editor="true"]')) return;
      commitTextDraft();
      return;
    }

    if (activePopover !== 'none') {
      setActivePopover('none');
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch/pan takes over cleanly and cancels any accidental dot or long-press.
    if (activePointersRef.current.size === 2) {
      cancelLongPress();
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

    const pt = clientToCanvas(e.clientX, e.clientY);

    // Start stationary long-press timer (~500ms) to open Paste popover.
    if (!spacePressed && e.button !== 1) {
      cancelLongPress();
      const vpRect = viewportRef.current?.getBoundingClientRect();
      const screenX = vpRect ? e.clientX - vpRect.left : e.clientX;
      const screenY = vpRect ? e.clientY - vpRect.top : e.clientY;
      longPressRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        canvasX: pt.x,
        canvasY: pt.y,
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
            canvasX: Math.max(16, Math.min(canvasDims.width - 80, pt.x)),
            canvasY: Math.max(16, Math.min(canvasDims.height - 80, pt.y)),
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

    if (tool === 'text') {
      if (!ensureActiveLayerEditable()) return;
      const clampedX = Math.max(16, Math.min(canvasDims.width - 120, pt.x));
      const clampedY = Math.max(16, Math.min(canvasDims.height - 80, pt.y));
      setTextDraft({ x: clampedX, y: clampedY, text: '' });
      return;
    }

    if (!ensureActiveLayerEditable()) return;
    const layerId = activeLayerIdRef.current;
    gestureRef.current.mode = 'draw';
    const previewCtx = previewCanvasRef.current?.getContext('2d');
    if (tool === 'eraser') {
      const op: DrawingOp = {
        kind: 'stroke',
        layerId,
        tool: 'eraser',
        color: '#000000',
        size: eraserSize,
        opacity: 1,
        points: [{ x: pt.x, y: pt.y, t: performance.now() }],
      };
      activeOpRef.current = op;
      const layerCtx = getOrCreateLayerCanvas(layerId).getContext('2d');
      if (layerCtx) renderStrokeOp(layerCtx, op);
      compositeLayersToDisplay();
    } else if (isBrushTool(tool)) {
      const effectiveSize = tool === 'marker' ? Math.max(12, strokeSize * 2.6) : strokeSize;
      const op: DrawingOp = {
        kind: 'stroke',
        layerId,
        tool,
        color,
        size: effectiveSize,
        opacity: tool === 'marker' ? markerOpacity : 1,
        points: [{ x: pt.x, y: pt.y, t: performance.now() }],
      };
      activeOpRef.current = op;
      if (previewCtx) {
        previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        renderStrokeOp(previewCtx, op);
      }
    } else if (isShapeTool(tool)) {
      const op: DrawingOp = {
        kind: 'shape',
        layerId,
        tool,
        color,
        size: Math.max(2, strokeSize),
        opacity: 1,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        filled: shapeFilled,
      };
      activeOpRef.current = op;
      if (previewCtx) {
        previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
        renderShapeOp(previewCtx, op);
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
      } else if (op.kind === 'shape') {
        op.x2 = pt.x;
        op.y2 = pt.y;
        const previewCtx = previewCanvasRef.current?.getContext('2d');
        if (previewCtx) {
          previewCtx.clearRect(0, 0, canvasDims.width, canvasDims.height);
          renderShapeOp(previewCtx, op);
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

    if (g.mode === 'draw' && activeOpRef.current && activePointersRef.current.size === 0) {
      const committed = activeOpRef.current;
      activeOpRef.current = null;
      g.mode = 'none';
      clearPreviewLayer();

      const validShape =
        committed.kind !== 'shape' ||
        Math.hypot(committed.x2 - committed.x1, committed.y2 - committed.y1) > 4;

      if (validShape) {
        if (committed.kind === 'stroke' && committed.tool === 'eraser') {
          opsRef.current.push(committed);
          if (opsRef.current.length > MAX_HISTORY_OPS) {
            opsRef.current = opsRef.current.slice(opsRef.current.length - MAX_HISTORY_OPS);
          }
          redoRef.current = [];
          syncHistoryCounts();
        } else {
          pushOp(committed);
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
    drawBackground(ctx, canvasDims.width, canvasDims.height, background, paperTone);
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
  }, [background, canvasDims.height, canvasDims.width, paperTone]);

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setActivePopover('none');
    try {
      if (pendingImageRef.current) {
        commitPendingImage();
        await new Promise((r) => window.setTimeout(r, 30));
      }
      if (textDraft) {
        commitTextDraft();
        await new Promise((r) => window.setTimeout(r, 30));
      }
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

  const handleSave = async () => {
    if (saving) return;
    if (pendingImageRef.current) {
      commitPendingImage();
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (textDraft) {
      commitTextDraft();
      await new Promise((r) => window.setTimeout(r, 30));
    }
    if (!hasVisibleInk()) return;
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

  const selectBrush = (kind: BrushKind) => {
    setLastBrush(kind);
    setTool(kind);
    setActivePopover('none');
  };

  const selectShape = (kind: ShapeKind) => {
    setLastShape(kind);
    setTool(kind);
    setActivePopover('none');
  };

  if (!open) return null;

  const ActiveBrushIcon =
    lastBrush === 'marker' ? Highlighter : lastBrush === 'brush' ? Brush : PenTool;
  const ActiveShapeIcon =
    lastShape === 'line'
      ? Minus
      : lastShape === 'rect'
        ? Square
        : lastShape === 'circle'
          ? Circle
          : ArrowUpRight;

  const cursorClass =
    tool === 'pan' || spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'text'
        ? 'cursor-text'
        : 'cursor-crosshair';

  const toolBtnBase =
    'min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#203151] dark:focus-visible:ring-[#FFCB15]';
  const toolBtnActive = 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]';
  const toolBtnIdle =
    'text-[#203151]/80 dark:text-[#F4F0E8]/80 hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]';

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[70] flex flex-col bg-[#EFE9DC] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8] animate-fade-in select-none"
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
          className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] z-50 min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#FFFDF9]/90 dark:bg-[#1E1E1E]/90 backdrop-blur-md border border-[#203151]/15 dark:border-white/15 shadow-lg flex items-center gap-1.5 text-xs font-medium hover:opacity-95"
        >
          <Minimize2 className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>
      )}

      {/* Top Bar */}
      {!isFullScreen && (
      <header className="shrink-0 h-14 pt-safe px-2 sm:px-4 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-b border-[#203151]/10 dark:border-white/10 flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close drawing pad"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={historyLen === 0 || saving}
            onClick={handleUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] disabled:opacity-35 shrink-0"
          >
            <Undo2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={redoLen === 0 || saving}
            onClick={handleRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] disabled:opacity-35 shrink-0"
          >
            <Redo2 className="w-5 h-5" />
          </button>
        </div>

        {/* Center Zoom Controls (compact, tabular-nums) */}
        <div className="hidden sm:flex items-center gap-0.5 text-xs">
          <button
            type="button"
            onClick={() => zoomAtPoint(zoom - 0.2)}
            aria-label="Zoom out"
            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fitCanvasToViewport()}
            title="Fit to screen"
            className="min-w-[52px] min-h-[36px] px-1.5 rounded-lg font-medium tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomAtPoint(zoom + 0.2)}
            aria-label="Zoom in"
            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            aria-label="Import image"
            title="Import image"
            className="hidden sm:flex min-w-[40px] min-h-[44px] rounded-xl items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] shrink-0"
          >
            <ImagePlus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleFullScreen}
            aria-label="Full screen"
            title="Full screen"
            className="min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] shrink-0"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'bg' ? 'none' : 'bg'))}
            aria-label="Canvas background"
            title="Canvas background"
            className={`hidden sm:flex min-w-[40px] min-h-[44px] rounded-xl items-center justify-center shrink-0 ${
              activePopover === 'bg'
                ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A]'
                : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <Grid3X3 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            aria-label="Download PNG"
            title="Download PNG"
            className="hidden sm:flex min-w-[40px] min-h-[44px] rounded-xl items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] shrink-0"
          >
            <Download className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={!hasInk || saving}
            onClick={() => setConfirmClear(true)}
            aria-label="Clear canvas"
            title="Clear canvas"
            className="hidden sm:flex min-w-[40px] min-h-[44px] rounded-xl items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] hover:text-[#9E473E] disabled:opacity-35 shrink-0"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'more' ? 'none' : 'more'))}
            aria-label="More drawing options"
            className={`min-w-[40px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 ${
              activePopover === 'more'
                ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A]'
                : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <MoreVertical className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={!hasInk || saving}
            onClick={() => void handleSave()}
            className="min-h-[40px] px-4 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : 'Save'}</span>
          </button>

          {/* More Menu Popover */}
          {activePopover === 'more' && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-60 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-1.5 z-40">
              <div className="sm:hidden flex items-center justify-between px-2 py-1.5 border-b border-[#203151]/10 dark:border-white/10 mb-1">
                <span className="text-xs text-[#203151]/70 dark:text-[#F4F0E8]/70">Zoom</span>
                <div className="flex items-center gap-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => zoomAtPoint(zoom - 0.2)}
                    className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
                    aria-label="Zoom out"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fitCanvasToViewport()}
                    className="min-w-[46px] min-h-[32px] rounded-lg font-medium tabular-nums hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomAtPoint(zoom + 0.2)}
                    className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
                    aria-label="Zoom in"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePopover('none');
                  imageInputRef.current?.click();
                }}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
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
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Fit canvas to screen</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePopover('bg')}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
              >
                <Grid3X3 className="w-4 h-4 shrink-0" />
                <span>Background &amp; paper</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePopover('none');
                  setCaptionOpen((v) => !v);
                }}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
              >
                <Type className="w-4 h-4 shrink-0" />
                <span>{captionOpen || caption.trim() ? 'Edit note caption' : 'Add note caption'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadPng()}
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]"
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
                className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm text-[#9E473E] dark:text-[#f0a193] hover:bg-[#9E473E]/10 disabled:opacity-35"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Clear canvas</span>
              </button>
            </div>
          )}

          {/* Background Popover */}
          {activePopover === 'bg' && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-3 space-y-3 z-40">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70">Pattern</p>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A]">
                  {(['plain', 'grid', 'lined'] as CanvasBackground[]).map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setBackground(bg)}
                      className={`min-h-[36px] rounded-lg text-xs font-medium capitalize transition-colors ${
                        background === bg
                          ? 'bg-[#FFFDF9] dark:bg-[#1E1E1E] text-[#203151] dark:text-[#FFCB15] shadow-sm'
                          : 'text-[#203151]/70 dark:text-[#F4F0E8]/70'
                      }`}
                    >
                      {bg}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#203151]/70 dark:text-[#F4F0E8]/70">Paper</p>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFE9DC] dark:bg-[#2A2A2A]">
                  {(['light', 'dark'] as PaperTone[]).map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => handleSwitchPaperTone(tone)}
                      className={`min-h-[36px] rounded-lg text-xs font-medium capitalize transition-colors ${
                        paperTone === tone
                          ? 'bg-[#FFFDF9] dark:bg-[#1E1E1E] text-[#203151] dark:text-[#FFCB15] shadow-sm'
                          : 'text-[#203151]/70 dark:text-[#F4F0E8]/70'
                      }`}
                    >
                      {tone}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>
      )}

      {/* Optional inline error banner */}
      {errorMsg && (
        <div className="shrink-0 px-4 py-2 bg-[#9E473E] text-[#FFFDF9] text-xs font-medium flex items-center justify-between gap-2 z-20">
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

      {/* Optional quiet notice banner (e.g. empty/blocked clipboard) */}
      {noticeMsg && !errorMsg && (
        <div className="shrink-0 px-4 py-2 bg-[#203151] dark:bg-[#2A2A2A] text-[#FFFDF9] dark:text-[#F4F0E8] text-xs font-medium flex items-center justify-between gap-2 z-20">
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

      {/* Optional Caption Strip */}
      {!isFullScreen && captionOpen && (
        <div className="shrink-0 px-3 sm:px-6 py-2 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-b border-[#203151]/10 dark:border-white/10 flex items-center gap-2 z-10">
          <input
            type="text"
            value={caption}
            maxLength={500}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Optional note caption…"
            className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/12 dark:border-white/12 text-sm focus:outline-none focus:ring-2 focus:ring-[#203151] dark:focus:ring-[#FFCB15]"
          />
          <button
            type="button"
            onClick={() => setCaptionOpen(false)}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold bg-[#EFE9DC] dark:bg-[#2A2A2A] whitespace-nowrap"
          >
            Done
          </button>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex-1 min-h-0 overflow-hidden touch-none ${cursorClass}`}
      >
        <div
          className={`absolute top-0 left-0 origin-top-left overflow-hidden will-change-transform ${
            isFullScreen ? '' : 'shadow-xl rounded-sm'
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

          {/* Inline floating text editor anchored in canvas space */}
          {textDraft && (
            <div
              data-drawing-text-editor="true"
              className="absolute z-30"
              style={{
                left: textDraft.x,
                top: textDraft.y,
                maxWidth: Math.max(240, canvasDims.width - textDraft.x - 24),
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
                    setTextDraft(null);
                  }
                }}
                placeholder="Type text…"
                style={{
                  color,
                  fontSize: textSize,
                  fontWeight: textBold ? 700 : 500,
                  lineHeight: 1.28,
                }}
                className="min-w-[260px] bg-transparent border-2 border-dashed border-[#203151]/50 dark:border-[#FFCB15]/70 rounded-md px-2 py-1 resize-none focus:outline-none placeholder:opacity-40"
              />
            </div>
          )}
          {/* Pending Imported/Pasted Image Move & Resize Overlay */}
          {pendingImage && (
            <div
              data-drawing-image-overlay="true"
              onPointerDown={(e) => handleImageDragStart(e, 'move')}
              onPointerMove={handleImageDragMove}
              onPointerUp={handleImageDragEnd}
              onPointerCancel={handleImageDragEnd}
              className="absolute z-30 cursor-move border-2 border-dashed border-[#203151] dark:border-[#FFCB15] touch-none"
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
                  <span className="w-4 h-4 rounded-full bg-[#FFFDF9] dark:bg-[#1E1E1E] border-2 border-[#203151] dark:border-[#FFCB15] shadow" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Long-Press Paste Popover */}
        {pasteMenu && (
          <div
            data-drawing-paste-menu="true"
            className="absolute z-40 rounded-xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/15 dark:border-white/15 shadow-xl p-1 animate-fade-in"
            style={{
              left: pasteMenu.screenX,
              top: pasteMenu.screenY,
            }}
          >
            <button
              type="button"
              onClick={() => void handleClipboardPasteFromMenu(pasteMenu.canvasX, pasteMenu.canvasY)}
              className="min-h-[42px] px-3.5 rounded-lg flex items-center gap-2 text-sm font-medium hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A] whitespace-nowrap"
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" />
              <span>Paste</span>
            </button>
          </div>
        )}

        {/* Floating Image Placement Controls */}
        {pendingImage && (
          <div
            data-drawing-image-overlay="true"
            className={`fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/15 dark:border-white/15 shadow-xl ${
              isFullScreen
                ? 'bottom-[max(1rem,env(safe-area-inset-bottom,0px))]'
                : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            <span className="hidden sm:inline text-xs text-[#203151]/70 dark:text-[#F4F0E8]/70 whitespace-nowrap">
              Drag to move · Corner to resize
            </span>
            <button
              type="button"
              onClick={discardPendingImage}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium bg-[#EFE9DC] dark:bg-[#2A2A2A] whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={commitPendingImage}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap"
            >
              Place
            </button>
          </div>
        )}

        {/* Floating Text Controls while placing text */}
        {textDraft && (
          <div
            data-drawing-text-editor="true"
            className={`fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/15 dark:border-white/15 shadow-xl ${
              isFullScreen
                ? 'bottom-[max(1rem,env(safe-area-inset-bottom,0px))]'
                : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            {FONT_SIZE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setTextSize(preset.size)}
                className={`min-w-[36px] min-h-[36px] rounded-lg text-xs font-semibold ${
                  textSize === preset.size
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                    : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTextBold((v) => !v)}
              className={`min-w-[36px] min-h-[36px] rounded-lg text-xs font-bold ${
                textBold
                  ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                  : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
              }`}
              aria-label="Toggle bold text"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => setTextDraft(null)}
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#9E473E] hover:bg-[#9E473E]/10"
              aria-label="Cancel text"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={commitTextDraft}
              className="min-h-[36px] px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap"
            >
              Place
            </button>
          </div>
        )}
      </div>

      {/* Bottom Thumb-Zone Tool Dock */}
      {!isFullScreen && (
      <div className="shrink-0 relative pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] pt-2 px-2 sm:px-4 flex justify-center z-20 bg-[#FFFDF9] dark:bg-[#1E1E1E] border-t border-[#203151]/10 dark:border-white/10 sm:bg-transparent sm:dark:bg-transparent sm:border-t-0 sm:pointer-events-none">
        {/* Popovers above dock */}
        {activePopover === 'brush' && (
          <div className="sm:pointer-events-auto absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[min(320px,calc(100vw-24px))] rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-2 grid grid-cols-3 gap-1.5 z-40">
            {[
              { id: 'pen' as BrushKind, label: 'Pen', Icon: PenTool },
              { id: 'marker' as BrushKind, label: 'Marker', Icon: Highlighter },
              { id: 'brush' as BrushKind, label: 'Brush', Icon: Brush },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => selectBrush(id)}
                className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-medium ${
                  tool === id
                    ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                    : 'bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:opacity-90'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {activePopover === 'shape' && (
          <div className="sm:pointer-events-auto absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[min(330px,calc(100vw-24px))] rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-2.5 space-y-2 z-40">
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: 'line' as ShapeKind, label: 'Line', Icon: Minus },
                { id: 'arrow' as ShapeKind, label: 'Arrow', Icon: ArrowUpRight },
                { id: 'rect' as ShapeKind, label: 'Box', Icon: Square },
                { id: 'circle' as ShapeKind, label: 'Oval', Icon: Circle },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectShape(id)}
                  className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-medium ${
                    tool === id
                      ? 'bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212]'
                      : 'bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:opacity-90'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between px-1.5 py-1 text-xs cursor-pointer">
              <span className="font-medium">Soft fill for box &amp; oval</span>
              <input
                type="checkbox"
                checked={shapeFilled}
                onChange={(e) => setShapeFilled(e.target.checked)}
                className="w-4 h-4 accent-[#203151] dark:accent-[#FFCB15]"
              />
            </label>
          </div>
        )}

        {activePopover === 'color' && (
          <div className="sm:pointer-events-auto absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[min(320px,calc(100vw-24px))] rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-3 space-y-3 z-40">
            <div className="grid grid-cols-5 gap-2">
              {SWATCH_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => {
                    setColor(swatch);
                    setActivePopover('none');
                  }}
                  aria-label={`Color ${swatch}`}
                  style={{ backgroundColor: swatch }}
                  className={`w-11 h-11 rounded-full border transition-transform ${
                    color.toLowerCase() === swatch.toLowerCase()
                      ? 'scale-105 ring-2 ring-offset-2 ring-[#203151] dark:ring-[#FFCB15] dark:ring-offset-[#1E1E1E] border-transparent'
                      : 'border-[#203151]/20 dark:border-white/25'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#203151]/10 dark:border-white/10">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <span>Custom</span>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
              <span className="text-xs font-mono tabular-nums text-[#203151]/65 dark:text-[#F4F0E8]/65 uppercase">
                {color}
              </span>
            </div>
            {lastBrush === 'marker' && tool === 'marker' && (
              <div className="space-y-1 pt-1 border-t border-[#203151]/10 dark:border-white/10">
                <div className="flex justify-between text-xs">
                  <span>Marker opacity</span>
                  <span className="tabular-nums">{Math.round(markerOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.05}
                  value={markerOpacity}
                  onChange={(e) => setMarkerOpacity(Number(e.target.value))}
                  className="w-full accent-[#203151] dark:accent-[#FFCB15]"
                />
              </div>
            )}
          </div>
        )}

        {activePopover === 'size' && (
          <div className="sm:pointer-events-auto absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[min(290px,calc(100vw-24px))] rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-3.5 space-y-3 z-40">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>{tool === 'eraser' ? 'Eraser size' : 'Stroke size'}</span>
              <span className="tabular-nums">{activeSize}px</span>
            </div>
            <div className="h-12 rounded-xl bg-[#F7F3EB] dark:bg-[#121212] flex items-center justify-center">
              <div
                className="rounded-full border border-[#203151]/20 dark:border-white/25"
                style={{
                  width: Math.max(4, Math.min(44, activeSize)),
                  height: Math.max(4, Math.min(44, activeSize)),
                  backgroundColor: tool === 'eraser' ? 'transparent' : color,
                }}
              />
            </div>
            <input
              type="range"
              min={tool === 'eraser' ? 10 : 2}
              max={tool === 'eraser' ? 96 : 36}
              step={1}
              value={activeSize}
              onChange={(e) => setActiveSize(Number(e.target.value))}
              className="w-full accent-[#203151] dark:accent-[#FFCB15]"
            />
          </div>
        )}

        {activePopover === 'layers' && (() => {
          const activeLayerIdx = layers.findIndex((l) => l.id === activeLayerId);
          const activeLayer = layers[activeLayerIdx] || layers[0];
          const displayLayers = [...layers].reverse();
          return (
            <div className="sm:pointer-events-auto absolute bottom-[calc(100%+8px)] right-2 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 w-[min(340px,calc(100vw-16px))] rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 shadow-xl p-3 space-y-2.5 z-40">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <span>Layers</span>
                  <span className="text-xs font-normal text-[#203151]/60 dark:text-[#F4F0E8]/60 tabular-nums">
                    · {layers.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddLayer}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {activeLayer && (
                <div className="space-y-1 pb-2 border-b border-[#203151]/10 dark:border-white/10">
                  <div className="flex justify-between text-xs text-[#203151]/75 dark:text-[#F4F0E8]/75">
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
                    className="w-full accent-[#203151] dark:accent-[#FFCB15]"
                  />
                </div>
              )}

              <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                {displayLayers.map((layer) => {
                  const stackIndex = layers.findIndex((l) => l.id === layer.id);
                  const isActive = layer.id === activeLayerId;
                  const canMoveUp = stackIndex < layers.length - 1;
                  const canMoveDown = stackIndex > 0;
                  return (
                    <div
                      key={layer.id}
                      onClick={() => setActiveLayerId(layer.id)}
                      className={`min-h-[44px] px-1.5 rounded-xl flex items-center gap-1 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A] ring-1 ring-[#203151]/25 dark:ring-[#FFCB15]/45'
                          : 'hover:bg-[#F7F3EB] dark:hover:bg-[#252525]'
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
                        className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                      >
                        {layer.visible ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <EyeOff className="w-4 h-4 opacity-40" />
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
                        className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                      >
                        {layer.locked ? (
                          <Lock className="w-4 h-4 text-[#9E473E] dark:text-[#FFCB15]" />
                        ) : (
                          <Unlock className="w-4 h-4 opacity-40" />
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
                            className="w-full px-1.5 py-0.5 rounded bg-[#FFFDF9] dark:bg-[#121212] border border-[#203151]/30 dark:border-[#FFCB15]/50 text-xs font-medium focus:outline-none"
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
                          className="min-w-[28px] min-h-[32px] rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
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
                          className="min-w-[28px] min-h-[32px] rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#203151]/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={handleDuplicateLayer}
                  className="min-h-[36px] px-2 rounded-lg text-xs font-medium bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:opacity-90 flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  disabled={activeLayerIdx <= 0}
                  onClick={handleMergeDown}
                  className="min-h-[36px] px-2 rounded-lg text-xs font-medium bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:opacity-90 disabled:opacity-35 whitespace-nowrap"
                >
                  Merge down
                </button>
                <button
                  type="button"
                  disabled={layers.length <= 1}
                  onClick={handleDeleteLayer}
                  className="min-h-[36px] px-2 rounded-lg text-xs font-medium text-[#9E473E] dark:text-[#f0a193] bg-[#F7F3EB] dark:bg-[#2A2A2A] hover:bg-[#9E473E]/10 disabled:opacity-35 flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          );
        })()}

        <div className="sm:pointer-events-auto flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar max-w-full sm:px-2 sm:py-1.5 sm:rounded-2xl sm:bg-[#FFFDF9] sm:dark:bg-[#1E1E1E] sm:border sm:border-[#203151]/12 sm:dark:border-white/12 sm:shadow-lg">
          <button
            type="button"
            onClick={() => {
              if (isBrushTool(tool)) {
                setActivePopover((p) => (p === 'brush' ? 'none' : 'brush'));
              } else {
                setTool(lastBrush);
                setActivePopover('brush');
              }
            }}
            aria-label="Brush selector"
            title="Brushes (Pen, Marker, Brush)"
            className={`${toolBtnBase} ${isBrushTool(tool) ? toolBtnActive : toolBtnIdle}`}
          >
            <ActiveBrushIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('eraser');
              setActivePopover('none');
            }}
            aria-label="Eraser"
            title="Eraser"
            className={`${toolBtnBase} ${tool === 'eraser' ? toolBtnActive : toolBtnIdle}`}
          >
            <Eraser className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isShapeTool(tool)) {
                setActivePopover((p) => (p === 'shape' ? 'none' : 'shape'));
              } else {
                setTool(lastShape);
                setActivePopover('shape');
              }
            }}
            aria-label="Shapes"
            title="Shapes (Line, Arrow, Box, Oval)"
            className={`${toolBtnBase} ${isShapeTool(tool) ? toolBtnActive : toolBtnIdle}`}
          >
            <ActiveShapeIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('text');
              setActivePopover('none');
            }}
            aria-label="Text tool"
            title="Add text"
            className={`${toolBtnBase} ${tool === 'text' ? toolBtnActive : toolBtnIdle}`}
          >
            <Type className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('pan');
              setActivePopover('none');
            }}
            aria-label="Pan canvas"
            title="Pan canvas (or hold Space)"
            className={`${toolBtnBase} ${tool === 'pan' ? toolBtnActive : toolBtnIdle}`}
          >
            <Hand className="w-5 h-5" />
          </button>

          <div className="w-px h-7 bg-[#203151]/12 dark:bg-white/12 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'color' ? 'none' : 'color'))}
            aria-label="Color picker"
            title="Color"
            className={`${toolBtnBase} ${
              activePopover === 'color'
                ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A]'
                : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <span
              className="w-6 h-6 rounded-full border-2 border-[#203151]/25 dark:border-white/35"
              style={{ backgroundColor: color }}
            />
          </button>

          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'size' ? 'none' : 'size'))}
            aria-label="Brush or eraser size"
            title="Stroke size"
            className={`${toolBtnBase} ${
              activePopover === 'size'
                ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A]'
                : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <span
              className="rounded-full bg-[#203151] dark:bg-[#F4F0E8]"
              style={{
                width: Math.max(5, Math.min(20, Math.round(activeSize * 0.65))),
                height: Math.max(5, Math.min(20, Math.round(activeSize * 0.65))),
              }}
            />
          </button>

          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'layers' ? 'none' : 'layers'))}
            aria-label="Layers"
            title={`Layers (${layers.length})`}
            className={`${toolBtnBase} relative ${
              activePopover === 'layers'
                ? 'bg-[#EFE9DC] dark:bg-[#2A2A2A]'
                : 'hover:bg-[#EFE9DC] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <Layers className="w-5 h-5" />
          </button>
        </div>
      </div>
      )}

      {/* Discard Confirmation Dialog */}
      {confirmDiscard && (
        <div className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Discard drawing?</h2>
              <p className="text-sm text-[#203151]/70 dark:text-[#F4F0E8]/70">
                Your unsaved sketch will be lost if you close now.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[40px] px-4 rounded-xl text-sm font-medium bg-[#EFE9DC] dark:bg-[#2A2A2A]"
              >
                Keep drawing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl text-sm font-semibold bg-[#9E473E] text-[#FFFDF9]"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Canvas Confirmation Dialog */}
      {confirmClear && (
        <div className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/12 dark:border-white/12 p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                Clear {layers.find((l) => l.id === activeLayerId)?.name || 'layer'}?
              </h2>
              <p className="text-sm text-[#203151]/70 dark:text-[#F4F0E8]/70">
                Only the active layer will be cleared. You can undo right after.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-4 rounded-xl text-sm font-medium bg-[#EFE9DC] dark:bg-[#2A2A2A]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="min-h-[40px] px-4 rounded-xl text-sm font-semibold bg-[#9E473E] text-[#FFFDF9]"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
