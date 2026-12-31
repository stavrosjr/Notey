import type { CSSProperties } from 'react';

type Rgb = [number, number, number];

const LIGHT_CANVAS_RGB: Rgb = [247, 243, 235]; // #F7F3EB
const LIGHT_PAPER_RGB: Rgb = [255, 253, 249]; // #FFFDF9
const LIGHT_OAT_RGB: Rgb = [239, 233, 220]; // #EFE9DC

const DARK_INK_RGB: Rgb = [18, 18, 18]; // #121212
const DARK_SURFACE_RGB: Rgb = [30, 30, 30]; // #1E1E1E
const DARK_CONTROL_RGB: Rgb = [40, 40, 40]; // #282828

const FALLBACK_HEX = '#203151';

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function parseHex(hex: string): Rgb {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : FALLBACK_HEX;
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

function toHex([r, g, b]: Rgb): string {
  const h = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function toRgba([r, g, b]: Rgb, alpha: number): string {
  return `rgba(${clamp(Math.round(r), 0, 255)}, ${clamp(Math.round(g), 0, 255)}, ${clamp(Math.round(b), 0, 255)}, ${alpha})`;
}

function mixRgb(base: Rgb, tint: Rgb, weight: number): Rgb {
  const w = clamp(weight, 0, 1);
  return [
    base[0] * (1 - w) + tint[0] * w,
    base[1] * (1 - w) + tint[1] * w,
    base[2] * (1 - w) + tint[2] * w,
  ];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l];
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function ensureDarkTextOnLight(rgb: Rgb): Rgb {
  if (relativeLuminance(rgb) <= 0.16) {
    return rgb;
  }
  const [h, s, l] = rgbToHsl(rgb);
  let nextL = l;
  let candidate = rgb;
  for (let i = 0; i < 12 && relativeLuminance(candidate) > 0.16; i++) {
    nextL = Math.max(0.18, nextL - 0.04);
    candidate = hslToRgb(h, Math.min(1, s * 1.05), nextL);
  }
  return candidate;
}

function liftForDarkMode(rgb: Rgb): Rgb {
  const [h, s, l] = rgbToHsl(rgb);
  const liftedS = s < 0.05 ? s : clamp(s < 0.35 ? s + 0.14 : s + 0.06, 0.2, 0.92);
  const liftedL = clamp(l < 0.5 ? 0.64 + l * 0.14 : Math.max(l, 0.65), 0.62, 0.74);
  return hslToRgb(h, liftedS, liftedL);
}

function contrastForeground(bg: Rgb): string {
  // 0.179 guarantees >= 4.5:1 WCAG AA contrast for both #121212 and #FFFDF9.
  return relativeLuminance(bg) > 0.179 ? '#121212' : '#FFFDF9';
}

export interface NotepadThemeVars {
  '--pad-l-canvas-bg': string;
  '--pad-l-header-bg': string;
  '--pad-l-composer-bg': string;
  '--pad-l-input-bg': string;
  '--pad-l-control-bg': string;
  '--pad-l-card-bg': string;
  '--pad-l-card-hover-bg': string;
  '--pad-l-card-active-bg': string;
  '--pad-l-pill-bg': string;
  '--pad-l-border': string;
  '--pad-l-border-strong': string;
  '--pad-l-accent-line': string;
  '--pad-l-accent-text': string;
  '--pad-l-accent-btn': string;
  '--pad-l-accent-btn-fg': string;

  '--pad-d-canvas-bg': string;
  '--pad-d-header-bg': string;
  '--pad-d-composer-bg': string;
  '--pad-d-input-bg': string;
  '--pad-d-control-bg': string;
  '--pad-d-card-bg': string;
  '--pad-d-card-hover-bg': string;
  '--pad-d-card-active-bg': string;
  '--pad-d-pill-bg': string;
  '--pad-d-border': string;
  '--pad-d-border-strong': string;
  '--pad-d-accent-line': string;
  '--pad-d-accent-text': string;
  '--pad-d-accent-btn': string;
  '--pad-d-accent-btn-fg': string;
}

const cache = new Map<string, CSSProperties>();

/**
 * Derives adaptive light and dark CSS custom properties from a notepad hex colour.
 * Pass `isSystemHolding = true` to keep the Holding Area in neutral default styling.
 */
export function getNotepadThemeStyle(
  hexColor: string,
  isSystemHolding = false
): CSSProperties | undefined {
  if (isSystemHolding) return undefined;

  const normalized = /^#[0-9a-fA-F]{6}$/.test(hexColor)
    ? hexColor.toUpperCase()
    : FALLBACK_HEX;

  const cached = cache.get(normalized);
  if (cached) return cached;

  const lightRgb = parseHex(normalized);
  const lightTextRgb = ensureDarkTextOnLight(lightRgb);
  const darkRgb = liftForDarkMode(lightRgb);

  const vars: NotepadThemeVars = {
    '--pad-l-canvas-bg': toHex(mixRgb(LIGHT_CANVAS_RGB, lightRgb, 0.055)),
    '--pad-l-header-bg': toRgba(mixRgb(LIGHT_PAPER_RGB, lightRgb, 0.085), 0.9),
    '--pad-l-composer-bg': toHex(mixRgb(LIGHT_PAPER_RGB, lightRgb, 0.075)),
    '--pad-l-input-bg': toHex(mixRgb(LIGHT_CANVAS_RGB, lightRgb, 0.045)),
    '--pad-l-control-bg': toHex(mixRgb(LIGHT_OAT_RGB, lightRgb, 0.09)),
    '--pad-l-card-bg': toHex(mixRgb(LIGHT_PAPER_RGB, lightRgb, 0.05)),
    '--pad-l-card-hover-bg': toHex(mixRgb(LIGHT_PAPER_RGB, lightRgb, 0.1)),
    '--pad-l-card-active-bg': toHex(mixRgb(LIGHT_PAPER_RGB, lightRgb, 0.14)),
    '--pad-l-pill-bg': toRgba(lightRgb, 0.12),
    '--pad-l-border': toRgba(lightRgb, 0.18),
    '--pad-l-border-strong': toRgba(lightRgb, 0.44),
    '--pad-l-accent-line': toHex(lightRgb),
    '--pad-l-accent-text': toHex(lightTextRgb),
    '--pad-l-accent-btn': toHex(lightRgb),
    '--pad-l-accent-btn-fg': contrastForeground(lightRgb),

    '--pad-d-canvas-bg': toHex(mixRgb(DARK_INK_RGB, darkRgb, 0.048)),
    '--pad-d-header-bg': toRgba(mixRgb(DARK_SURFACE_RGB, darkRgb, 0.085), 0.9),
    '--pad-d-composer-bg': toHex(mixRgb(DARK_SURFACE_RGB, darkRgb, 0.075)),
    '--pad-d-input-bg': toHex(mixRgb(DARK_INK_RGB, darkRgb, 0.045)),
    '--pad-d-control-bg': toHex(mixRgb(DARK_CONTROL_RGB, darkRgb, 0.1)),
    '--pad-d-card-bg': toHex(mixRgb(DARK_SURFACE_RGB, darkRgb, 0.06)),
    '--pad-d-card-hover-bg': toHex(mixRgb(DARK_SURFACE_RGB, darkRgb, 0.11)),
    '--pad-d-card-active-bg': toHex(mixRgb(DARK_SURFACE_RGB, darkRgb, 0.16)),
    '--pad-d-pill-bg': toRgba(darkRgb, 0.17),
    '--pad-d-border': toRgba(darkRgb, 0.22),
    '--pad-d-border-strong': toRgba(darkRgb, 0.5),
    '--pad-d-accent-line': toHex(darkRgb),
    '--pad-d-accent-text': toHex(darkRgb),
    '--pad-d-accent-btn': toHex(darkRgb),
    '--pad-d-accent-btn-fg': contrastForeground(darkRgb),
  };

  const styleObj = vars as unknown as CSSProperties;
  cache.set(normalized, styleObj);
  return styleObj;
}
