import { describe, it, expect, vi } from 'vitest';
import {
  BIO_CODES,
  BIO_STATUS,
  disableBiometricUnlock,
  enrollBiometricUnlock,
  getBiometricState,
  shouldClearBiometricsOnRestore,
  unlockWithBiometric,
} from '../src/platform/biometricService.js';
import { ERROR_CODES } from '../src/core/errors.js';

function makePlatform(biometricsOverrides = {}) {
  return {
    biometrics: {
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.AVAILABLE,
        available: true,
        enrolled: false,
        canPromptUnlock: false,
      }),
      enroll: vi.fn().mockResolvedValue({ ok: true, enrolled: true }),
      unlock: vi.fn().mockResolvedValue({ ok: true, password: 'Synthetic-Master-Password-1!' }),
      disable: vi.fn().mockResolvedValue({ ok: true, enrolled: false }),
      openEnrollmentSettings: vi.fn().mockResolvedValue({ ok: true }),
      ...biometricsOverrides,
    },
  };
}

describe('biometricService state machine & fallback safety (mocked native plugin)', () => {
  it('enrolls cleanly when AVAILABLE using active session password under dialog suppression', async () => {
    const platform = makePlatform();
    const events = [];

    const res = await enrollBiometricUnlock({
      platform,
      withSessionPassword: async (fn) => {
        events.push('withSessionPassword');
        return fn('Synthetic-Master-Password-1!');
      },
      withDialogLockSuppression: async (fn) => {
        events.push('suppress-start');
        try {
          return await fn();
        } finally {
          events.push('suppress-end');
        }
      },
    });

    expect(res.ok).toBe(true);
    expect(events).toEqual(['suppress-start', 'withSessionPassword', 'suppress-end']);
    expect(platform.biometrics.enroll).toHaveBeenCalledWith('Synthetic-Master-Password-1!');
  });

  it('refuses enrollment and surfaces guidance when NONE_ENROLLED or NO_HARDWARE', async () => {
    const nonePlatform = makePlatform({
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.NONE_ENROLLED,
        available: false,
        enrolled: false,
        canPromptUnlock: false,
      }),
    });
    const resNone = await enrollBiometricUnlock({
      platform: nonePlatform,
      withSessionPassword: vi.fn(),
    });
    expect(resNone.ok).toBe(false);
    expect(resNone.needsEnrollment).toBe(true);
    expect(resNone.message).toMatch(/No fingerprint is enrolled/i);
    expect(nonePlatform.biometrics.enroll).not.toHaveBeenCalled();

    const noHwPlatform = makePlatform({
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.NO_HARDWARE,
        available: false,
        enrolled: false,
        canPromptUnlock: false,
      }),
    });
    const hwState = await getBiometricState(noHwPlatform);
    expect(hwState.supported).toBe(false);
    expect(hwState.available).toBe(false);
    expect(hwState.canPromptUnlock).toBe(false);
  });

  it('unlocks via biometric password passed transiently into unlockVaultFn', async () => {
    const platform = makePlatform({
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.AVAILABLE,
        available: true,
        enrolled: true,
        canPromptUnlock: true,
      }),
    });
    const unlockVaultFn = vi.fn().mockResolvedValue({ ok: true });
    let suppressed = false;

    const res = await unlockWithBiometric({
      platform,
      unlockVaultFn,
      withDialogLockSuppression: async (fn) => {
        suppressed = true;
        try {
          return await fn();
        } finally {
          suppressed = false;
        }
      },
    });

    expect(res.ok).toBe(true);
    expect(suppressed).toBe(false);
    expect(unlockVaultFn).toHaveBeenCalledWith('Synthetic-Master-Password-1!');
    expect(platform.biometrics.disable).not.toHaveBeenCalled();
  });

  it('auto-cleans Keystore enrollment on INVALIDATED or stale vault password mismatch', async () => {
    const invalidatedPlatform = makePlatform({
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.AVAILABLE,
        available: true,
        enrolled: true,
        canPromptUnlock: true,
      }),
      unlock: vi.fn().mockResolvedValue({ ok: false, code: BIO_CODES.INVALIDATED }),
    });
    const resInv = await unlockWithBiometric({
      platform: invalidatedPlatform,
      unlockVaultFn: vi.fn(),
    });
    expect(resInv.ok).toBe(false);
    expect(resInv.invalidated).toBe(true);
    expect(invalidatedPlatform.biometrics.disable).toHaveBeenCalledTimes(1);

    // Stale decrypted password fails vault decryption -> must wipe enrollment
    const stalePlatform = makePlatform({
      getStatus: vi.fn().mockResolvedValue({
        status: BIO_STATUS.AVAILABLE,
        available: true,
        enrolled: true,
        canPromptUnlock: true,
      }),
    });
    const resStale = await unlockWithBiometric({
      platform: stalePlatform,
      unlockVaultFn: vi.fn().mockResolvedValue({ ok: false, code: ERROR_CODES.DECRYPTION_FAILED }),
    });
    expect(resStale.ok).toBe(false);
    expect(resStale.invalidated).toBe(true);
    expect(stalePlatform.biometrics.disable).toHaveBeenCalledTimes(1);
  });

  it('falls back safely on CANCELED, LOCKOUT, and LOCKOUT_PERMANENT without clearing enrollment', async () => {
    for (const code of [BIO_CODES.CANCELED, BIO_CODES.LOCKOUT, BIO_CODES.LOCKOUT_PERMANENT]) {
      const platform = makePlatform({
        getStatus: vi.fn().mockResolvedValue({
          status: BIO_STATUS.AVAILABLE,
          available: true,
          enrolled: true,
          canPromptUnlock: true,
        }),
        unlock: vi.fn().mockResolvedValue({ ok: false, code }),
      });
      const res = await unlockWithBiometric({ platform, unlockVaultFn: vi.fn() });
      expect(res.ok).toBe(false);
      expect(res.code).toBe(code);
      expect(platform.biometrics.disable).not.toHaveBeenCalled();
    }
  });

  it('disables biometric enrollment and detects when restore requires clearing biometrics', async () => {
    const platform = makePlatform();
    await disableBiometricUnlock(platform);
    expect(platform.biometrics.disable).toHaveBeenCalledTimes(1);

    expect(shouldClearBiometricsOnRestore({ sameVault: false })).toBe(true);
    expect(shouldClearBiometricsOnRestore({ sameVault: null })).toBe(true);
    expect(shouldClearBiometricsOnRestore({ sameVault: true, passwordChanged: true })).toBe(true);
    expect(shouldClearBiometricsOnRestore({ sameVault: true, passwordChanged: false })).toBe(false);
  });
});
