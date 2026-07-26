/**
 * §7 — token parsing and slot matching. The important assertions here are the
 * *negative* ones: a slot must not claim a class it only half-understands,
 * because anything unclaimed is displayed faithfully in the unknown bucket.
 */
import { describe, expect, it } from 'vitest';
import { formatToken, parseToken, splitVariants } from '../src/core/tw/token.js';
import { matchSlot, parseColorValue, slotById } from '../src/core/tw/slots.js';
import { defaultScales } from '../src/core/tw/scales.js';

const scales = defaultScales();

const match = (raw: string) => {
  const token = parseToken(raw);
  const hit = matchSlot(token.utility, token.negative, scales);
  return hit ? { slot: hit.slot.id, value: hit.value } : null;
};

describe('parseToken', () => {
  it('splits variants', () => {
    expect(parseToken('md:hover:p-4')).toMatchObject({
      variants: ['md', 'hover'],
      variantKey: 'md:hover',
      utility: 'p-4',
    });
  });

  it('keeps arbitrary variants intact', () => {
    expect(splitVariants('[&>*]:mt-2')).toEqual(['[&>*]', 'mt-2']);
    expect(parseToken('[&>*]:mt-2').variantKey).toBe('[&>*]');
    expect(parseToken('supports-[display:grid]:grid').variantKey).toBe('supports-[display:grid]');
  });

  it('handles both important markers and negatives', () => {
    expect(parseToken('!font-bold')).toMatchObject({ important: true, importantSuffix: false, utility: 'font-bold' });
    expect(parseToken('font-bold!')).toMatchObject({ important: true, importantSuffix: true, utility: 'font-bold' });
    expect(parseToken('-mt-4')).toMatchObject({ negative: true, utility: 'mt-4' });
    expect(parseToken('md:-mt-4')).toMatchObject({ negative: true, variantKey: 'md', utility: 'mt-4' });
  });

  it('round-trips through formatToken', () => {
    for (const raw of ['p-4', 'md:p-4', 'md:hover:-mt-2', '!p-0', 'p-0!', 'dark:bg-[#0af]']) {
      const token = parseToken(raw);
      expect(
        formatToken({
          variantKey: token.variantKey,
          utility: (token.negative ? '-' : '') + token.utility,
          important: token.important,
          importantSuffix: token.importantSuffix,
        }),
      ).toBe(raw);
    }
  });
});

describe('slot matching', () => {
  it('claims layout utilities', () => {
    expect(match('flex')).toEqual({ slot: 'display', value: 'flex' });
    expect(match('hidden')).toEqual({ slot: 'display', value: 'hidden' });
    expect(match('flex-col')).toEqual({ slot: 'flexDirection', value: 'flex-col' });
    expect(match('justify-between')).toEqual({ slot: 'justifyContent', value: 'justify-between' });
    expect(match('items-center')).toEqual({ slot: 'alignItems', value: 'items-center' });
    expect(match('gap-6')).toEqual({ slot: 'gap', value: '6' });
  });

  it('is side-aware about spacing', () => {
    expect(match('p-4')).toEqual({ slot: 'paddingAll', value: '4' });
    expect(match('px-6')).toEqual({ slot: 'paddingX', value: '6' });
    expect(match('pt-0.5')).toEqual({ slot: 'paddingTop', value: '0.5' });
    expect(match('mb-4')).toEqual({ slot: 'marginBottom', value: '4' });
    expect(match('mx-auto')).toEqual({ slot: 'marginX', value: 'auto' });
    expect(match('-mt-4')).toEqual({ slot: 'marginTop', value: '-4' });
  });

  it('does not let padding go negative', () => {
    expect(match('-p-4')).toBeNull();
  });

  it('disambiguates the three `text-` slots', () => {
    expect(match('text-center')).toEqual({ slot: 'textAlign', value: 'text-center' });
    expect(match('text-lg')).toEqual({ slot: 'fontSize', value: 'lg' });
    expect(match('text-slate-600')).toEqual({ slot: 'textColor', value: 'slate-600' });
    expect(match('text-white')).toEqual({ slot: 'textColor', value: 'white' });
    expect(match('text-[15px]')).toEqual({ slot: 'fontSize', value: '[15px]' });
    expect(match('text-[#0af]')).toEqual({ slot: 'textColor', value: '[#0af]' });
  });

  it('claims colours only when they look like colours', () => {
    expect(match('bg-sky-600')).toEqual({ slot: 'backgroundColor', value: 'sky-600' });
    expect(match('bg-[#0af]')).toEqual({ slot: 'backgroundColor', value: '[#0af]' });
    expect(match('bg-white/80')).toEqual({ slot: 'backgroundColor', value: 'white/80' });
    // Background *utilities* that are not colours must stay unclaimed.
    expect(match('bg-cover')).toBeNull();
    expect(match('bg-center')).toBeNull();
    expect(match('bg-gradient-to-r')).toBeNull();
    expect(match('bg-[url(/x.png)]')).toBeNull();
  });

  it('claims radius but not corner-specific radius', () => {
    expect(match('rounded')).toEqual({ slot: 'borderRadius', value: 'DEFAULT' });
    expect(match('rounded-lg')).toEqual({ slot: 'borderRadius', value: 'lg' });
    expect(match('rounded-t-lg')).toBeNull();
    expect(match('rounded-[3px]')).toEqual({ slot: 'borderRadius', value: '[3px]' });
  });

  it('claims font weight but not font family', () => {
    expect(match('font-bold')).toEqual({ slot: 'fontWeight', value: 'bold' });
    expect(match('font-mono')).toBeNull();
  });

  it('leaves project classes and unrecognised utilities alone', () => {
    for (const raw of [
      'site-header',
      'u-stack',
      'prose-ish',
      'wobble-effect',
      'flex-1',
      'border-b',
      'space-y-2',
      'antialiased',
      'tracking-tight',
    ]) {
      expect(match(raw)).toBeNull();
    }
  });

  it('accepts off-scale values but marks them as not known', () => {
    const hit = match('p-13');
    expect(hit).toEqual({ slot: 'paddingAll', value: '13' });
    expect(slotById('paddingAll')!.isKnown('13', scales)).toBe(false);
    expect(slotById('paddingAll')!.isKnown('4', scales)).toBe(true);
  });
});

describe('parseColorValue', () => {
  it('splits family, shade and opacity', () => {
    expect(parseColorValue('sky-600', scales)).toMatchObject({ family: 'sky', shade: '600', opacity: null });
    expect(parseColorValue('sky-600/50', scales)).toMatchObject({ family: 'sky', shade: '600', opacity: '50' });
    expect(parseColorValue('white', scales)).toMatchObject({ family: 'white', shade: null, special: true });
    expect(parseColorValue('not-a-color', scales)).toBeNull();
  });
});

describe('slot build', () => {
  it('produces the utility a value implies', () => {
    expect(slotById('paddingAll')!.build('4')).toBe('p-4');
    expect(slotById('marginTop')!.build('-4')).toBe('-mt-4');
    expect(slotById('borderRadius')!.build('DEFAULT')).toBe('rounded');
    expect(slotById('borderRadius')!.build('lg')).toBe('rounded-lg');
    expect(slotById('textColor')!.build('sky-600')).toBe('text-sky-600');
    expect(slotById('display')!.build('grid')).toBe('grid');
  });
});
