import React, { useState } from 'react';
import { evaluatePasswordStrength, LIMITS } from '../../core/validation.js';
import { getSafeErrorMessage } from '../../core/errors.js';
import { useSession } from '../../app/SessionContext.jsx';
import { BrandMark } from '../../components/BrandMark.jsx';
import { pickAndInspectBackupFile } from '../backup/backupService.js';
import { RestoreConfirmDialog } from '../backup/RestoreConfirmDialog.jsx';

export function CreateVaultView() {
  const {
    platform,
    createVault,
    busy,
    preferences,
    toggleTheme,
    withDialogLockSuppression,
  } = useSession();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState('');
  const [restoreState, setRestoreState] = useState(null);

  const strength = evaluatePasswordStrength(password);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < LIMITS.MIN_PASSWORD_LENGTH) {
      setError(`Master password must be at least ${LIMITS.MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirmation) {
      setError('Password confirmation does not match.');
      return;
    }
    if (!acknowledged) {
      setError('Please confirm that you understand forgotten passwords cannot be recovered.');
      return;
    }
    const res = await createVault(password, confirmation);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPassword('');
    setConfirmation('');
  }

  async function handleImportExisting() {
    setError('');
    try {
      const picked = await withDialogLockSuppression(() => pickAndInspectBackupFile(platform));
      if (picked?.canceled) return;
      setRestoreState({
        fileName: picked.name,
        candidateBytes: picked.bytes,
        envelopeInfo: picked.envelopeInfo,
      });
    } catch (err) {
      setError(getSafeErrorMessage(err));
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
          <h1>Create your vault</h1>
          <p className="auth-subtitle">
            All secrets are encrypted locally with Argon2id and XChaCha20-Poly1305. Nothing leaves your device.
          </p>

          <div className="alert alert-warning" style={{ marginBottom: 16 }}>
            <strong>No password recovery:</strong> Pootu is completely offline with no accounts or reset servers.
            If you forget your master password, your encrypted vault cannot be recovered.
          </div>

          <form onSubmit={handleSubmit}>
            <div className="field-group">
              <label className="field-label" htmlFor="create-master-password">
                Master password
              </label>
              <div className="input-group-password">
                <input
                  id="create-master-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  autoFocus={!platform.isNativeMobile}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={`At least ${LIMITS.MIN_PASSWORD_LENGTH} characters`}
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
              {password.length > 0 && (
                <div className="strength-meter">
                  <div className="strength-bars" aria-hidden="true">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`strength-bar ${strength.score >= level ? `active level-${strength.score}` : ''}`}
                      />
                    ))}
                  </div>
                  <span className="field-hint">Strength: {strength.label}</span>
                </div>
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="create-master-confirm">
                Confirm master password
              </label>
              <input
                id="create-master-confirm"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder="Re-enter master password"
                disabled={busy}
                required
              />
            </div>

            <label className="check-row" style={{ marginBottom: 16 }}>
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                disabled={busy}
              />
              <span>I understand that Pootu cannot recover a forgotten master password.</span>
            </label>

            {error && (
              <div className="alert alert-danger" role="alert" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Creating encrypted vault…' : 'Create Vault'}
            </button>
          </form>

          <div className="auth-divider">
            <span>or</span>
          </div>

          <button
            type="button"
            className="btn btn-full"
            onClick={handleImportExisting}
            disabled={busy}
          >
            Import existing backup (.pootu)
          </button>

          <p className="auth-footer-note">
            Offline-only · Local encrypted storage · No telemetry
          </p>
        </div>
      </main>

      <RestoreConfirmDialog
        open={Boolean(restoreState)}
        fileName={restoreState?.fileName}
        candidateBytes={restoreState?.candidateBytes}
        envelopeInfo={restoreState?.envelopeInfo}
        onClose={() => setRestoreState(null)}
      />
    </div>
  );
}
