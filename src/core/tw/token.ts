/**
 * §7 — Tailwind class token parsing.
 *
 * A token looks like `md:hover:-mt-4`, `dark:text-[#0af]`, `[&>*]:mt-2` or
 * `!p-0`. We split off the variants (bracket-aware, so arbitrary variants
 * survive), the important marker (v3 prefix `!p-0` and v4 suffix `p-0!`), and
 * the negative sign.
 *
 * Parsing never rejects: anything we don't understand comes back as a token
 * with an intact `raw`, which is what the unknown-classes bucket renders.
 */

export interface ParsedToken {
  /** Exactly as written in the class attribute. */
  raw: string;
  /** Position in the class list. */
  index: number;
  /** Variants in written order, e.g. ['md', 'hover']. */
  variants: string[];
  /** `variants.join(':')` — '' for the base layer. */
  variantKey: string;
  important: boolean;
  /** True when the important marker was written as a suffix (Tailwind v4). */
  importantSuffix: boolean;
  negative: boolean;
  /** The utility with variants, `!` and the negative sign stripped: `mt-4`. */
  utility: string;
}

/** Split on `:` at bracket/paren depth 0, so `[&>*]:mt-2` stays one variant. */
export function splitVariants(token: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of token) {
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ':' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

export function parseToken(raw: string, index = 0): ParsedToken {
  const parts = splitVariants(raw);
  const variants = parts.slice(0, -1);
  let utility = parts[parts.length - 1];

  let important = false;
  let importantSuffix = false;
  if (utility.startsWith('!')) {
    important = true;
    utility = utility.slice(1);
  } else if (utility.endsWith('!')) {
    important = true;
    importantSuffix = true;
    utility = utility.slice(0, -1);
  }

  let negative = false;
  if (utility.startsWith('-')) {
    negative = true;
    utility = utility.slice(1);
  }

  return {
    raw,
    index,
    variants,
    variantKey: variants.join(':'),
    important,
    importantSuffix,
    negative,
    utility,
  };
}

export function parseTokens(tokens: string[]): ParsedToken[] {
  return tokens.map((t, i) => parseToken(t, i));
}

/**
 * Rebuild a token string from its parts, keeping the important-marker style of
 * the token being replaced.
 */
export function formatToken(opts: {
  variantKey: string;
  /** Utility including any leading `-`, e.g. `-mt-4`. */
  utility: string;
  important?: boolean;
  importantSuffix?: boolean;
}): string {
  let out = opts.utility;
  if (opts.important) out = opts.importantSuffix ? `${out}!` : `!${out}`;
  return opts.variantKey ? `${opts.variantKey}:${out}` : out;
}
