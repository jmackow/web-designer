/**
 * §7 — the inspector's class logic, and its end-to-end path onto disk.
 *
 * The second half of this file is the M4 proof: drive the inspector's own
 * operations against real fixture files and assert the file only ever changes
 * by one token.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addClass,
  buildInspectorModel,
  getSlotState,
  removeTokenByIndex,
  setSlotValue,
  setTokenAt,
  variantHasOverride,
  variantOverrides,
} from '../src/core/tw/model.js';
import { defaultScales } from '../src/core/tw/scales.js';
import { scalesFromCss } from '../src/core/tw/theme.js';
import { applyClassEdit } from '../src/core/edit.js';
import { parsePage } from '../src/core/source-map.js';
import type { PageModel } from '../src/core/types.js';
import { expectPureDeletion, expectPureInsertion, expectSingleTokenDiff } from './helpers/diff.js';

const scales = defaultScales();
const read = (...p: string[]) => readFileSync(join(import.meta.dirname, ...p), 'utf8');
const sampleIndex = () => read('..', 'examples', 'sample-site', 'index.html');
const sampleAbout = () => read('..', 'examples', 'sample-site', 'about.html');

const BUTTON = 'px-4 py-2 hover:bg-sky-700 md:px-6 dark:bg-slate-800 text-[15px] !font-bold wobble-effect';

function idOf(page: PageModel, predicate: (el: PageModel['elements'][number]) => boolean): number {
  const el = page.elements.find(predicate);
  if (!el) throw new Error('element not found');
  return el.veId;
}

describe('buildInspectorModel', () => {
  const model = buildInspectorModel(BUTTON, scales);

  it('sorts tokens into slots per variant layer', () => {
    expect(getSlotState(model, '', 'paddingX').value).toBe('4');
    expect(getSlotState(model, '', 'paddingY').value).toBe('2');
    expect(getSlotState(model, 'hover', 'backgroundColor').value).toBe('sky-700');
    expect(getSlotState(model, 'md', 'paddingX').value).toBe('6');
    expect(getSlotState(model, 'dark', 'backgroundColor').value).toBe('slate-800');
    expect(getSlotState(model, '', 'fontSize')).toMatchObject({ value: '[15px]', isKnown: false });
    expect(getSlotState(model, '', 'fontWeight').value).toBe('bold');
  });

  it('reports unset slots as null rather than guessing', () => {
    expect(getSlotState(model, '', 'display').value).toBeNull();
    expect(getSlotState(model, 'lg', 'paddingX').value).toBeNull();
  });

  it('puts everything it does not claim in the unknown bucket, in source order', () => {
    expect(model.unknown.map((u) => u.raw)).toEqual(['wobble-effect']);
  });

  it('offers the standard variants plus any variant found in the string', () => {
    expect(buildInspectorModel('sm:p-2 [&>*]:mt-1', scales).variantKeys).toEqual([
      '', 'hover', 'focus', 'md', 'lg', 'dark', '[&>*]', 'sm',
    ]);
  });

  it('knows which variant layers carry an override (for the tab dots)', () => {
    expect(variantHasOverride(model, 'hover')).toBe(true);
    expect(variantHasOverride(model, 'md')).toBe(true);
    expect(variantHasOverride(model, 'lg')).toBe(false);
    expect(variantOverrides(model, 'md')).toEqual(['paddingX']);
  });

  it('lets the later of two tokens in the same slot win', () => {
    const dup = buildInspectorModel('p-2 text-slate-500 p-8', scales);
    expect(getSlotState(dup, '', 'paddingAll')).toMatchObject({ value: '8', tokenIndex: 2 });
  });

  it('picks up project theme tokens from the project CSS', () => {
    const themed = scalesFromCss(':root { --color-brand-500: #0af; --spacing-13: 3.25rem; }');
    const m = buildInspectorModel('bg-brand-500 p-13', themed);
    expect(getSlotState(m, '', 'backgroundColor')).toMatchObject({ value: 'brand-500', isKnown: true });
    expect(getSlotState(m, '', 'paddingAll')).toMatchObject({ value: '13', isKnown: true });
    // …and without the project theme those same classes are off-scale.
    const plain = buildInspectorModel('bg-brand-500 p-13', scales);
    expect(getSlotState(plain, '', 'backgroundColor').value).toBeNull();
    expect(plain.unknown.map((u) => u.raw)).toContain('bg-brand-500');
    expect(getSlotState(plain, '', 'paddingAll').isKnown).toBe(false);
  });
});

describe('setSlotValue', () => {
  it('replaces in place, leaving order and spacing untouched', () => {
    expect(setSlotValue('rounded-lg   p-4 bg-slate-100', 'paddingAll', '', '8', scales)).toBe(
      'rounded-lg   p-8 bg-slate-100',
    );
  });

  it('appends when the slot is not present yet', () => {
    expect(setSlotValue('p-4 bg-white', 'display', '', 'flex', scales)).toBe('p-4 bg-white flex');
  });

  it('removes exactly one token when cleared', () => {
    expect(setSlotValue('p-4 bg-white flex', 'display', '', null, scales)).toBe('p-4 bg-white');
    expect(setSlotValue('p-4 bg-white flex', 'backgroundColor', '', null, scales)).toBe('p-4 flex');
  });

  it('writes under the active variant', () => {
    expect(setSlotValue('p-4', 'paddingAll', 'hover', '6', scales)).toBe('p-4 hover:p-6');
    expect(setSlotValue('p-4 md:p-6', 'paddingAll', 'md', '8', scales)).toBe('p-4 md:p-8');
    expect(setSlotValue('p-4 md:p-6', 'paddingAll', 'md', null, scales)).toBe('p-4');
  });

  it('composes stacked variants and negatives correctly', () => {
    expect(setSlotValue('', 'marginTop', 'md:hover', '-4', scales)).toBe('md:hover:-mt-4');
    expect(setSlotValue('-mt-4', 'marginTop', '', '4', scales)).toBe('mt-4');
    expect(setSlotValue('mt-4', 'marginTop', '', '-4', scales)).toBe('-mt-4');
  });

  it('keeps an important marker in the style it was written', () => {
    expect(setSlotValue('!font-bold', 'fontWeight', '', 'medium', scales)).toBe('!font-medium');
    expect(setSlotValue('font-bold!', 'fontWeight', '', 'medium', scales)).toBe('font-medium!');
  });

  it('supports the custom-value escape hatch', () => {
    expect(setSlotValue('text-lg', 'fontSize', '', '[15px]', scales)).toBe('text-[15px]');
    expect(setSlotValue('bg-sky-600', 'backgroundColor', '', '[#0af]', scales)).toBe('bg-[#0af]');
    // …and back off it again.
    expect(setSlotValue('bg-[#0af]', 'backgroundColor', '', 'sky-600', scales)).toBe('bg-sky-600');
  });

  it('never disturbs unknown classes', () => {
    const before = 'site-header p-4 u-stack wobble-effect';
    const after = setSlotValue(before, 'paddingAll', '', '8', scales);
    expect(after).toBe('site-header p-8 u-stack wobble-effect');
    expect(buildInspectorModel(after, scales).unknown.map((u) => u.raw)).toEqual([
      'site-header',
      'u-stack',
      'wobble-effect',
    ]);
  });

  it('appends into a multi-line class list in its own style', () => {
    const multi = 'mb-6\n       text-4xl\n       font-bold';
    expect(setSlotValue(multi, 'textAlign', '', 'text-center', scales)).toBe(
      `${multi}\n       text-center`,
    );
  });

  it('is a no-op when the value is already set', () => {
    expect(setSlotValue('p-4', 'paddingAll', '', '4', scales)).toBe('p-4');
    expect(setSlotValue('p-4', 'paddingAll', '', null, scales)).toBe('');
    expect(setSlotValue('p-4', 'display', '', null, scales)).toBe('p-4');
  });
});

describe('unknown-classes bucket', () => {
  it('edits a chip in place', () => {
    expect(setTokenAt('site-header p-4 u-stack', 2, 'u-flow')).toBe('site-header p-4 u-flow');
  });

  it('removes a chip', () => {
    expect(removeTokenByIndex('site-header p-4 u-stack', 0)).toBe('p-4 u-stack');
  });

  it('treats an emptied chip as a removal', () => {
    expect(setTokenAt('site-header p-4', 0, '  ')).toBe('p-4');
  });

  it('adds hand-typed classes, splitting a paste into separate tokens', () => {
    expect(addClass('p-4', 'shadow-lg')).toBe('p-4 shadow-lg');
    expect(addClass('p-4', '  ring-2   ring-sky-500 ')).toBe('p-4 ring-2 ring-sky-500');
    expect(addClass('p-4', '   ')).toBe('p-4');
  });
});

describe('inspector -> disk: one control, one token', () => {
  const editViaInspector = (
    source: string,
    predicate: (el: PageModel['elements'][number]) => boolean,
    change: (classString: string) => string,
  ) => {
    const page = parsePage(source);
    const veId = idOf(page, predicate);
    const classString = page.byId.get(veId)!.classAttr!.raw;
    return applyClassEdit(page, veId, change(classString));
  };

  it('changing a spacing slot writes one token', () => {
    const source = sampleIndex();
    const result = editViaInspector(source, (el) => el.tagName === 'header', (cls) =>
      setSlotValue(cls, 'paddingX', '', '8', scales),
    );
    expectSingleTokenDiff(source, result.source, 'px-6', 'px-8');
  });

  it('setting a colour under a variant appends one token', () => {
    const source = sampleIndex();
    const result = editViaInspector(source, (el) => el.tagName === 'header', (cls) =>
      setSlotValue(cls, 'backgroundColor', 'hover', 'slate-50', scales),
    );
    expectPureInsertion(source, result.source, 'hover:bg-slate-50');
    expect(result.source).toContain('justify-between py-4 hover:bg-slate-50');
  });

  it('clearing a slot removes one token', () => {
    const source = sampleIndex();
    const result = editViaInspector(source, (el) => el.tagName === 'header', (cls) =>
      setSlotValue(cls, 'alignItems', '', null, scales),
    );
    expectPureDeletion(source, result.source, 'items-center');
  });

  it('a custom value is one token too', () => {
    const source = sampleIndex();
    const result = editViaInspector(source, (el) => el.tagName === 'h1', (cls) =>
      setSlotValue(cls, 'fontSize', '', '[52px]', scales),
    );
    expectSingleTokenDiff(source, result.source, 'text-5xl', 'text-[52px]');
  });

  it('editing an unknown-bucket chip is one token', () => {
    const source = sampleIndex();
    const page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'header');
    const classString = page.byId.get(veId)!.classAttr!.raw;
    const model = buildInspectorModel(classString, scales);
    const chip = model.unknown.find((u) => u.raw === 'site-header')!;

    const result = applyClassEdit(page, veId, setTokenAt(classString, chip.index, 'site-header-alt'));
    expectSingleTokenDiff(source, result.source, 'site-header', 'site-header-alt');
  });

  it('a slot edit inside a multi-line class attribute stays on its own line', () => {
    const source = sampleAbout();
    const result = editViaInspector(source, (el) => el.tagName === 'h1', (cls) =>
      setSlotValue(cls, 'fontWeight', '', 'semibold', scales),
    );
    expectSingleTokenDiff(source, result.source, 'font-bold', 'font-semibold');
    expect(result.source).toContain('class="mb-6\n             text-4xl\n             font-semibold\n             tracking-tight"');
  });

  it('drives ten edits in a row and only the intended tokens ever move', () => {
    const source = sampleIndex();
    let page = parsePage(source);
    const veId = idOf(page, (el) => el.tagName === 'header');

    const steps: [slot: string, variant: string, value: string | null][] = [
      ['paddingX', '', '8'],
      ['paddingY', '', '6'],
      ['alignItems', '', 'items-start'],
      ['justifyContent', '', 'justify-center'],
      ['gap', '', '4'],
      ['backgroundColor', '', 'white'],
      ['backgroundColor', 'dark', 'slate-900'],
      ['display', 'md', 'grid'],
      ['gap', '', null],
      ['paddingY', '', '4'],
    ];

    for (const [slot, variant, value] of steps) {
      const before = page.source;
      const classString = page.byId.get(veId)!.classAttr!.raw;
      page = applyClassEdit(page, veId, setSlotValue(classString, slot, variant, value, scales)).page;
      // Every single step touches exactly one line of the file.
      const changed = before.split('\n').filter((line, i) => line !== page.source.split('\n')[i]);
      expect(changed.length).toBeLessThanOrEqual(1);
    }

    const final = page.byId.get(veId)!.classAttr!.raw;
    // Original tokens are still in their original order…
    expect(final.startsWith('site-header  px-8 border-b flex border-slate-200')).toBe(true);
    // …the unknown project class survived every edit…
    expect(buildInspectorModel(final, scales).unknown.map((u) => u.raw)).toContain('site-header');
    // …and additions landed at the end, in the order they were made.
    expect(final.endsWith('bg-white dark:bg-slate-900 md:grid')).toBe(true);
    // Only the header's line differs from the original file.
    const differing = source.split('\n').filter((line, i) => line !== page.source.split('\n')[i]);
    expect(differing).toHaveLength(1);
  });
});
