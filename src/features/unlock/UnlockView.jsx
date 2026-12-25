import React, { useState } from 'react';
import { useSession } from '../../app/SessionContext.jsx';
import { BrandMark } from '../../components/BrandMark.jsx';

export function UnlockView() {
  const { unlockVault, busy, lockReason, preferences, toggleTheme, storageInfo } = useSession();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!password) {
      setError('Enter your master password to unlock.');
      return;
    }
    const res = await unlockVault(password);
    if (!res.ok) {
      setError(res.error);
      setPassword('');
      return;
    }
    setPassword('');
  }

  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <div className="auth-brand">
          <BrandMark />
          <span>Pootu</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={toggleTheme}
          title="Toggle light or dark theme"
        >
          {preferences.theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>
      </header>

      <main className="auth-center">
        <div className="auth-card">
          <h1>Unlock vault</h1>
          <p className="auth-subtitle">
            Enter your master password to decrypt your local vault.
          </p>

          {lockReason === 'inactivity' && (
            <div className="alert alert-accent" style={{ marginBottom: 14 }}>
              Vault locked automatically after inactivity.
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="field-group">
              <label className="field-label" htmlFor="unlock-master-password">
                Master password
              </label>
              <div className="input-group-password">
                <input
                  id="unlock-master-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter master password"
                  disabled={busy}
                  required
                />
                <div className="input-group-action">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide master password' : 'Show master password'}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="alert alert-danger" role="alert" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Decrypting vault…' : 'Unlock'}
            </button>
          </form>

          {storageInfo?.vaultPath && (
            <p className="auth-footer-note mono" title={storageInfo.vaultPath} style={{ overflowWrap: 'anywhere', wordBreak: 'normal', fontSize: 11.5 }}>
              {storageInfo.vaultPath}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
