import React, { useState } from 'react';
import { AUTO_LOCK_OPTIONS, shortVaultId } from '../../core/models.js';
import { getSafeErrorMessage } from '../../core/errors.js';
import { useSession } from '../../app/SessionContext.jsx';
import { exportBackupFile, pickAndInspectBackupFile } from '../backup/backupService.js';
import { RestoreConfirmDialog } from '../backup/RestoreConfirmDialog.jsx';

export function SettingsView({ onBack }) {
  const {
    platform,
    payload,
    storageInfo,
    preferences,
    updatePreferences,
    exportEncryptedVault,
    clearClipboard,
    withDialogLockSuppression,
    showToast,
  } = useSession();

  const [restoreState, setRestoreState] = useState(null); // { fileName, candidateBytes, envelopeInfo }
  const [backupError, setBackupError] = useState('');
  const [busyExport, setBusyExport] = useState(false);

  async function handleExportBackup() {
    setBackupError('');
    setBusyExport(true);
    try {
      const bytes = await exportEncryptedVault();
      const res = await withDialogLockSuppression(() =>
        exportBackupFile(platform, bytes, payload?.revision || 1)
      );
      if (!res?.canceled) {
        showToast(`Encrypted backup saved: ${res.name}`);
      }
    } catch (err) {
      setBackupError(getSafeErrorMessage(err));
    } finally {
      setBusyExport(false);
    }
  }

  async function handlePickRestore() {
    setBackupError('');
    try {
      const picked = await withDialogLockSuppression(() => pickAndInspectBackupFile(platform));
      if (picked?.canceled) return;
      setRestoreState({
        fileName: picked.name,
        candidateBytes: picked.bytes,
        envelopeInfo: picked.envelopeInfo,
      });
    } catch (err) {
      setBackupError(getSafeErrorMessage(err));
    }
  }

  return (
    <div className="detail-inner">
      <div className="detail-header">
        <div>
          <h1 className="detail-title">Settings</h1>
          <div className="detail-meta-row">
            <span>Preferences, security, and encrypted backups</span>
          </div>
        </div>
        <div className="detail-actions">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            Back to Vault
          </button>
        </div>
      </div>

      {/* Appearance & Auto-lock */}
      <section className="settings-section">
        <h2>Appearance &amp; Session Security</h2>
        <p>Non-secret preferences only. Zero vault entries or passwords are stored here.</p>
        <div className="detail-grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="settings-theme">Theme</label>
            <select
              id="settings-theme"
              className="select"
              value={preferences.theme}
              onChange={(e) => updatePreferences({ theme: e.target.value })}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="settings-autolock">Inactivity auto-lock</label>
            <select
              id="settings-autolock"
              className="select"
              value={preferences.autoLockMinutes}
              onChange={(e) => updatePreferences({ autoLockMinutes: Number(e.target.value) })}
            >
              {AUTO_LOCK_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn btn-sm" onClick={clearClipboard}>
            Clear clipboard now
          </button>
          <span className="field-hint">
            Automatic clipboard clearing is deferred in v1.0 to avoid overwriting newer copied text.
          </span>
        </div>
      </section>

      {/* Backup & Restore */}
      <section className="settings-section">
        <h2>Encrypted Backup &amp; Restore</h2>
        <p>
          Export your encrypted <span className="mono">.pootu</span> vault file for safekeeping, or restore a backup
          with explicit verification and revision warnings.
        </p>

        {payload && (
          <div className="kv-grid">
            <div className="kv-key">Vault ID</div>
            <div className="kv-val mono" title={payload.vaultId}>
              {shortVaultId(payload.vaultId)} <span className="muted">({payload.vaultId})</span>
            </div>
            <div className="kv-key">Revision</div>
            <div className="kv-val mono">r{payload.revision}</div>
            <div className="kv-key">Last modified</div>
            <div className="kv-val">{new Date(payload.updatedAt).toLocaleString()}</div>
            <div className="kv-key">Contents</div>
            <div className="kv-val">
              {payload.entries.length} entries · {payload.collections.length} collections
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExportBackup} disabled={busyExport}>
            {busyExport ? 'Exporting…' : 'Export encrypted backup (.pootu)'}
          </button>
          <button type="button" className="btn btn-sm" onClick={handlePickRestore}>
            Restore from backup (.pootu)
          </button>
        </div>

        {backupError && (
          <div className="alert alert-danger" role="alert" style={{ marginTop: 12 }}>
            {backupError}
          </div>
        )}
      </section>

      {/* Storage & Security Info */}
      <section className="settings-section">
        <h2>Storage &amp; Vault Information</h2>
        <div className="kv-grid">
          <div className="kv-key">Vault file</div>
          <div className="kv-val mono">{storageInfo?.vaultPath || '—'}</div>
          <div className="kv-key">Previous backup</div>
          <div className="kv-val">{storageInfo?.hasPrev ? 'Available (vault.prev.pootu)' : 'None yet'}</div>
          <div className="kv-key">Encryption</div>
          <div className="kv-val mono">Argon2id (32 MiB, t=3, p=1) + XChaCha20-Poly1305</div>
          <div className="kv-key">Runtime mode</div>
          <div className="kv-val">{platform.isNativeDesktop ? 'Electron Desktop (Offline)' : 'Browser Preview Fallback'}</div>
        </div>
        <div className="alert">
          <strong>Master password change:</strong> Deferred to a post-v1.0 release. To keep a different password today,
          create a new vault. Remember that Pootu is a personal offline tool and is not a security-audited password
          manager — retain independent encrypted backups.
        </div>
      </section>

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
