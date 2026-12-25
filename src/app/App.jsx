import React from 'react';
import { SessionProvider, useSession } from './SessionContext.jsx';
import { CreateVaultView } from '../features/unlock/CreateVaultView.jsx';
import { UnlockView } from '../features/unlock/UnlockView.jsx';
import { shortVaultId } from '../core/models.js';

function UnlockedPlaceholder() {
  const { payload, lockVault, preferences, toggleTheme, storageInfo } = useSession();
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-left">
          <div className="auth-brand">
            <span className="auth-brand-mark" aria-hidden="true">ப</span>
            <span>Pootu</span>
          </div>
          <span className="type-badge accent mono">
            {shortVaultId(payload?.vaultId)} · r{payload?.revision}
          </span>
        </div>
        <div className="app-header-right">
          <button type="button" className="btn btn-ghost btn-sm" onClick={toggleTheme}>
            {preferences.theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => lockVault(null)}>
            Lock
          </button>
        </div>
      </header>
      <main className="detail-pane">
        <div className="empty-state">
          <h3>Vault unlocked</h3>
          <p>
            Phase 1 foundation is active. Encrypted persistence ready at{' '}
            <span className="mono">{storageInfo?.vaultPath}</span>.
          </p>
        </div>
      </main>
    </div>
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
  return <UnlockedPlaceholder />;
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
