/** §7/§9 — reading the project's own theme out of its CSS. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractCssVariables, extractRules, scalesFromCss } from '../src/core/tw/theme.js';
import { defaultScales } from '../src/core/tw/scales.js';

const css = readFileSync(
  join(import.meta.dirname, '..', 'examples', 'sample-site', 'styles.css'),
  'utf8',
);

describe('extractCssVariables', () => {
  const vars = extractCssVariables(css);

  it('finds the :root tokens with their values', () => {
    expect(vars.find((v) => v.name === '--brand')).toMatchObject({
      value: '#0284c7',
      selector: ':root',
    });
    expect(vars.map((v) => v.name)).toContain('--radius');
  });

  it('locates each value precisely enough to rewrite it surgically', () => {
    for (const variable of vars) {
      expect(variable.valueSpan).not.toBeNull();
      expect(css.slice(variable.valueSpan!.start, variable.valueSpan!.end)).toBe(variable.value);
    }
  });

  it('survives CSS it cannot parse', () => {
    expect(extractCssVariables('.a { color: }}} {{')).toEqual([]);
  });
});

describe('extractRules', () => {
  it('lists class rules but not :root', () => {
    const rules = extractRules(css);
    expect(rules.map((r) => r.selector)).toContain('.site-header');
    expect(rules.map((r) => r.selector)).not.toContain(':root');
    const card = rules.find((r) => r.selector === '.feature-card')!;
    expect(card.declarations.map((d) => d.prop)).toContain('transition');
  });
});

describe('scalesFromCss', () => {
  it('merges Tailwind v4 @theme tokens over the defaults', () => {
    const scales = scalesFromCss(`
      @theme {
        --color-brand-500: #0284c7;
        --color-brand-700: #0369a1;
        --color-paper: #fffdf8;
        --spacing-13: 3.25rem;
        --radius-xs: 2px;
        --text-huge: 6rem;
      }
    `);

    expect(scales.palette.brand).toEqual(['500', '700']);
    expect(scales.specialColors).toContain('paper');
    expect(scales.spacing).toContain('13');
    expect(scales.width).toContain('13');
    expect(scales.radius).toContain('xs');
    expect(scales.fontSize).toContain('huge');
    // Defaults are still there.
    expect(scales.palette.sky).toEqual(defaultScales().palette.sky);
  });

  it('does not mutate the scales it was given', () => {
    const base = defaultScales();
    scalesFromCss('@theme { --spacing-99: 1px; }', base);
    expect(base.spacing).not.toContain('99');
  });

  it('falls back to defaults for a stylesheet with no theme', () => {
    expect(scalesFromCss(css).spacing).toEqual(defaultScales().spacing);
  });
});
