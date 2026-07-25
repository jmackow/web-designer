/**
 * §3 — Write-back. This file is the proof that stands in for clicking around
 * the UI: a class change must produce a one-token diff and leave every other
 * byte of the file — comments, indentation, class order — untouched.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyClassEdit, applyEdits, applySourceEdit, buildClassEdit } from '../src/core/edit.js';
import { parsePage } from '../src/core/source-map.js';
import type { PageModel } from '../src/core/types.js';
import {
  changedLines,
  expectPureInsertion,
  expectSingleTokenDiff,
  expectUntouchedOutside,
} from './helpers/diff.js';

const read = (...p: string[]) => readFileSync(join(import.meta.dirname, ...p), 'utf8');
const messy = () => read('fixtures', 'messy.html');
const sampleIndex = () => read('..', 'examples', 'sample-site', 'index.html');
const sampleAbout = () => read('..', 'examples', 'sample-site', 'about.html');

function idOf(page: PageModel, predicate: (el: PageModel['elements'][number]) => boolean): number {
  const el = page.elements.find(predicate);
  if (!el) throw new Error('element not found');
  return el.veId;
}

describe('applyEdits', () => {
  it('applies several non-overlapping edits right-to-left', () => {
    const source = 'abcdefgh';
    const out = applyEdits(source, [
      { span: { start: 1, end: 2 }, text: 'B' },
      { span: { start: 5, end: 7 }, text: 'FG' },
    ]);
    expect(out).toBe('aBcdeFGh');
  });

  it('refuses overlapping edits rather than corrupting the file', () => {
    expect(() =>
      applyEdits('abcdef', [
        { span: { start: 1, end: 4 }, text: 'x' },
        { span: { start: 3, end: 5 }, text: 'y' },
      ]),
    ).toThrow(/Overlapping/);
  });
});

describe('applyClassEdit — surgical class writes', () => {
  it('changes one token and nothing else in the whole file', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'header');
    const before = page.byId.get(veId)!.classAttr!.raw;
    const after = before.replace('py-4', 'py-6');

    const result = applyClassEdit(page, veId, after);

    expect(result.changed).toBe(true);
    expectSingleTokenDiff(source, result.source, 'py-4', 'py-6');
    expect(changedLines(source, result.source)).toHaveLength(1);
  });

  it('preserves an unusual class order — the untouched tokens do not move', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'header');
    const before = page.byId.get(veId)!.classAttr!.raw;

    const result = applyClassEdit(page, veId, before.replace('flex', 'grid'));
    const after = parsePage(result.source).byId.get(veId)!.classAttr!.raw;

    expect(after).toBe(
      'site-header  px-6 border-b grid border-slate-200 items-center justify-between py-4',
    );
    // The double space and the odd ordering are still exactly as authored.
    expect(after).toContain('site-header  px-6');
  });

  it('keeps every comment in the file', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.attrs.id === 'features');
    const comments = (text: string) => text.match(/<!--[\s\S]*?-->/g) ?? [];

    const result = applyClassEdit(page, veId, 'px-6 py-16 bg-slate-100');
    expect(comments(result.source)).toEqual(comments(source));
  });

  it('preserves the line breaks and indentation of a multi-line class attribute', () => {
    const source = sampleAbout();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'h1');
    const before = page.byId.get(veId)!.classAttr!.raw;

    const result = applyClassEdit(page, veId, before.replace('text-4xl', 'text-5xl'));

    expectSingleTokenDiff(source, result.source, 'text-4xl', 'text-5xl');
    const after = parsePage(result.source).byId.get(veId)!.classAttr!.raw;
    expect(after.split('\n')).toHaveLength(4);
    expect(after).toContain('\n             font-bold');
  });

  it('writes inside single quotes without changing the quote style', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.attrs.id === 'panel');
    const before = page.byId.get(veId)!.classAttr!.raw;

    const result = applyClassEdit(page, veId, before.replace('p-4', 'p-6'));

    expectSingleTokenDiff(source, result.source, 'p-4', 'p-6');
    expect(result.source).toContain("class='rounded-lg   p-6 bg-slate-100'");
  });

  it('adds quotes when an unquoted value would need them', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'span' && el.attrs.class === 'badge');

    const result = applyClassEdit(page, veId, 'badge p-1');

    expect(result.source).toContain('<span class="badge p-1">');
    expect(changedLines(source, result.source)).toHaveLength(1);
  });

  it('leaves an unquoted value unquoted when it stays safe', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'span' && el.attrs.class === 'badge');

    const result = applyClassEdit(page, veId, 'chip');

    expect(result.source).toContain('<span class=chip>');
    expectSingleTokenDiff(source, result.source, 'badge', 'chip');
  });

  it('inserts a class attribute after the tag name when there is none', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.attrs.id === 'bare');

    const result = applyClassEdit(page, veId, 'py-8');

    expect(result.source).toContain('<section class="py-8" id="bare">');
    expectPureInsertion(source, result.source, 'class="py-8"');
  });

  it('does nothing when asked to write an empty class onto an element with none', () => {
    const page = parsePage(messy());
    const veId = idOf(page, (el) => el.attrs.id === 'bare');
    const result = applyClassEdit(page, veId, '   ');
    expect(result.changed).toBe(false);
    expect(result.source).toBe(page.source);
  });

  it('keeps the attribute (empty) when the last class is removed', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'span' && el.attrs.class === 'badge');
    const result = applyClassEdit(page, veId, '');
    expect(result.source).toContain('<span class="">unquoted</span>');
  });

  it('escapes only the enclosing quote character', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'button');
    const result = applyClassEdit(page, veId, 'px-4 [&>*]:mt-2');
    // The ampersand of an arbitrary variant is written through unchanged.
    expect(result.source).toContain('class="px-4 [&>*]:mt-2"');
  });

  it('is a no-op when the new string equals the old one', () => {
    const page = parsePage(messy());
    const veId = idOf(page, (el) => el.attrs.id === 'panel');
    const result = applyClassEdit(page, veId, page.byId.get(veId)!.classAttr!.raw);
    expect(result.changed).toBe(false);
    expect(buildClassEdit(page, veId, page.byId.get(veId)!.classAttr!.raw)).toBeNull();
  });

  it('touches nothing outside the class span', () => {
    const source = messy();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'article');
    const span = page.byId.get(veId)!.classAttr!.valueSpan;

    const result = applyClassEdit(page, veId, 'feature-card p-2 rounded-lg bg-white');

    expectUntouchedOutside(source, result.source, span);
    // The neighbouring attribute and the comment above are intact.
    expect(result.source).toContain('data-role="card"');
    expect(result.source).toContain('<!-- Multi-line class attribute with deliberate indentation -->');
  });

  it('round-trips: edit, re-parse, edit back, and the file is byte-identical', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'header');
    const original = page.byId.get(veId)!.classAttr!.raw;

    const first = applyClassEdit(page, veId, original.replace('py-4', 'py-10'));
    const second = applyClassEdit(first.page, veId, original);

    expect(second.source).toBe(source);
  });

  it('applies successive edits to different elements without drift', () => {
    const source = sampleIndex();
    let page = parsePage(source);
    const headerId = idOf(page, (el) => el.tagName === 'header');
    const footerId = idOf(page, (el) => el.tagName === 'footer');

    page = applyClassEdit(page, headerId, `${page.byId.get(headerId)!.classAttr!.raw} shadow-sm`).page;
    page = applyClassEdit(page, footerId, page.byId.get(footerId)!.classAttr!.raw.replace('py-10', 'py-12')).page;

    expect(page.source).toContain('justify-between py-4 shadow-sm');
    expect(page.source).toContain('px-6 py-12 text-sm');
    expect(changedLines(source, page.source)).toHaveLength(2);
  });
});

describe('applySourceEdit', () => {
  it('replaces an arbitrary span (the seam the AI will use for structural edits)', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'footer');
    const el = page.byId.get(veId)!;

    const result = applySourceEdit(page, el.span, '<footer class="p-4">bye</footer>');

    expect(result.changed).toBe(true);
    expect(result.source).toContain('<footer class="p-4">bye</footer>');
    expect(result.source.slice(0, el.span.start)).toBe(source.slice(0, el.span.start));
  });
});
