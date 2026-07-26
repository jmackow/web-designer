/**
 * §7 — Slots. A slot is a (property × variant) cell in the inspector.
 *
 * Matching is deliberately conservative: a slot only claims a token it is sure
 * about. `bg-cover`, `rounded-t-lg`, `flex-1` and friends are left unclaimed on
 * purpose, so they land in the unknown-classes bucket where they stay visible
 * and untouched rather than being half-understood.
 */
import type { Scales } from './scales.js';

export type SlotGroup = 'layout' | 'spacing' | 'sizing' | 'typography' | 'appearance';
export type SlotKind = 'enum' | 'scale' | 'color';
export type Side = 'all' | 'x' | 'y' | 't' | 'r' | 'b' | 'l';

export interface SlotOption {
  value: string;
  label: string;
}

export interface SlotDef {
  id: string;
  label: string;
  group: SlotGroup;
  kind: SlotKind;
  /** Side-aware spacing slots are rendered as one cluster. */
  cluster?: 'padding' | 'margin';
  side?: Side;
  allowNegative?: boolean;
  /** Returns the slot value for a utility, or null when it isn't ours. */
  match(utility: string, negative: boolean, scales: Scales): string | null;
  /** Value -> utility string (including any leading `-`). */
  build(value: string): string;
  options(scales: Scales): SlotOption[];
  /** False when the value is arbitrary or off-scale (shown as "custom"). */
  isKnown(value: string, scales: Scales): boolean;
}

export const SIDE_LABELS: Record<Side, string> = {
  all: 'All',
  x: 'X',
  y: 'Y',
  t: 'T',
  r: 'R',
  b: 'B',
  l: 'L',
};

/** `[15px]` / `(--my-size)` — Tailwind's arbitrary-value forms. */
export function isArbitrary(value: string): boolean {
  return /^\[.*\]$/.test(value) || /^\(.*\)$/.test(value);
}

export function arbitraryInner(value: string): string {
  return isArbitrary(value) ? value.slice(1, -1) : value;
}

const COLOR_FUNCS = /^(#|rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color-mix|var\()/i;

export function looksLikeColor(inner: string): boolean {
  return COLOR_FUNCS.test(inner.trim());
}

/** Split `red-500/50` into its parts. Returns null when not palette-shaped. */
export function parseColorValue(
  value: string,
  scales: Scales,
): { family: string; shade: string | null; opacity: string | null; special: boolean } | null {
  const slash = value.lastIndexOf('/');
  const opacity = slash > 0 && !value.slice(slash).includes(']') ? value.slice(slash + 1) : null;
  const core = opacity === null ? value : value.slice(0, slash);

  if (scales.specialColors.includes(core)) {
    return { family: core, shade: null, opacity, special: true };
  }
  const lastDash = core.lastIndexOf('-');
  if (lastDash > 0) {
    const family = core.slice(0, lastDash);
    const shade = core.slice(lastDash + 1);
    if (scales.palette[family]) return { family, shade, opacity, special: false };
  }
  if (scales.palette[core]) return { family: core, shade: null, opacity, special: false };
  return null;
}

function colorMatches(value: string, scales: Scales): boolean {
  if (isArbitrary(value)) return looksLikeColor(arbitraryInner(value));
  return parseColorValue(value, scales) !== null;
}

function enumSlot(
  id: string,
  label: string,
  group: SlotGroup,
  entries: [value: string, label: string][],
): SlotDef {
  const values = new Set(entries.map(([v]) => v));
  return {
    id,
    label,
    group,
    kind: 'enum',
    match: (utility, negative) => (!negative && values.has(utility) ? utility : null),
    build: (value) => value,
    options: () => entries.map(([value, optLabel]) => ({ value, label: optLabel })),
    isKnown: (value) => values.has(value),
  };
}

interface ScaleSlotOptions {
  cluster?: 'padding' | 'margin';
  side?: Side;
  allowNegative?: boolean;
  /** Extra keyword values beyond the scale (e.g. `auto` for margin). */
  extras?: string[];
  /** When set, only these values (plus arbitrary) are claimed. */
  restrictTo?: (scales: Scales) => string[];
}

function scaleSlot(
  id: string,
  label: string,
  group: SlotGroup,
  prefix: string,
  scaleKey: keyof Pick<Scales, 'spacing' | 'gap' | 'width' | 'height' | 'fontSize' | 'fontWeight' | 'radius'>,
  opts: ScaleSlotOptions = {},
): SlotDef {
  const scaleOf = (scales: Scales) => [...(opts.restrictTo ? opts.restrictTo(scales) : scales[scaleKey]), ...(opts.extras ?? [])];

  return {
    id,
    label,
    group,
    kind: 'scale',
    cluster: opts.cluster,
    side: opts.side,
    allowNegative: opts.allowNegative,
    match(utility, negative, scales) {
      if (negative && !opts.allowNegative) return null;
      if (!utility.startsWith(`${prefix}-`)) return null;
      const value = utility.slice(prefix.length + 1);
      if (value === '') return null;
      if (opts.restrictTo && !isArbitrary(value) && !scaleOf(scales).includes(value)) return null;
      return negative ? `-${value}` : value;
    },
    build(value) {
      return value.startsWith('-') ? `-${prefix}-${value.slice(1)}` : `${prefix}-${value}`;
    },
    options(scales) {
      return scaleOf(scales).map((value) => ({ value, label: value }));
    },
    isKnown(value, scales) {
      const bare = value.startsWith('-') ? value.slice(1) : value;
      return scaleOf(scales).includes(bare);
    },
  };
}

function colorSlot(id: string, label: string, group: SlotGroup, prefix: string): SlotDef {
  return {
    id,
    label,
    group,
    kind: 'color',
    match(utility, negative, scales) {
      if (negative) return null;
      if (!utility.startsWith(`${prefix}-`)) return null;
      const value = utility.slice(prefix.length + 1);
      return colorMatches(value, scales) ? value : null;
    },
    build: (value) => `${prefix}-${value}`,
    options(scales) {
      const out: SlotOption[] = scales.specialColors.map((c) => ({ value: c, label: c }));
      for (const [family, shades] of Object.entries(scales.palette)) {
        for (const shade of shades) out.push({ value: `${family}-${shade}`, label: `${family}-${shade}` });
      }
      return out;
    },
    isKnown(value, scales) {
      if (isArbitrary(value)) return false;
      const parsed = parseColorValue(value, scales);
      if (!parsed) return false;
      if (parsed.special || parsed.shade === null) return true;
      return (scales.palette[parsed.family] ?? []).includes(parsed.shade);
    },
  };
}

/** The radius slot needs the bare `rounded` (= DEFAULT) special case. */
const radiusSlot: SlotDef = {
  id: 'borderRadius',
  label: 'Radius',
  group: 'appearance',
  kind: 'scale',
  match(utility, negative, scales) {
    if (negative) return null;
    if (utility === 'rounded') return 'DEFAULT';
    if (!utility.startsWith('rounded-')) return null;
    const value = utility.slice('rounded-'.length);
    // Side/corner variants (`rounded-t-lg`) are intentionally not claimed.
    if (!isArbitrary(value) && !scales.radius.includes(value)) return null;
    return value;
  },
  build: (value) => (value === 'DEFAULT' ? 'rounded' : `rounded-${value}`),
  options: (scales) => scales.radius.map((value) => ({ value, label: value === 'DEFAULT' ? 'default' : value })),
  isKnown: (value, scales) => scales.radius.includes(value),
};

/**
 * Slot order is match priority. `text-center` must be tried before `text-lg`,
 * and `text-lg` before `text-red-500`.
 */
export const SLOTS: SlotDef[] = [
  enumSlot('display', 'Display', 'layout', [
    ['block', 'block'],
    ['inline-block', 'inline-block'],
    ['inline', 'inline'],
    ['flex', 'flex'],
    ['inline-flex', 'inline-flex'],
    ['grid', 'grid'],
    ['inline-grid', 'inline-grid'],
    ['flow-root', 'flow-root'],
    ['contents', 'contents'],
    ['table', 'table'],
    ['hidden', 'hidden'],
  ]),
  enumSlot('flexDirection', 'Direction', 'layout', [
    ['flex-row', 'row'],
    ['flex-row-reverse', 'row-reverse'],
    ['flex-col', 'column'],
    ['flex-col-reverse', 'column-reverse'],
  ]),
  enumSlot('justifyContent', 'Justify', 'layout', [
    ['justify-normal', 'normal'],
    ['justify-start', 'start'],
    ['justify-end', 'end'],
    ['justify-center', 'center'],
    ['justify-between', 'between'],
    ['justify-around', 'around'],
    ['justify-evenly', 'evenly'],
    ['justify-stretch', 'stretch'],
  ]),
  enumSlot('alignItems', 'Align', 'layout', [
    ['items-start', 'start'],
    ['items-end', 'end'],
    ['items-center', 'center'],
    ['items-baseline', 'baseline'],
    ['items-stretch', 'stretch'],
  ]),
  scaleSlot('gap', 'Gap', 'layout', 'gap', 'gap'),

  scaleSlot('paddingAll', 'Padding', 'spacing', 'p', 'spacing', { cluster: 'padding', side: 'all' }),
  scaleSlot('paddingX', 'Padding X', 'spacing', 'px', 'spacing', { cluster: 'padding', side: 'x' }),
  scaleSlot('paddingY', 'Padding Y', 'spacing', 'py', 'spacing', { cluster: 'padding', side: 'y' }),
  scaleSlot('paddingTop', 'Padding top', 'spacing', 'pt', 'spacing', { cluster: 'padding', side: 't' }),
  scaleSlot('paddingRight', 'Padding right', 'spacing', 'pr', 'spacing', { cluster: 'padding', side: 'r' }),
  scaleSlot('paddingBottom', 'Padding bottom', 'spacing', 'pb', 'spacing', { cluster: 'padding', side: 'b' }),
  scaleSlot('paddingLeft', 'Padding left', 'spacing', 'pl', 'spacing', { cluster: 'padding', side: 'l' }),

  scaleSlot('marginAll', 'Margin', 'spacing', 'm', 'spacing', { cluster: 'margin', side: 'all', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginX', 'Margin X', 'spacing', 'mx', 'spacing', { cluster: 'margin', side: 'x', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginY', 'Margin Y', 'spacing', 'my', 'spacing', { cluster: 'margin', side: 'y', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginTop', 'Margin top', 'spacing', 'mt', 'spacing', { cluster: 'margin', side: 't', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginRight', 'Margin right', 'spacing', 'mr', 'spacing', { cluster: 'margin', side: 'r', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginBottom', 'Margin bottom', 'spacing', 'mb', 'spacing', { cluster: 'margin', side: 'b', allowNegative: true, extras: ['auto'] }),
  scaleSlot('marginLeft', 'Margin left', 'spacing', 'ml', 'spacing', { cluster: 'margin', side: 'l', allowNegative: true, extras: ['auto'] }),

  scaleSlot('width', 'Width', 'sizing', 'w', 'width'),
  scaleSlot('height', 'Height', 'sizing', 'h', 'height'),

  enumSlot('textAlign', 'Text align', 'typography', [
    ['text-left', 'left'],
    ['text-center', 'center'],
    ['text-right', 'right'],
    ['text-justify', 'justify'],
    ['text-start', 'start'],
    ['text-end', 'end'],
  ]),
  {
    // Font size shares the `text-` prefix with colour, so it only claims values
    // it recognises as sizes (scale entries, or arbitrary non-colour values).
    ...scaleSlot('fontSize', 'Font size', 'typography', 'text', 'fontSize', {
      restrictTo: (scales) => scales.fontSize,
    }),
    match(utility, negative, scales) {
      if (negative || !utility.startsWith('text-')) return null;
      const value = utility.slice('text-'.length);
      if (isArbitrary(value)) return looksLikeColor(arbitraryInner(value)) ? null : value;
      return scales.fontSize.includes(value) ? value : null;
    },
  },
  scaleSlot('fontWeight', 'Font weight', 'typography', 'font', 'fontWeight', {
    restrictTo: (scales) => scales.fontWeight,
  }),
  colorSlot('textColor', 'Text color', 'typography', 'text'),

  colorSlot('backgroundColor', 'Background', 'appearance', 'bg'),
  radiusSlot,
];

export const SLOTS_BY_ID: Record<string, SlotDef> = Object.fromEntries(SLOTS.map((s) => [s.id, s]));

export function slotById(id: string): SlotDef | undefined {
  return SLOTS_BY_ID[id];
}

/** The first slot that claims this utility, or null. */
export function matchSlot(
  utility: string,
  negative: boolean,
  scales: Scales,
): { slot: SlotDef; value: string } | null {
  for (const slot of SLOTS) {
    const value = slot.match(utility, negative, scales);
    if (value !== null) return { slot, value };
  }
  return null;
}
