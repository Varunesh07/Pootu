import React, { useEffect, useMemo, useState } from 'react';
import { createDefaultFields, ENTRY_TYPE_LABELS } from '../../core/models.js';
import { validateEntry } from '../../core/validation.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { PasswordGeneratorModal } from '../generator/PasswordGeneratorModal.jsx';

function buildInitialDraft(entry, type, defaultCollectionId) {
  if (entry) {
    return {
      type: entry.type,
      title: entry.title || '',
      collectionId: entry.collectionId || '',
      fields: { ...createDefaultFields(entry.type), ...(entry.fields || {}) },
      notes: entry.notes || '',
    };
  }
  return {
    type,
    title: '',
    collectionId: defaultCollectionId || '',
    fields: createDefaultFields(type),
    notes: '',
  };
}

export function EntryEditor({
  entry, // existing entry for edit, or null for create
  entryType, // used when creating
  collections,
  defaultCollectionId = null,
  onSave,
  onCancel,
  onDirtyChange,
  onImportEnv, // optional Phase 3 hook: async () => ({ name, text } | null)
  onExportEnv, // optional Phase 3 hook: (entryLike) => void
  cancelRef, // optional ref for Android hardware back button
}) {
  const isEditing = Boolean(entry);
  const initialDraft = useMemo(
    () => buildInitialDraft(entry, entryType || 'login', defaultCollectionId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entry?.id, entryType]
  );

  const [draft, setDraft] = useState(initialDraft);
  const [revealSecret, setRevealSecret] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    setDraft(initialDraft);
    setRevealSecret(false);
    setError('');
  }, [initialDraft]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initialDraft),
    [draft, initialDraft]
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const requestCancel = () => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      onCancel?.();
    }
  };

  if (cancelRef) {
    cancelRef.current = () => {
      if (genOpen) {
        setGenOpen(false);
      } else if (confirmDiscard) {
        setConfirmDiscard(false);
      } else {
        requestCancel();
      }
    };
  }

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape' && !genOpen && !confirmDiscard) {
        e.stopPropagation();
        requestCancel();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  function updateField(key, value) {
    setDraft((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: value,
      },
    }));
  }

  async function handleImportClick() {
    if (!onImportEnv) return;
    setError('');
    try {
      const imported = await onImportEnv();
      if (!imported) return;
      setDraft((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : imported.name || 'Imported .env',
        fields: {
          ...prev.fields,
          filename: imported.name || prev.fields.filename || '.env',
          rawText: imported.text,
        },
      }));
    } catch (err) {
      setError(err?.message || 'Failed to import .env file.');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const normalized = {
      type: draft.type,
      title: draft.title.trim(),
      collectionId: draft.collectionId || null,
      fields: draft.fields,
      notes: draft.notes,
    };

    try {
      validateEntry(normalized);
    } catch (err) {
      setError(err?.message || 'Please check the form fields.');
      return;
    }

    setSaving(true);
    try {
      await onSave(normalized);
    } catch (err) {
      setError(err?.message || 'Failed to save entry.');
    } finally {
      setSaving(false);
    }
  }

  const f = draft.fields;

  return (
    <div className="detail-inner">
      <div className="detail-header">
        <div>
          <h1 className="detail-title">
            {isEditing ? `Edit ${ENTRY_TYPE_LABELS[draft.type]}` : `New ${ENTRY_TYPE_LABELS[draft.type]}`}
          </h1>
          <div className="detail-meta-row">
            <span className="type-badge accent">{ENTRY_TYPE_LABELS[draft.type]}</span>
            {isDirty && <span className="muted">Unsaved changes</span>}
          </div>
        </div>
        <div className="detail-actions">
          <button type="button" className="btn btn-sm" onClick={requestCancel} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="pootu-entry-editor-form" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <form id="pootu-entry-editor-form" onSubmit={handleSubmit}>
        <div className="detail-grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="entry-title">
              Title *
            </label>
            <input
              id="entry-title"
              className="input"
              type="text"
              autoFocus
              value={draft.title}
              onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={
                draft.type === 'environment'
                  ? 'e.g. Web App Production .env'
                  : draft.type === 'apiKey'
                    ? 'e.g. Cloud Provider API Key'
                    : 'Entry title'
              }
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="entry-collection">
              Project / Collection
            </label>
            <select
              id="entry-collection"
              className="select"
              value={draft.collectionId}
              onChange={(e) => setDraft((prev) => ({ ...prev, collectionId: e.target.value }))}
            >
              <option value="">Uncategorized</option>
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {draft.type === 'login' && (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="login-url">Website URL</label>
              <input
                id="login-url"
                className="input"
                type="text"
                value={f.url}
                onChange={(e) => updateField('url', e.target.value)}
                placeholder="https://example.com"
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="login-username">Username / Email</label>
              <input
                id="login-username"
                className="input"
                type="text"
                autoComplete="off"
                value={f.username}
                onChange={(e) => updateField('username', e.target.value)}
                placeholder="user@example.com"
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="login-password">Password</label>
              <div className="input-row">
                <div className="input-group-password" style={{ flex: 1 }}>
                  <input
                    id="login-password"
                    className="input mono"
                    type={revealSecret ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={f.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    placeholder="Enter or generate password"
                  />
                  <div className="input-group-action">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setRevealSecret((v) => !v)}
                    >
                      {revealSecret ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                <button type="button" className="btn" onClick={() => setGenOpen(true)}>
                  Generate
                </button>
              </div>
            </div>
          </>
        )}

        {draft.type === 'apiKey' && (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="api-provider">Provider / Service</label>
              <input
                id="api-provider"
                className="input"
                type="text"
                value={f.provider}
                onChange={(e) => updateField('provider', e.target.value)}
                placeholder="e.g. Stripe, OpenAI, Cloudflare"
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="api-key">API Key / Secret</label>
              <div className="input-group-password">
                <input
                  id="api-key"
                  className="input mono"
                  type={revealSecret ? 'text' : 'password'}
                  autoComplete="off"
                  value={f.key}
                  onChange={(e) => updateField('key', e.target.value)}
                  placeholder="Enter API key"
                />
                <div className="input-group-action">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setRevealSecret((v) => !v)}
                  >
                    {revealSecret ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {draft.type === 'environment' && (
          <>
            <div className="detail-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="env-name">Environment label</label>
                <input
                  id="env-name"
                  className="input mono"
                  type="text"
                  value={f.environmentName}
                  onChange={(e) => updateField('environmentName', e.target.value)}
                  placeholder="development / staging / production"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="env-filename">Filename</label>
                <input
                  id="env-filename"
                  className="input mono"
                  type="text"
                  value={f.filename}
                  onChange={(e) => updateField('filename', e.target.value)}
                  placeholder=".env"
                />
              </div>
            </div>

            <div className="field-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
                <label className="field-label" htmlFor="env-raw-text">
                  Raw .env text (stored verbatim — comments, quotes, CRLF/LF & Unicode preserved)
                </label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {onImportEnv && (
                    <button type="button" className="btn btn-sm" onClick={handleImportClick}>
                      Import .env
                    </button>
                  )}
                  {onExportEnv && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!f.rawText}
                      onClick={() =>
                        onExportEnv({
                          title: draft.title || 'Environment',
                          fields: draft.fields,
                        })
                      }
                    >
                      Export .env
                    </button>
                  )}
                </div>
              </div>
              <textarea
                id="env-raw-text"
                className="textarea textarea-env"
                spellCheck={false}
                value={f.rawText}
                onChange={(e) => updateField('rawText', e.target.value)}
                placeholder={'# Paste or import verbatim .env content here\nAPI_URL="https://example.invalid"\n'}
              />
            </div>
          </>
        )}

        {draft.type === 'database' && (
          <>
            <div className="detail-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="db-engine">Database engine</label>
                <input
                  id="db-engine"
                  className="input"
                  type="text"
                  value={f.engine}
                  onChange={(e) => updateField('engine', e.target.value)}
                  placeholder="PostgreSQL, MySQL, MongoDB, Redis…"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="db-name">Database name</label>
                <input
                  id="db-name"
                  className="input mono"
                  type="text"
                  value={f.database}
                  onChange={(e) => updateField('database', e.target.value)}
                  placeholder="app_db"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="db-host">Host</label>
                <input
                  id="db-host"
                  className="input mono"
                  type="text"
                  value={f.host}
                  onChange={(e) => updateField('host', e.target.value)}
                  placeholder="127.0.0.1"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="db-port">Port</label>
                <input
                  id="db-port"
                  className="input mono"
                  type="text"
                  value={f.port}
                  onChange={(e) => updateField('port', e.target.value)}
                  placeholder="5432"
                />
              </div>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="db-username">Username</label>
              <input
                id="db-username"
                className="input mono"
                type="text"
                autoComplete="off"
                value={f.username}
                onChange={(e) => updateField('username', e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="db-password">Password</label>
              <div className="input-row">
                <div className="input-group-password" style={{ flex: 1 }}>
                  <input
                    id="db-password"
                    className="input mono"
                    type={revealSecret ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={f.password}
                    onChange={(e) => updateField('password', e.target.value)}
                  />
                  <div className="input-group-action">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setRevealSecret((v) => !v)}
                    >
                      {revealSecret ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                <button type="button" className="btn" onClick={() => setGenOpen(true)}>
                  Generate
                </button>
              </div>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="db-uri">Connection URI (optional)</label>
              <input
                id="db-uri"
                className="input mono"
                type={revealSecret ? 'text' : 'password'}
                autoComplete="off"
                value={f.connectionUri}
                onChange={(e) => updateField('connectionUri', e.target.value)}
                placeholder="postgres://user:pass@host:5432/db"
              />
            </div>
          </>
        )}

        {draft.type === 'secureNote' && (
          <div className="field-group">
            <label className="field-label" htmlFor="note-text">
              Secure note text (recovery codes, SSH key text, arbitrary secrets)
            </label>
            <textarea
              id="note-text"
              className="textarea textarea-env"
              spellCheck={false}
              value={f.text}
              onChange={(e) => updateField('text', e.target.value)}
              placeholder="Enter sensitive text here…"
            />
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="entry-notes">Notes (optional)</label>
          <textarea
            id="entry-notes"
            className="textarea"
            value={draft.notes}
            onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder="Optional context or reminders"
          />
        </div>
      </form>

      <PasswordGeneratorModal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        onUsePassword={(pw) => updateField('password', pw)}
      />

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this entry. Leaving now will discard them."
        confirmLabel="Discard"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmDiscard(false);
          onCancel?.();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>
  );
}
