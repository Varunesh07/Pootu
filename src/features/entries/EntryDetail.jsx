import React from 'react';
import { ENTRY_TYPE_LABELS } from '../../core/models.js';
import { MaskedField } from '../../components/MaskedField.jsx';
import { CopyButton } from '../../components/CopyButton.jsx';

function PlainField({ label, value, monospace = false, copyLabel = 'Copied', emptyText = '—' }) {
  const hasValue = typeof value === 'string' && value.length > 0;
  return (
    <div className="detail-field">
      <div className="detail-field-label">{label}</div>
      <div className="detail-field-box">
        <div className={`detail-field-value ${monospace ? 'mono' : ''} ${!hasValue ? 'muted' : ''}`}>
          {hasValue ? value : emptyText}
        </div>
        {hasValue && (
          <div className="detail-field-actions">
            <CopyButton value={value} toastMessage={copyLabel} ariaLabel={`Copy ${label}`} />
          </div>
        )}
      </div>
    </div>
  );
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}

export function EntryDetail({
  entry,
  collectionName,
  onEdit,
  onDelete,
  onExportEnv,
  canShareEnv = false,
  onBack,
}) {
  if (!entry) return null;
  const f = entry.fields || {};

  return (
    <div className="detail-inner">
      {onBack && (
        <div className="mobile-only mobile-back-bar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Back to list
          </button>
        </div>
      )}
      <div className="detail-header">
        <div style={{ minWidth: 0 }}>
          <h1 className="detail-title">{entry.title}</h1>
          <div className="detail-meta-row">
            <span className="type-badge accent">{ENTRY_TYPE_LABELS[entry.type] || entry.type}</span>
            <span>{collectionName || 'Uncategorized'}</span>
            {entry.type === 'environment' && f.environmentName && (
              <span className="type-badge mono">{f.environmentName}</span>
            )}
          </div>
        </div>
        <div className="detail-actions">
          {entry.type === 'environment' && onExportEnv && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onExportEnv(entry, 'save')}
                disabled={!f.rawText}
                title="Export verbatim plaintext .env file"
              >
                Export .env
              </button>
              {canShareEnv && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onExportEnv(entry, 'share')}
                  disabled={!f.rawText}
                  title="Share verbatim plaintext .env file"
                >
                  Share .env
                </button>
              )}
            </>
          )}
          <button type="button" className="btn btn-sm" onClick={() => onEdit(entry)}>
            Edit
          </button>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => onDelete(entry)}>
            Delete
          </button>
        </div>
      </div>

      {entry.type === 'login' && (
        <>
          <PlainField label="Website URL" value={f.url} copyLabel="URL copied" />
          <PlainField label="Username / Email" value={f.username} copyLabel="Username copied" />
          <MaskedField label="Password" value={f.password} resetKey={entry.id} copyLabel="Password copied" />
        </>
      )}

      {entry.type === 'apiKey' && (
        <>
          <PlainField label="Provider / Service" value={f.provider} copyLabel="Provider copied" />
          <MaskedField label="API Key" value={f.key} resetKey={entry.id} copyLabel="API key copied" />
        </>
      )}

      {entry.type === 'environment' && (
        <>
          <div className="detail-grid-2">
            <PlainField label="Environment" value={f.environmentName} monospace copyLabel="Environment copied" />
            <PlainField label="Filename" value={f.filename || '.env'} monospace copyLabel="Filename copied" />
          </div>
          <MaskedField
            label="Raw .env content (verbatim)"
            value={f.rawText}
            resetKey={entry.id}
            multiline
            monospace
            copyLabel=".env content copied"
            emptyText="Empty .env file"
          />
        </>
      )}

      {entry.type === 'database' && (
        <>
          <div className="detail-grid-2">
            <PlainField label="Engine" value={f.engine} copyLabel="Engine copied" />
            <PlainField label="Database name" value={f.database} monospace copyLabel="Database name copied" />
            <PlainField label="Host" value={f.host} monospace copyLabel="Host copied" />
            <PlainField label="Port" value={f.port} monospace copyLabel="Port copied" />
          </div>
          <PlainField label="Username" value={f.username} monospace copyLabel="Username copied" />
          <MaskedField label="Password" value={f.password} resetKey={entry.id} copyLabel="Password copied" />
          <MaskedField
            label="Connection URI"
            value={f.connectionUri}
            resetKey={entry.id}
            copyLabel="Connection URI copied"
          />
        </>
      )}

      {entry.type === 'secureNote' && (
        <MaskedField
          label="Note content"
          value={f.text}
          resetKey={entry.id}
          multiline
          monospace
          copyLabel="Note content copied"
          emptyText="Empty secure note"
        />
      )}

      {entry.notes && (
        <div className="detail-field">
          <div className="detail-field-label">Notes</div>
          <div className="detail-field-box" style={{ alignItems: 'flex-start' }}>
            <div className="detail-field-value pre" style={{ fontFamily: 'var(--font-sans)' }}>
              {entry.notes}
            </div>
          </div>
        </div>
      )}

      <div className="detail-footer-meta">
        <span>Updated: {formatDate(entry.updatedAt)}</span>
        <span>Created: {formatDate(entry.createdAt)}</span>
      </div>
    </div>
  );
}
