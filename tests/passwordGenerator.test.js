import { describe, it, expect } from 'vitest';
import { generatePassword, CHAR_GROUPS, PASSWORD_GEN_BOUNDS } from '../src/core/passwordGenerator.js';
import { ERROR_CODES } from '../src/core/errors.js';

describe('CSPRNG password generator', () => {
  it('honors requested length and guarantees >= 1 char from each enabled group over 250 samples', () => {
    for (let i = 0; i < 250; i += 1) {
      const len = 12 + (i % 25);
      const pw = generatePassword({
        length: len,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: true,
      });
      expect(pw.length).toBe(len);
      expect([...pw].some((c) => CHAR_GROUPS.uppercase.includes(c))).toBe(true);
      expect([...pw].some((c) => CHAR_GROUPS.lowercase.includes(c))).toBe(true);
      expect([...pw].some((c) => CHAR_GROUPS.digits.includes(c))).toBe(true);
      expect([...pw].some((c) => CHAR_GROUPS.symbols.includes(c))).toBe(true);
    }
  });

  it('respects disabled character groups strictly', () => {
    const digitsOnly = generatePassword({
      length: 16,
      uppercase: false,
      lowercase: false,
      digits: true,
      symbols: false,
    });
    expect(digitsOnly).toMatch(/^[0-9]{16}$/);

    const alphaOnly = generatePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      digits: false,
      symbols: false,
    });
    expect(alphaOnly).toMatch(/^[A-Za-z]{24}$/);
  });

  it('rejects invalid lengths and all-disabled groups', () => {
    expect(() => generatePassword({ length: PASSWORD_GEN_BOUNDS.minLength - 1 })).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_GENERATOR_OPTIONS })
    );
    expect(() => generatePassword({ length: PASSWORD_GEN_BOUNDS.maxLength + 1 })).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_GENERATOR_OPTIONS })
    );
    expect(() =>
      generatePassword({ length: 16, uppercase: false, lowercase: false, digits: false, symbols: false })
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.INVALID_GENERATOR_OPTIONS }));
  });
});
