# Pootu v2.0 — Android Architecture

This document defines how Android v2.0 coexists inside the existing `d:\Pootu` repository while keeping **Windows v1.0 untouched** and reusing 100% of `src/core/`, `src/vault/`, and business services.

---

## 1. Architecture Overview

```mermaid
flowchart TD
  UI["Shared React 19 UI (src/app, src/features, src/components)"]
  SVC["Shared Services (entryService, collectionService, search, envFileService, backupService)"]
  CORE["Shared Core (src/core: models, validation, errors, passwordGenerator)"]
  VAULT["Shared Vault Engine (src/vault: .pootu v1 format, Argon2id Worker, VaultEngine, mutex)"]
  PLAT["Platform Interface (src/platform/index.js)"]
  ELEC["electronAdapter.js -> window.pootuAPI (Electron 37 — UNCHANGED)"]
  CAP["capacitorAdapter.js -> Capacitor 7 + Native Plugins (NEW for v2.0)"]
  BIO["PootuBiometricPlugin (Java/Kotlin: BiometricPrompt + AndroidKeyStore)"]
  SAF["PootuFilesPlugin (Java/Kotlin: SAF OPEN/CREATE_DOCUMENT + FileProvider Share)"]
  SEC["MainActivity Security (FLAG_SECURE + EXTRA_IS_SENSITIVE + allowBackup=false)"]

  UI --> SVC --> CORE
  UI --> VAULT --> CORE
  UI --> PLAT
  PLAT --> ELEC
  PLAT --> CAP
  CAP --> BIO
  CAP --> SAF
  CAP --> SEC
```

---

## 2. Existing Reusable Modules (Do NOT Duplicate)

All modules below already exist in `main` (`dc117f7`), have **zero** Electron or React imports (except UI components), and are tested by 36 Vitest tests:

| Layer | Existing Files | Reused As-Is on Android? |
|---|---|---|
| Core | `src/core/models.js`, `validation.js`, `errors.js`, `passwordGenerator.js` | **Yes — 100% unchanged** |
| Vault | `src/vault/format.js`, `kdf.worker.js`, `persistence.js`, `vaultEngine.js` | **Yes — 100% unchanged** *(verify KDF worker timing on Vivo V40)* |
| Services | `entryService.js`, `collectionService.js`, `search.js`, `envFileService.js`, `backupService.js` | **Yes — 100% unchanged** |
| Components | `MaskedField.jsx`, `CopyButton.jsx`, `ConfirmDialog.jsx`, `EmptyState.jsx`, `BrandMark.jsx` | **Yes — minor CSS/touch tweaks only** |
| Auth / Session | `SessionContext.jsx`, `autoLock.js`, `CreateVaultView.jsx`, `UnlockView.jsx` | **Minimal additive hooks** (`biometric` option + `appStateChange` lock) |
| Workspace | `VaultWorkspace.jsx`, `EntryDetail.jsx`, `EntryEditor.jsx`, `SettingsView.jsx`, `RestoreConfirmDialog.jsx`, `theme.css` | **Responsive mobile CSS & back-button nav** (zero breakage on desktop!) |

---

## 3. Keeping Windows & Android Coexisting Cleanly

- **Do NOT touch `electron/main.cjs` or `electron/preload.cjs`** except where genuinely unavoidable (expected: **zero edits**).
- **Capacitor packages in `devDependencies` (not `dependencies`):** Add `@capacitor/cli`, `@capacitor/android` (and `@capacitor/core`, `@capacitor/app`, `@capacitor/filesystem` either in `dependencies` with explicit exclusion from Electron `build.files`, or bundled strictly by Vite into `dist/` — note `vite` bundles JS imports from `@capacitor/*`, so **`electron-builder` should exclude `"!node_modules/@capacitor/**/*"`** inside `package.json` `build.files`!).
  - *Why this matters:* In Phase 0, placing Capacitor packages in `dependencies` caused `electron-builder` to scan Capacitor CLI tooling and emit duplicate-dependency warnings. Explicit exclusion keeps `Pootu-1.0.0-Portable.exe` clean and identical in size (~88.5 MB).
- **Config file:** Use **`capacitor.config.json`** (NOT `.js` — Phase 0 proved `"type": "module"` breaks Capacitor 7 CLI's loader for `.js` config!).
- **Platform detection in `src/platform/index.js`:**
  1. `window.pootuAPI` → `electronAdapter.js` (Windows desktop)
  2. `Capacitor.isNativePlatform()` → `capacitorAdapter.js` (Android)
  3. Fallback → `webFallbackAdapter.js` (browser dev/tests)
  *(To keep Windows `vite` builds lean, check how `@capacitor/core` behaves or import cleanly with zero Node errors in Vitest.)*

---

## 4. Android Platform Adapter Contract (`src/platform/capacitorAdapter.js`)

Implements the exact same contract as `electronAdapter.js`, plus optional `biometrics` and `lifecycle` hooks:

- `storage`: Uses `@capacitor/filesystem` (`Directory.Data`, app-private internal storage — never public Downloads) with **strict atomic replacement**:
  1. Write `vault.tmp` (base64 encoded binary, or UTF-8 string).
  2. Read back `vault.tmp` and verify exact byte equality (`bytesEqual`).
  3. Copy existing `vault.pootu` → `vault.prev.pootu` if present.
  4. Rename `vault.tmp` → `vault.pootu` (delete `.tmp` on failure; leave `vault.pootu` intact).
  - *Important:* Wrap in `persistence.js` FIFO mutex (already handled by `VaultEngine._mutex`).
- `files`: Uses **custom minimal native plugin `PootuFilesPlugin`** (Java, ~120 lines — avoids flaky 3rd-party Capacitor file-picker plugin version mismatches!):
  - `pickOpenFile({ title, mimeTypes, maxBytes })` → launches `Intent.ACTION_OPEN_DOCUMENT` (`CATEGORY_OPENABLE`), checks stream size against `maxBytes` (16 MiB for `.pootu`, 1 MiB for `.env`) while reading, returns `{ canceled, name, bytes }` (raw base64 → `Uint8Array`). Resolves display name via `OpenableColumns.DISPLAY_NAME`.
  - `saveFile({ title, defaultName, mimeType, bytes })` → launches `Intent.ACTION_CREATE_DOCUMENT`, writes exact bytes to returned `content://` URI via `ContentResolver.openOutputStream`, returns `{ canceled, name }`.
  - `shareFile({ defaultName, mimeType, bytes })` → optional share-sheet action writing to `cacheDir/exports/`, exposing via `FileProvider`, launching `Intent.ACTION_SEND`, and cleaning up stale files in `cacheDir/exports/` on startup and `lock()`.
  - **Every** call to `pickOpenFile`, `saveFile`, and `shareFile` runs inside `withDialogLockSuppression(...)` so Android `appStateChange(false)` caused by the system picker never locks the user out mid-operation!
- `clipboard`: Uses **`PootuClipboardPlugin`** (Java, ~45 lines — replaces `@capacitor/clipboard` limitations!):
  - `copyText(text)`: Sets `ClipData.newPlainText("Pootu secret", text)` with `ClipDescription.EXTRA_IS_SENSITIVE = true` (API 33+) or `"android.content.extra.IS_SENSITIVE" = true` (API 24–32) so Gboard/Vivo clipboard previews mask passwords.
  - `clear()`: Calls `clipboardManager.clearPrimaryClip()` (API 28+) or overwrites with empty `ClipData.newPlainText("", "")` (API 24–27).
  - Automatic background clipboard clearing remains **deferred** (Android 12+ clipboard-read restrictions/toasts).
- `preferences`: Non-secret only (`theme`, `autoLockMinutes`, `biometricEnabled` boolean flag — **zero** secrets or passwords!) stored in app-private `SharedPreferences` or `localStorage`.

---

## 5. Biometric Authentication & Android Keystore Architecture

### Security Goal
Allow fast, convenient fingerprint unlock on the Vivo V40 **without** weakening the `.pootu` vault format and **without** ever storing a plaintext master password on disk.

### Key Design (Class 3 `BIOMETRIC_STRONG` + `CryptoObject`)

1. **Keystore key creation (on enabling fingerprint unlock in Settings):**
   - Generate an AES-256-GCM key inside `AndroidKeyStore` under alias `pootu_vault_bio_key_v1`:
     - `KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT`
     - `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`, `KEY_SIZE = 256`
     - `setUserAuthenticationRequired(true)`
     - `setInvalidatedByBiometricEnrollment(true)` *(API 24+ — if a new fingerprint is enrolled in Android Settings, the key becomes permanently unusable until the user re-enrolls with their master password!)*
     - On API 30+: `setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)` *(every unlock requires fresh biometric auth; no timed window!)*
   - Present `BiometricPrompt` with `Cipher.getInstance("AES/GCM/NoPadding")` initialized in `ENCRYPT_MODE` wrapped in `BiometricPrompt.CryptoObject`.
   - Upon fingerprint success, encrypt the UTF-8 **master password bytes** (from the active unlocked `VaultEngine` session — never persisted to JS storage!) using the hardware-authorized cipher.
   - Store `{ ivB64, ciphertextB64 }` in `MODE_PRIVATE` `SharedPreferences` (`pootu_bio_store`), **and** zero the temporary password byte buffer in Java (`Arrays.fill(bytes, (byte) 0)`).
   - Set `biometricEnabled = true` in non-secret preferences.

2. **Unlocking with fingerprint:**
   - Check `BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG)`:
     - `BIOMETRIC_SUCCESS` + blob exists → show `BiometricPrompt` initialized with `DECRYPT_MODE` + stored `GCMParameterSpec(128, iv)` inside `CryptoObject`.
     - On `onAuthenticationSucceeded`: decrypt password bytes in native Java, pass bytes transiently across the Capacitor bridge to `VaultEngine.unlock(password)` (zeroing Java array immediately in `finally`), which runs Argon2id + XChaCha20-Poly1305 decryption on the real `.pootu` file!
     - **Important:** Wait — passing decrypted master password string across the bridge is unavoidable because Argon2id runs in JS (`kdf.worker.js`), and keeping it short-lived (cleared immediately inside `VaultEngine.unlock`'s `finally`) matches the exact security posture of typing the password into the input field!
     - *Alternative considered:* Storing the 32-byte derived Argon2id key instead of the master password wouldn't work because Pootu generates a **fresh random 16-byte salt on every `save()`** (so `save()` needs the password to re-derive a fresh key per save). Encrypting the password bytes in `AndroidKeyStore` keeps 100% compatibility with the `.pootu` v1 format and fresh-salt-per-save invariant!
     - On `KeyPermanentlyInvalidatedException` (new fingerprint added / lock screen reset): auto-delete the Keystore alias + stored blob, set `biometricEnabled = false`, and show a clear message prompting master-password unlock.
     - On `BIOMETRIC_ERROR_NONE_ENROLLED`: show enrollment guidance + button to open Android fingerprint settings.
     - On user cancel / lockout (`BIOMETRIC_ERROR_LOCKOUT` / `LOCKOUT_PERMANENT`): immediately show the normal master-password input — **zero dead ends**.

3. **Disabling / replacing vault:**
   - Disabling in Settings deletes `pootu_vault_bio_key_v1` from `AndroidKeyStore`, removes `pootu_bio_store` prefs, and sets `biometricEnabled = false`.
   - Restoring a **different** vault (or a backup with a different master password) **automatically clears biometric enrollment** so the user doesn't have a stale password bound to the new vault! They can re-enable fingerprint unlock after restoring.

---

## 6. Android Lifecycle, Security Hardening & Manifest

- **`FLAG_SECURE`:** In `MainActivity.onCreate`:
  ```java
  getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
  ```
- **`android:allowBackup="false"`** and **`android:dataExtractionRules="@xml/data_extraction_rules"`** (blocking cloud backup and device-to-device transfer for app-private `filesDir` and `shared_prefs`).
- **`android:windowSoftInputMode="adjustResize"`** so the Vivo V40 keyboard never hides form inputs or Save buttons.
- **Minimal permissions:** Test removing `<uses-permission android:name="android.permission.INTERNET" />` so the installed app has zero network permission! (Confirm Capacitor's local `https://localhost` / `http://localhost` WebView interception works cleanly with `INTERNET` removed on API 35.)
- **Lifecycle auto-lock:**
  - Wire `@capacitor/app` `appStateChange`: when `isActive === false` and `!isAutoLockSuppressed()`, immediately call `lockVault('background')`!
  - Wire `@capacitor/app` `backButton`: close open modal → cancel dirty editor (with prompt) → navigate detail back to list → leave Settings → otherwise minimize/exit app (`App.minimizeApp()`).
  - Run `withDialogLockSuppression(...)` around **biometric prompts**, **SAF open/save dialogs**, and **share sheets**!

---

## 7. Mobile UI Adaptation Strategy

Keep the exact same React components and `src/app/theme.css` tokens! Use responsive CSS media queries (`@media (max-width: 768px)`) + minimal state flag (`mobilePane: 'list' | 'detail' | 'nav'`):

- **Desktop (`> 768px`):** Existing 3-pane sidebar + list + detail layout — **zero visual regression**.
- **Mobile (`<= 768px`):**
  - Compact top header with hamburger/drawer toggle (Categories & Collections), search toggle/bar, and Lock button.
  - List view fills width; tapping an entry slides/switches to full-width Detail view with a Back button (`←`).
  - Editor & Settings occupy full width, single-column grids (`detail-grid-2` → `1fr`), comfortable >= 44 px tap targets for touch.
  - Safe-area padding: `padding-top: env(safe-area-inset-top)`, `padding-bottom: env(safe-area-inset-bottom)`.
  - Fixed bottom/top toast positioning accounting for gesture bar.

---

## 8. Windows ↔ Android Interoperability

- Identical `.pootu` v1 envelope: magic `POOTU`, version `0x01`, uint32 LE header len, UTF-8 header JSON (`argon2id`, `m`, `t`, `p`, `saltB64`, `xchacha20-poly1305`, `nonceB64`), AAD-authenticated header, XChaCha20-Poly1305 ciphertext + 16-byte tag.
- Export `.pootu` from Windows v1.0 → transfer manually to Vivo V40 → restore in Android v2.0 → verify all 5 entry types, collections, Unicode `பூட்டு`, CRLF `.env`, and `vaultId` + `revision`.
- Edit/add entry on Android v2.0 → export/share `.pootu` → transfer to Windows v1.0 → restore on Windows v1.0 → verify round-trip!
- Check Argon2id latency on Vivo V40 (`m=32768, t=3, p=1` vs `m=16384, t=3, p=1`). Note: **do not break backwards compatibility** — both devices can decrypt any header whose KDF params lie within `KDF_BOUNDS` (`m ∈ [8192, 262144]`, `t ∈ [1, 10]`, `p ∈ [1, 4]`).
