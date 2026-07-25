/**
 * §6 — The layers tree, built straight from the AST.
 */
import type { LayerNode, PageModel, VeElement } from './types.js';

/** Chrome that isn't part of the visual document. */
const HIDDEN_TAGS = new Set([
  'html',
  'head',
  'meta',
  'title',
  'base',
  'link',
  'script',
  'style',
  'noscript',
]);

/**
 * id > own text > first class. Text wins over class because for a heading or a
 * link the words are what the user is looking for; wrappers have no own text
 * and fall through to their first class.
 */
function hintFor(el: VeElement): { hint: string; hintKind: LayerNode['hintKind'] } {
  if (el.attrs.id) return { hint: `#${el.attrs.id}`, hintKind: 'id' };
  if (el.textHint) return { hint: el.textHint, hintKind: 'text' };
  const first = (el.classAttr?.raw ?? '').trim().split(/\s+/).filter(Boolean)[0];
  if (first) return { hint: `.${first}`, hintKind: 'class' };
  return { hint: '', hintKind: 'none' };
}

/**
 * Build the tree for the current page. Roots at `<body>` when there is one, so
 * the tree shows the visual document rather than the document shell.
 */
export function buildLayerTree(page: PageModel): LayerNode[] {
  const body = page.elements.find((el) => el.tagName === 'body');
  const topIds = body ? body.childIds : page.roots;

  const build = (veId: number): LayerNode | null => {
    const el = page.byId.get(veId);
    if (!el || HIDDEN_TAGS.has(el.tagName)) return null;
    const { hint, hintKind } = hintFor(el);
    return {
      veId,
      tagName: el.tagName,
      hint,
      hintKind,
      children: el.childIds.map(build).filter((n): n is LayerNode => n !== null),
    };
  };

  return topIds.map(build).filter((n): n is LayerNode => n !== null);
}

/** veIds from the root down to (and including) `veId` — used to auto-expand. */
export function ancestorPath(page: PageModel, veId: number): number[] {
  const path: number[] = [];
  let cur = page.byId.get(veId);
  while (cur) {
    path.unshift(cur.veId);
    cur = cur.parentId === null ? undefined : page.byId.get(cur.parentId);
  }
  return path;
}
