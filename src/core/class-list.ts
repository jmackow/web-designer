/**
 * Whitespace-preserving operations on a raw `class` attribute value.
 *
 * A class string is modelled as
 *
 *     sep[0] tok[0] sep[1] tok[1] … tok[n-1] sep[n]
 *
 * where every `sep` is the exact whitespace run found in the source. Rebuilding
 * from that structure means a token swap changes only that token's characters —
 * multi-line class attributes keep their line breaks and indentation.
 */

export interface ClassList {
  /** Whitespace runs; `seps.length === tokens.length + 1`. */
  seps: string[];
  tokens: string[];
}

export function parseClassList(value: string): ClassList {
  const seps: string[] = [];
  const tokens: string[] = [];

  let i = 0;
  let sep = '';
  while (i < value.length) {
    const ws = /\s/.test(value[i]);
    if (ws) {
      sep += value[i];
      i++;
      continue;
    }
    let j = i;
    while (j < value.length && !/\s/.test(value[j])) j++;
    seps.push(sep);
    tokens.push(value.slice(i, j));
    sep = '';
    i = j;
  }
  seps.push(sep);

  return { seps, tokens };
}

export function stringifyClassList(list: ClassList): string {
  let out = '';
  for (let i = 0; i < list.tokens.length; i++) out += list.seps[i] + list.tokens[i];
  return out + list.seps[list.tokens.length];
}

/** Replace one token in place. Everything else — including whitespace — is byte-identical. */
export function replaceToken(value: string, index: number, token: string): string {
  const list = parseClassList(value);
  if (index < 0 || index >= list.tokens.length) return value;
  list.tokens[index] = token;
  return stringifyClassList(list);
}

/**
 * Remove one token, taking exactly one adjacent whitespace run with it so the
 * result doesn't grow a double space.
 */
export function removeToken(value: string, index: number): string {
  const list = parseClassList(value);
  if (index < 0 || index >= list.tokens.length) return value;

  if (list.tokens.length === 1) {
    // Removing the only class empties the attribute entirely; we keep the
    // attribute itself (see edit.ts) rather than restructuring the tag.
    return '';
  }

  list.tokens.splice(index, 1);
  // Drop the separator that preceded the token, unless it was the first token —
  // in which case drop the one that followed it, keeping any leading indent.
  list.seps.splice(index === 0 ? 1 : index, 1);
  return stringifyClassList(list);
}

/**
 * Append a token, reusing the separator style already in the string (so a
 * multi-line class attribute gains a new line, not a trailing run-on).
 */
export function appendToken(value: string, token: string): string {
  const list = parseClassList(value);
  if (list.tokens.length === 0) {
    // Empty (or whitespace-only) attribute: just the token, keeping nothing.
    return token;
  }
  // Prefer the separator between the last two tokens; fall back to a space.
  const style = list.tokens.length >= 2 ? list.seps[list.tokens.length - 1] : ' ';
  list.tokens.push(token);
  list.seps.splice(list.tokens.length - 1, 0, style);
  return stringifyClassList(list);
}

/** Insert a token at a given index, reusing neighbouring separator style. */
export function insertToken(value: string, index: number, token: string): string {
  const list = parseClassList(value);
  if (index >= list.tokens.length) return appendToken(value, token);
  const clamped = Math.max(0, index);
  const style = clamped > 0 ? list.seps[clamped] : list.seps[1] || ' ';
  list.tokens.splice(clamped, 0, token);
  list.seps.splice(clamped === 0 ? 1 : clamped, 0, style);
  return stringifyClassList(list);
}

/** Tokens only, in source order. */
export function classTokens(value: string): string[] {
  return parseClassList(value).tokens;
}
