import React, { useEffect, useState } from 'react';
import { CopyButton } from './CopyButton.jsx';

/**
 * Displays a sensitive value masked by default.
 * Automatically re-masks whenever resetKey changes (e.g. switching entries).
 */
export function MaskedField({
  label,
  value,
  resetKey,
  multiline = false,
  monospace = true,
  copyLabel = 'Copied',
  emptyText = '—',
}) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [resetKey]);

  const hasValue = typeof value === 'string' && value.length > 0;
  const maskedDisplay = multiline
    ? '••••••••••••••••••••••••\n••••••••••••••••••••••••'
    : '••••••••••••••••';

  return (
    <div className="detail-field">
      <div className="detail-field-label">{label}</div>
      <div className="detail-field-box" style={multiline ? { alignItems: 'flex-start' } : undefined}>
        <div
          className={`detail-field-value ${multiline ? 'pre' : ''} ${monospace ? 'mono' : ''} ${
            !hasValue ? 'muted' : ''
          }`}
        >
          {hasValue ? (revealed ? value : maskedDisplay) : emptyText}
        </div>
        {hasValue && (
          <div className="detail-field-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRevealed((r) => !r)}
              aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
            >
              {revealed ? 'Hide' : 'Reveal'}
            </button>
            <CopyButton value={value} toastMessage={copyLabel} ariaLabel={`Copy ${label}`} />
          </div>
        )}
      </div>
    </div>
  );
}
