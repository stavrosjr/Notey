export type PrivacyMode = 'standard' | 'locked' | 'hidden';
export type NotepadsViewMode = 'list' | 'tile';
export type ThemePreference = 'light' | 'dark' | 'system';
export type AutoLockMinutes = 1 | 5 | 15;
export type AttachmentKind = 'image' | 'video' | 'pdf' | 'audio' | 'file';
export type AttachmentSyncStatus = 'synced' | 'queued' | 'uploading' | 'error';
export type NoteSource = 'composer' | 'share_intent' | 'pwa_share';
export type ActiveTab = 'holding' | 'notepads' | 'designs' | 'gallery' | 'search';

export type DesignStatus = 'draft' | 'published';
export type DesignCanvasBackground = 'plain' | 'grid' | 'lined';
export type DesignPaperTone = 'light' | 'dark';

export interface DesignLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface DesignPoint {
  x: number;
  y: number;
  t: number;
}

export type DesignShapeKind =
  // Basic
  | 'rect'
  | 'rounded_rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'elbow_connector'
  | 'callout_bubble'
  // Structural
  | 'post_pillar'
  | 'beam_rafter'
  | 'stud_wall'
  | 'l_bracket'
  | 'diagonal_brace'
  | 'sheet_panel'
  | 'footing_anchor'
  // Architectural
  | 'wall_segment'
  | 'door_swing'
  | 'window_frame'
  | 'archway_opening'
  | 'steps_stairs'
  | 'footprint_zone'
  // Services & Hardware
  | 'outlet'
  | 'cable_conduit'
  | 'light_fixture'
  | 'mounting_plate'
  | 'cutout_marker'
  // Legacy shapes kept for backward compatibility with existing saved drafts
  | 'double_arrow'
  | 'dashed_line'
  | 'shelf_unit'
  | 'cabinet_doors'
  | 'tv_screen'
  | 'soundbar'
  | 'speaker'
  | 'router_hub';

export type DesignShapeFillMode = 'none' | 'soft' | 'hatch' | 'solid';
export type DesignLineStyle = 'solid' | 'dashed' | 'dotted';
export type DesignArrowHeadMode = 'end' | 'both' | 'start';

export type SerializedDrawingOp =
  | {
      kind: 'stroke';
      layerId: string;
      groupId?: string;
      tool: 'pen' | 'marker' | 'brush' | 'eraser';
      color: string;
      size: number;
      lineStyle?: DesignLineStyle;
      opacity: number;
      points: DesignPoint[];
    }
  | {
      kind: 'shape';
      layerId: string;
      groupId?: string;
      rotation?: number;
      tool: DesignShapeKind;
      color: string;
      size: number;
      lineStyle?: DesignLineStyle;
      opacity: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      filled: boolean;
      fillMode?: DesignShapeFillMode;
      arrowHeads?: DesignArrowHeadMode;
      label?: string;
    }
  | {
      kind: 'dimension';
      layerId: string;
      groupId?: string;
      color: string;
      size: number;
      lineStyle?: DesignLineStyle;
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
      align?: 'left' | 'center' | 'right';
      bgStyle?: 'none' | 'solid' | 'translucent';
      fontFamily?: 'outfit' | 'roboto' | 'serif' | 'mono';
      maxWidth?: number;
    }
  | {
      kind: 'image';
      layerId: string;
      groupId?: string;
      rotation?: number;
      assetId: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      kind: 'clear';
      layerId: string;
    };

export interface DesignDraftAsset {
  id: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface DesignDraftPayload {
  id: string;
  ownerUid: string;
  title: string;
  artboardWidth: 1920 | 1280;
  artboardHeight: 1280 | 1600;
  background: DesignCanvasBackground;
  paperTone: DesignPaperTone;
  gridSize: number;
  snapToGrid: boolean;
  angleSnap: boolean;
  buildNotes: string;
  layers: DesignLayer[];
  activeLayerId: string;
  ops: SerializedDrawingOp[];
  redoOps: SerializedDrawingOp[];
  assets: Record<string, DesignDraftAsset>;
  updatedAt: number;
}

export interface DesignDraftLocalRecord {
  id: string;
  ownerUid: string;
  payload: DesignDraftPayload;
  previewBlob?: Blob;
  updatedAt: number;
}

export interface DesignDraftMeta {
  id: string;
  ownerUid: string;
  title: string;
  status: DesignStatus;
  artboardWidth: 1920 | 1280;
  artboardHeight: 1280 | 1600;
  layerCount: number;
  layerNames: string[];
  buildNotes: string;
  driveSidecarFileId?: string;
  drivePreviewFileId?: string;
  publishedNotepadId?: string;
  publishedNotepadName?: string;
  publishedNoteId?: string;
  publishedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface VaultSettings {
  ownerUid: string;
  pinHash?: string;
  pinSalt?: string;
  pinIterations?: number;
  autoLockMinutes: AutoLockMinutes;
  lockOnHide: boolean;
  driveFolderId?: string;
  themePreference: ThemePreference;
  createdAt: number;
  updatedAt: number;
}

export interface NotepadSection {
  id: string;
  name: string;
  color?: string;
  sortOrder: number;
}

export interface Notepad {
  id: string;
  ownerUid: string;
  name: string;
  color: string;
  privacyMode: PrivacyMode;
  keepRevisionHistory?: boolean;
  isPinned?: boolean;
  isSystemHolding: boolean;
  sections?: NotepadSection[];
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface NoteAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  driveFileId?: string;
  localQueueId?: string;
  width?: number;
  height?: number;
  syncStatus: AttachmentSyncStatus;
}

export interface NoteRevision {
  text: string;
  savedAt: number;
  kind?: 'edit' | 'restore';
}

export interface NoteItem {
  id: string;
  ownerUid: string;
  notepadId: string;
  sectionId?: string;
  text: string;
  links: string[];
  deadLinks?: string[];
  revisions?: NoteRevision[];
  attachments: NoteAttachment[];
  isPinned?: boolean;
  isImportant?: boolean;
  dateKey: string; // YYYY-MM-DD local date used for single-header date grouping
  source: NoteSource;
  createdAt: number;
  updatedAt: number;
}

export interface QueuedMediaRecord {
  id: string; // localQueueId
  ownerUid: string;
  noteId: string;
  attachmentId: string;
  notepadId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  width?: number;
  height?: number;
  blob: Blob;
  status: 'queued' | 'uploading' | 'error';
  errorMessage?: string;
  attempts: number;
  createdAt: number;
}

export interface IncomingSharePayload {
  title?: string;
  text?: string;
  url?: string;
  files?: File[];
  source: NoteSource;
}
