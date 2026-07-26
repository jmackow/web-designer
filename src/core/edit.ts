/**
 * §3 — Write-back. THE single code path for changing a file.
 *
 * The inspector uses it today; the AI panel's `editClass` / `editSource` tools
 * (M5) call the very same functions. There is deliberately no second way to
 * write to a page.
 *
 * Every write is expressed as a {@link SourceEdit}: replace an exact span with
 * exact text. Nothing outside the span can move.
 */
import { parsePage } from './source-map.js';
import type { PageModel, SourceEdit, Span } from './types.js';

/** Apply spans-and-text edits to a source string. Edits must not overlap. */
export function applyEdits(source: string, edits: SourceEdit[]): string {
  if (edits.length === 0) return source;

  const sorted = [...edits].sort((a, b) => a.span.start - b.span.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].span.start < sorted[i - 1].span.end) {
      throw new Error(
        `Overlapping edits: [${sorted[i - 1].span.start},${sorted[i - 1].span.end}) and ` +
          `[${sorted[i].span.start},${sorted[i].span.end})`,
      );
    }
  }

  let out = '';
  let cursor = 0;
  for (const edit of sorted) {
    out += source.slice(cursor, edit.span.start) + edit.text;
    cursor = edit.span.end;
  }
  return out + source.slice(cursor);
}

/** Escape only what the surrounding quote character makes ambiguous. */
function escapeForQuote(value: string, quote: '"' | "'"): string {
  // NB: `&` is intentionally left alone. Tailwind arbitrary variants such as
  // `[&>*]:mt-2` are written unescaped in real projects, and an ampersand that
  // isn't a valid entity reference is literal per the HTML spec. Escaping it
  // would silently rewrite the user's class string.
  return quote === '"' ? value.replaceAll('"', '&quot;') : value.replaceAll("'", '&#39;');
}

/** True when a value can't be written without quotes. */
function needsQuotes(value: string): boolean {
  return value === '' || /[\s"'`=<>]/.test(value);
}

/**
 * Build the minimal edit that sets an element's class string.
 *
 * Returns `null` when there is nothing to do (no such element, or the value is
 * already exactly what's in the file).
 */
export function buildClassEdit(
  page: PageModel,
  veId: number,
  newClassString: string,
): SourceEdit | null {
  const el = page.byId.get(veId);
  if (!el) return null;

  const attr = el.classAttr;

  if (!attr) {
    // No class attribute at all: insert one right after the tag name. Writing
    // an empty class string in that case is a no-op rather than noise.
    if (newClassString.trim() === '') return null;
    const at = el.attrInsertOffset;
    return {
      span: { start: at, end: at },
      text: ` class="${escapeForQuote(newClassString, '"')}"`,
      label: `add class on #${veId}`,
    };
  }

  if (attr.raw === newClassString) return null;

  if (attr.quote === '"' || attr.quote === "'") {
    // The common case: replace just the characters between the quotes.
    return {
      span: attr.valueSpan,
      text: escapeForQuote(newClassString, attr.quote),
      label: `class on #${veId}`,
    };
  }

  // Unquoted or valueless attribute. If the new value is safe unquoted and the
  // attribute already had a value, stay unquoted — that is the smaller diff.
  const hadValue = attr.valueSpan.end > attr.valueSpan.start;
  if (hadValue && !needsQuotes(newClassString)) {
    return { span: attr.valueSpan, text: newClassString, label: `class on #${veId}` };
  }
  return {
    span: attr.attrSpan,
    text: `class="${escapeForQuote(newClassString, '"')}"`,
    label: `class on #${veId} (quoted)`,
  };
}

export interface ApplyResult {
  /** The updated file text. */
  source: string;
  /** A freshly parsed model of that text. */
  page: PageModel;
  /** The edit that was applied, or null when nothing changed. */
  edit: SourceEdit | null;
  changed: boolean;
}

/**
 * Set one element's class string. This is the function the inspector calls for
 * every control it renders, and the one the AI tool `editClass` will call.
 */
export function applyClassEdit(
  page: PageModel,
  veId: number,
  newClassString: string,
): ApplyResult {
  const edit = buildClassEdit(page, veId, newClassString);
  if (!edit) return { source: page.source, page, edit: null, changed: false };
  const source = applyEdits(page.source, [edit]);
  return { source, page: parsePage(source), edit, changed: true };
}

/**
 * Arbitrary span replacement, for structural edits (the AI's `editSource`, and
 * section insertion in M8). Same guarantees, same code path.
 */
export function applySourceEdit(page: PageModel, span: Span, text: string): ApplyResult {
  const edit: SourceEdit = { span, text, label: 'source edit' };
  const source = applyEdits(page.source, [edit]);
  if (source === page.source) return { source, page, edit: null, changed: false };
  return { source, page: parsePage(source), edit, changed: true };
}
