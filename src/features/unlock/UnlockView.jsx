import React, { useState } from 'react';
import { useSession } from '../../app/SessionContext.jsx';
import { BrandMark } from '../../components/BrandMark.jsx';

export function UnlockView() {
  const {
    platform,
    unlockVault,
    unlockVaultWithBiometric,
    biometricState,
    openBiometricSettings,
    busy,
    lockReason,
    preferences,
    toggleTheme,
    storageInfo,
  } = useSession();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [bioNotice, setBioNotice] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBioNotice('');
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

  async function handleBiometricUnlock() {
    setError('');
    setBioNotice('');
    const res = await unlockVaultWithBiometric();
    if (!res.ok && res.message) {
      setBioNotice(res.message);
    }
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
            {biometricState?.canPromptUnlock
              ? 'Use your fingerprint or enter your master password to decrypt your local vault.'
              : 'Enter your master password to decrypt your local vault.'}
          </p>

          {lockReason === 'inactivity' && (
            <div className="alert alert-accent" style={{ marginBottom: 14 }}>
              Vault locked automatically after inactivity.
            </div>
          )}

          {lockReason === 'background' && (
            <div className="alert alert-accent" style={{ marginBottom: 14 }}>
              Vault locked automatically when the app moved to the background.
            </div>
          )}

          {biometricState?.invalidated && !bioNotice && (
            <div className="alert alert-warning" role="alert" style={{ marginBottom: 14 }}>
              {biometricState.message}
            </div>
          )}

          {bioNotice && (
            <div className="alert alert-warning" role="alert" style={{ marginBottom: 14 }}>
              {bioNotice}
            </div>
          )}

          {biometricState?.canPromptUnlock && (
            <>
              <button
                type="button"
                className="btn btn-primary btn-full btn-biometric"
                onClick={handleBiometricUnlock}
                disabled={busy}
              >
                <span className="bio-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                    <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                    <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
                    <path d="M2 12a10 10 0 0 1 18-6" />
                    <path d="M2 16h.01" />
                    <path d="M21.8 16c.2-2 .131-5.354 0-6" />
                    <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                    <path d="M8.65 22c.21-.66.45-1.32.57-2" />
                    <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
                  </svg>
                </span>
                <span>{busy ? 'Decrypting vault…' : 'Unlock with fingerprint'}</span>
              </button>

              <div className="auth-divider">
                <span>or use master password</span>
              </div>
            </>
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
                  autoFocus={!platform.isNativeMobile && !biometricState?.canPromptUnlock}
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

            <button
              type="submit"
              className={`btn btn-full ${biometricState?.canPromptUnlock ? '' : 'btn-primary'}`}
              disabled={busy}
            >
              {busy ? 'Decrypting vault…' : 'Unlock'}
            </button>
          </form>

          {platform.isNativeMobile && biometricState?.needsEnrollment && (
            <div className="alert" style={{ marginTop: 14 }}>
              <div style={{ marginBottom: 8 }}>{biometricState.message}</div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openBiometricSettings()}
              >
                Open Fingerprint Settings
              </button>
            </div>
          )}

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
