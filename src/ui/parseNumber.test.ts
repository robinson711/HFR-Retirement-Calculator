import { describe, expect, it } from 'vitest';
import { parseNumber } from './components';

describe('parseNumber', () => {
  it('reads plain and formatted numbers', () => {
    expect(parseNumber('2008')).toBe(2008);
    expect(parseNumber(' 50,000 ')).toBe(50000);
    expect(parseNumber('$1,250.50')).toBe(1250.5);
    expect(parseNumber('5.')).toBe(5);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('-2')).toBe(-2);
  });
  it('returns NaN for blank or non-numbers', () => {
    expect(parseNumber('')).toBeNaN();
    expect(parseNumber('   ')).toBeNaN();
    expect(parseNumber('abc')).toBeNaN();
    expect(parseNumber('1e5')).toBeNaN();
    expect(parseNumber('-')).toBeNaN();
  });
});
