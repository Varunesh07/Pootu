import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultPreferences } from '../core/models.js';
import { getSafeErrorMessage } from '../core/errors.js';
import { getPlatformAdapter } from '../platform/index.js';
import {
  DEFAULT_UNSUPPORTED_STATE,
  disableBiometricUnlock,
  enrollBiometricUnlock,
  getBiometricState,
  openBiometricEnrollmentSettings,
  shouldClearBiometricsOnRestore,
  unlockWithBiometric,
} from '../platform/biometricService.js';
import { VaultEngine } from '../vault/vaultEngine.js';
import { ACTIVITY_EVENTS, createAutoLockController } from './autoLock.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const platform = useMemo(() => getPlatformAdapter(), []);
  const engineRef = useRef(null);
  if (!engineRef.current) {
    engineRef.current = new VaultEngine({ storage: platform.storage, useWorker: true });
  }

  // Always start locked on every launch; never persist decrypted payload outside unlocked state.
  const [status, setStatus] = useState('loading'); // 'loading' | 'needsCreate' | 'locked' | 'unlocked'
  const [payload, setPayload] = useState(null);
  const [storageInfo, setStorageInfo] = useState(null);
  const [preferences, setPreferences] = useState(() => createDefaultPreferences());
  const [biometricState, setBiometricState] = useState(() => ({ ...DEFAULT_UNSUPPORTED_STATE }));
  const [showBioSetupPrompt, setShowBioSetupPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lockReason, setLockReason] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const dialogSuppressionRef = useRef(0);
  const sessionEpochRef = useRef(0);

  const showToast = useCallback((message, tone = 'default') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone, id: Date.now() });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  const refreshBiometricState = useCallback(async () => {
    const next = await getBiometricState(platform);
    setBiometricState(next);
    return next;
  }, [platform]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      engineRef.current?.lock();
    };
  }, []);

  // Apply light/dark theme to document root
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', preferences.theme);
    }
  }, [preferences.theme]);

  // Initial bootstrap: load ONLY non-secret preferences + vault existence + biometric capability
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [prefs, hasVault, info, bio] = await Promise.all([
          platform.preferences.load(),
          engineRef.current.hasVault(),
          platform.storage.getStorageInfo(),
          getBiometricState(platform),
        ]);
        if (!active) return;
        setPreferences(prefs);
        setStorageInfo(info);
        setBiometricState(bio);
        setStatus(hasVault ? 'locked' : 'needsCreate');
      } catch {
        if (!active) return;
        setStatus('needsCreate');
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [platform]);

  const refreshStorageInfo = useCallback(async () => {
    try {
      const info = await platform.storage.getStorageInfo();
      setStorageInfo(info);
    } catch {
      // Non-fatal
    }
  }, [platform]);

  // Counter-based auto-lock suppression so native OS Open/Save/Share/Biometric dialogs never lock mid-operation
  const withDialogLockSuppression = useCallback(async (fn) => {
    dialogSuppressionRef.current += 1;
    try {
      return await fn();
    } finally {
      dialogSuppressionRef.current = Math.max(0, dialogSuppressionRef.current - 1);
    }
  }, []);

  const isAutoLockSuppressed = useCallback(() => dialogSuppressionRef.current > 0, []);

  const createVault = useCallback(
    async (password, confirmation) => {
      const startEpoch = sessionEpochRef.current;
      setBusy(true);
      try {
        const { payload: created } = await engineRef.current.create(password, confirmation);
        if (sessionEpochRef.current !== startEpoch) {
          return { ok: false, error: 'Vault was locked.' };
        }
        // Clear any leftover biometric enrollment when creating a fresh vault
        await disableBiometricUnlock(platform);
        const bio = await refreshBiometricState();
        setPayload(created);
        setLockReason(null);
        setStatus('unlocked');
        if (platform.isNativeMobile && (bio.available || bio.needsEnrollment)) {
          setShowBioSetupPrompt(true);
        }
        await refreshStorageInfo();
        showToast('Vault created and unlocked.');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: getSafeErrorMessage(err), code: err?.code };
      } finally {
        setBusy(false);
      }
    },
    [platform, refreshBiometricState, refreshStorageInfo, showToast]
  );

  const unlockVault = useCallback(
    async (password) => {
      const startEpoch = sessionEpochRef.current;
      setBusy(true);
      try {
        const { payload: decrypted } = await engineRef.current.unlock(password);
        if (sessionEpochRef.current !== startEpoch) {
          return { ok: false, error: 'Vault was locked.' };
        }
        setPayload(decrypted);
        setLockReason(null);
        setStatus('unlocked');
        await refreshStorageInfo();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: getSafeErrorMessage(err), code: err?.code };
      } finally {
        setBusy(false);
      }
    },
    [refreshStorageInfo]
  );

  const unlockVaultWithBiometric = useCallback(async () => {
    setBusy(true);
    try {
      const res = await unlockWithBiometric({
        platform,
        unlockVaultFn: async (password) => {
          const startEpoch = sessionEpochRef.current;
          try {
            const { payload: decrypted } = await engineRef.current.unlock(password);
            if (sessionEpochRef.current !== startEpoch) {
              return { ok: false, error: 'Vault was locked.' };
            }
            setPayload(decrypted);
            setLockReason(null);
            setStatus('unlocked');
            await refreshStorageInfo();
            return { ok: true };
          } catch (err) {
            return { ok: false, error: getSafeErrorMessage(err), code: err?.code };
          }
        },
        withDialogLockSuppression,
      });
      if (!res.ok) {
        await refreshBiometricState();
      }
      return res;
    } finally {
      setBusy(false);
    }
  }, [platform, refreshBiometricState, refreshStorageInfo, withDialogLockSuppression]);

  const enrollBiometric = useCallback(async () => {
    const res = await enrollBiometricUnlock({
      platform,
      withSessionPassword: (fn) => engineRef.current.withSessionPassword(fn),
      withDialogLockSuppression,
    });
    await refreshBiometricState();
    if (res.ok) {
      setShowBioSetupPrompt(false);
      showToast(res.message);
    }
    return res;
  }, [platform, refreshBiometricState, showToast, withDialogLockSuppression]);

  const disableBiometric = useCallback(async () => {
    await disableBiometricUnlock(platform);
    await refreshBiometricState();
    showToast('Fingerprint unlock disabled.');
    return { ok: true };
  }, [platform, refreshBiometricState, showToast]);

  const openBiometricSettings = useCallback(async () => {
    return withDialogLockSuppression(() => openBiometricEnrollmentSettings(platform));
  }, [platform, withDialogLockSuppression]);

  const dismissBioSetupPrompt = useCallback(() => {
    setShowBioSetupPrompt(false);
  }, []);

  const lockVault = useCallback(
    (reason = null) => {
      sessionEpochRef.current += 1;
      engineRef.current.lock();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToast(null);
      setPayload(null);
      setShowBioSetupPrompt(false);
      setLockReason(reason);
      setStatus((prev) => (prev === 'needsCreate' ? 'needsCreate' : 'locked'));
      if (typeof platform.files?.cleanupExports === 'function') {
        platform.files.cleanupExports();
      }
    },
    [platform]
  );

  const saveVault = useCallback(
    async (updater) => {
      const startEpoch = sessionEpochRef.current;
      const { payload: next } = await engineRef.current.save(updater);
      if (sessionEpochRef.current === startEpoch) {
        setPayload(next);
        await refreshStorageInfo();
      }
      return next;
    },
    [refreshStorageInfo]
  );

  const exportEncryptedVault = useCallback(async () => {
    return engineRef.current.exportEncrypted();
  }, []);

  const validateBackupCandidate = useCallback(async (bytes, backupPassword) => {
    return engineRef.current.validateAndRestore(bytes, backupPassword);
  }, []);

  const commitBackupRestore = useCallback(
    async (bytes, backupPassword, comparison = null) => {
      const startEpoch = sessionEpochRef.current;
      const wasUnlocked = engineRef.current.isUnlocked();
      const prevVaultId = wasUnlocked ? engineRef.current.getMetadata()?.vaultId : null;
      const passwordChanged = wasUnlocked
        ? !engineRef.current.matchesSessionPassword(backupPassword)
        : true;
      setBusy(true);
      try {
        const { payload: restored } = await engineRef.current.commitRestore(bytes, backupPassword);
        if (sessionEpochRef.current !== startEpoch) {
          throw new Error('VAULT_LOCKED');
        }
        const sameVault =
          comparison && comparison.sameVault !== undefined
            ? comparison.sameVault
            : prevVaultId
              ? prevVaultId === restored.vaultId
              : null;

        if (shouldClearBiometricsOnRestore({ sameVault, passwordChanged })) {
          await disableBiometricUnlock(platform);
          const bio = await refreshBiometricState();
          if (platform.isNativeMobile && (bio.available || bio.needsEnrollment)) {
            setShowBioSetupPrompt(true);
          }
        }

        setPayload(restored);
        setLockReason(null);
        setStatus('unlocked');
        await refreshStorageInfo();
        showToast('Vault restored successfully.');
        return restored;
      } finally {
        setBusy(false);
      }
    },
    [platform, refreshBiometricState, refreshStorageInfo, showToast]
  );

  const updatePreferences = useCallback(
    async (patch) => {
      const next = await platform.preferences.save({ ...preferences, ...patch });
      setPreferences(next);
      return next;
    },
    [platform, preferences]
  );

  const toggleTheme = useCallback(async () => {
    const nextTheme = preferences.theme === 'dark' ? 'light' : 'dark';
    return updatePreferences({ theme: nextTheme });
  }, [preferences.theme, updatePreferences]);

  const copySecret = useCallback(
    async (text, label = 'Copied to clipboard') => {
      try {
        await platform.clipboard.copyText(text);
        showToast(label);
        return true;
      } catch (err) {
        showToast(getSafeErrorMessage(err), 'danger');
        return false;
      }
    },
    [platform, showToast]
  );

  const clearClipboard = useCallback(async () => {
    try {
      await platform.clipboard.clear();
      showToast('Clipboard cleared.');
      return true;
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
      return false;
    }
  }, [platform, showToast]);

  // Configurable inactivity auto-lock while unlocked (suppressed while native dialogs are open)
  const autoLockRef = useRef(null);
  useEffect(() => {
    if (status !== 'unlocked') {
      autoLockRef.current?.stop();
      autoLockRef.current = null;
      return undefined;
    }

    const controller = createAutoLockController({
      timeoutMinutes: preferences.autoLockMinutes,
      onLock: () => lockVault('inactivity'),
      isSuppressed: isAutoLockSuppressed,
    });
    autoLockRef.current = controller;
    controller.start();

    const handleActivity = () => controller.recordActivity();
    for (const evtName of ACTIVITY_EVENTS) {
      window.addEventListener(evtName, handleActivity, { passive: true });
    }

    return () => {
      controller.stop();
      autoLockRef.current = null;
      for (const evtName of ACTIVITY_EVENTS) {
        window.removeEventListener(evtName, handleActivity);
      }
    };
  }, [status, preferences.autoLockMinutes, isAutoLockSuppressed, lockVault]);

  const value = useMemo(
    () => ({
      platform,
      engine: engineRef.current,
      status,
      payload,
      storageInfo,
      preferences,
      biometricState,
      showBioSetupPrompt,
      busy,
      lockReason,
      toast,
      showToast,
      createVault,
      unlockVault,
      unlockVaultWithBiometric,
      enrollBiometric,
      disableBiometric,
      openBiometricSettings,
      refreshBiometricState,
      dismissBioSetupPrompt,
      lockVault,
      saveVault,
      exportEncryptedVault,
      validateBackupCandidate,
      commitBackupRestore,
      updatePreferences,
      toggleTheme,
      copySecret,
      clearClipboard,
      withDialogLockSuppression,
      isAutoLockSuppressed,
      refreshStorageInfo,
    }),
    [
      platform,
      status,
      payload,
      storageInfo,
      preferences,
      biometricState,
      showBioSetupPrompt,
      busy,
      lockReason,
      toast,
      showToast,
      createVault,
      unlockVault,
      unlockVaultWithBiometric,
      enrollBiometric,
      disableBiometric,
      openBiometricSettings,
      refreshBiometricState,
      dismissBioSetupPrompt,
      lockVault,
      saveVault,
      exportEncryptedVault,
      validateBackupCandidate,
      commitBackupRestore,
      updatePreferences,
      toggleTheme,
      copySecret,
      clearClipboard,
      withDialogLockSuppression,
      isAutoLockSuppressed,
      refreshStorageInfo,
    ]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
