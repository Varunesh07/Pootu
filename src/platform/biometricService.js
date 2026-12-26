/**
 * Pure JS biometric authentication state & orchestration helper.
 * Wraps the native PootuBiometric plugin (AndroidX BiometricPrompt + AndroidKeyStore)
 * with clean mockability for Vitest tests and guaranteed master-password fallback.
 *
 * Security invariants:
 * - Never stores plaintext master passwords in JS storage or preferences.
 * - Always wraps native prompts in withDialogLockSuppression when provided.
 * - Clears enrollment automatically on Keystore invalidation or stale vault mismatch.
 */

import { ERROR_CODES } from '../core/errors.js';

export const BIO_STATUS = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  NONE_ENROLLED: 'NONE_ENROLLED',
  NO_HARDWARE: 'NO_HARDWARE',
  HW_UNAVAILABLE: 'HW_UNAVAILABLE',
  UNSUPPORTED: 'UNSUPPORTED',
  SECURITY_UPDATE_REQUIRED: 'SECURITY_UPDATE_REQUIRED',
  INVALIDATED: 'INVALIDATED',
});

export const BIO_CODES = Object.freeze({
  CANCELED: 'CANCELED',
  LOCKOUT: 'LOCKOUT',
  LOCKOUT_PERMANENT: 'LOCKOUT_PERMANENT',
  INVALIDATED: 'INVALIDATED',
  BIOMETRIC_ERROR: 'BIOMETRIC_ERROR',
});

export const DEFAULT_UNSUPPORTED_STATE = Object.freeze({
  supported: false,
  status: BIO_STATUS.UNSUPPORTED,
  available: false,
  enrolled: false,
  canPromptUnlock: false,
  needsEnrollment: false,
  invalidated: false,
  message: '',
});

/**
 * Return a safe user-facing message for a biometric status or failure code.
 * @param {string} code
 * @returns {string}
 */
export function getBiometricMessage(code) {
  switch (code) {
    case BIO_STATUS.AVAILABLE:
      return 'Class 3 fingerprint authentication is available.';
    case BIO_STATUS.NONE_ENROLLED:
      return 'No fingerprint is enrolled on this device yet. Add one in Android Settings to enable fingerprint unlock.';
    case BIO_STATUS.NO_HARDWARE:
      return 'This device does not have strong biometric hardware. Use your master password to unlock.';
    case BIO_STATUS.HW_UNAVAILABLE:
      return 'Biometric sensor is temporarily unavailable. Use your master password to unlock.';
    case BIO_STATUS.SECURITY_UPDATE_REQUIRED:
      return 'A device security update is required before fingerprint unlock can be used.';
    case BIO_CODES.INVALIDATED:
      return 'Fingerprint enrollment changed or the keystore key was invalidated. Unlock with your master password, then re-enable fingerprint unlock in Settings.';
    case BIO_CODES.CANCELED:
      return 'Fingerprint authentication canceled. Enter your master password to unlock.';
    case BIO_CODES.LOCKOUT:
      return 'Too many failed fingerprint attempts. Try again shortly or unlock with your master password.';
    case BIO_CODES.LOCKOUT_PERMANENT:
      return 'Fingerprint authentication is locked by Android. Unlock your device or use your master password.';
    case BIO_CODES.BIOMETRIC_ERROR:
      return 'Fingerprint authentication could not be completed. Use your master password instead.';
    default:
      return 'Biometric unlock is unavailable on this device. Use your master password.';
  }
}

/**
 * Normalize native biometric status response into UI state.
 * @param {any} platform
 * @returns {Promise<Object>}
 */
export async function getBiometricState(platform) {
  if (!platform?.biometrics || typeof platform.biometrics.getStatus !== 'function') {
    return { ...DEFAULT_UNSUPPORTED_STATE };
  }
  try {
    const raw = await platform.biometrics.getStatus();
    const status = raw?.status || BIO_STATUS.UNSUPPORTED;
    const available = Boolean(raw?.available && status === BIO_STATUS.AVAILABLE);
    const enrolled = Boolean(raw?.enrolled);
    const invalidated = status === BIO_STATUS.INVALIDATED;
    return {
      supported: status !== BIO_STATUS.NO_HARDWARE && status !== BIO_STATUS.UNSUPPORTED,
      status,
      available,
      enrolled,
      canPromptUnlock: Boolean(raw?.canPromptUnlock ?? (available && enrolled)),
      needsEnrollment: status === BIO_STATUS.NONE_ENROLLED,
      invalidated,
      message: getBiometricMessage(status),
    };
  } catch {
    return { ...DEFAULT_UNSUPPORTED_STATE };
  }
}

/**
 * Enroll biometric unlock using the active unlocked session password.
 * Never persists plaintext password anywhere in JS.
 * @param {{
 *   platform: any,
 *   withSessionPassword: <T>(fn: (password: string) => Promise<T>) => Promise<T>,
 *   withDialogLockSuppression?: <T>(fn: () => Promise<T>) => Promise<T>,
 * }} options
 */
export async function enrollBiometricUnlock({
  platform,
  withSessionPassword,
  withDialogLockSuppression = (fn) => fn(),
}) {
  const current = await getBiometricState(platform);
  if (!current.available) {
    return {
      ok: false,
      code: current.status,
      needsEnrollment: current.needsEnrollment,
      message: current.message,
    };
  }

  const res = await withDialogLockSuppression(() =>
    withSessionPassword((password) => platform.biometrics.enroll(password))
  );

  if (res?.ok) {
    return {
      ok: true,
      enrolled: true,
      message: 'Fingerprint unlock enabled using Android Keystore.',
    };
  }

  const code = res?.code || BIO_CODES.BIOMETRIC_ERROR;
  return {
    ok: false,
    code,
    needsEnrollment: code === BIO_STATUS.NONE_ENROLLED,
    message: getBiometricMessage(code),
  };
}

/**
 * Prompt fingerprint authentication and pass the decrypted password transiently
 * into unlockVaultFn (which runs Argon2id + XChaCha20-Poly1305 decryption on .pootu).
 * Automatically cleans up enrollment on Keystore invalidation or stale vault mismatch.
 * @param {{
 *   platform: any,
 *   unlockVaultFn: (password: string) => Promise<{ ok: boolean, error?: string, code?: string }>,
 *   withDialogLockSuppression?: <T>(fn: () => Promise<T>) => Promise<T>,
 * }} options
 */
export async function unlockWithBiometric({
  platform,
  unlockVaultFn,
  withDialogLockSuppression = (fn) => fn(),
}) {
  const state = await getBiometricState(platform);
  if (!state.canPromptUnlock) {
    if (state.invalidated) {
      await disableBiometricUnlock(platform);
    }
    return {
      ok: false,
      code: state.status,
      invalidated: state.invalidated,
      needsEnrollment: state.needsEnrollment,
      message: state.message,
    };
  }

  let res;
  try {
    res = await withDialogLockSuppression(() => platform.biometrics.unlock());
  } catch {
    return {
      ok: false,
      code: BIO_CODES.BIOMETRIC_ERROR,
      message: getBiometricMessage(BIO_CODES.BIOMETRIC_ERROR),
    };
  }

  if (!res?.ok || typeof res.password !== 'string' || res.password.length === 0) {
    const code = res?.code || BIO_CODES.BIOMETRIC_ERROR;
    if (code === BIO_CODES.INVALIDATED) {
      await disableBiometricUnlock(platform);
    }
    return {
      ok: false,
      code,
      invalidated: code === BIO_CODES.INVALIDATED,
      needsEnrollment: code === BIO_STATUS.NONE_ENROLLED,
      message: getBiometricMessage(code),
    };
  }

  const unlockResult = await unlockVaultFn(res.password);
  if (unlockResult?.ok) {
    return { ok: true };
  }

  // If the stored biometric key decrypted a password that no longer unlocks the active .pootu file,
  // wipe the stale biometric enrollment so the user isn't stuck in a failing loop.
  if (unlockResult?.code === ERROR_CODES.DECRYPTION_FAILED) {
    await disableBiometricUnlock(platform);
    return {
      ok: false,
      code: BIO_CODES.INVALIDATED,
      invalidated: true,
      message: 'Stored fingerprint key no longer matches this vault. Unlock with your master password and re-enable fingerprint unlock.',
    };
  }

  return {
    ok: false,
    code: unlockResult?.code || BIO_CODES.BIOMETRIC_ERROR,
    message: unlockResult?.error || 'Unable to unlock vault.',
  };
}

/**
 * Remove Android Keystore alias and encrypted biometric blob.
 * @param {any} platform
 */
export async function disableBiometricUnlock(platform) {
  if (!platform?.biometrics || typeof platform.biometrics.disable !== 'function') {
    return { ok: true, enrolled: false };
  }
  try {
    await platform.biometrics.disable();
  } catch {
    // Best-effort cleanup
  }
  return { ok: true, enrolled: false };
}

/**
 * Open Android's native fingerprint/security enrollment settings screen.
 * @param {any} platform
 */
export async function openBiometricEnrollmentSettings(platform) {
  if (!platform?.biometrics || typeof platform.biometrics.openEnrollmentSettings !== 'function') {
    return { ok: false };
  }
  try {
    const res = await platform.biometrics.openEnrollmentSettings();
    return { ok: Boolean(res?.ok) };
  } catch {
    return { ok: false };
  }
}

/**
 * Determine whether restoring a backup should clear existing biometric enrollment.
 * Always clear when switching vaults (different vaultId), when no active vault existed,
 * or when the backup uses a different master password.
 * @param {{ sameVault?: boolean|null, passwordChanged?: boolean }} info
 * @returns {boolean}
 */
export function shouldClearBiometricsOnRestore(info = {}) {
  if (info.sameVault === false || info.sameVault === null || info.sameVault === undefined) {
    return true;
  }
  if (info.passwordChanged) {
    return true;
  }
  return false;
}
