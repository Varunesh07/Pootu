import React from 'react';

/**
 * Inline SVG padlock mark matching Pootu's Windows application icon (build/icon.ico).
 * Zero external assets or network requests.
 */
export function BrandMark() {
  return (
    <span className="auth-brand-mark" aria-hidden="true">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7 11V8a5 5 0 0 1 10 0v3"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect x="4" y="10.5" width="16" height="10.5" rx="2.6" fill="currentColor" />
        <circle cx="12" cy="15.2" r="1.5" fill="var(--accent)" />
        <rect x="11.2" y="15.5" width="1.6" height="3" rx="0.8" fill="var(--accent)" />
      </svg>
    </span>
  );
}
