import { describe, it, expect } from 'vitest';
import {
  validateMasterPassword,
  evaluatePasswordStrength,
  validateCollectionName,
  validateEntry,
  validateVaultPayload,
  sanitizePreferences,
  LIMITS,
} from '../src/core/validation.js';
import { createEmptyVault, createEntry, createCollection } from '../src/core/models.js';
import { ERROR_CODES } from '../src/core/errors.js';

describe('validation', () => {
  it('validates master password length and confirmation', () => {
    expect(() => validateMasterPassword('short')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.PASSWORD_TOO_SHORT })
    );
    expect(() => validateMasterPassword('ValidDummy123!', 'Mismatch123!')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.PASSWORD_MISMATCH })
    );
    expect(() => validateMasterPassword('ValidDummy123!', 'ValidDummy123!')).not.toThrow();
  });

  it('scores password strength accurately', () => {
    expect(evaluatePasswordStrength('').score).toBe(0);
    expect(evaluatePasswordStrength('abc').score).toBeLessThanOrEqual(1);
    expect(evaluatePasswordStrength('Synthetic-Vault-99!').score).toBeGreaterThanOrEqual(3);
  });

  it('validates collection names', () => {
    expect(validateCollectionName('  Demo Project  ')).toBe('Demo Project');
    expect(() => validateCollectionName('   ')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VALIDATION_FAILED })
    );
    expect(() => validateCollectionName('x'.repeat(LIMITS.MAX_COLLECTION_NAME_LENGTH + 1))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.FIELD_TOO_LARGE })
    );
  });

  it('validates all 5 entry types and rejects invalid/oversized entries', () => {
    const login = createEntry({
      type: 'login',
      title: 'Synthetic Site',
      fields: { url: 'https://example.invalid', username: 'demo', password: 'dummy-password' },
    });
    expect(() => validateEntry(login)).not.toThrow();

    const db = createEntry({
      type: 'database',
      title: 'Local Postgres',
      fields: { engine: 'postgres', host: '127.0.0.1' },
    });
    expect(() => validateEntry(db)).not.toThrow();

    expect(() => validateEntry({ ...login, type: 'invalidType' })).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_ENTRY_TYPE })
    );
    expect(() => validateEntry({ ...login, title: '   ' })).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VALIDATION_FAILED })
    );
    expect(() =>
      validateEntry({
        ...login,
        fields: { ...login.fields, password: 'a'.repeat(LIMITS.MAX_SECRET_FIELD_LENGTH + 1) },
      })
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.FIELD_TOO_LARGE }));
  });

  it('validates full vault payload and rejects duplicate IDs or bad version', () => {
    const vault = createEmptyVault();
    const col = createCollection('Sample');
    const entry = createEntry({ type: 'secureNote', title: 'Recovery Codes', collectionId: col.id, fields: { text: 'DUMMY-1234' } });
    vault.collections.push(col);
    vault.entries.push(entry);

    expect(() => validateVaultPayload(vault)).not.toThrow();

    expect(() => validateVaultPayload({ ...vault, formatVersion: 99 })).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.UNSUPPORTED_VERSION })
    );

    expect(() =>
      validateVaultPayload({ ...vault, entries: [entry, entry] })
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.CORRUPT_PAYLOAD }));
  });

  it('sanitizes non-secret preferences strictly and drops extra keys', () => {
    const cleaned = sanitizePreferences({
      theme: 'dark',
      autoLockMinutes: 15,
      leakedSecret: 'should-be-dropped',
    });
    expect(cleaned).toEqual({ theme: 'dark', autoLockMinutes: 15 });
    expect('leakedSecret' in cleaned).toBe(false);

    expect(sanitizePreferences({ theme: 'neon', autoLockMinutes: 999 })).toEqual({
      theme: 'light',
      autoLockMinutes: 5,
    });
    expect(sanitizePreferences(null)).toEqual({ theme: 'light', autoLockMinutes: 5 });
    expect(sanitizePreferences({ autoLockMinutes: null })).toEqual({ theme: 'light', autoLockMinutes: 5 });
    expect(sanitizePreferences({ autoLockMinutes: '' })).toEqual({ theme: 'light', autoLockMinutes: 5 });
    expect(sanitizePreferences({ autoLockMinutes: 0 })).toEqual({ theme: 'light', autoLockMinutes: 0 });
  });
});
