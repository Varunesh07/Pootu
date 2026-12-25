import React, { useState } from 'react';
import { SessionProvider, useSession } from './SessionContext.jsx';
import { CreateVaultView } from '../features/unlock/CreateVaultView.jsx';
import { UnlockView } from '../features/unlock/UnlockView.jsx';
import { VaultWorkspace } from './VaultWorkspace.jsx';
import { SettingsView } from '../features/settings/SettingsView.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { importEnvFile, exportEnvFile } from '../features/environment/envFileService.js';
import { getSafeErrorMessage } from '../core/errors.js';

function UnlockedApp() {
  const { platform, withDialogLockSuppression, showToast } = useSession();
  const [pendingExportEnv, setPendingExportEnv] = useState(null);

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

  function requestExportEnv(entryLike) {
    if (!entryLike?.fields?.rawText) return;
    setPendingExportEnv(entryLike);
  }

  async function handleConfirmExportEnv() {
    const target = pendingExportEnv;
    setPendingExportEnv(null);
    if (!target) return;
    try {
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

  return (
    <>
      <VaultWorkspace
        onImportEnv={handleImportEnv}
        onExportEnv={requestExportEnv}
        renderSettingsView={({ onBack }) => <SettingsView onBack={onBack} />}
      />

      <ConfirmDialog
        open={Boolean(pendingExportEnv)}
        title="Plaintext .env export warning"
        confirmLabel="I understand — Export plaintext .env"
        confirmVariant="danger"
        onConfirm={handleConfirmExportEnv}
        onCancel={() => setPendingExportEnv(null)}
      >
        <div className="alert alert-warning" style={{ marginBottom: 12 }}>
          <strong>Unencrypted plaintext file:</strong> Exported <span className="mono">.env</span> files are{' '}
          <strong>NOT encrypted</strong>. Anyone with access to the saved folder can read all secrets inside.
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
