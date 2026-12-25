/**
 * Schema and size validation for Pootu vault payloads, entries, collections, and master passwords.
 * Pure JS — zero React or Electron dependencies.
 */

import { ENTRY_TYPES, VAULT_FORMAT_VERSION, DEFAULT_AUTO_LOCK_MINUTES, AUTO_LOCK_OPTIONS } from './models.js';
import { ERROR_CODES, PootuError } from './errors.js';

export const LIMITS = Object.freeze({
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_LENGTH: 1024,
  MAX_TITLE_LENGTH: 200,
  MAX_COLLECTION_NAME_LENGTH: 100,
  MAX_SHORT_FIELD_LENGTH: 2048,
  MAX_SECRET_FIELD_LENGTH: 64 * 1024,   // 64 KiB for passwords/API keys/URIs
  MAX_TEXT_FIELD_BYTES: 1024 * 1024,    // 1 MiB for .env rawText / secureNote text
  MAX_NOTES_BYTES: 256 * 1024,          // 256 KiB for entry notes
  MAX_ENTRY_BYTES: 1024 * 1024,         // 1 MiB total serialized entry
  MAX_COLLECTIONS: 500,
  MAX_ENTRIES: 10000,
  MAX_ENV_FILE_BYTES: 1024 * 1024,      // 1 MiB max .env import
});

const textEncoder = new TextEncoder();

function utf8ByteLength(str) {
  return textEncoder.encode(str).length;
}

const VALID_TYPE_SET = new Set(ENTRY_TYPES);

const FIELD_SCHEMAS = Object.freeze({
  login: ['url', 'username', 'password'],
  apiKey: ['provider', 'key'],
  environment: ['environmentName', 'filename', 'rawText'],
  database: ['engine', 'host', 'port', 'database', 'username', 'password', 'connectionUri'],
  secureNote: ['text'],
});

const LARGE_TEXT_FIELDS = new Set(['rawText', 'text']);
const SECRET_FIELDS = new Set(['password', 'key', 'connectionUri']);

/**
 * Validate a master password string.
 * @param {string} password
 * @param {string} [confirmation]
 */
export function validateMasterPassword(password, confirmation) {
  if (typeof password !== 'string' || password.length < LIMITS.MIN_PASSWORD_LENGTH) {
    throw new PootuError(
      ERROR_CODES.PASSWORD_TOO_SHORT,
      `Master password must be at least ${LIMITS.MIN_PASSWORD_LENGTH} characters.`
    );
  }
  if (password.length > LIMITS.MAX_PASSWORD_LENGTH) {
    throw new PootuError(ERROR_CODES.FIELD_TOO_LARGE, 'Master password is too long.');
  }
  if (confirmation !== undefined && password !== confirmation) {
    throw new PootuError(ERROR_CODES.PASSWORD_MISMATCH);
  }
}

/**
 * Estimate simple password strength score (0..4) for UI guidance.
 * @param {string} password
 * @returns {{ score: number, label: string }}
 */
export function evaluatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return { score: 0, label: 'Empty' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  const groups = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;
  if (groups >= 2) score += 1;
  if (groups >= 3 && password.length >= 14) score += 1;
  if (password.length < 8) score = Math.min(score, 1);

  const labels = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
  return { score, label: labels[score] || 'Weak' };
}

/**
 * Validate collection name.
 * @param {string} name
 * @returns {string} Trimmed collection name.
 */
export function validateCollectionName(name) {
  if (typeof name !== 'string') {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Collection name must be text.');
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Collection name is required.');
  }
  if (trimmed.length > LIMITS.MAX_COLLECTION_NAME_LENGTH) {
    throw new PootuError(
      ERROR_CODES.FIELD_TOO_LARGE,
      `Collection name must be ${LIMITS.MAX_COLLECTION_NAME_LENGTH} characters or fewer.`
    );
  }
  return trimmed;
}

/**
 * Validate an entry input or full entry object.
 * Throws PootuError on invalid type, missing title, or oversized fields.
 * @param {Object} entry
 */
export function validateEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Entry must be an object.');
  }
  if (!VALID_TYPE_SET.has(entry.type)) {
    throw new PootuError(ERROR_CODES.INVALID_ENTRY_TYPE);
  }
  if (typeof entry.title !== 'string' || entry.title.trim().length === 0) {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Title is required.');
  }
  if (entry.title.trim().length > LIMITS.MAX_TITLE_LENGTH) {
    throw new PootuError(
      ERROR_CODES.FIELD_TOO_LARGE,
      `Title must be ${LIMITS.MAX_TITLE_LENGTH} characters or fewer.`
    );
  }
  if (entry.collectionId !== null && entry.collectionId !== undefined && typeof entry.collectionId !== 'string') {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Collection ID must be a string or null.');
  }
  if (!entry.fields || typeof entry.fields !== 'object' || Array.isArray(entry.fields)) {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Entry fields must be an object.');
  }

  const allowedKeys = FIELD_SCHEMAS[entry.type];
  for (const key of allowedKeys) {
    const val = entry.fields[key];
    if (val === undefined || val === null) continue;
    if (typeof val !== 'string') {
      throw new PootuError(ERROR_CODES.VALIDATION_FAILED, `Field "${key}" must be text.`);
    }
    if (LARGE_TEXT_FIELDS.has(key)) {
      if (utf8ByteLength(val) > LIMITS.MAX_TEXT_FIELD_BYTES) {
        throw new PootuError(ERROR_CODES.FIELD_TOO_LARGE, `Field "${key}" exceeds 1 MiB limit.`);
      }
    } else if (SECRET_FIELDS.has(key)) {
      if (utf8ByteLength(val) > LIMITS.MAX_SECRET_FIELD_LENGTH) {
        throw new PootuError(ERROR_CODES.FIELD_TOO_LARGE, `Field "${key}" exceeds 64 KiB limit.`);
      }
    } else if (val.length > LIMITS.MAX_SHORT_FIELD_LENGTH) {
      throw new PootuError(
        ERROR_CODES.FIELD_TOO_LARGE,
        `Field "${key}" exceeds ${LIMITS.MAX_SHORT_FIELD_LENGTH} characters.`
      );
    }
  }

  if (entry.notes !== undefined && entry.notes !== null) {
    if (typeof entry.notes !== 'string') {
      throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Notes must be text.');
    }
    if (utf8ByteLength(entry.notes) > LIMITS.MAX_NOTES_BYTES) {
      throw new PootuError(ERROR_CODES.FIELD_TOO_LARGE, 'Notes exceed 256 KiB limit.');
    }
  }

  const serializedSize = utf8ByteLength(JSON.stringify(entry));
  if (serializedSize > LIMITS.MAX_ENTRY_BYTES) {
    throw new PootuError(ERROR_CODES.ENTRY_TOO_LARGE);
  }
}

/**
 * Validate a complete decrypted vault payload before accepting it in memory or restoring.
 * @param {any} payload
 * @returns {import('./models.js').VaultPayload}
 */
export function validateVaultPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault payload must be an object.');
  }
  if (payload.formatVersion !== VAULT_FORMAT_VERSION) {
    throw new PootuError(ERROR_CODES.UNSUPPORTED_VERSION, 'Unsupported vault payload format version.');
  }
  if (typeof payload.vaultId !== 'string' || payload.vaultId.trim().length === 0) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault ID is missing or invalid.');
  }
  if (!Number.isInteger(payload.revision) || payload.revision < 1) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault revision must be a positive integer.');
  }
  if (typeof payload.createdAt !== 'string' || Number.isNaN(Date.parse(payload.createdAt))) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault createdAt timestamp is invalid.');
  }
  if (typeof payload.updatedAt !== 'string' || Number.isNaN(Date.parse(payload.updatedAt))) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault updatedAt timestamp is invalid.');
  }
  if (!Array.isArray(payload.collections) || payload.collections.length > LIMITS.MAX_COLLECTIONS) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault collections list is invalid.');
  }
  if (!Array.isArray(payload.entries) || payload.entries.length > LIMITS.MAX_ENTRIES) {
    throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Vault entries list is invalid.');
  }

  const collectionIds = new Set();
  for (const col of payload.collections) {
    if (!col || typeof col !== 'object' || typeof col.id !== 'string' || col.id.length === 0) {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'A collection has an invalid ID.');
    }
    if (collectionIds.has(col.id)) {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Duplicate collection ID in vault.');
    }
    validateCollectionName(col.name);
    if (typeof col.createdAt !== 'string' || typeof col.updatedAt !== 'string') {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'A collection is missing timestamps.');
    }
    collectionIds.add(col.id);
  }

  const entryIds = new Set();
  for (const entry of payload.entries) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || entry.id.length === 0) {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'An entry has an invalid ID.');
    }
    if (entryIds.has(entry.id)) {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'Duplicate entry ID in vault.');
    }
    validateEntry(entry);
    if (typeof entry.createdAt !== 'string' || typeof entry.updatedAt !== 'string') {
      throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD, 'An entry is missing timestamps.');
    }
    entryIds.add(entry.id);
  }

  return payload;
}

const VALID_LOCK_VALUES = new Set(AUTO_LOCK_OPTIONS.map((o) => o.value));

/**
 * Sanitize non-secret preferences object loaded from disk/localStorage.
 * @param {any} raw
 * @returns {import('./models.js').Preferences}
 */
export function sanitizePreferences(raw) {
  const theme = raw?.theme === 'dark' ? 'dark' : 'light';
  const rawLock = raw && typeof raw === 'object' ? raw.autoLockMinutes : undefined;
  const hasExplicitLock =
    rawLock !== undefined && rawLock !== null && rawLock !== '' && typeof rawLock !== 'boolean';
  const candidateLock = hasExplicitLock ? Number(rawLock) : NaN;
  const autoLockMinutes = VALID_LOCK_VALUES.has(candidateLock)
    ? candidateLock
    : DEFAULT_AUTO_LOCK_MINUTES;
  return { theme, autoLockMinutes };
}
