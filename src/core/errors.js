/**
 * Secret-free error codes and safe user-facing messages for Pootu.
 * Never include decrypted values, master passwords, or secret payloads in error messages.
 */

export const ERROR_CODES = Object.freeze({
  // Vault / format / crypto
  INVALID_INPUT: 'INVALID_INPUT',
  VAULT_TOO_LARGE: 'VAULT_TOO_LARGE',
  FILE_TRUNCATED: 'FILE_TRUNCATED',
  INVALID_MAGIC: 'INVALID_MAGIC',
  UNSUPPORTED_VERSION: 'UNSUPPORTED_VERSION',
  INVALID_HEADER_LENGTH: 'INVALID_HEADER_LENGTH',
  HEADER_TOO_LARGE: 'HEADER_TOO_LARGE',
  CORRUPT_HEADER_JSON: 'CORRUPT_HEADER_JSON',
  INVALID_HEADER: 'INVALID_HEADER',
  INVALID_BASE64: 'INVALID_BASE64',
  UNSUPPORTED_KDF: 'UNSUPPORTED_KDF',
  UNSUPPORTED_CIPHER: 'UNSUPPORTED_CIPHER',
  KDF_MEMORY_OUT_OF_BOUNDS: 'KDF_MEMORY_OUT_OF_BOUNDS',
  KDF_ITERATIONS_OUT_OF_BOUNDS: 'KDF_ITERATIONS_OUT_OF_BOUNDS',
  KDF_PARALLELISM_OUT_OF_BOUNDS: 'KDF_PARALLELISM_OUT_OF_BOUNDS',
  INVALID_SALT_LENGTH: 'INVALID_SALT_LENGTH',
  INVALID_NONCE_LENGTH: 'INVALID_NONCE_LENGTH',
  DECRYPTION_FAILED: 'DECRYPTION_FAILED_WRONG_PASSWORD_OR_TAMPERED',
  CORRUPT_PAYLOAD: 'CORRUPT_PAYLOAD',
  KDF_FAILED: 'KDF_FAILED',

  // Session / auth
  VAULT_LOCKED: 'VAULT_LOCKED',
  VAULT_NOT_FOUND: 'VAULT_NOT_FOUND',
  VAULT_ALREADY_EXISTS: 'VAULT_ALREADY_EXISTS',
  PASSWORD_TOO_SHORT: 'PASSWORD_TOO_SHORT',
  PASSWORD_MISMATCH: 'PASSWORD_MISMATCH',

  // Persistence
  ATOMIC_VERIFY_FAILED: 'ATOMIC_VERIFY_FAILED',
  STORAGE_READ_FAILED: 'STORAGE_READ_FAILED',
  STORAGE_WRITE_FAILED: 'STORAGE_WRITE_FAILED',
  NO_ACTIVE_BYTES: 'NO_ACTIVE_BYTES',

  // Validation
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  INVALID_ENTRY_TYPE: 'INVALID_ENTRY_TYPE',
  ENTRY_NOT_FOUND: 'ENTRY_NOT_FOUND',
  COLLECTION_NOT_FOUND: 'COLLECTION_NOT_FOUND',
  FIELD_TOO_LARGE: 'FIELD_TOO_LARGE',
  ENTRY_TOO_LARGE: 'ENTRY_TOO_LARGE',
  INVALID_GENERATOR_OPTIONS: 'INVALID_GENERATOR_OPTIONS',

  // Backup / restore / file I/O
  BACKUP_INVALID: 'BACKUP_INVALID',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  OPERATION_CANCELED: 'OPERATION_CANCELED',
  CLIPBOARD_FAILED: 'CLIPBOARD_FAILED',
});

export const ERROR_MESSAGES = Object.freeze({
  [ERROR_CODES.INVALID_INPUT]: 'Invalid file or data input.',
  [ERROR_CODES.VAULT_TOO_LARGE]: 'Vault file exceeds the 16 MiB maximum size.',
  [ERROR_CODES.FILE_TRUNCATED]: 'The file is truncated or incomplete.',
  [ERROR_CODES.INVALID_MAGIC]: 'This is not a valid .pootu vault file.',
  [ERROR_CODES.UNSUPPORTED_VERSION]: 'Unsupported .pootu vault format version.',
  [ERROR_CODES.INVALID_HEADER_LENGTH]: 'Vault header length is invalid.',
  [ERROR_CODES.HEADER_TOO_LARGE]: 'Vault header exceeds maximum allowed size.',
  [ERROR_CODES.CORRUPT_HEADER_JSON]: 'Vault header metadata is corrupted.',
  [ERROR_CODES.INVALID_HEADER]: 'Vault header metadata is invalid.',
  [ERROR_CODES.INVALID_BASE64]: 'Vault header contains invalid encoded bytes.',
  [ERROR_CODES.UNSUPPORTED_KDF]: 'Unsupported key derivation algorithm in vault header.',
  [ERROR_CODES.UNSUPPORTED_CIPHER]: 'Unsupported encryption cipher in vault header.',
  [ERROR_CODES.KDF_MEMORY_OUT_OF_BOUNDS]: 'Vault KDF memory parameter is outside safe bounds (8–256 MiB).',
  [ERROR_CODES.KDF_ITERATIONS_OUT_OF_BOUNDS]: 'Vault KDF iteration count is outside safe bounds (1–10).',
  [ERROR_CODES.KDF_PARALLELISM_OUT_OF_BOUNDS]: 'Vault KDF parallelism parameter is outside safe bounds (1–4).',
  [ERROR_CODES.INVALID_SALT_LENGTH]: 'Vault salt length is invalid (expected 16 bytes).',
  [ERROR_CODES.INVALID_NONCE_LENGTH]: 'Vault nonce length is invalid (expected 24 bytes).',
  [ERROR_CODES.DECRYPTION_FAILED]: 'Unable to unlock vault. Check your master password or verify the file has not been modified.',
  [ERROR_CODES.CORRUPT_PAYLOAD]: 'Decrypted vault structure is invalid or corrupted.',
  [ERROR_CODES.KDF_FAILED]: 'Key derivation failed.',

  [ERROR_CODES.VAULT_LOCKED]: 'Vault is locked. Unlock it to continue.',
  [ERROR_CODES.VAULT_NOT_FOUND]: 'No vault file was found.',
  [ERROR_CODES.VAULT_ALREADY_EXISTS]: 'A vault already exists at this location.',
  [ERROR_CODES.PASSWORD_TOO_SHORT]: 'Master password must be at least 8 characters long.',
  [ERROR_CODES.PASSWORD_MISMATCH]: 'Master password confirmation does not match.',

  [ERROR_CODES.ATOMIC_VERIFY_FAILED]: 'Vault write verification failed. Previous vault file was preserved.',
  [ERROR_CODES.STORAGE_READ_FAILED]: 'Failed to read vault file from storage.',
  [ERROR_CODES.STORAGE_WRITE_FAILED]: 'Failed to save vault file. Previous vault file was preserved.',
  [ERROR_CODES.NO_ACTIVE_BYTES]: 'No encrypted vault data is available to export.',

  [ERROR_CODES.VALIDATION_FAILED]: 'One or more fields contain invalid values.',
  [ERROR_CODES.INVALID_ENTRY_TYPE]: 'Unsupported entry type.',
  [ERROR_CODES.ENTRY_NOT_FOUND]: 'Entry could not be found.',
  [ERROR_CODES.COLLECTION_NOT_FOUND]: 'Collection could not be found.',
  [ERROR_CODES.FIELD_TOO_LARGE]: 'A field exceeds the maximum allowed size.',
  [ERROR_CODES.ENTRY_TOO_LARGE]: 'Entry exceeds the maximum allowed size (1 MiB).',
  [ERROR_CODES.INVALID_GENERATOR_OPTIONS]: 'Select at least one character group and a valid length.',

  [ERROR_CODES.BACKUP_INVALID]: 'Selected file is not a valid Pootu backup.',
  [ERROR_CODES.FILE_TOO_LARGE]: 'Selected file exceeds the maximum allowed size.',
  [ERROR_CODES.OPERATION_CANCELED]: 'Operation canceled.',
  [ERROR_CODES.CLIPBOARD_FAILED]: 'Unable to access the clipboard.',
});

/**
 * Structured error carrying a secret-free code.
 */
export class PootuError extends Error {
  /**
   * @param {string} code
   * @param {string} [detail] Optional safe, non-secret detail message.
   */
  constructor(code, detail) {
    super(detail || ERROR_MESSAGES[code] || code);
    this.name = 'PootuError';
    this.code = code;
  }
}

/**
 * Return a safe user-facing message for any thrown error.
 * @param {unknown} err
 * @returns {string}
 */
export function getSafeErrorMessage(err) {
  if (!err) return 'An unexpected error occurred.';
  if (err instanceof PootuError) {
    return ERROR_MESSAGES[err.code] || err.message || 'An error occurred.';
  }
  const msg = typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
  if (ERROR_MESSAGES[msg]) return ERROR_MESSAGES[msg];
  return 'An unexpected error occurred.';
}
