import React, { useEffect, useState } from 'react';
import { generatePassword, PASSWORD_GEN_BOUNDS } from '../../core/passwordGenerator.js';
import { CopyButton } from '../../components/CopyButton.jsx';

export function PasswordGeneratorModal({ open, onClose, onUsePassword }) {
  const [length, setLength] = useState(PASSWORD_GEN_BOUNDS.defaultLength);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function regenerate(opts = { length, uppercase, lowercase, digits, symbols }) {
    setError('');
    try {
      setValue(generatePassword(opts));
    } catch (err) {
      setValue('');
      setError(err?.message || 'Unable to generate password.');
    }
  }

  useEffect(() => {
    if (open) {
      regenerate({ length, uppercase, lowercase, digits, symbols });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const updateOption = (patch) => {
    const next = { length, uppercase, lowercase, digits, symbols, ...patch };
    setLength(next.length);
    setUppercase(next.uppercase);
    setLowercase(next.lowercase);
    setDigits(next.digits);
    setSymbols(next.symbols);
    regenerate(next);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pw-gen-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="modal">
        <div className="modal-header">
          <h2 id="pw-gen-title">Password Generator</h2>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close generator">
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div className="detail-field">
            <div className="detail-field-label">Generated password (CSPRNG)</div>
            <div className="detail-field-box">
              <div className="detail-field-value mono" style={{ fontSize: 14, userSelect: 'all' }}>
                {value || '—'}
              </div>
              <div className="detail-field-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => regenerate()}>
                  Regenerate
                </button>
                <CopyButton value={value} toastMessage="Generated password copied" />
              </div>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="gen-length">
              Length: <span className="mono">{length}</span>
            </label>
            <input
              id="gen-length"
              type="range"
              min={PASSWORD_GEN_BOUNDS.minLength}
              max={PASSWORD_GEN_BOUNDS.maxLength}
              value={length}
              onChange={(e) => updateOption({ length: Number(e.target.value) })}
              style={{ accentColor: 'var(--accent)', width: '100%' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
              <span>{PASSWORD_GEN_BOUNDS.minLength}</span>
              <span>{PASSWORD_GEN_BOUNDS.maxLength}</span>
            </div>
          </div>

          <div className="field-group">
            <div className="field-label" style={{ marginBottom: 4 }}>Character groups</div>
            <label className="check-row">
              <input
                type="checkbox"
                checked={uppercase}
                onChange={(e) => updateOption({ uppercase: e.target.checked })}
              />
              <span>Uppercase (A–Z)</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={lowercase}
                onChange={(e) => updateOption({ lowercase: e.target.checked })}
              />
              <span>Lowercase (a–z)</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={digits}
                onChange={(e) => updateOption({ digits: e.target.checked })}
              />
              <span>Digits (0–9)</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={symbols}
                onChange={(e) => updateOption({ symbols: e.target.checked })}
              />
              <span>Symbols (!@#$%…)</span>
            </label>
          </div>

          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          {onUsePassword && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!value}
              onClick={() => {
                onUsePassword(value);
                onClose?.();
              }}
            >
              Use Password
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
