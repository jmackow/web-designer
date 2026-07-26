/**
 * §3/§5 — the served copy for Edit mode. The file on disk must never learn that
 * annotation happened.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { annotatePage, resolveVeId } from '../src/core/annotate.js';
import { parsePage } from '../src/core/source-map.js';

const read = (...p: string[]) => readFileSync(join(import.meta.dirname, ...p), 'utf8');

describe('annotatePage', () => {
  const source = read('..', 'examples', 'sample-site', 'index.html');
  const page = parsePage(source);

  it('leaves the source model untouched', () => {
    annotatePage(page);
    expect(page.source).toBe(source);
  });

  it('gives every visible element a data-ve-id that resolves back', () => {
    const html = annotatePage(page, { overlay: false });
    const ids = [...html.matchAll(/data-ve-id="(\d+)"/g)].map((m) => Number(m[1]));

    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(resolveVeId(page, id)).not.toBeNull();

    const header = page.elements.find((el) => el.tagName === 'header')!;
    expect(html).toContain(`<header data-ve-id="${header.veId}" class="site-header`);
  });

  it('does not annotate document chrome', () => {
    const html = annotatePage(page, { overlay: false });
    expect(html).not.toMatch(/<script data-ve-id/);
    expect(html).not.toMatch(/<meta data-ve-id/);
    expect(html).not.toMatch(/<html data-ve-id/);
  });

  it('changes nothing but the injected attributes', () => {
    const html = annotatePage(page, { overlay: false });
    const stripped = html.replace(/ data-ve-id="\d+"/g, '');
    expect(stripped).toBe(source);
  });

  it('injects the overlay script just before </body>', () => {
    const html = annotatePage(page);
    expect(html).toContain('data-ve-overlay-script');
    expect(html.indexOf('__veOverlayInstalled')).toBeLessThan(html.lastIndexOf('</body>'));
    const stripped = html
      .replace(/\n<script data-ve-overlay-script>[\s\S]*?<\/script>\n/, '')
      .replace(/ data-ve-id="\d+"/g, '');
    expect(stripped).toBe(source);
  });

  it('annotates a page with no </body> without losing the overlay', () => {
    const fragment = parsePage('<div class="p-4">hi</div>');
    const html = annotatePage(fragment);
    expect(html).toContain('data-ve-id="');
    expect(html).toContain('__veOverlayInstalled');
  });

  it('survives the messy fixture', () => {
    const messy = parsePage(read('fixtures', 'messy.html'));
    const html = annotatePage(messy, { overlay: false });
    expect(html.replace(/ data-ve-id="\d+"/g, '')).toBe(messy.source);
    expect(html).toContain('<span data-ve-id=');
    expect(html).toContain('<img data-ve-id=');
  });
});
