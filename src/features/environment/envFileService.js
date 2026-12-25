/**
 * Verbatim .env file import/export helpers.
 * Treats file bytes strictly as UTF-8 text — preserves CRLF/LF, comments, blank lines,
 * single/double quotes, multiline values, Unicode, `$`, and `=` without parsing or executing.
 */

import { ERROR_CODES, PootuError } from '../../core/errors.js';
import { LIMITS } from '../../core/validation.js';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8Encoder = new TextEncoder();

export const ENV_FILE_FILTERS = Object.freeze([
  { name: 'Environment Files', extensions: ['env', 'txt'] },
  { name: 'All Files', extensions: ['*'] },
]);

/**
 * Decode raw .env bytes verbatim as UTF-8 without altering line endings or content.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeEnvBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new PootuError(ERROR_CODES.INVALID_INPUT, 'Invalid .env file bytes.');
  }
  if (bytes.length > LIMITS.MAX_ENV_FILE_BYTES) {
    throw new PootuError(ERROR_CODES.FILE_TOO_LARGE, '.env file exceeds 1 MiB maximum size.');
  }
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    throw new PootuError(ERROR_CODES.VALIDATION_FAILED, 'Selected .env file is not valid UTF-8 text.');
  }
}

/**
 * Encode .env rawText verbatim as UTF-8 bytes without altering line endings or content.
 * @param {string} rawText
 * @returns {Uint8Array}
 */
export function encodeEnvText(rawText) {
  if (typeof rawText !== 'string') {
    throw new PootuError(ERROR_CODES.INVALID_INPUT, '.env content must be text.');
  }
  const bytes = utf8Encoder.encode(rawText);
  if (bytes.length > LIMITS.MAX_ENV_FILE_BYTES) {
    throw new PootuError(ERROR_CODES.FIELD_TOO_LARGE, '.env content exceeds 1 MiB maximum size.');
  }
  return bytes;
}

/**
 * Build a safe default filename for exporting an environment entry.
 * Never returns empty string or directory traversal segments.
 * @param {string} filename
 * @param {string} [environmentName]
 * @returns {string}
 */
export function sanitizeEnvExportFilename(filename, environmentName = '') {
  const candidate = String(filename || '').trim();
  const base = candidate.split(/[\\/]/).pop() || '';
  const cleaned = base.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
  if (cleaned.length > 0 && cleaned !== '.' && cleaned !== '..') {
    return cleaned;
  }
  const envPart = String(environmentName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return envPart ? `.env.${envPart}` : '.env';
}

/**
 * Import a verbatim .env file via the platform file adapter.
 * @param {any} platform
 * @returns {Promise<{ canceled: true } | { canceled: false, name: string, text: string }>}
 */
export async function importEnvFile(platform) {
  const picked = await platform.files.pickOpenFile({
    title: 'Import .env file',
    filters: ENV_FILE_FILTERS,
    maxBytes: LIMITS.MAX_ENV_FILE_BYTES,
  });
  if (!picked || picked.canceled) {
    return { canceled: true };
  }
  if (picked.oversized) {
    throw new PootuError(ERROR_CODES.FILE_TOO_LARGE, '.env file exceeds 1 MiB maximum size.');
  }
  const text = decodeEnvBytes(picked.bytes);
  return {
    canceled: false,
    name: picked.name || '.env',
    text,
  };
}

/**
 * Export raw .env text verbatim via the platform file adapter.
 * Caller MUST show mandatory plaintext Git-commit warning before invoking this function.
 * @param {any} platform
 * @param {{ rawText: string, filename?: string, environmentName?: string }} entryFields
 */
export async function exportEnvFile(platform, entryFields) {
  const bytes = encodeEnvText(entryFields.rawText);
  const defaultName = sanitizeEnvExportFilename(entryFields.filename, entryFields.environmentName);
  return platform.files.saveFile({
    title: 'Export plaintext .env file',
    defaultName,
    filters: ENV_FILE_FILTERS,
    bytes,
  });
}
