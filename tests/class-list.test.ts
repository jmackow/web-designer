/**
 * Whitespace-preserving class-list surgery. If these break, every "small edit,
 * small diff" promise upstream breaks with them.
 */
import { describe, expect, it } from 'vitest';
import {
  appendToken,
  classTokens,
  insertToken,
  parseClassList,
  removeToken,
  replaceToken,
  stringifyClassList,
} from '../src/core/class-list.js';

const MULTILINE = 'mb-6\n       text-4xl\n       font-bold\n       tracking-tight';

describe('parse / stringify', () => {
  it('round-trips any whitespace exactly', () => {
    for (const value of [
      'a b c',
      '  a  b  ',
      MULTILINE,
      '\n  a\n  b\n',
      '',
      '   ',
      'single',
    ]) {
      expect(stringifyClassList(parseClassList(value))).toBe(value);
    }
  });

  it('extracts tokens without their whitespace', () => {
    expect(classTokens('  rounded-lg   p-4 bg-slate-100 ')).toEqual([
      'rounded-lg',
      'p-4',
      'bg-slate-100',
    ]);
  });
});

describe('replaceToken', () => {
  it('swaps one token and keeps every space run', () => {
    expect(replaceToken('rounded-lg   p-4 bg-slate-100', 1, 'p-8')).toBe(
      'rounded-lg   p-8 bg-slate-100',
    );
  });

  it('keeps line breaks and indentation in a multi-line list', () => {
    const out = replaceToken(MULTILINE, 1, 'text-5xl');
    expect(out).toBe('mb-6\n       text-5xl\n       font-bold\n       tracking-tight');
  });

  it('ignores an out-of-range index rather than corrupting the value', () => {
    expect(replaceToken('a b', 7, 'c')).toBe('a b');
  });
});

describe('removeToken', () => {
  it('takes exactly one separator with it', () => {
    expect(removeToken('a b c', 1)).toBe('a c');
    expect(removeToken('a b c', 0)).toBe('b c');
    expect(removeToken('a b c', 2)).toBe('a b');
  });

  it('keeps leading indentation when the first token goes', () => {
    expect(removeToken('  a b', 0)).toBe('  b');
  });

  it('removes a line from a multi-line list', () => {
    expect(removeToken(MULTILINE, 2)).toBe('mb-6\n       text-4xl\n       tracking-tight');
  });

  it('empties the value when the only token goes', () => {
    expect(removeToken('only', 0)).toBe('');
  });
});

describe('appendToken / insertToken', () => {
  it('appends with a single space in a single-line list', () => {
    expect(appendToken('a b', 'c')).toBe('a b c');
  });

  it('appends in the established style of a multi-line list', () => {
    expect(appendToken(MULTILINE, 'italic')).toBe(`${MULTILINE}\n       italic`);
  });

  it('appends before trailing whitespace', () => {
    expect(appendToken('a b\n', 'c')).toBe('a b c\n');
  });

  it('handles an empty or whitespace-only value', () => {
    expect(appendToken('', 'p-4')).toBe('p-4');
    expect(appendToken('   ', 'p-4')).toBe('p-4');
  });

  it('inserts at a position', () => {
    expect(insertToken('a c', 1, 'b')).toBe('a b c');
    expect(insertToken('a b', 9, 'z')).toBe('a b z');
  });
});
