/**
 * §3/§5 — Preview annotation.
 *
 * Produces the *served copy* of a page for Edit mode: every element gains a
 * `data-ve-id`, and the overlay script is appended. This never touches the file
 * on disk — annotation is done by string insertion over the parsed source so
 * the served HTML is byte-identical to the file apart from the injections.
 */
import { applyEdits } from './edit.js';
import { OVERLAY_SCRIPT } from '../overlay/overlay-script.js';
import type { PageModel, SourceEdit } from './types.js';

export interface AnnotateOptions {
  /** Inject the overlay script (default true). */
  overlay?: boolean;
}

/** Elements that would gain nothing from an id (and would only add noise). */
const SKIP_TAGS = new Set(['html', 'head', 'meta', 'title', 'base', 'script', 'style', 'link']);

export function annotatePage(page: PageModel, options: AnnotateOptions = {}): string {
  const edits: SourceEdit[] = [];

  for (const el of page.elements) {
    if (SKIP_TAGS.has(el.tagName)) continue;
    // Elements whose start tag isn't in the source can't be annotated; parsePage
    // already skipped those, so every element here has a real insert offset.
    edits.push({
      span: { start: el.attrInsertOffset, end: el.attrInsertOffset },
      text: ` data-ve-id="${el.veId}"`,
      label: `annotate #${el.veId}`,
    });
  }

  let out = applyEdits(page.source, edits);

  if (options.overlay !== false) {
    const script = `\n<script data-ve-overlay-script>${OVERLAY_SCRIPT}</script>\n`;
    const close = out.toLowerCase().lastIndexOf('</body>');
    out = close === -1 ? out + script : out.slice(0, close) + script + out.slice(close);
  }

  return out;
}

/**
 * Map a `data-ve-id` back to the element. Trivial today, but it is the seam the
 * preview and the AI tools both go through, so it stays named.
 */
export function resolveVeId(page: PageModel, veId: number) {
  return page.byId.get(veId) ?? null;
}
