import React, { useEffect, useRef, useState } from 'react';
import { useSession } from '../app/SessionContext.jsx';

/**
 * Copy button delegating to SessionContext.copySecret.
 * Provides transient feedback without ever echoing the copied secret value.
 */
export function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  toastMessage = 'Copied to clipboard',
  ariaLabel,
  className = 'btn btn-ghost btn-sm',
  disabled = false,
}) {
  const { copySecret } = useSession();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleClick() {
    if (disabled || !value) return;
    const ok = await copySecret(value, toastMessage);
    if (ok) {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <button
      type="button"
      className={className}
      onClick={handleClick}
      disabled={disabled || !value}
      aria-label={ariaLabel || label}
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
