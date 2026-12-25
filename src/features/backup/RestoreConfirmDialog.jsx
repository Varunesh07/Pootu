import React, { useEffect, useState } from 'react';
import { shortVaultId } from '../../core/models.js';
import { getSafeErrorMessage } from '../../core/errors.js';
import { useSession } from '../../app/SessionContext.jsx';
import { exportBackupFile } from './backupService.js';

function formatTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

/**
 * Explicit-replacement restore dialog:
 *   Step 1: Prompt backup master password & decrypt/validate in memory (active vault untouched)
 *   Step 2: Display vaultId + revision + updatedAt comparison, warn on different vault / older revision,
 *           offer default-checked pre-replacement backup, replace ONLY on explicit confirm.
 */
export function RestoreConfirmDialog({ open, fileName, candidateBytes, envelopeInfo, onClose }) {
  const {
    platform,
    payload,
    exportEncryptedVault,
    validateBackupCandidate,
    commitBackupRestore,
    withDialogLockSuppression,
    showToast,
  } = useSession();

  const [step, setStep] = useState('password'); // 'password' | 'compare'
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [validated, setValidated] = useState(null);
  const [backupFirst, setBackupFirst] = useState(true);

  useEffect(() => {
    if (open) {
      setStep('password');
      setPassword('');
      setShowPassword(false);
      setError('');
      setWorking(false);
      setValidated(null);
      setBackupFirst(true);
    }
  }, [open, candidateBytes]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape' && !working) {
        e.stopPropagation();
        onClose?.();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, working, onClose]);

  if (!open || !candidateBytes) return null;

  async function handleUnlockCandidate(e) {
    e.preventDefault();
    if (!password) {
      setError('Enter the master password for this backup file.');
      return;
    }
    setWorking(true);
    setError('');
    try {
      const result = await validateBackupCandidate(candidateBytes, password);
      setValidated(result);
      setStep('compare');
    } catch (err) {
      setError(getSafeErrorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function handleConfirmReplace() {
    if (!validated) return;
    setWorking(true);
    setError('');
    try {
      if (backupFirst && payload) {
        const currentBytes = await exportEncryptedVault();
        const saved = await withDialogLockSuppression(() =>
          exportBackupFile(platform, currentBytes, payload.revision)
        );
        if (saved?.canceled) {
          setWorking(false);
          showToast('Pre-replacement backup canceled; active vault unchanged.');
          return;
        }
      }
      await commitBackupRestore(candidateBytes, password);
      setPassword('');
      setValidated(null);
      onClose?.();
    } catch (err) {
      setError(getSafeErrorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  const cmp = validated?.comparison;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-dialog-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !working) onClose?.();
      }}
    >
      <div className="modal modal-wide">
        <div className="modal-header">
          <h2 id="restore-dialog-title">Restore encrypted backup</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={onClose}
            disabled={working}
            aria-label="Close restore dialog"
          >
            ✕
          </button>
        </div>

        {step === 'password' ? (
          <form onSubmit={handleUnlockCandidate}>
            <div className="modal-body">
              <p style={{ marginTop: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
                Selected file: <strong className="mono">{fileName}</strong>
                {envelopeInfo && (
                  <span className="muted">
                    {' '}
                    ({(envelopeInfo.byteLength / 1024).toFixed(1)} KiB · Argon2id m={envelopeInfo.header.m}, t={envelopeInfo.header.t})
                  </span>
                )}
              </p>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                Enter the master password for this backup to decrypt and verify it before replacing your active vault.
                Your current vault will not be changed until you explicitly confirm.
              </p>

              <div className="field-group" style={{ marginBottom: 8 }}>
                <label className="field-label" htmlFor="restore-backup-password">
                  Backup master password
                </label>
                <div className="input-group-password">
                  <input
                    id="restore-backup-password"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter backup password"
                    disabled={working}
                    required
                  />
                  <div className="input-group-action">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
              </div>

              {error && (
                <div className="alert alert-danger" role="alert" style={{ marginTop: 10 }}>
                  {error}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onClose} disabled={working}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={working}>
                {working ? 'Verifying backup…' : 'Verify & Compare'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="modal-body">
              <div className="alert alert-accent" style={{ marginBottom: 12 }}>
                Backup verified successfully. Review the comparison below before replacing your active vault.
                Restore is an <strong>explicit replacement</strong> (not a merge).
              </div>

              {cmp?.hasCurrentVault && cmp.sameVault === false && (
                <div className="alert alert-danger" style={{ marginBottom: 10 }}>
                  <strong>Different vault ID:</strong> This backup belongs to a different vault (
                  <span className="mono">{shortVaultId(cmp.incoming.vaultId)}</span>) than your active vault (
                  <span className="mono">{shortVaultId(cmp.current.vaultId)}</span>). Replacing will swap all entries.
                </div>
              )}

              {cmp?.hasCurrentVault && cmp.revisionRelation === 'older' && (
                <div className="alert alert-warning" style={{ marginBottom: 10 }}>
                  <strong>Older revision warning:</strong> The backup is revision <strong>r{cmp.incoming.revision}</strong>,
                  which is older than your active vault revision <strong>r{cmp.current.revision}</strong>.
                </div>
              )}

              <table className="compare-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Active Vault</th>
                    <th>Backup File</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Vault ID</td>
                    <td className="mono">{cmp?.current ? shortVaultId(cmp.current.vaultId) : 'None'}</td>
                    <td className="mono">{shortVaultId(cmp?.incoming?.vaultId)}</td>
                  </tr>
                  <tr>
                    <td>Revision</td>
                    <td className="mono">{cmp?.current ? `r${cmp.current.revision}` : '—'}</td>
                    <td className="mono">
                      r{cmp?.incoming?.revision}
                      {cmp?.hasCurrentVault && cmp.revisionRelation !== 'none' && (
                        <span className="muted"> ({cmp.revisionRelation})</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>Last updated</td>
                    <td>{formatTimestamp(cmp?.current?.updatedAt)}</td>
                    <td>{formatTimestamp(cmp?.incoming?.updatedAt)}</td>
                  </tr>
                  <tr>
                    <td>Entries / Collections</td>
                    <td>
                      {cmp?.current
                        ? `${cmp.current.entryCount} entries · ${cmp.current.collectionCount} collections`
                        : '—'}
                    </td>
                    <td>
                      {cmp?.incoming?.entryCount} entries · {cmp?.incoming?.collectionCount} collections
                    </td>
                  </tr>
                </tbody>
              </table>

              {cmp?.hasCurrentVault && (
                <label className="check-row" style={{ marginTop: 12 }}>
                  <input
                    type="checkbox"
                    checked={backupFirst}
                    onChange={(e) => setBackupFirst(e.target.checked)}
                    disabled={working}
                  />
                  <span>
                    <strong>Export a backup of my current vault first</strong> (recommended safety copy)
                  </span>
                </label>
              )}

              {error && (
                <div className="alert alert-danger" role="alert" style={{ marginTop: 10 }}>
                  {error}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={onClose} disabled={working}>
                Cancel (Keep Active Vault)
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmReplace}
                disabled={working}
              >
                {working ? 'Replacing vault…' : 'Replace Active Vault'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
