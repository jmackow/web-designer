/**
 * §3 — the source-mapping engine. These tests pin down the spans, because every
 * guarantee downstream rests on them being exactly right.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeElement, getClassString, outerHtml, parsePage } from '../src/core/source-map.js';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');
const sample = (name: string) =>
  readFileSync(join(import.meta.dirname, '..', 'examples', 'sample-site', name), 'utf8');

const find = (source: string, predicate: (el: ReturnType<typeof parsePage>['elements'][number]) => boolean) => {
  const page = parsePage(source);
  const el = page.elements.find(predicate);
  if (!el) throw new Error('element not found');
  return { page, el };
};

describe('parsePage', () => {
  const source = fixture('messy.html');

  it('assigns ids in document order and links parents to children', () => {
    const page = parsePage(source);
    expect(page.elements.map((e) => e.veId)).toEqual(page.elements.map((_, i) => i));
    for (const el of page.elements) {
      for (const childId of el.childIds) {
        expect(page.byId.get(childId)!.parentId).toBe(el.veId);
      }
    }
    expect(page.elements[0].tagName).toBe('html');
  });

  it('gives every element a source span that slices back to its own markup', () => {
    const page = parsePage(source);
    for (const el of page.elements) {
      const slice = source.slice(el.span.start, el.span.end);
      expect(slice.startsWith(`<${el.tagName}`) || slice.startsWith(`<${el.tagName.toUpperCase()}`)).toBe(true);
    }
  });

  it('locates a double-quoted class value exactly', () => {
    const { page, el } = find(source, (e) => e.attrs.id === 'panel');
    // (the panel is single-quoted; use the paragraph inside it for the double case)
    const p = page.byId.get(el.childIds.find((id) => page.byId.get(id)!.tagName === 'p')!)!;
    expect(p.classAttr!.quote).toBe('"');
    expect(source.slice(p.classAttr!.valueSpan.start, p.classAttr!.valueSpan.end)).toBe(
      'text-sm text-slate-600',
    );
  });

  it('locates a single-quoted class value exactly, preserving inner runs of spaces', () => {
    const { el } = find(source, (e) => e.attrs.id === 'panel');
    expect(el.classAttr!.quote).toBe("'");
    expect(el.classAttr!.raw).toBe('rounded-lg   p-4 bg-slate-100');
  });

  it('locates an unquoted class value', () => {
    const { el } = find(source, (e) => e.tagName === 'span' && e.attrs.class === 'badge');
    expect(el.classAttr!.quote).toBe('');
    expect(el.classAttr!.raw).toBe('badge');
  });

  it('keeps the newlines and indentation of a multi-line class attribute', () => {
    const { el } = find(source, (e) => e.tagName === 'article');
    expect(el.classAttr!.raw).toContain('\n');
    expect(el.classAttr!.raw.split('\n')).toHaveLength(4);
    expect(el.classAttr!.raw.startsWith('feature-card')).toBe(true);
  });

  it('reports no classAttr for an element without one, but still offers an insert point', () => {
    const { page, el } = find(source, (e) => e.attrs.id === 'bare');
    expect(el.classAttr).toBeUndefined();
    expect(page.source.slice(el.startTagSpan.start, el.attrInsertOffset)).toBe('<section');
  });

  it('handles an uppercase attribute name', () => {
    const { el } = find(source, (e) => e.attrs.class === 'uppercase-attr p-1');
    expect(el.classAttr!.raw).toBe('uppercase-attr p-1');
  });

  it('maps void elements and template content', () => {
    const { el: img } = find(source, (e) => e.tagName === 'img');
    expect(img.classAttr!.raw).toBe('w-10 h-10 rounded-full');
    const { el: li } = find(source, (e) => e.tagName === 'li');
    expect(li.inTemplate).toBe(true);
  });

  it('exposes the raw class string and a readable description', () => {
    const page = parsePage(source);
    const article = page.elements.find((e) => e.tagName === 'article')!;
    expect(getClassString(page, article.veId).startsWith('feature-card')).toBe(true);
    expect(describeElement(page, article.veId)).toBe('article.feature-card');
    expect(outerHtml(page, article.veId).startsWith('<article')).toBe(true);
    expect(outerHtml(page, article.veId).endsWith('</article>')).toBe(true);
  });

  it('parses the sample site pages', () => {
    for (const name of ['index.html', 'about.html']) {
      const page = parsePage(sample(name));
      expect(page.elements.length).toBeGreaterThan(10);
      expect(page.elements.some((e) => e.tagName === 'body')).toBe(true);
    }
  });

  it('keeps ids stable across a class-only re-parse', () => {
    const page = parsePage(source);
    const before = page.elements.map((e) => `${e.veId}:${e.tagName}`);
    const edited = source.replace('class="bg-white"', 'class="bg-black"');
    const after = parsePage(edited).elements.map((e) => `${e.veId}:${e.tagName}`);
    expect(after).toEqual(before);
  });
});
