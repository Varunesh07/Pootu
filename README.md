<p align="center">
  <img src="./build/icon.png" alt="Pootu icon" width="84" height="84" />
</p>

<h1 align="center">Pootu (பூட்டு)</h1>

<p align="center">
  <strong>Personal, offline-first password &amp; developer secrets vault for Windows and Android.</strong><br/>
  Zero cloud. Zero accounts. Zero telemetry. One encrypted <code>.pootu</code> file you own.
</p>

<p align="center">
  <a href="https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-1.0.0-Portable.exe"><strong>⬇ Download for Windows (v1.0.0 Portable .exe)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-2.0.0.apk"><strong>⬇ Download for Android (v2.0.0 Signed .apk)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Varunesh07/Pootu/releases/latest"><strong>Latest Release</strong></a>
</p>

---

Managing `.env` files, API keys, database connection URIs, recovery codes, and website logins scattered across projects and devices is messy — and risky. **Pootu** (*"lock"* in Tamil) keeps everything in one lightweight, local encrypted vault with **no backend server, no subscription, no user accounts, and no internet requirement**.

> **Honest security note:** Pootu is a personal-use offline tool built with standard audited cryptographic primitives (`@noble/hashes` + `@noble/ciphers`), **not** an independently security-audited enterprise password manager. Keep independent encrypted backups of important credentials.

---

## Downloads (`v2.0.0` Combined Release)

This release bundles both platform applications sharing the exact same `.pootu` v1 vault format:

| Platform | File | Size | SHA-256 |
|---|---|---:|---|
| **Windows 10/11 (`x64`)** | [`Pootu-1.0.0-Portable.exe`](https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-1.0.0-Portable.exe) | `88.52 MB` | `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7` |
| **Android 7.0+ (`API 24+`)** | [`Pootu-2.0.0.apk`](https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-2.0.0.apk) | `3.27 MB` | `CE2337C58575A5DCDECA3FC0EA0BFC7AA50120E98508DC936EB46C6F614C4236` |
| **Checksums** | [`SHA256SUMS.txt`](https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/SHA256SUMS.txt) | — | Full release checksum list |

View all downloads and release notes on the **[Latest Release page](https://github.com/Varunesh07/Pootu/releases/latest)**.

---

## Screenshots

### Windows Desktop

| Main Workspace (Light) | Revealed `.env` File (Dark) |
|---|---|
| ![Windows workspace light](docs/reports/screenshots/02_workspace_light.png) | ![Windows env revealed dark](docs/reports/screenshots/03_env_revealed_dark.png) |

| Password Generator | Settings & Encrypted Backups |
|---|---|
| ![Windows password generator](docs/reports/screenshots/04_generator_dark.png) | ![Windows settings](docs/reports/screenshots/05_settings_dark.png) |

### Android Mobile

| Entry List (`360px` Light) | `.env` Detail (`412px` Dark) | Settings & Fingerprint |
|---|---|---|
| ![Android list light](docs/reports/screenshots/android/mobile_02_list_360_light.png) | ![Android env detail dark](docs/reports/screenshots/android/mobile_04_env_detail_412_dark.png) | ![Android settings dark](docs/reports/screenshots/android/mobile_06_settings_412_dark.png) |

*(All screenshots use synthetic dummy data.)*

---

## Features

- **Master-password encrypted vault:** Always launches locked; zero secrets rendered while locked; strength indicator and irreversible-loss warning during setup.
- **5 credential types:**
  - **Website Logins:** URL, username, password, notes
  - **API Keys:** provider, secret key, notes
  - **Environment Files (`.env`):** grouped by project collection & environment label; verbatim import/export preserving comments, ordering, quotes, CRLF/LF, UTF-8 BOM, multiline values, `$`, `=`, and Unicode — with a mandatory **plaintext Git-commit warning** before export
  - **Database Credentials:** engine, host, port, database, username, password, connection URI (all optional except title)
  - **Secure Notes:** recovery codes, SSH key text, arbitrary sensitive text
- **Project collections:** Create, rename, and delete with safe confirmation defaulting to **Move entries to Uncategorized** (vs deleting entries).
- **Unlocked-only search & filtering:** In-memory search matching titles, API key providers, and collection names — never indexes secret values.
- **CSPRNG password generator:** Uses `crypto.getRandomValues` with rejection sampling (zero modulo bias), length 8–128, toggleable character groups.
- **Locking & privacy:** Manual lock (`Ctrl+L` on Windows), configurable inactivity auto-lock (default **5 minutes**, suppressed while native file/biometric dialogs are open), lock on restart, Android background auto-lock, masked fields by default (reveal resets when switching entries), and manual **Clear clipboard** button.
- **Portable encrypted backup & restore:** Export `.pootu` backups and restore with password verification, tamper/KDF-bounds rejection, `vaultId` + `revision` + `updatedAt` comparison, different-vault / older-revision warnings, and optional pre-replacement backup.
- **Light & dark themes:** Clean system typography with zero external font or CDN requests.

### Android-Specific Highlights (`v2.0.0`)

- **Native fingerprint unlock:** AndroidX `BiometricPrompt` (`BIOMETRIC_STRONG` Class 3 fingerprint) backed by a non-exportable `AndroidKeyStore` AES-256-GCM key (`CryptoObject`, `setInvalidatedByBiometricEnrollment(true)`).
- **Master-password fallback:** Mandatory master password on initial setup; clean fallback on cancel, lockout, or enrollment change; automatically resets when restoring a different vault.
- **Screen & clipboard protection:** `FLAG_SECURE` blocks screenshots and hides Recent Apps thumbnails; copied secrets set `EXTRA_IS_SENSITIVE` to mask keyboard clipboard previews.
- **Offline & minimal permissions:** Zero `INTERNET` permission, zero broad storage permissions (uses Android Storage Access Framework & scoped `FileProvider`), `android:allowBackup="false"`, tested on Vivo V40 (Android 16).

---

## Installation

### Windows (`Pootu-1.0.0-Portable.exe`)

1. Download [`Pootu-1.0.0-Portable.exe`](https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-1.0.0-Portable.exe) — **no installer required**.
2. Optionally verify the checksum in PowerShell:
   ```powershell
   Get-FileHash .\Pootu-1.0.0-Portable.exe -Algorithm SHA256
   ```
3. Run the executable from any folder.
   - **SmartScreen note:** This personal release is **unsigned**. Windows Defender SmartScreen may display an *"Unknown publisher"* warning on first launch. Verify the SHA-256 hash above before clicking **More info → Run anyway**.
   - **Vault location:** Encrypted data persists in `%APPDATA%\Pootu\vault.pootu` (+ auto-rotated `vault.prev.pootu`), never beside the portable `.exe`.

### Android (`Pootu-2.0.0.apk`)

1. Download [`Pootu-2.0.0.apk`](https://github.com/Varunesh07/Pootu/releases/download/v2.0.0/Pootu-2.0.0.apk) on your Android 7.0+ (`API 24+`) device.
2. Open the `.apk` file. If Android prompts, allow **Install unknown apps** for your browser or file manager, then tap **Install**.
   - The APK is signed with a persistent local release key (`RSA 4096-bit`, APK Signature Scheme v2). Certificate SHA-256: `5ad28808889debfd9bef16e061685cca808e226563b985450af9d51e4a29fbbc`.
3. Vault data is stored in app-private storage (`files/pootu/vault.pootu`) and excluded from Android cloud backups.

---

## Cross-Device Backup Compatibility (No Auto-Sync)

Pootu **does not automatically synchronize or merge** vaults across devices. Both Windows and Android share the exact same **`.pootu` v1** encrypted binary format, so you can transfer backups manually whenever needed:

1. On the device you edited **last**, open **Settings → Export encrypted backup (.pootu)**.
2. Transfer the `.pootu` file via USB cable, Quick Share, or another file-transfer method (biometric unlock keys are device-specific and are **never** included inside `.pootu` files).
3. On the other device, open **Settings → Restore from backup (.pootu)**, enter the master password, review the `Vault ID`, `revision`, and `Last updated` comparison, and confirm replacement.

> **Never** send exported `.env` files over chat/messaging apps — `.env` exports are **unencrypted plaintext**.

---

## Offline-First Architecture & Encryption

- **Envelope format (`.pootu` v1):** Magic `POOTU` + version `0x01` + header length (uint32 LE) + UTF-8 JSON header (`argon2id`, `m`, `t`, `p`, 16-byte `saltB64`, `xchacha20-poly1305`, 24-byte `nonceB64`) + `XChaCha20-Poly1305` ciphertext & 16-byte authentication tag (entire header prefix authenticated as AAD).
- **Default Argon2id params:** `m = 32768` KiB (`32 MiB`), `t = 3`, `p = 1` running inside an ES module Web Worker so the UI stays responsive.
- **Safe atomic writes:** `vault.tmp` → write/`fsync` → read-back byte equality verify → copy existing `vault.pootu` to `vault.prev.pootu` → `rename`.
- **Validated bounds on import:** Rejects files > `16 MiB`, bad magic/version, corrupt headers, or KDF parameters outside safe bounds before allocating Argon2id memory.
- **Electron isolation:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, minimal `contextBridge` API, strict CSP (`connect-src 'none'`).

---

## Technology Stack

- **Shared UI & core logic:** React `19.3.1`, JavaScript (`.js`/`.jsx`), Vite `6.4.6`, Vitest `3.2.7`
- **Cryptography:** `@noble/hashes` `2.5.1` (Argon2id), `@noble/ciphers` `2.5.0` (XChaCha20-Poly1305 & CSPRNG)
- **Windows shell:** Electron `37.10.3`, `electron-builder` `26.18.0` (`portable x64`)
- **Android shell:** Capacitor `7` (`@capacitor/core` `7.6.11`, `@capacitor/app`, `@capacitor/filesystem`), minimal native Java plugins (`PootuBiometricPlugin`, `PootuFilesPlugin`, `PootuClipboardPlugin`)

---

## Building from Source

### Prerequisites
- Node.js `22+` and npm `10+`
- For Android builds only: Temurin JDK `21` and Android SDK (`platforms;android-35`, `build-tools;35.0.0`)

```powershell
# Install dependencies & run automated checks (17 files / 53 tests)
npm ci
npm test
npm run build

# Run Windows app locally in Electron
npm run electron:dev

# Package Windows portable x64 EXE
powershell -ExecutionPolicy Bypass -File scripts/build-win.ps1

# Build Android debug or signed release APK (requires JDK 21 + Android SDK;
# release signing reads gitignored android/signing.properties or env vars)
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType debug
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1 -BuildType release
```

---

## Keyboard Shortcuts (Windows)

| Shortcut | Action |
|---|---|
| `Ctrl+F` | Focus search bar |
| `Ctrl+L` | Lock vault immediately |
| `Esc` | Close modal/menu or cancel editor (with unsaved-changes confirmation) |
| `Enter` | Submit Unlock / Create Vault forms |

---

## Known Limitations

- Windows executable is **unsigned** (SmartScreen warning on first run).
- **No automatic sync or vault merging** — manual single-authoritative-copy `.pootu` backup/restore only.
- **No master-password change UI** yet (to change passwords, create a new vault).
- **No automatic background clipboard clearing** (manual **Clear clipboard** button retained to avoid overwriting newer copied text).
- Not independently security-audited; intended for personal offline use.
- **No standalone `LICENSE` file** is currently in the repository root (`package.json` declares `"license": "MIT"`). See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for bundled dependency licenses.
