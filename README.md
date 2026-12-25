# Pootu (பூட்டு)

A lightweight, **personal, offline-first** password and developer secrets vault for **Windows** (v1.0 portable `x64` `.exe`).

- **No backend, cloud sync, database server, user accounts, telemetry, or AI.**
- **Local encrypted storage only:** single versioned `.pootu` binary file encrypted with **Argon2id** (`@noble/hashes`, ES module Web Worker) + **XChaCha20-Poly1305** (`@noble/ciphers`, AAD-authenticated header).
- **Android support** is deferred to a future release (the historical Phase 0 spike is preserved under `spikes/phase0/`).

> **Security disclaimer:** Pootu is a personal offline tool and is **not** an independently security-audited password manager. Local-only encryption cannot protect against malware on an unlocked device. Always keep independent encrypted backups of important credentials, and use dummy credentials until you finish local verification.

---

## Features (v1.0)

- **F01 Vault auth:** Create and unlock with a master password, password strength guidance, irreversible-loss warning, and lock on restart.
- **F02–F06 Entry types:**
  - Website credentials (`login`: URL, username, password, notes)
  - API keys (`apiKey`: provider, key, notes)
  - Environment files (`environment`: project collection, environment label, verbatim `.env` import/export preserving CRLF/LF, comments, quotes, multiline values, Unicode, `$`, `=`; mandatory plaintext Git-commit warning before export)
  - Database credentials (`database`: engine, host, port, database, username, password, connection URI — all optional except title)
  - Secure notes (`secureNote`: recovery codes, SSH key text, arbitrary sensitive text)
- **F07 Project collections:** Create, rename, and delete with explicit confirmation defaulting to **Move entries to Uncategorized**.
- **F08 Search:** Unlocked-only in-memory search matching titles, API key providers, and collection names (never indexes secret values).
- **F09 Password generator:** CSPRNG (`crypto.getRandomValues`) with rejection sampling, length 8–128, toggleable character groups, at least one character per enabled group.
- **F10 Locking:** Manual lock (`Ctrl+L`), configurable inactivity auto-lock (default 5 min, suppressed while native Open/Save dialogs are open), lock on restart, and manual **Clear clipboard** button.
- **F11 Backup & restore:** Portable encrypted `.pootu` export (`pootu-backup-YYYYMMDD-r<rev>.pootu`) and explicit-replacement restore with password verification, tamper/KDF-bounds rejection, `vaultId` + `revision` + `updatedAt` comparison, different-vault / older-revision warnings, and optional pre-replacement backup.

---

## Storage Location (Windows)

Pootu stores encrypted vault files strictly inside Electron's `userData` directory:

```text
%APPDATA%\Pootu\vault.pootu
%APPDATA%\Pootu\vault.prev.pootu   (previous valid revision retained on every write)
%APPDATA%\Pootu\preferences.json   (non-secret theme & auto-lock interval only)
```

It **never** stores vault files next to the portable `.exe` (because portable executables unpack into a temporary folder on each launch).

---

## Development & Testing

```bash
# Install dependencies (use ELECTRON_SKIP_BINARY_DOWNLOAD=1 in headless Linux CI)
npm install

# Run Vitest unit & integration suite
npm test

# Build production Vite bundle (includes ES module Argon2id worker)
npm run build

# Run locally in Electron
npm run electron:dev
```

---

## Building the Windows Portable `.exe` (Local Windows)

```powershell
pwsh -File scripts/build-win.ps1
```

Outputs `release/Pootu-1.0.0-Portable.exe` and prints its SHA-256 checksum. Caches stay on `D:\Caches\{npm,electron,electron-builder}`.

> **Windows SmartScreen note:** v1.0 portable builds are unsigned (`win.signExecutable: false`). Windows SmartScreen may display an *"Unknown publisher"* warning on first launch — verify the SHA-256 hash of your build before choosing *More info → Run anyway*.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+F` | Focus search bar |
| `Ctrl+L` | Lock vault immediately |
| `Esc` | Close open dialog/menu or cancel editor (with unsaved-changes confirmation) |
| `Enter` | Submit Unlock / Create Vault forms |

---

## Deferred / Out of Scope for v1.0

- Android app, Capacitor integration, and Android background lock
- Master-password change UI (to change today, create a new vault)
- Automatic clipboard clearing (manual **Clear clipboard** button retained to avoid overwriting newer clipboard contents)
- Cloud/LAN sync, accounts, telemetry, browser extensions, autofill, SSH agent integration
