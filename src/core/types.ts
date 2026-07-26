/**
 * Shared types for the source-mapping engine (§3).
 *
 * Everything in `src/core` is pure: no Electron, no DOM, no filesystem. That is
 * what makes the risky logic unit-testable in a headless environment.
 */

/** A half-open span of absolute character offsets into the page source. */
export interface Span {
  start: number;
  /** Exclusive. */
  end: number;
}

/** The `class` attribute of an element, located precisely in the source text. */
export interface ClassAttr {
  /** Span of the whole attribute, e.g. `class="a b"`. */
  attrSpan: Span;
  /**
   * Span of just the value between the quotes, e.g. `a b`.
   * For a valueless attribute (`<div class>`) this is an empty span sitting at
   * the end of the attribute.
   */
  valueSpan: Span;
  /** The quote character used in the source, or '' when the value is unquoted. */
  quote: '"' | "'" | '';
  /** The raw source text of the value (entities not decoded). */
  raw: string;
}

/** One element in the page, with its exact source spans. */
export interface VeElement {
  /** Stable id, assigned in document order on every parse. */
  veId: number;
  tagName: string;
  /** Attributes as parsed (names lower-cased, values decoded by parse5). */
  attrs: Record<string, string>;
  /** Span of the whole element, open tag through close tag. */
  span: Span;
  /** Span of the start tag only, e.g. `<div class="a">`. */
  startTagSpan: Span;
  /**
   * Offset at which a new attribute can be inserted: immediately after the tag
   * name in the start tag. Used both for preview annotation and for adding a
   * `class` attribute to an element that has none.
   */
  attrInsertOffset: number;
  /** Present only when the element actually has a `class` attribute. */
  classAttr?: ClassAttr;
  parentId: number | null;
  childIds: number[];
  /** Depth from the document root (html = 0). */
  depth: number;
  /** First bit of text content, for the layers tree hint. */
  textHint?: string;
  /** True when the element is inside a `<template>`'s content fragment. */
  inTemplate: boolean;
}

/** A parsed page: the source text plus everything we know about its elements. */
export interface PageModel {
  /** The exact file text this model was derived from. */
  source: string;
  /** Elements in document order; index in this array === veId. */
  elements: VeElement[];
  byId: Map<number, VeElement>;
  /** veIds of the top-level elements (normally just `html`). */
  roots: number[];
}

/** A single surgical text edit: replace `span` with `text`. */
export interface SourceEdit {
  span: Span;
  text: string;
  /** Free-form label, handy in tests and in the (later) undo stack. */
  label?: string;
}

/** The one edit request shape the inspector — and later the AI — both use. */
export interface ClassEditRequest {
  veId: number;
  newClassString: string;
}

/** A node of the layers tree (§6). */
export interface LayerNode {
  veId: number;
  tagName: string;
  /** id / first class / text snippet — whichever is most useful. */
  hint: string;
  hintKind: 'id' | 'class' | 'text' | 'none';
  children: LayerNode[];
}
