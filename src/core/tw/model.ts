/**
 * §7 — The inspector's view model, and the class-string operations behind it.
 *
 * Everything here is a pure string -> string transform on a class attribute
 * value. The result is handed to `applyClassEdit` (§3), which splices it into
 * the file. Every operation touches exactly one token and preserves the
 * surrounding whitespace, so a change in the UI is a one-token diff on disk.
 */
import {
  appendToken,
  classTokens,
  removeToken as removeTokenAt,
  replaceToken,
} from '../class-list.js';
import { formatToken, parseTokens, type ParsedToken } from './token.js';
import { matchSlot, slotById, type SlotDef } from './slots.js';
import type { Scales } from './scales.js';

/** Variant tabs always offered, in order. '' is the base layer. */
export const STANDARD_VARIANTS = ['', 'hover', 'focus', 'md', 'lg', 'dark'];

export interface SlotState {
  slotId: string;
  /** Current value in this variant layer, or null when unset. */
  value: string | null;
  /** Index of the token that supplies the value, or null. */
  tokenIndex: number | null;
  /** False for arbitrary/off-scale values — the UI shows them as "custom". */
  isKnown: boolean;
  /** The token exactly as written, for display. */
  raw: string | null;
}

export interface UnknownToken {
  index: number;
  raw: string;
  variantKey: string;
  utility: string;
}

export interface InspectorModel {
  classString: string;
  tokens: ParsedToken[];
  /** Standard variants plus any found in the class string, in a stable order. */
  variantKeys: string[];
  /** variantKey -> slotId -> state. */
  values: Map<string, Map<string, SlotState>>;
  /** Tokens no slot claimed — shown as editable chips, never dropped. */
  unknown: UnknownToken[];
}

export function buildInspectorModel(classString: string, scales: Scales): InspectorModel {
  const tokens = parseTokens(classTokens(classString));
  const values = new Map<string, Map<string, SlotState>>();
  const unknown: UnknownToken[] = [];
  const found = new Set<string>();

  for (const token of tokens) {
    found.add(token.variantKey);
    const hit = matchSlot(token.utility, token.negative, scales);
    if (!hit) {
      unknown.push({
        index: token.index,
        raw: token.raw,
        variantKey: token.variantKey,
        utility: token.utility,
      });
      continue;
    }
    const layer = values.get(token.variantKey) ?? new Map<string, SlotState>();
    // Later tokens win: that is what a reader of the class string expects.
    layer.set(hit.slot.id, {
      slotId: hit.slot.id,
      value: hit.value,
      tokenIndex: token.index,
      isKnown: hit.slot.isKnown(hit.value, scales),
      raw: token.raw,
    });
    values.set(token.variantKey, layer);
  }

  const variantKeys = [...STANDARD_VARIANTS];
  for (const key of [...found].sort()) {
    if (!variantKeys.includes(key)) variantKeys.push(key);
  }

  return { classString, tokens, variantKeys, values, unknown };
}

export function getSlotState(model: InspectorModel, variantKey: string, slotId: string): SlotState {
  const state = model.values.get(variantKey)?.get(slotId);
  return state ?? { slotId, value: null, tokenIndex: null, isKnown: true, raw: null };
}

/** Slot ids that carry a value in this variant layer (drives the tab dots). */
export function variantOverrides(model: InspectorModel, variantKey: string): string[] {
  return [...(model.values.get(variantKey)?.keys() ?? [])];
}

export function variantHasOverride(model: InspectorModel, variantKey: string): boolean {
  const layer = model.values.get(variantKey);
  if (layer && layer.size > 0) return true;
  return model.unknown.some((u) => u.variantKey === variantKey);
}

/**
 * Set (or clear, with `value === null`) one slot in one variant layer.
 *
 * - Replaces the token in place when the slot is already present, so class
 *   order never changes.
 * - Appends when it isn't, reusing the class string's own separator style.
 * - Clearing removes exactly one token.
 */
export function setSlotValue(
  classString: string,
  slotId: string,
  variantKey: string,
  value: string | null,
  scales: Scales,
): string {
  const slot = slotById(slotId);
  if (!slot) return classString;

  const model = buildInspectorModel(classString, scales);
  const current = getSlotState(model, variantKey, slotId);

  if (value === null) {
    if (current.tokenIndex === null) return classString;
    return removeTokenAt(classString, current.tokenIndex);
  }

  const existing = current.tokenIndex === null ? null : model.tokens[current.tokenIndex];
  const token = formatToken({
    variantKey,
    utility: slot.build(value),
    important: existing?.important,
    importantSuffix: existing?.importantSuffix,
  });

  if (current.tokenIndex === null) return appendToken(classString, token);
  if (model.tokens[current.tokenIndex].raw === token) return classString;
  return replaceToken(classString, current.tokenIndex, token);
}

/** Replace an unknown-bucket chip's text, in place. */
export function setTokenAt(classString: string, index: number, raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') return removeTokenAt(classString, index);
  return replaceToken(classString, index, trimmed);
}

/** Remove any token by index (used by the unknown-bucket chips). */
export function removeTokenByIndex(classString: string, index: number): string {
  return removeTokenAt(classString, index);
}

/** Append a hand-typed class. */
export function addClass(classString: string, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return classString;
  // A pasted "a b c" becomes three appended tokens rather than one bad one.
  return trimmed.split(/\s+/).reduce((acc, token) => appendToken(acc, token), classString);
}

/** The utility a slot+value would produce, for previews and tests. */
export function buildSlotToken(slot: SlotDef, variantKey: string, value: string): string {
  return formatToken({ variantKey, utility: slot.build(value) });
}
