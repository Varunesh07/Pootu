import React from 'react';
import { SessionProvider, useSession } from './SessionContext.jsx';
import { CreateVaultView } from '../features/unlock/CreateVaultView.jsx';
import { UnlockView } from '../features/unlock/UnlockView.jsx';
import { VaultWorkspace } from './VaultWorkspace.jsx';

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
  return <VaultWorkspace />;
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
