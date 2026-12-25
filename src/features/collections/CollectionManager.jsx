import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { LIMITS } from '../../core/validation.js';

/**
 * Dialog for creating or renaming a project collection.
 */
export function CollectionNameDialog({ open, mode = 'create', initialName = '', onSave, onCancel }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setError('');
    }
  }, [open, initialName]);

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Collection name is required.');
      return;
    }
    if (trimmed.length > LIMITS.MAX_COLLECTION_NAME_LENGTH) {
      setError(`Collection name must be ${LIMITS.MAX_COLLECTION_NAME_LENGTH} characters or fewer.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(trimmed);
    } catch (err) {
      setError(err?.message || 'Unable to save collection.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={mode === 'rename' ? 'Rename collection' : 'New collection'}
      confirmLabel={saving ? 'Saving…' : mode === 'rename' ? 'Rename' : 'Create'}
      confirmDisabled={saving}
      onConfirm={handleSubmit}
      onCancel={onCancel}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
      >
        <div className="field-group" style={{ marginBottom: 4 }}>
          <label className="field-label" htmlFor="collection-name-input">
            Project / collection name
          </label>
          <input
            id="collection-name-input"
            className="input"
            type="text"
            autoFocus
            value={name}
            maxLength={LIMITS.MAX_COLLECTION_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Personal, Work API, Side Project"
            disabled={saving}
          />
        </div>
        {error && (
          <div className="alert alert-danger" role="alert" style={{ marginTop: 10 }}>
            {error}
          </div>
        )}
      </form>
    </ConfirmDialog>
  );
}

/**
 * Explicit confirmation dialog for deleting a collection.
 * Defaults strictly to "Move entries to Uncategorized" to prevent accidental loss.
 */
export function CollectionDeleteDialog({ open, collection, entryCount, onConfirm, onCancel }) {
  const [mode, setMode] = useState('moveToUncategorized');

  useEffect(() => {
    if (open) {
      setMode('moveToUncategorized');
    }
  }, [open]);

  if (!collection) return null;

  return (
    <ConfirmDialog
      open={open}
      title={`Delete "${collection.name}"?`}
      confirmLabel={mode === 'deleteEntries' ? 'Delete collection & entries' : 'Delete collection'}
      confirmVariant="danger"
      onConfirm={() => onConfirm(collection.id, mode)}
      onCancel={onCancel}
    >
      {entryCount > 0 ? (
        <>
          <p style={{ marginTop: 0, color: 'var(--text-secondary)' }}>
            This collection contains <strong>{entryCount}</strong> {entryCount === 1 ? 'entry' : 'entries'}. Choose what
            should happen to them:
          </p>
          <label className="check-row">
            <input
              type="radio"
              name="collection-delete-mode"
              checked={mode === 'moveToUncategorized'}
              onChange={() => setMode('moveToUncategorized')}
            />
            <span>
              <strong>Move entries to Uncategorized</strong> (recommended — no secrets are lost)
            </span>
          </label>
          <label className="check-row">
            <input
              type="radio"
              name="collection-delete-mode"
              checked={mode === 'deleteEntries'}
              onChange={() => setMode('deleteEntries')}
            />
            <span style={{ color: 'var(--danger)' }}>
              <strong>Delete collection and its {entryCount} {entryCount === 1 ? 'entry' : 'entries'}</strong>
            </span>
          </label>
        </>
      ) : (
        <p style={{ marginTop: 0, color: 'var(--text-secondary)' }}>
          This collection is empty and will be removed permanently.
        </p>
      )}
    </ConfirmDialog>
  );
}
