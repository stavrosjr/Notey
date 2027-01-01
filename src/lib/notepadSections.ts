import {
  generateSafeId,
  MAX_SECTION_NAME_LEN,
  MAX_SECTIONS_PER_NOTEPAD,
} from './constants';
import type { NoteItem, Notepad, NotepadSection, PrivacyMode } from '../types/notey';

export function formatPrivacyLabel(mode: PrivacyMode): string {
  if (mode === 'locked') return 'Locked';
  if (mode === 'hidden') return 'Hidden';
  return 'Standard';
}

export function getPrivacyMismatchWarning(
  sourceMode: PrivacyMode,
  targetMode: PrivacyMode
): string | null {
  if (sourceMode === targetMode) return null;
  const sourceLabel = formatPrivacyLabel(sourceMode);
  const targetLabel = formatPrivacyLabel(targetMode);

  if (sourceMode === 'standard') {
    return `Moving from ${sourceLabel} to ${targetLabel} will require unlocking this notepad to view these notes.`;
  }
  if (targetMode === 'standard') {
    return `Moving from ${sourceLabel} to ${targetLabel} will make these notes visible without a PIN.`;
  }
  return `Moving from ${sourceLabel} to ${targetLabel} will change how these notes are protected and listed.`;
}

function normalizeHex(color: string | undefined): string | undefined {
  return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color.toUpperCase() : undefined;
}

export function dedupeSectionName(
  rawName: string,
  usedLowerNames: Set<string>,
  sourcePadName?: string
): string {
  const base = rawName.trim().slice(0, MAX_SECTION_NAME_LEN) || 'Section';
  if (!usedLowerNames.has(base.toLowerCase())) {
    usedLowerNames.add(base.toLowerCase());
    return base;
  }

  if (sourcePadName) {
    const cleanSource = sourcePadName.trim();
    const suffix = cleanSource ? ` (${cleanSource})` : '';
    if (suffix) {
      const maxBaseLen = Math.max(1, MAX_SECTION_NAME_LEN - suffix.length);
      const candidate = `${base.slice(0, maxBaseLen).trimEnd()}${suffix}`;
      if (!usedLowerNames.has(candidate.toLowerCase())) {
        usedLowerNames.add(candidate.toLowerCase());
        return candidate;
      }
    }
  }

  for (let n = 2; n < 100; n += 1) {
    const suffix = ` (${n})`;
    const maxBaseLen = Math.max(1, MAX_SECTION_NAME_LEN - suffix.length);
    const candidate = `${base.slice(0, maxBaseLen).trimEnd()}${suffix}`;
    if (!usedLowerNames.has(candidate.toLowerCase())) {
      usedLowerNames.add(candidate.toLowerCase());
      return candidate;
    }
  }

  const fallback = `${base.slice(0, Math.max(1, MAX_SECTION_NAME_LEN - 4))}-${Date.now().toString(36).slice(-3)}`;
  usedLowerNames.add(fallback.toLowerCase());
  return fallback;
}

export interface NotepadMergePlan {
  canFit: boolean;
  requiredSlots: number;
  availableSlots: number;
  newSections: NotepadSection[];
  nextTargetSections: NotepadSection[];
  /** Maps source section ID -> target section ID. */
  sectionIdMap: Record<string, string>;
  /** Target section ID for source notes that had no sectionId. */
  unsectionedTargetSectionId: string | null;
  /** First newly created section ID, used to focus the tab when merging a single tab. */
  firstCreatedSectionId: string | null;
  hasUnsectionedNotes: boolean;
}

export function computeNotepadMergePlan(args: {
  sourcePad: Notepad;
  sourceNotes: NoteItem[];
  targetPad: Notepad;
  keepSourceColor: boolean;
}): NotepadMergePlan {
  const { sourcePad, sourceNotes, targetPad, keepSourceColor } = args;
  const targetExisting = targetPad.sections || [];
  const sourceExisting = sourcePad.sections || [];

  const availableSlots = Math.max(0, MAX_SECTIONS_PER_NOTEPAD - targetExisting.length);
  const usedLowerNames = new Set(targetExisting.map((s) => s.name.trim().toLowerCase()));
  const usedIds = new Set(targetExisting.map((s) => s.id));

  const allocateId = (preferredId?: string): string => {
    if (preferredId && /^[a-zA-Z0-9_-]{1,128}$/.test(preferredId) && !usedIds.has(preferredId)) {
      usedIds.add(preferredId);
      return preferredId;
    }
    let fresh = generateSafeId('sec');
    while (usedIds.has(fresh)) {
      fresh = generateSafeId('sec');
    }
    usedIds.add(fresh);
    return fresh;
  };

  const newSections: NotepadSection[] = [];
  const sectionIdMap: Record<string, string> = {};
  let unsectionedTargetSectionId: string | null = null;
  let hasUnsectionedNotes = false;

  const sourceColor = normalizeHex(sourcePad.color);

  if (sourceExisting.length === 0) {
    const newId = allocateId();
    const name = dedupeSectionName(sourcePad.name, usedLowerNames);
    const accent = keepSourceColor ? sourceColor : undefined;
    newSections.push({
      id: newId,
      name,
      sortOrder: targetExisting.length,
      ...(accent ? { color: accent } : {}),
    });
    unsectionedTargetSectionId = newId;
    hasUnsectionedNotes = sourceNotes.length > 0;
  } else {
    const sourceSectionIds = new Set(sourceExisting.map((s) => s.id));
    hasUnsectionedNotes = sourceNotes.some(
      (n) => !n.sectionId || !sourceSectionIds.has(n.sectionId)
    );

    if (hasUnsectionedNotes) {
      const extraId = allocateId();
      const extraName = dedupeSectionName(sourcePad.name, usedLowerNames);
      const extraColor = keepSourceColor ? sourceColor : undefined;
      newSections.push({
        id: extraId,
        name: extraName,
        sortOrder: targetExisting.length + newSections.length,
        ...(extraColor ? { color: extraColor } : {}),
      });
      unsectionedTargetSectionId = extraId;
    }

    for (const sec of sourceExisting) {
      const mappedId = allocateId(sec.id);
      sectionIdMap[sec.id] = mappedId;
      const mappedName = dedupeSectionName(sec.name, usedLowerNames, sourcePad.name);
      const accent = keepSourceColor ? normalizeHex(sec.color) || sourceColor : undefined;
      newSections.push({
        id: mappedId,
        name: mappedName,
        sortOrder: targetExisting.length + newSections.length,
        ...(accent ? { color: accent } : {}),
      });
    }
  }

  const requiredSlots = newSections.length;
  const canFit = requiredSlots <= availableSlots;
  const nextTargetSections = [...targetExisting, ...newSections].map((s, idx) => ({
    id: s.id,
    name: s.name,
    sortOrder: idx,
    ...(s.color ? { color: s.color } : {}),
  }));

  return {
    canFit,
    requiredSlots,
    availableSlots,
    newSections,
    nextTargetSections,
    sectionIdMap,
    unsectionedTargetSectionId,
    firstCreatedSectionId: newSections[0]?.id ?? null,
    hasUnsectionedNotes,
  };
}
