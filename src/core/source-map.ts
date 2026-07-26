/**
 * §3 — The source-mapping engine.
 *
 * Parse a page with parse5 (source locations on), walk the AST in document
 * order, and record for every element: its source span, the span of its start
 * tag, and the exact span of its `class` attribute *value*.
 *
 * That last span is the whole trick: an edit becomes a string splice over a
 * handful of characters, so formatting, comments and class order outside the
 * span cannot possibly change.
 */
import { parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';
import type { ClassAttr, PageModel, Span, VeElement } from './types.js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];

function isElement(node: Node): node is Element {
  return 'tagName' in node && 'attrs' in node;
}

function isTextNode(node: Node): node is DefaultTreeAdapterMap['textNode'] {
  return node.nodeName === '#text';
}

function childrenOf(node: ParentNode): Node[] {
  return (node as { childNodes?: Node[] }).childNodes ?? [];
}

/**
 * Locate the value of an attribute inside its source span.
 *
 * parse5 gives us the span of the whole attribute (`class="a b"`), which is
 * enough to find the value by scanning forward from the `=`. Handles double
 * quotes, single quotes and unquoted values, plus the valueless `<div class>`
 * form.
 */
export function locateAttrValue(source: string, attrSpan: Span): ClassAttr {
  const text = source.slice(attrSpan.start, attrSpan.end);
  const eq = text.indexOf('=');

  if (eq === -1) {
    // Valueless attribute: `<div class>`. The value span is empty and sits at
    // the end of the attribute, so writing to it produces `class="…"` only once
    // we add the quotes (see edit.ts).
    return {
      attrSpan,
      valueSpan: { start: attrSpan.end, end: attrSpan.end },
      quote: '',
      raw: '',
    };
  }

  let i = eq + 1;
  while (i < text.length && /\s/.test(text[i])) i++;

  const quoteChar = text[i];
  if (quoteChar === '"' || quoteChar === "'") {
    const valueStart = attrSpan.start + i + 1;
    // parse5's attribute span ends after the closing quote.
    const closing = text.lastIndexOf(quoteChar);
    const valueEnd = attrSpan.start + (closing > i ? closing : text.length);
    return {
      attrSpan,
      valueSpan: { start: valueStart, end: valueEnd },
      quote: quoteChar,
      raw: source.slice(valueStart, valueEnd),
    };
  }

  // Unquoted value: runs to the end of the attribute span.
  return {
    attrSpan,
    valueSpan: { start: attrSpan.start + i, end: attrSpan.end },
    quote: '',
    raw: source.slice(attrSpan.start + i, attrSpan.end),
  };
}

function firstTextHint(el: Element): string | undefined {
  for (const child of childrenOf(el)) {
    if (isTextNode(child)) {
      const trimmed = child.value.trim().replace(/\s+/g, ' ');
      if (trimmed) return trimmed.slice(0, 60);
    }
  }
  return undefined;
}

/**
 * Parse a page into a {@link PageModel}.
 *
 * veIds are assigned by pre-order document walk, so they are stable across
 * re-parses as long as the element structure hasn't changed — which is exactly
 * the case for a class-only edit.
 */
export function parsePage(source: string): PageModel {
  const doc = parse(source, { sourceCodeLocationInfo: true });

  const elements: VeElement[] = [];
  const byId = new Map<number, VeElement>();
  const roots: number[] = [];

  const walk = (node: ParentNode, parentId: number | null, depth: number, inTemplate: boolean): void => {
    for (const child of childrenOf(node)) {
      if (!isElement(child)) continue;

      const loc = child.sourceCodeLocation;
      // Implied elements (an omitted <tbody>, a synthesised <head>) have no
      // source location. They cannot be addressed or annotated, but their
      // children can, so keep walking with the same parent id.
      if (!loc || !loc.startTag) {
        walk(child, parentId, depth, inTemplate || child.tagName === 'template');
        const tmpl = (child as { content?: ParentNode }).content;
        if (tmpl) walk(tmpl, parentId, depth, true);
        continue;
      }

      const veId = elements.length;
      const attrs: Record<string, string> = {};
      for (const attr of child.attrs) attrs[attr.name] = attr.value;

      const startTagSpan: Span = { start: loc.startTag.startOffset, end: loc.startTag.endOffset };
      const el: VeElement = {
        veId,
        tagName: child.tagName,
        attrs,
        span: { start: loc.startOffset, end: loc.endOffset },
        startTagSpan,
        // `<` + tag name. Attribute insertions go here.
        attrInsertOffset: startTagSpan.start + 1 + child.tagName.length,
        parentId,
        childIds: [],
        depth,
        textHint: firstTextHint(child),
        inTemplate,
      };

      const classLoc = loc.attrs?.class;
      if (classLoc) {
        el.classAttr = locateAttrValue(source, {
          start: classLoc.startOffset,
          end: classLoc.endOffset,
        });
      }

      elements.push(el);
      byId.set(veId, el);
      if (parentId === null) roots.push(veId);
      else byId.get(parentId)!.childIds.push(veId);

      walk(child, veId, depth + 1, inTemplate);
      const tmplContent = (child as { content?: ParentNode }).content;
      if (tmplContent) walk(tmplContent, veId, depth + 1, true);
    }
  };

  walk(doc, null, 0, false);

  return { source, elements, byId, roots };
}

/** The element's class string exactly as written in the source, or ''. */
export function getClassString(page: PageModel, veId: number): string {
  return page.byId.get(veId)?.classAttr?.raw ?? '';
}

/** A readable CSS-ish selector for an element, used in layers + AI context. */
export function describeElement(page: PageModel, veId: number): string {
  const el = page.byId.get(veId);
  if (!el) return '';
  const id = el.attrs.id ? `#${el.attrs.id}` : '';
  const first = (el.classAttr?.raw ?? '').trim().split(/\s+/).filter(Boolean)[0];
  const cls = first ? `.${first}` : '';
  return `${el.tagName}${id}${cls}`;
}

/** The source text of the element, open tag through close tag. */
export function outerHtml(page: PageModel, veId: number): string {
  const el = page.byId.get(veId);
  if (!el) return '';
  return page.source.slice(el.span.start, el.span.end);
}
