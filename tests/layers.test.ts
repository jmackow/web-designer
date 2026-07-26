/** §6 — the layers tree, and the ancestor path used to reveal a selection. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ancestorPath, buildLayerTree } from '../src/core/layers.js';
import { parsePage } from '../src/core/source-map.js';
import type { LayerNode } from '../src/core/types.js';

const source = readFileSync(
  join(import.meta.dirname, '..', 'examples', 'sample-site', 'index.html'),
  'utf8',
);
const page = parsePage(source);
const tree = buildLayerTree(page);

const flatten = (nodes: LayerNode[]): LayerNode[] =>
  nodes.flatMap((n) => [n, ...flatten(n.children)]);

describe('buildLayerTree', () => {
  it('roots at the body and nests the document', () => {
    expect(tree.map((n) => n.tagName)).toEqual(['header', 'main', 'footer']);
    const main = tree.find((n) => n.tagName === 'main')!;
    expect(main.children.map((n) => n.tagName)).toEqual(['section', 'section']);
  });

  it('labels nodes with id, first class or text, in that order', () => {
    const nodes = flatten(tree);
    expect(nodes.find((n) => n.tagName === 'header')).toMatchObject({
      hint: '.site-header',
      hintKind: 'class',
    });
    expect(nodes.find((n) => n.hint === '#features')).toMatchObject({ hintKind: 'id' });
    expect(nodes.find((n) => n.tagName === 'h1')).toMatchObject({
      hintKind: 'text',
      hint: 'Files on disk are the source of truth.',
    });
  });

  it('hides document chrome and scripts', () => {
    const tags = flatten(tree).map((n) => n.tagName);
    for (const hidden of ['html', 'head', 'script', 'meta', 'title', 'link']) {
      expect(tags).not.toContain(hidden);
    }
  });

  it('maps every node back to a real element', () => {
    for (const node of flatten(tree)) {
      expect(page.byId.get(node.veId)!.tagName).toBe(node.tagName);
    }
  });

  it('gives an ancestor path for revealing a selection', () => {
    const h1 = page.elements.find((el) => el.tagName === 'h1')!;
    const path = ancestorPath(page, h1.veId);
    expect(path[path.length - 1]).toBe(h1.veId);
    expect(path.map((id) => page.byId.get(id)!.tagName)).toEqual([
      'html',
      'body',
      'main',
      'section',
      'h1',
    ]);
  });
});
