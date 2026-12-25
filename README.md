# Pootu (பூட்டு)

A lightweight, **personal, offline-first** password and developer secrets vault for **Windows** (v1.0 portable `x64` `.exe`).

- **No backend, cloud sync, database server, user accounts, telemetry, or AI.**
- **Local encrypted storage only:** single versioned `.pootu` binary file encrypted with **Argon2id** (`@noble/hashes`, ES module Web Worker, default `32 MiB, t=3, p=1`) + **XChaCha20-Poly1305** (`@noble/ciphers`, AAD-authenticated header).
- **Android support** is deferred to a future release (the historical Phase 0 spike is preserved under `spikes/phase0/`).

> **Security disclaimer:** Pootu is a personal offline tool and is **not** an independently security-audited password manager. Local-only encryption cannot protect against malware on an unlocked device. Always keep independent encrypted backups of important credentials.

---

## Features (v1.0)

- **F01 Vault auth:** Create and unlock with a master password, password strength guidance, irreversible-loss warning, and lock on restart.
- **F02–F06 Entry types:**
  - Website credentials (`login`: URL, username, password, notes)
  - API keys (`apiKey`: provider, key, notes)
  - Environment files (`environment`: project collection, environment label, verbatim `.env` import/export preserving CRLF/LF, UTF-8 BOM, comments, quotes, multiline values, Unicode, `$`, `=`; mandatory plaintext Git-commit warning before export)
  - Database credentials (`database`: engine, host, port, database, username, password, connection URI — all optional except title)
  - Secure notes (`secureNote`: recovery codes, SSH key text, arbitrary sensitive text)
- **F07 Project collections:** Create, rename, and delete with explicit confirmation defaulting to **Move entries to Uncategorized**.
- **F08 Search:** Unlocked-only in-memory search matching titles, API key providers, and collection names (never indexes secret values).
- **F09 Password generator:** CSPRNG (`crypto.getRandomValues`) with rejection sampling, length 8–128, toggleable character groups, at least one character per enabled group.
- **F10 Locking:** Manual lock (`Ctrl+L`), configurable inactivity auto-lock (default **5 minutes**, suppressed while native Open/Save dialogs are open), lock on restart, and manual **Clear clipboard** button.
- **F11 Backup & restore:** Portable encrypted `.pootu` export (`pootu-backup-YYYYMMDD-r<rev>.pootu`) and explicit-replacement restore with password verification, tamper/KDF-bounds rejection, `vaultId` + `revision` + `updatedAt` comparison, different-vault / older-revision warnings, and optional pre-replacement backup.

---

## Running the Portable Executable (Windows x64)

1. Obtain `release/Pootu-1.0.0-Portable.exe` (88.52 MB).
2. Verify its SHA-256 checksum in PowerShell:
   ```powershell
   Get-FileHash .\Pootu-1.0.0-Portable.exe -Algorithm SHA256
   ```
   Expected v1.0.0 hash:
   ```text
   A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7
   ```
3. Launch the `.exe` from any folder (you do **not** need the source repository or Node.js installed).

> **Windows SmartScreen note:** v1.0 portable builds are unsigned (`win.signExecutable: false`). Windows SmartScreen may display an *"Unknown publisher"* warning on first launch — verify the SHA-256 checksum above before choosing **More info → Run anyway**.

---

## Storage, Backup & Recovery (Windows)

Pootu stores encrypted vault files strictly inside Electron's `userData` directory:

```text
%APPDATA%\Pootu\vault.pootu
%APPDATA%\Pootu\vault.prev.pootu   (previous valid revision retained on every write)
%APPDATA%\Pootu\preferences.json   (non-secret theme & auto-lock interval only)
```

It **never** stores vault files next to the portable `.exe` (because portable executables unpack into a temporary directory under `%TEMP%` on every launch).

### Backup & Recovery Procedure

- **Regular backup:** Inside Pootu, open **Settings → Encrypted Backup & Restore → Export encrypted backup (.pootu)** and store copies in an independent location (e.g., encrypted USB drive / secondary backup storage).
- **Restore from backup:** Open **Settings → Restore from backup (.pootu)**, enter the backup's master password, review the `Vault ID`, `revision`, and `Last updated` comparison, keep **"Export a backup of my current vault first"** checked, and confirm replacement.
- **Recover from corrupt `vault.pootu`:** Because every save writes `vault.tmp` → `fsync` → read-back verify → copies the prior valid file to `vault.prev.pootu` → `rename`, you can restore `vault.prev.pootu` by copying it to a safe backup name (ending in `.pootu`), replacing the damaged `vault.pootu` only after preserving a copy of it, and unlocking normally.

---

## Development & Rebuilding from Source

Requires Node.js 22+ and npm 10+ (zero MSVC, Rust, or Android SDK needed for Windows v1.0):

```powershell
# Fresh install from committed lockfile
npm ci

# Run Vitest unit & integration suite (12 files, 36 tests)
npm test

# Build Vite production bundle (includes ES module Argon2id worker)
npm run build

# Run locally in Electron
npm run electron:dev

# Package Windows portable x64 EXE (uses D:\Caches\{npm,electron,electron-builder})
powershell -ExecutionPolicy Bypass -File scripts/build-win.ps1
```

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+F` | Focus search bar |
| `Ctrl+L` | Lock vault immediately |
| `Esc` | Close open dialog/menu or cancel editor (with unsaved-changes confirmation) |
| `Enter` | Submit Unlock / Create Vault forms |

---

## Deferred / Future Roadmap

- **Android app** (Capacitor 7, Vivo V40 testing, `FLAG_SECURE`, `EXTRA_IS_SENSITIVE`, release keystore APK) — historical Phase 0 spike preserved under `spikes/phase0/`, clean adapter boundary ready in `src/platform/`.
- Master-password change UI (to change today, create a new vault).
- Automatic clipboard clearing (manual **Clear clipboard** button retained to avoid overwriting newer clipboard contents).
- Cloud/LAN sync, accounts, telemetry, browser extensions, autofill, SSH agent integration.
