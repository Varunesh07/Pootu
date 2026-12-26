import React, { useEffect, useState } from 'react';
import { SessionProvider, useSession } from './SessionContext.jsx';
import { CreateVaultView } from '../features/unlock/CreateVaultView.jsx';
import { UnlockView } from '../features/unlock/UnlockView.jsx';
import { VaultWorkspace } from './VaultWorkspace.jsx';
import { SettingsView } from '../features/settings/SettingsView.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import {
  importEnvFile,
  exportEnvFile,
  encodeEnvText,
  sanitizeEnvExportFilename,
} from '../features/environment/envFileService.js';
import { getSafeErrorMessage } from '../core/errors.js';
import { createBackgroundLockHandler } from './androidLifecycle.js';

function BiometricSetupPrompt() {
  const {
    showBioSetupPrompt,
    dismissBioSetupPrompt,
    biometricState,
    enrollBiometric,
    openBiometricSettings,
    refreshBiometricState,
  } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!showBioSetupPrompt) return null;

  async function handleEnable() {
    setError('');
    setBusy(true);
    try {
      const res = await enrollBiometric();
      if (!res.ok) setError(res.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={showBioSetupPrompt}
      title="Set up fingerprint unlock?"
      confirmLabel={
        biometricState?.available
          ? busy
            ? 'Waiting for fingerprint…'
            : 'Enable fingerprint unlock'
          : 'Open Fingerprint Settings'
      }
      cancelLabel="Not now"
      confirmDisabled={busy}
      onConfirm={() => {
        if (biometricState?.available) {
          handleEnable();
        } else {
          openBiometricSettings().then(() => refreshBiometricState());
        }
      }}
      onCancel={dismissBioSetupPrompt}
    >
      <p style={{ marginTop: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
        {biometricState?.available
          ? 'Your master password is still required for backups and recovery. You can enable Class 3 fingerprint unlock now for fast daily access using Android Keystore.'
          : biometricState?.message}
      </p>
      <div className="alert alert-accent" style={{ fontSize: 12.5 }}>
        Stored separately from your portable <span className="mono">.pootu</span> vault and automatically invalidated if
        new fingerprints are added in Android Settings.
      </div>
      {error && (
        <div className="alert alert-danger" role="alert" style={{ marginTop: 10 }}>
          {error}
        </div>
      )}
    </ConfirmDialog>
  );
}

function UnlockedApp() {
  const {
    platform,
    status,
    lockVault,
    showBioSetupPrompt,
    dismissBioSetupPrompt,
    withDialogLockSuppression,
    isAutoLockSuppressed,
    showToast,
  } = useSession();
  const [pendingExportEnv, setPendingExportEnv] = useState(null); // { entry, mode: 'save' | 'share' }

  const suppressedRef = React.useRef(isAutoLockSuppressed);
  suppressedRef.current = isAutoLockSuppressed;
  const statusRef = React.useRef(status);
  statusRef.current = status;

  // Android lifecycle: lock immediately when moving to background unless a native dialog/biometric prompt is active
  useEffect(() => {
    if (!platform.lifecycle?.addAppStateChangeListener) return undefined;
    let handle = null;
    let disposed = false;

    const onAppStateChange = createBackgroundLockHandler({
      isUnlocked: () => statusRef.current === 'unlocked',
      isSuppressed: () => suppressedRef.current(),
      onLock: (reason) => lockVault(reason),
    });

    Promise.resolve(platform.lifecycle.addAppStateChangeListener(onAppStateChange)).then((sub) => {
      if (disposed) {
        sub?.remove?.();
      } else {
        handle = sub;
      }
    });

    return () => {
      disposed = true;
      handle?.remove?.();
    };
  }, [platform, lockVault]);

  async function handleImportEnv() {
    try {
      const res = await withDialogLockSuppression(() => importEnvFile(platform));
      if (!res || res.canceled) return null;
      showToast(`Imported ${res.name}`);
      return { name: res.name, text: res.text };
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
      throw err;
    }
  }

  function requestExportEnv(entryLike, mode = 'save') {
    if (!entryLike?.fields?.rawText) return;
    setPendingExportEnv({ entry: entryLike, mode });
  }

  async function handleConfirmExportEnv() {
    const req = pendingExportEnv;
    setPendingExportEnv(null);
    if (!req?.entry) return;
    const { entry: target, mode } = req;
    try {
      if (mode === 'share' && typeof platform.files?.shareFile === 'function') {
        const bytes = encodeEnvText(target.fields.rawText);
        const defaultName = sanitizeEnvExportFilename(
          target.fields.filename,
          target.fields.environmentName
        );
        await withDialogLockSuppression(() =>
          platform.files.shareFile({
            title: 'Share plaintext .env file',
            defaultName,
            mimeType: 'text/plain',
            bytes,
          })
        );
        showToast(`Plaintext .env prepared to share: ${defaultName}`);
        return;
      }
      const res = await withDialogLockSuppression(() =>
        exportEnvFile(platform, {
          rawText: target.fields.rawText,
          filename: target.fields.filename,
          environmentName: target.fields.environmentName,
        })
      );
      if (!res?.canceled) {
        showToast(`Plaintext .env exported: ${res.name}`);
      }
    } catch (err) {
      showToast(getSafeErrorMessage(err), 'danger');
    }
  }

  const isShareMode = pendingExportEnv?.mode === 'share';
  const hasExternalModal = Boolean(pendingExportEnv || showBioSetupPrompt);

  return (
    <>
      <VaultWorkspace
        onImportEnv={handleImportEnv}
        onExportEnv={requestExportEnv}
        canShareEnv={typeof platform.files?.shareFile === 'function'}
        hasExternalModal={hasExternalModal}
        onCloseExternalModal={() => {
          if (pendingExportEnv) setPendingExportEnv(null);
          else if (showBioSetupPrompt) dismissBioSetupPrompt();
        }}
        renderSettingsView={({ onBack }) => <SettingsView onBack={onBack} />}
      />

      <BiometricSetupPrompt />

      <ConfirmDialog
        open={Boolean(pendingExportEnv)}
        title={isShareMode ? 'Plaintext .env share warning' : 'Plaintext .env export warning'}
        confirmLabel={
          isShareMode
            ? 'I understand — Share plaintext .env'
            : 'I understand — Export plaintext .env'
        }
        confirmVariant="danger"
        onConfirm={handleConfirmExportEnv}
        onCancel={() => setPendingExportEnv(null)}
      >
        <div className="alert alert-warning" style={{ marginBottom: 12 }}>
          <strong>Unencrypted plaintext file:</strong> Exported or shared <span className="mono">.env</span> files are{' '}
          <strong>NOT encrypted</strong>. Anyone with access to the destination app or folder can read all secrets
          inside.
        </div>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
          <strong>Git commit risk:</strong> Double-check that this file is listed in your project&apos;s{' '}
          <span className="mono">.gitignore</span> before saving it inside a repository so credentials are never
          accidentally committed or pushed.
        </p>
      </ConfirmDialog>
    </>
  );
}

function ToastHost() {
  const { toast } = useSession();
  if (!toast) return null;
  return (
    <div className="toast-container" aria-live="polite" role="status">
      <div className={`toast ${toast.tone === 'danger' ? 'toast-danger' : ''}`}>
        {toast.message}
      </div>
    </div>
  );
}

function AppRouter() {
  const { status } = useSession();
  if (status === 'loading') {
    return <div className="loading-screen">Loading Pootu…</div>;
  }
  if (status === 'needsCreate') {
    return <CreateVaultView />;
  }
  if (status === 'locked') {
    return <UnlockView />;
  }
  return <UnlockedApp />;
}

export function App() {
  return (
    <SessionProvider>
      <AppRouter />
      <ToastHost />
    </SessionProvider>
  );
}
export default App;
