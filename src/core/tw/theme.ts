/**
 * §7 — "Read Tailwind's scales from the project config (fall back to sensible
 * defaults)."
 *
 * v1 targets Tailwind v4 / CDN projects, where the theme lives in CSS as
 * `@theme { --color-brand-500: …; --spacing-13: … }` rather than in a JS
 * config. We parse those with postcss and merge them over the defaults.
 * (Legacy `tailwind.config.js` parsing is deferred — see NOTES.md.)
 */
import postcss from 'postcss';
import type { Root, AtRule, Declaration } from 'postcss';
import { defaultScales, SHADES, type Scales } from './scales.js';

export interface CssVariable {
  name: string;
  value: string;
  /** Span of the value in the source, for the surgical write-back in M7. */
  valueSpan: { start: number; end: number } | null;
  selector: string;
}

function safeParse(css: string): Root | null {
  try {
    return postcss.parse(css);
  } catch {
    return null;
  }
}

/** All custom properties declared in the stylesheet, with source spans. */
export function extractCssVariables(css: string): CssVariable[] {
  const root = safeParse(css);
  if (!root) return [];

  const out: CssVariable[] = [];
  root.walkDecls((decl: Declaration) => {
    if (!decl.prop.startsWith('--')) return;
    const parent = decl.parent;
    const selector =
      parent && parent.type === 'rule'
        ? (parent as unknown as { selector: string }).selector
        : parent && parent.type === 'atrule'
          ? `@${(parent as AtRule).name} ${(parent as AtRule).params}`.trim()
          : '';

    // postcss gives 1-based line/column; convert to absolute offsets so the
    // value can be replaced surgically, exactly like a class span.
    let valueSpan: CssVariable['valueSpan'] = null;
    const start = decl.source?.start;
    if (start && typeof start.offset === 'number') {
      const declStart = start.offset;
      const text = css.slice(declStart, decl.source?.end?.offset ?? declStart);
      const colon = text.indexOf(':');
      if (colon !== -1) {
        let i = colon + 1;
        while (i < text.length && /\s/.test(text[i])) i++;
        let end = text.length;
        while (end > i && /[\s;]/.test(text[end - 1])) end--;
        valueSpan = { start: declStart + i, end: declStart + end };
      }
    }

    out.push({ name: decl.prop, value: decl.value, valueSpan, selector });
  });
  return out;
}

/** Class rules (not at-rules), for the style browser's cards. */
export interface CssRuleSummary {
  selector: string;
  declarations: { prop: string; value: string }[];
}

export function extractRules(css: string): CssRuleSummary[] {
  const root = safeParse(css);
  if (!root) return [];
  const out: CssRuleSummary[] = [];
  root.walkRules((rule) => {
    if (rule.selector.trim() === ':root') return;
    const declarations: { prop: string; value: string }[] = [];
    rule.walkDecls((d) => {
      declarations.push({ prop: d.prop, value: d.value });
    });
    out.push({ selector: rule.selector, declarations });
  });
  return out;
}

const isShade = (s: string) => SHADES.includes(s) || /^\d{1,4}$/.test(s);

/**
 * Merge a project's `@theme` (and `:root`) custom properties into the scales:
 *
 *   --color-brand-500  ->  palette.brand gains shade 500
 *   --color-brand      ->  a special (shadeless) color named `brand`
 *   --spacing-13       ->  spacing gains "13"
 *   --radius-xs        ->  radius gains "xs"
 *   --text-huge        ->  fontSize gains "huge"
 */
export function scalesFromCss(css: string, base: Scales = defaultScales()): Scales {
  const scales: Scales = {
    ...base,
    spacing: [...base.spacing],
    gap: [...base.gap],
    width: [...base.width],
    height: [...base.height],
    fontSize: [...base.fontSize],
    fontWeight: [...base.fontWeight],
    radius: [...base.radius],
    specialColors: [...base.specialColors],
    palette: Object.fromEntries(Object.entries(base.palette).map(([k, v]) => [k, [...v]])),
  };

  const push = (arr: string[], value: string) => {
    if (!arr.includes(value)) arr.push(value);
  };

  for (const variable of extractCssVariables(css)) {
    const name = variable.name.slice(2);

    if (name.startsWith('color-')) {
      const rest = name.slice('color-'.length);
      const lastDash = rest.lastIndexOf('-');
      const family = lastDash === -1 ? rest : rest.slice(0, lastDash);
      const shade = lastDash === -1 ? '' : rest.slice(lastDash + 1);
      if (shade && isShade(shade)) {
        scales.palette[family] = scales.palette[family] ?? [];
        push(scales.palette[family], shade);
      } else {
        push(scales.specialColors, rest);
      }
      continue;
    }

    if (name.startsWith('spacing-')) {
      const value = name.slice('spacing-'.length);
      push(scales.spacing, value);
      push(scales.gap, value);
      push(scales.width, value);
      push(scales.height, value);
    } else if (name.startsWith('radius-')) {
      push(scales.radius, name.slice('radius-'.length));
    } else if (name.startsWith('text-')) {
      push(scales.fontSize, name.slice('text-'.length));
    } else if (name.startsWith('font-weight-')) {
      push(scales.fontWeight, name.slice('font-weight-'.length));
    }
  }

  return scales;
}

/** Merge the theme found across several stylesheets. */
export function scalesFromStylesheets(sheets: string[]): Scales {
  return sheets.reduce((acc, css) => scalesFromCss(css, acc), defaultScales());
}
