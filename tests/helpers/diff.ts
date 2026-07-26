/**
 * Diff helpers used as the *proof* that edits are surgical.
 *
 * These are deliberately strict: they assert on the raw character level, not on
 * a re-serialised DOM, because re-serialising is exactly the thing this project
 * refuses to do.
 */
import { expect } from 'vitest';

export interface CharDiff {
  /** Length of the shared prefix. */
  prefix: number;
  /** Length of the shared suffix. */
  suffix: number;
  /** The characters that were removed from `before`. */
  removed: string;
  /** The characters that were inserted in `after`. */
  inserted: string;
}

/** The single contiguous region in which two strings differ. */
export function charDiff(before: string, after: string): CharDiff {
  let prefix = 0;
  const max = Math.min(before.length, after.length);
  while (prefix < max && before[prefix] === after[prefix]) prefix++;

  let suffix = 0;
  while (
    suffix < max - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++;
  }

  return {
    prefix,
    suffix,
    removed: before.slice(prefix, before.length - suffix),
    inserted: after.slice(prefix, after.length - suffix),
  };
}

/** Line numbers (1-based) whose text changed between the two versions. */
export function changedLines(before: string, after: string): number[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const out: number[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push(i + 1);
  }
  return out;
}

const BOUNDARY = /[\s"'<>=]/;

/**
 * Widen a character diff to the nearest token boundaries on both sides.
 *
 * `charDiff` reports the truly minimal region, which is often *narrower* than a
 * class token (`py-4` -> `py-6` shows up as `4` -> `6`). Expanding to token
 * boundaries lets a test say "this token, and only this token, changed".
 */
export function tokenDiff(before: string, after: string): { removed: string; inserted: string } {
  const diff = charDiff(before, after);

  let start = diff.prefix;
  while (start > 0 && !BOUNDARY.test(before[start - 1])) start--;

  let endBefore = before.length - diff.suffix;
  let endAfter = after.length - diff.suffix;
  while (endBefore < before.length && !BOUNDARY.test(before[endBefore])) {
    endBefore++;
    endAfter++;
  }

  return { removed: before.slice(start, endBefore), inserted: after.slice(start, endAfter) };
}

/**
 * Assert that the only difference between `before` and `after` is the token
 * `from` becoming `to`, on a single line.
 */
export function expectSingleTokenDiff(
  before: string,
  after: string,
  from: string,
  to: string,
): void {
  expect(tokenDiff(before, after)).toEqual({ removed: from, inserted: to });
  expect(changedLines(before, after).length).toBeLessThanOrEqual(1);
}

/**
 * Assert that `after` is `before` with exactly one contiguous run inserted, and
 * that the inserted characters are `text` (whitespace-insensitively — where the
 * space around an inserted attribute lands is not meaningful).
 */
export function expectPureInsertion(before: string, after: string, text: string): void {
  const diff = charDiff(before, after);
  expect(diff.removed).toBe('');
  expect(diff.inserted.trim()).toBe(text.trim());
  expect(changedLines(before, after).length).toBeLessThanOrEqual(1);
}

/** Assert `after` is `before` with exactly one contiguous run deleted. */
export function expectPureDeletion(before: string, after: string, text: string): void {
  const diff = charDiff(before, after);
  expect(diff.inserted).toBe('');
  expect(diff.removed.trim()).toBe(text.trim());
  expect(changedLines(before, after).length).toBeLessThanOrEqual(1);
}

/** Assert nothing outside the given span changed. */
export function expectUntouchedOutside(
  before: string,
  after: string,
  span: { start: number; end: number },
): void {
  expect(after.slice(0, span.start)).toBe(before.slice(0, span.start));
  expect(after.slice(after.length - (before.length - span.end))).toBe(before.slice(span.end));
}
