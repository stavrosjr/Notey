import {
  Circle,
  CornerDownRight,
  Diamond,
  MessageSquare,
  MoveHorizontal,
  MoveUpRight,
  RectangleHorizontal,
  Square,
  Triangle,
} from 'lucide-react';
import type {
  DesignArrowHeadMode,
  DesignDraftAsset,
  DesignShapeKind,
  SerializedDrawingOp,
} from '../types/notey';

export type ShapeCategory = 'basics' | 'builds' | 'my_shapes';
export type BuildShapeSubgroup = 'structural' | 'architectural' | 'services';

export interface ShapeDefinition {
  id: DesignShapeKind;
  label: string;
  title: string;
  category: Exclude<ShapeCategory, 'my_shapes'>;
  subgroup?: BuildShapeSubgroup;
  defaultSize: { w: number; h: number };
  lineLike?: boolean;
  fillable?: boolean;
  labelable?: boolean;
  labelPlaceholder?: string;
  legacy?: boolean;
}

export const SHAPE_CATEGORIES: ReadonlyArray<{ id: ShapeCategory; label: string }> = [
  { id: 'basics', label: 'Basics' },
  { id: 'builds', label: 'Builds' },
  { id: 'my_shapes', label: 'My Shapes' },
];

export const BUILD_SUBGROUPS: ReadonlyArray<{ id: BuildShapeSubgroup; label: string }> = [
  { id: 'structural', label: 'Timber & Structural' },
  { id: 'architectural', label: 'Arch.' },
  { id: 'services', label: 'Services' },
];

export const SHAPE_CATALOG: ReadonlyArray<ShapeDefinition> = [
  // Basics
  { id: 'rect', label: 'Rect', title: 'Rectangle', category: 'basics', defaultSize: { w: 220, h: 140 }, fillable: true },
  { id: 'rounded_rect', label: 'Rounded', title: 'Rounded rectangle', category: 'basics', defaultSize: { w: 220, h: 140 }, fillable: true },
  { id: 'circle', label: 'Circle', title: 'Circle / Ellipse', category: 'basics', defaultSize: { w: 160, h: 160 }, fillable: true },
  { id: 'triangle', label: 'Triangle', title: 'Triangle', category: 'basics', defaultSize: { w: 180, h: 150 }, fillable: true },
  { id: 'diamond', label: 'Diamond', title: 'Diamond', category: 'basics', defaultSize: { w: 160, h: 160 }, fillable: true },
  { id: 'line', label: 'Line', title: 'Line', category: 'basics', defaultSize: { w: 200, h: 0 }, lineLike: true, fillable: false },
  { id: 'arrow', label: 'Arrow', title: 'Arrow', category: 'basics', defaultSize: { w: 200, h: 0 }, lineLike: true, fillable: false },
  { id: 'elbow_connector', label: 'Elbow', title: 'Elbow / curved connector', category: 'basics', defaultSize: { w: 180, h: 120 }, lineLike: true, fillable: false },
  {
    id: 'callout_bubble',
    label: 'Callout',
    title: 'Callout bubble',
    category: 'basics',
    defaultSize: { w: 240, h: 110 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. Check clearance · 50 mm',
  },

  // Builds — Structural (UK conventions)
  { id: 'post_pillar', label: 'Post', title: 'Post / Pillar (plan)', category: 'builds', subgroup: 'structural', defaultSize: { w: 96, h: 96 }, fillable: true },
  {
    id: 'beam_rafter',
    label: 'Beam',
    title: 'Beam / Rafter / RSJ',
    category: 'builds',
    subgroup: 'structural',
    defaultSize: { w: 340, h: 68 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. C24 47×150 · 400 OC',
  },
  { id: 'stud_wall', label: 'Studwork', title: 'UK timber stud segment', category: 'builds', subgroup: 'structural', defaultSize: { w: 360, h: 160 }, fillable: true },
  { id: 'l_bracket', label: 'L-Bracket', title: 'L-Bracket / Angle cleat', category: 'builds', subgroup: 'structural', defaultSize: { w: 160, h: 160 }, fillable: true },
  { id: 'diagonal_brace', label: 'Brace', title: 'Diagonal brace', category: 'builds', subgroup: 'structural', defaultSize: { w: 220, h: 160 }, fillable: true },
  {
    id: 'sheet_panel',
    label: 'Board',
    title: 'Sheet / Plasterboard / Ply panel',
    category: 'builds',
    subgroup: 'structural',
    defaultSize: { w: 240, h: 140 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. 12.5 mm Plasterboard · 2400×1200',
  },
  { id: 'footing_anchor', label: 'Footing', title: 'Pad footing / Anchor', category: 'builds', subgroup: 'structural', defaultSize: { w: 160, h: 160 }, fillable: true },

  // Builds — Architectural (UK BS conventions)
  {
    id: 'wall_segment',
    label: 'Wall',
    title: 'Masonry / Cavity wall segment',
    category: 'builds',
    subgroup: 'architectural',
    defaultSize: { w: 360, h: 48 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. 300 mm Cavity Wall',
  },
  { id: 'door_swing', label: 'Door', title: 'Door swing (plan)', category: 'builds', subgroup: 'architectural', defaultSize: { w: 160, h: 160 }, fillable: false },
  { id: 'window_frame', label: 'Window', title: 'Window frame (plan)', category: 'builds', subgroup: 'architectural', defaultSize: { w: 240, h: 64 }, fillable: true },
  { id: 'archway_opening', label: 'Archway', title: 'Archway / Structural opening', category: 'builds', subgroup: 'architectural', defaultSize: { w: 220, h: 64 }, fillable: false },
  { id: 'steps_stairs', label: 'Stairs', title: 'Steps / Staircase (plan)', category: 'builds', subgroup: 'architectural', defaultSize: { w: 180, h: 280 }, fillable: true },
  {
    id: 'footprint_zone',
    label: 'Zone',
    title: 'Footprint / Room zone',
    category: 'builds',
    subgroup: 'architectural',
    defaultSize: { w: 320, h: 220 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. Kitchen · 4.2 × 3.8 m',
  },

  // Builds — Services & Hardware (UK BS 1363 & metric)
  { id: 'outlet', label: 'UK Socket', title: 'UK BS 1363 twin socket / switch', category: 'builds', subgroup: 'services', defaultSize: { w: 146, h: 86 }, fillable: true },
  { id: 'cable_conduit', label: 'Junction', title: 'Junction box / Conduit', category: 'builds', subgroup: 'services', defaultSize: { w: 180, h: 88 }, fillable: true },
  { id: 'light_fixture', label: 'Light', title: 'Ceiling light / Downlight', category: 'builds', subgroup: 'services', defaultSize: { w: 104, h: 104 }, fillable: true },
  {
    id: 'mounting_plate',
    label: 'Mount',
    title: 'Steel mounting / Fixing plate',
    category: 'builds',
    subgroup: 'services',
    defaultSize: { w: 160, h: 120 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. M10 bolts · 120×80 mm',
  },
  {
    id: 'cutout_marker',
    label: 'Pipe',
    title: 'Pipe / Soil stack / Cutout marker',
    category: 'builds',
    subgroup: 'services',
    defaultSize: { w: 132, h: 132 },
    fillable: true,
    labelable: true,
    labelPlaceholder: 'e.g. Ø110 mm soil pipe',
  },

  // Legacy shapes kept for full backward compatibility with saved designs
  { id: 'double_arrow', label: 'Span', title: 'Double arrow', category: 'basics', defaultSize: { w: 200, h: 0 }, lineLike: true, fillable: false, legacy: true },
  { id: 'dashed_line', label: 'Dashed', title: 'Dashed line', category: 'basics', defaultSize: { w: 200, h: 0 }, lineLike: true, fillable: false, legacy: true },
  { id: 'shelf_unit', label: 'Shelves', title: 'Shelf unit', category: 'builds', subgroup: 'structural', defaultSize: { w: 240, h: 280 }, fillable: true, legacy: true },
  { id: 'cabinet_doors', label: 'Cabinet', title: 'Cabinet doors', category: 'builds', subgroup: 'structural', defaultSize: { w: 240, h: 180 }, fillable: true, legacy: true },
  { id: 'tv_screen', label: 'TV / Screen', title: 'TV / Screen', category: 'builds', subgroup: 'services', defaultSize: { w: 320, h: 190 }, fillable: true, legacy: true },
  { id: 'soundbar', label: 'Soundbar', title: 'Soundbar', category: 'builds', subgroup: 'services', defaultSize: { w: 280, h: 52 }, fillable: true, legacy: true },
  { id: 'speaker', label: 'Speaker', title: 'Speaker', category: 'builds', subgroup: 'services', defaultSize: { w: 110, h: 160 }, fillable: true, legacy: true },
  { id: 'router_hub', label: 'AV / Hub', title: 'AV / Router hub', category: 'builds', subgroup: 'services', defaultSize: { w: 180, h: 96 }, fillable: true, legacy: true },
];

const SHAPE_MAP = new Map<DesignShapeKind, ShapeDefinition>(
  SHAPE_CATALOG.map((def) => [def.id, def])
);

export const SHAPE_TOOL_SET = new Set<string>(SHAPE_CATALOG.map((s) => s.id));

const RECENT_SHAPES_KEY = 'notey_drawing_recent_shapes_v1';
const MAX_RECENT_SHAPES = 6;
const DEFAULT_RECENT_SHAPES: DesignShapeKind[] = ['rect', 'circle', 'arrow', 'line', 'callout_bubble'];

export function getShapeDefinition(id: DesignShapeKind): ShapeDefinition | undefined {
  return SHAPE_MAP.get(id);
}

export function getPickerShapesForCategory(
  category: Exclude<ShapeCategory, 'my_shapes'>
): ShapeDefinition[] {
  return SHAPE_CATALOG.filter((s) => !s.legacy && s.category === category);
}

export function getPickerShapesForBuildSubgroup(subgroup: BuildShapeSubgroup): ShapeDefinition[] {
  return SHAPE_CATALOG.filter((s) => !s.legacy && s.category === 'builds' && s.subgroup === subgroup);
}

export function isLineLikeShape(tool: DesignShapeKind): boolean {
  return Boolean(SHAPE_MAP.get(tool)?.lineLike);
}

export function isArrowShapeTool(tool: DesignShapeKind): boolean {
  return tool === 'arrow' || tool === 'double_arrow' || tool === 'elbow_connector';
}

export const ARROW_HEAD_MODES: ReadonlyArray<{
  id: DesignArrowHeadMode;
  label: string;
  title: string;
}> = [
  { id: 'end', label: 'End', title: 'Arrowhead at end' },
  { id: 'both', label: 'Both', title: 'Arrowheads at both ends' },
  { id: 'start', label: 'Start', title: 'Arrowhead at start' },
];

export function renderArrowHeadModeGlyphSvg(mode: DesignArrowHeadMode) {
  if (mode === 'both') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <line x1="5" y1="12" x2="19" y2="12" />
        <polyline points="8.5 8 4 12 8.5 16" />
        <polyline points="15.5 8 20 12 15.5 16" />
      </svg>
    );
  }
  if (mode === 'start') {
    return (
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <line x1="5" y1="12" x2="20" y2="12" />
        <polyline points="9.5 7.5 4.5 12 9.5 16.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="12" x2="19" y2="12" />
      <polyline points="14.5 7.5 19.5 12 14.5 16.5" />
    </svg>
  );
}

export function isFillableShapeTool(tool: DesignShapeKind): boolean {
  const def = SHAPE_MAP.get(tool);
  if (!def) return false;
  return def.fillable !== false && !def.lineLike;
}

export function isLabelableShapeTool(tool: DesignShapeKind): boolean {
  return Boolean(SHAPE_MAP.get(tool)?.labelable);
}

export function getShapeLabelPlaceholder(tool: DesignShapeKind): string {
  return SHAPE_MAP.get(tool)?.labelPlaceholder || 'e.g. 2400 mm · Note';
}

export function getDefaultStampSize(tool: DesignShapeKind): { w: number; h: number } {
  return SHAPE_MAP.get(tool)?.defaultSize ?? { w: 200, h: 140 };
}

export function loadRecentShapes(): DesignShapeKind[] {
  if (typeof window === 'undefined') return [...DEFAULT_RECENT_SHAPES];
  try {
    const raw = window.localStorage.getItem(RECENT_SHAPES_KEY);
    if (!raw) return [...DEFAULT_RECENT_SHAPES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_RECENT_SHAPES];
    const valid = parsed.filter(
      (x): x is DesignShapeKind => typeof x === 'string' && SHAPE_TOOL_SET.has(x)
    );
    return valid.length > 0 ? valid.slice(0, MAX_RECENT_SHAPES) : [...DEFAULT_RECENT_SHAPES];
  } catch {
    return [...DEFAULT_RECENT_SHAPES];
  }
}

export function persistRecentShape(
  prev: DesignShapeKind[],
  shape: DesignShapeKind
): DesignShapeKind[] {
  const next = [shape, ...prev.filter((id) => id !== shape)].slice(0, MAX_RECENT_SHAPES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SHAPES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
  return next;
}

export function renderShapeGlyphSvg(id: DesignShapeKind, sizeClass = 'w-[18px] h-[18px]') {
  const cls = `${sizeClass} shrink-0`;
  switch (id) {
    case 'line':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <line x1="5" y1="19" x2="19" y2="5" />
        </svg>
      );
    case 'arrow':
      return <MoveUpRight className={cls} strokeWidth={1.75} />;
    case 'elbow_connector':
      return <CornerDownRight className={cls} strokeWidth={1.75} />;
    case 'callout_bubble':
      return <MessageSquare className={cls} strokeWidth={1.75} />;
    case 'double_arrow':
      return <MoveHorizontal className={cls} strokeWidth={1.75} />;
    case 'dashed_line':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeDasharray="3 3">
          <line x1="4" y1="12" x2="20" y2="12" />
        </svg>
      );
    case 'rect':
      return <Square className={cls} strokeWidth={1.75} />;
    case 'rounded_rect':
      return <RectangleHorizontal className={cls} strokeWidth={1.75} />;
    case 'circle':
      return <Circle className={cls} strokeWidth={1.75} />;
    case 'triangle':
      return <Triangle className={cls} strokeWidth={1.75} />;
    case 'diamond':
      return <Diamond className={cls} strokeWidth={1.75} />;
    case 'post_pillar':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="5" y="5" width="14" height="14" />
          <line x1="5" y1="5" x2="19" y2="19" strokeWidth="1.3" />
          <line x1="19" y1="5" x2="5" y2="19" strokeWidth="1.3" />
        </svg>
      );
    case 'beam_rafter':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="3" y="8" width="18" height="8" />
          <line x1="3" y1="10.4" x2="21" y2="10.4" strokeWidth="1.15" />
          <line x1="3" y1="13.6" x2="21" y2="13.6" strokeWidth="1.15" />
        </svg>
      );
    case 'stud_wall':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="3" y="6" width="18" height="12" />
          <line x1="9" y1="6" x2="9" y2="18" />
          <line x1="15" y1="6" x2="15" y2="18" />
        </svg>
      );
    case 'l_bracket':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <path d="M5 4 H9 V15 H20 V19 H5 Z" />
        </svg>
      );
    case 'diagonal_brace':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="4" y="6" width="16" height="12" />
          <line x1="4" y1="18" x2="20" y2="6" strokeWidth="1.75" />
        </svg>
      );
    case 'sheet_panel':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="4" y="5" width="16" height="14" />
          <line x1="4" y1="5" x2="20" y2="19" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
          <line x1="20" y1="5" x2="4" y2="19" strokeWidth="1.1" strokeDasharray="2.5 2.5" />
        </svg>
      );
    case 'footing_anchor':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" strokeDasharray="3 2" />
          <rect x="8.5" y="8.5" width="7" height="7" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'wall_segment':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="2.5" y="8" width="19" height="8" />
          <line x1="2.5" y1="12" x2="21.5" y2="12" strokeWidth="1.1" strokeDasharray="2 2" />
          <line x1="7" y1="8" x2="5" y2="12" strokeWidth="1.1" />
          <line x1="12" y1="8" x2="10" y2="12" strokeWidth="1.1" />
          <line x1="17" y1="8" x2="15" y2="12" strokeWidth="1.1" />
        </svg>
      );
    case 'door_swing':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <line x1="5" y1="19" x2="5" y2="5" />
          <path d="M 5 5 A 14 14 0 0 1 19 19" strokeDasharray="2.5 2.5" />
          <line x1="5" y1="19" x2="19" y2="19" strokeWidth="1.2" />
        </svg>
      );
    case 'window_frame':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="3" y="8" width="18" height="8" />
          <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1.25" />
          <line x1="12" y1="8" x2="12" y2="16" strokeWidth="1.25" />
        </svg>
      );
    case 'archway_opening':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <line x1="4" y1="7" x2="4" y2="17" />
          <line x1="20" y1="7" x2="20" y2="17" />
          <line x1="4" y1="9" x2="20" y2="9" strokeDasharray="2.5 2.5" strokeWidth="1.35" />
          <line x1="4" y1="15" x2="20" y2="15" strokeDasharray="2.5 2.5" strokeWidth="1.35" />
        </svg>
      );
    case 'steps_stairs':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="5" y="3.5" width="14" height="17" />
          <line x1="5" y1="7.7" x2="19" y2="7.7" strokeWidth="1.15" />
          <line x1="5" y1="12" x2="19" y2="12" strokeWidth="1.15" />
          <line x1="5" y1="16.3" x2="19" y2="16.3" strokeWidth="1.15" />
          <line x1="12" y1="19" x2="12" y2="5.5" strokeWidth="1.35" />
          <polyline points="9.5 8 12 5.5 14.5 8" strokeWidth="1.35" />
        </svg>
      );
    case 'footprint_zone':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeDasharray="3 2.5">
          <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" />
        </svg>
      );
    case 'outlet':
      // UK BS 1363 twin 3-pin switched socket faceplate
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <rect x="2.5" y="6.5" width="19" height="11" rx="1.8" />
          <line x1="7.5" y1="9.6" x2="7.5" y2="11.6" strokeWidth="1.35" />
          <line x1="5.4" y1="14" x2="6.8" y2="14" strokeWidth="1.35" />
          <line x1="8.2" y1="14" x2="9.6" y2="14" strokeWidth="1.35" />
          <line x1="16.5" y1="9.6" x2="16.5" y2="11.6" strokeWidth="1.35" />
          <line x1="14.4" y1="14" x2="15.8" y2="14" strokeWidth="1.35" />
          <line x1="17.2" y1="14" x2="18.6" y2="14" strokeWidth="1.35" />
          <rect x="11.2" y="9.8" width="1.6" height="2" rx="0.3" strokeWidth="1" />
        </svg>
      );
    case 'cable_conduit':
      // UK junction box & conduit entry
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <rect x="7" y="7" width="10" height="10" rx="1.5" />
          <line x1="2.5" y1="12" x2="7" y2="12" />
          <line x1="17" y1="12" x2="21.5" y2="12" />
          <line x1="12" y1="3" x2="12" y2="7" strokeDasharray="2 1.8" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'light_fixture':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <circle cx="12" cy="12" r="5.5" />
          <line x1="12" y1="3" x2="12" y2="5.5" />
          <line x1="12" y1="18.5" x2="12" y2="21" />
          <line x1="3" y1="12" x2="5.5" y2="12" />
          <line x1="18.5" y1="12" x2="21" y2="12" />
          <line x1="7.8" y1="7.8" x2="16.2" y2="16.2" strokeWidth="1.25" />
          <line x1="16.2" y1="7.8" x2="7.8" y2="16.2" strokeWidth="1.25" />
        </svg>
      );
    case 'mounting_plate':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" />
          <circle cx="7" cy="9" r="1.1" fill="currentColor" />
          <circle cx="17" cy="9" r="1.1" fill="currentColor" />
          <circle cx="7" cy="15" r="1.1" fill="currentColor" />
          <circle cx="17" cy="15" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'cutout_marker':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <circle cx="12" cy="12" r="6.5" strokeDasharray="3 2.2" />
          <line x1="3.5" y1="12" x2="20.5" y2="12" strokeWidth="1.2" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" strokeWidth="1.2" />
        </svg>
      );
    case 'shelf_unit':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="5" y="4" width="14" height="16" />
          <line x1="5" y1="9.3" x2="19" y2="9.3" />
          <line x1="5" y1="14.7" x2="19" y2="14.7" />
        </svg>
      );
    case 'cabinet_doors':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="4" y="5" width="16" height="14" />
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="10" y1="10" x2="10" y2="14" />
          <line x1="14" y1="10" x2="14" y2="14" />
        </svg>
      );
    case 'tv_screen':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="12" rx="1" />
          <rect x="5" y="7" width="14" height="8" strokeWidth="1.15" />
          <line x1="9" y1="19" x2="15" y2="19" />
        </svg>
      );
    case 'soundbar':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75">
          <rect x="2.5" y="9" width="19" height="6" rx="2.5" />
          <circle cx="7" cy="12" r="1" fill="currentColor" />
          <circle cx="12" cy="12" r="1" fill="currentColor" />
          <circle cx="17" cy="12" r="1" fill="currentColor" />
        </svg>
      );
    case 'speaker':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="7" y="4" width="10" height="16" rx="1.5" />
          <circle cx="12" cy="8.5" r="1.5" />
          <circle cx="12" cy="14.5" r="2.5" />
        </svg>
      );
    case 'router_hub':
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <rect x="4" y="11" width="16" height="8" rx="1.5" />
          <line x1="8" y1="11" x2="8" y2="6" />
          <line x1="16" y1="11" x2="16" y2="6" />
          <circle cx="8" cy="15" r="1" fill="currentColor" />
          <circle cx="12" cy="15" r="1" fill="currentColor" />
        </svg>
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Local "My Shapes" Stash & Sanitized SVG Importer (Zero Firestore Bloat)    */
/* -------------------------------------------------------------------------- */

export type MyShapeItem =
  | {
      id: string;
      name: string;
      kind: 'assembly';
      width: number;
      height: number;
      previewSvgDataUrl: string;
      ops: SerializedDrawingOp[];
      assets?: Record<string, DesignDraftAsset>;
      createdAt: number;
    }
  | {
      id: string;
      name: string;
      kind: 'svg';
      width: number;
      height: number;
      svgMarkup: string;
      previewSvgDataUrl: string;
      createdAt: number;
    };

export const MY_SHAPES_STORAGE_KEY = 'notey_drawing_my_shapes_v1';
export const MAX_MY_SHAPES = 30;
export const MAX_SVG_INPUT_CHARS = 60_000;
const MAX_MY_SHAPES_STORAGE_CHARS = 1_800_000;

const ALLOWED_SVG_TAGS = new Set<string>([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'pattern',
  'title',
  'desc',
]);

const ALLOWED_SVG_ATTRS = new Set<string>([
  'xmlns',
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'dx',
  'dy',
  'transform',
  'preserveaspectratio',
  'clip-path',
  'mask',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'opacity',
  'color',
  'stop-color',
  'stop-opacity',
  'offset',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'patternunits',
  'clippathunits',
  'maskunits',
  'maskcontentunits',
  'id',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'xml:space',
]);

const URL_BEARING_ATTRS = new Set<string>(['fill', 'stroke', 'clip-path', 'mask']);

function isSafeSvgAttrValue(attrLower: string, value: string): boolean {
  const lowered = value.trim().toLowerCase();
  if (
    lowered.includes('javascript:') ||
    lowered.includes('vbscript:') ||
    lowered.includes('data:') ||
    lowered.includes('http:') ||
    lowered.includes('https:') ||
    lowered.includes('expression(') ||
    lowered.includes('@import')
  ) {
    return false;
  }
  if (URL_BEARING_ATTRS.has(attrLower) && lowered.includes('url(')) {
    return /^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(value.trim());
  }
  return true;
}

function parseSvgLength(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^([+-]?\d*\.?\d+)\s*(px|mm|cm|in|pt|pc|em|rem)?$/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] || 'px').toLowerCase();
  const factor =
    unit === 'mm'
      ? 3.7795
      : unit === 'cm'
      ? 37.795
      : unit === 'in'
      ? 96
      : unit === 'pt'
      ? 96 / 72
      : unit === 'pc'
      ? 16
      : unit === 'em' || unit === 'rem'
      ? 16
      : 1;
  return num * factor;
}

export function svgMarkupToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

export function sanitizeAndNormalizeSvg(
  rawMarkup: string
):
  | {
      ok: true;
      svgMarkup: string;
      dataUrl: string;
      width: number;
      height: number;
      viewBox: string;
    }
  | { ok: false; error: string } {
  const trimmed = rawMarkup.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste SVG markup or choose a .svg file.' };
  }
  if (trimmed.length > MAX_SVG_INPUT_CHARS) {
    return { ok: false, error: 'SVG is too large (max 60 KB).' };
  }
  if (/<!\s*(doctype|entity)/i.test(trimmed)) {
    return { ok: false, error: 'SVG DTD/ENTITY declarations are not allowed.' };
  }
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return { ok: false, error: 'SVG parsing is unavailable in this browser.' };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    return { ok: false, error: 'Could not parse SVG markup. Check for unclosed tags.' };
  }

  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg') {
    return { ok: false, error: 'Markup must start with a valid <svg> root element.' };
  }

  const sanitizeNode = (node: Element, parent: Element) => {
    const tag = node.localName.toLowerCase();
    if (!ALLOWED_SVG_TAGS.has(tag)) {
      node.remove();
      return;
    }
    const attrs = Array.from(node.attributes);
    for (const attr of attrs) {
      const nameLower = attr.name.toLowerCase();
      if (
        nameLower.startsWith('on') ||
        !ALLOWED_SVG_ATTRS.has(nameLower) ||
        !isSafeSvgAttrValue(nameLower, attr.value)
      ) {
        node.removeAttribute(attr.name);
      }
    }
    const children = Array.from(node.children);
    for (const child of children) {
      sanitizeNode(child, node);
    }
    if (tag === 'defs' && node.children.length === 0) {
      parent.removeChild(node);
    }
  };

  // Sanitize root attributes
  for (const attr of Array.from(root.attributes)) {
    const nameLower = attr.name.toLowerCase();
    if (
      nameLower.startsWith('on') ||
      !ALLOWED_SVG_ATTRS.has(nameLower) ||
      !isSafeSvgAttrValue(nameLower, attr.value)
    ) {
      root.removeAttribute(attr.name);
    }
  }
  for (const child of Array.from(root.children)) {
    sanitizeNode(child, root);
  }

  if (root.children.length === 0 && !root.textContent?.trim()) {
    return { ok: false, error: 'SVG contains no supported drawing shapes.' };
  }

  // Normalize viewBox and explicit width/height for crisp canvas & PNG export
  let minX = 0;
  let minY = 0;
  let vbW = 0;
  let vbH = 0;
  const rawVb = root.getAttribute('viewBox') || root.getAttribute('viewbox');
  if (rawVb) {
    const parts = rawVb
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (
      parts.length === 4 &&
      parts.every((n) => Number.isFinite(n)) &&
      parts[2] > 0 &&
      parts[3] > 0
    ) {
      [minX, minY, vbW, vbH] = parts;
    }
  }

  const parsedW = parseSvgLength(root.getAttribute('width'));
  const parsedH = parseSvgLength(root.getAttribute('height'));
  if (!(vbW > 0 && vbH > 0)) {
    vbW = parsedW || 100;
    vbH = parsedH || 100;
  }

  const viewBox = `${minX} ${minY} ${vbW} ${vbH}`;
  const aspect = vbW / vbH;
  // Normalize stamped canvas size so longer side is 180 units (min 48)
  const targetMax = 180;
  const stampW = Math.max(48, Math.round(aspect >= 1 ? targetMax : targetMax * aspect));
  const stampH = Math.max(48, Math.round(aspect >= 1 ? targetMax / aspect : targetMax));

  // Normalize exported SVG pixel dimensions so rasterization to canvas is always crisp
  const renderMax = 512;
  const renderW = Math.max(16, Math.round(aspect >= 1 ? renderMax : renderMax * aspect));
  const renderH = Math.max(16, Math.round(aspect >= 1 ? renderMax / aspect : renderMax));

  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  root.setAttribute('viewBox', viewBox);
  root.setAttribute('width', String(renderW));
  root.setAttribute('height', String(renderH));
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  const serialized = new XMLSerializer().serializeToString(root);
  if (serialized.length > MAX_SVG_INPUT_CHARS) {
    return { ok: false, error: 'Sanitized SVG exceeds size limit (60 KB).' };
  }

  return {
    ok: true,
    svgMarkup: serialized,
    dataUrl: svgMarkupToDataUrl(serialized),
    width: stampW,
    height: stampH,
    viewBox,
  };
}

function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildAssemblyPreviewSvgDataUrl(
  ops: SerializedDrawingOp[],
  boundsWidth: number,
  boundsHeight: number
): string {
  const safeW = Math.max(1, boundsWidth);
  const safeH = Math.max(1, boundsHeight);
  const pad = Math.max(safeW, safeH) * 0.08;
  const vb = `${-pad} ${-pad} ${safeW + pad * 2} ${safeH + pad * 2}`;
  const sw = Math.max(1.5, Math.min(safeW, safeH) * 0.035);

  const pieces: string[] = [];
  for (const op of ops) {
    if (op.kind === 'clear') continue;
    if (op.kind === 'shape') {
      const x = Math.min(op.x1, op.x2);
      const y = Math.min(op.y1, op.y2);
      const w = Math.abs(op.x2 - op.x1);
      const h = Math.abs(op.y2 - op.y1);
      const stroke = escapeXmlAttr(op.color || '#203151');
      const fill =
        op.fillMode === 'solid'
          ? stroke
          : op.filled || op.fillMode === 'soft'
          ? stroke
          : 'none';
      const fillOp = op.fillMode === 'solid' ? '0.85' : '0.2';
      const rot = op.rotation ? (op.rotation * 180) / Math.PI : 0;
      const cx = (op.x1 + op.x2) / 2;
      const cy = (op.y1 + op.y2) / 2;
      const tf = Math.abs(rot) > 0.1 ? ` transform="rotate(${rot.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"` : '';

      if (op.tool === 'line' || op.tool === 'dashed_line' || op.tool === 'arrow' || op.tool === 'double_arrow') {
        const dash = op.tool === 'dashed_line' ? ` stroke-dasharray="${(sw * 2.5).toFixed(1)} ${(sw * 1.8).toFixed(1)}"` : '';
        pieces.push(
          `<line x1="${op.x1.toFixed(1)}" y1="${op.y1.toFixed(1)}" x2="${op.x2.toFixed(1)}" y2="${op.y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round"${dash}${tf} />`
        );
      } else if (op.tool === 'circle' || op.tool === 'light_fixture' || op.tool === 'cutout_marker') {
        pieces.push(
          `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${Math.max(1, w / 2).toFixed(1)}" ry="${Math.max(1, h / 2).toFixed(1)}" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" fill="${fill}" fill-opacity="${fillOp}"${tf} />`
        );
      } else if (op.tool === 'triangle') {
        pieces.push(
          `<polygon points="${x.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + h).toFixed(1)} ${(x + w).toFixed(1)},${(y + h).toFixed(1)}" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" fill="${fill}" fill-opacity="${fillOp}" stroke-linejoin="round"${tf} />`
        );
      } else if (op.tool === 'diamond') {
        pieces.push(
          `<polygon points="${cx.toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${cy.toFixed(1)}" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" fill="${fill}" fill-opacity="${fillOp}" stroke-linejoin="round"${tf} />`
        );
      } else {
        pieces.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, w).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" stroke="${stroke}" stroke-width="${sw.toFixed(1)}" fill="${fill}" fill-opacity="${fillOp}" stroke-linejoin="round"${tf} />`
        );
      }
    } else if (op.kind === 'dimension') {
      const stroke = escapeXmlAttr(op.color || '#203151');
      pieces.push(
        `<line x1="${op.x1.toFixed(1)}" y1="${op.y1.toFixed(1)}" x2="${op.x2.toFixed(1)}" y2="${op.y2.toFixed(1)}" stroke="${stroke}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-dasharray="${(sw * 2).toFixed(1)} ${(sw * 1.4).toFixed(1)}" />`
      );
    } else if (op.kind === 'stroke' && op.tool !== 'eraser' && op.points.length > 1) {
      const stroke = escapeXmlAttr(op.color || '#203151');
      const step = Math.max(1, Math.floor(op.points.length / 40));
      const pts: string[] = [];
      for (let i = 0; i < op.points.length; i += step) {
        pts.push(`${op.points[i].x.toFixed(1)},${op.points[i].y.toFixed(1)}`);
      }
      const last = op.points[op.points.length - 1];
      pts.push(`${last.x.toFixed(1)},${last.y.toFixed(1)}`);
      pieces.push(
        `<polyline points="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-width="${Math.max(sw, op.size * 0.7).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" />`
      );
    } else if (op.kind === 'text') {
      const fill = escapeXmlAttr(op.color || '#203151');
      const fs = Math.max(10, op.fontSize * 0.9);
      pieces.push(
        `<text x="${op.x.toFixed(1)}" y="${(op.y + fs * 0.85).toFixed(1)}" fill="${fill}" font-size="${fs.toFixed(1)}" font-family="system-ui,sans-serif" font-weight="700">${escapeXmlAttr(op.text.slice(0, 12))}</text>`
      );
    } else if (op.kind === 'image') {
      pieces.push(
        `<rect x="${op.x.toFixed(1)}" y="${op.y.toFixed(1)}" width="${Math.max(1, op.width).toFixed(1)}" height="${Math.max(1, op.height).toFixed(1)}" stroke="#64748B" stroke-width="${sw.toFixed(1)}" stroke-dasharray="${(sw * 2).toFixed(1)} ${(sw * 1.5).toFixed(1)}" fill="#64748B" fill-opacity="0.12" />`
      );
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="128" height="128" preserveAspectRatio="xMidYMid meet">${pieces.join('')}</svg>`;
  return svgMarkupToDataUrl(svg);
}

export function loadMyShapes(): MyShapeItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MY_SHAPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is MyShapeItem => {
        if (!item || typeof item !== 'object') return false;
        if (typeof item.id !== 'string' || typeof item.name !== 'string') return false;
        if (typeof item.previewSvgDataUrl !== 'string') return false;
        if (item.kind === 'svg') {
          return typeof item.svgMarkup === 'string' && typeof item.width === 'number' && typeof item.height === 'number';
        }
        if (item.kind === 'assembly') {
          return Array.isArray(item.ops) && typeof item.width === 'number' && typeof item.height === 'number';
        }
        return false;
      })
      .slice(0, MAX_MY_SHAPES);
  } catch {
    return [];
  }
}

export function saveMyShapes(items: MyShapeItem[]): { ok: true } | { ok: false; error: string } {
  if (typeof window === 'undefined') return { ok: false, error: 'Storage unavailable.' };
  const trimmed = items.slice(0, MAX_MY_SHAPES);
  try {
    const json = JSON.stringify(trimmed);
    if (json.length > MAX_MY_SHAPES_STORAGE_CHARS) {
      return {
        ok: false,
        error: 'My Shapes local storage limit reached. Delete an older shape to make room.',
      };
    }
    window.localStorage.setItem(MY_SHAPES_STORAGE_KEY, json);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Could not save to device storage (quota full or blocked).',
    };
  }
}

