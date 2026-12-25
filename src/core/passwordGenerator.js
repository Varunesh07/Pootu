/**
 * CSPRNG password generator using crypto.getRandomValues with rejection sampling
 * (zero modulo bias) and guaranteed inclusion of at least one character per enabled group.
 * Pure JS — zero React or Electron dependencies.
 */

import { ERROR_CODES, PootuError } from '../core/errors.js';

export const CHAR_GROUPS = Object.freeze({
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/~',
});

export const PASSWORD_GEN_BOUNDS = Object.freeze({
  minLength: 8,
  maxLength: 128,
  defaultLength: 20,
});

/**
 * Return a cryptographically secure uniform integer in [0, max).
 * Uses rejection sampling to eliminate modulo bias.
 * @param {number} max - positive integer <= 0x100000000
 * @returns {number}
 */
export function secureRandomInt(max) {
  if (!Number.isInteger(max) || max <= 0 || max > 0x100000000) {
    throw new PootuError(ERROR_CODES.INVALID_GENERATOR_OPTIONS, 'Invalid random range.');
  }
  if (max === 1) return 0;

  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0];
    if (val < limit) {
      return val % max;
    }
  }
}

/**
 * Fisher-Yates shuffle using CSPRNG rejection sampling.
 * @param {string[]} chars
 * @returns {string[]}
 */
function secureShuffle(chars) {
  const arr = chars.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Generate a cryptographically strong password.
 * @param {{
 *   length?: number,
 *   uppercase?: boolean,
 *   lowercase?: boolean,
 *   digits?: boolean,
 *   symbols?: boolean,
 * }} [options]
 * @returns {string}
 */
export function generatePassword(options = {}) {
  const length = options.length ?? PASSWORD_GEN_BOUNDS.defaultLength;
  const uppercase = options.uppercase ?? true;
  const lowercase = options.lowercase ?? true;
  const digits = options.digits ?? true;
  const symbols = options.symbols ?? true;

  if (!Number.isInteger(length) || length < PASSWORD_GEN_BOUNDS.minLength || length > PASSWORD_GEN_BOUNDS.maxLength) {
    throw new PootuError(
      ERROR_CODES.INVALID_GENERATOR_OPTIONS,
      `Password length must be between ${PASSWORD_GEN_BOUNDS.minLength} and ${PASSWORD_GEN_BOUNDS.maxLength}.`
    );
  }

  const enabledSets = [];
  if (uppercase) enabledSets.push(CHAR_GROUPS.uppercase);
  if (lowercase) enabledSets.push(CHAR_GROUPS.lowercase);
  if (digits) enabledSets.push(CHAR_GROUPS.digits);
  if (symbols) enabledSets.push(CHAR_GROUPS.symbols);

  if (enabledSets.length === 0) {
    throw new PootuError(ERROR_CODES.INVALID_GENERATOR_OPTIONS, 'Enable at least one character group.');
  }

  const pool = enabledSets.join('');
  const result = [];

  // Guarantee at least one character from each enabled group
  for (const group of enabledSets) {
    result.push(group[secureRandomInt(group.length)]);
  }

  // Fill remaining characters uniformly from combined pool
  while (result.length < length) {
    result.push(pool[secureRandomInt(pool.length)]);
  }

  return secureShuffle(result).join('');
}
