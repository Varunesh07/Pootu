/**
 * Encrypted .pootu backup export and restore helpers.
 * Never touches decrypted JSON during export; validates untrusted files early on restore.
 */

import { ERROR_CODES, PootuError } from '../../core/errors.js';
import { MAX_VAULT_BYTES } from '../../vault/format.js';
import { inspectEnvelope } from '../../vault/vaultEngine.js';

export const POOTU_FILE_FILTERS = Object.freeze([
  { name: 'Pootu Encrypted Vault', extensions: ['pootu'] },
  { name: 'All Files', extensions: ['*'] },
]);

/**
 * Generate default portable backup filename: pootu-backup-YYYYMMDD-r<rev>.pootu
 * @param {number} [revision]
 * @param {Date} [date]
 * @returns {string}
 */
export function buildBackupFilename(revision = 1, date = new Date()) {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const rev = Number.isInteger(revision) && revision > 0 ? revision : 1;
  return `pootu-backup-${yyyy}${mm}${dd}-r${rev}.pootu`;
}

/**
 * Export raw encrypted .pootu bytes via platform save dialog.
 * @param {any} platform
 * @param {Uint8Array} encryptedBytes
 * @param {number} [revision]
 */
export async function exportBackupFile(platform, encryptedBytes, revision = 1) {
  if (!(encryptedBytes instanceof Uint8Array) || encryptedBytes.length === 0) {
    throw new PootuError(ERROR_CODES.NO_ACTIVE_BYTES);
  }
  const defaultName = buildBackupFilename(revision);
  return platform.files.saveFile({
    title: 'Export encrypted .pootu backup',
    defaultName,
    filters: POOTU_FILE_FILTERS,
    bytes: encryptedBytes,
  });
}

/**
 * Pick a candidate .pootu backup file and validate size/header/KDF bounds early
 * (before prompting the user for the backup master password).
 * @param {any} platform
 */
export async function pickAndInspectBackupFile(platform) {
  const picked = await platform.files.pickOpenFile({
    title: 'Select encrypted .pootu backup to restore',
    filters: POOTU_FILE_FILTERS,
    maxBytes: MAX_VAULT_BYTES,
  });
  if (!picked || picked.canceled) {
    return { canceled: true };
  }
  if (picked.oversized) {
    throw new PootuError(ERROR_CODES.VAULT_TOO_LARGE);
  }
  if (!(picked.bytes instanceof Uint8Array)) {
    throw new PootuError(ERROR_CODES.INVALID_INPUT);
  }
  const info = inspectEnvelope(picked.bytes);
  return {
    canceled: false,
    name: picked.name || 'backup.pootu',
    bytes: picked.bytes,
    envelopeInfo: info,
  };
}
