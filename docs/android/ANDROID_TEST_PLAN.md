# Pootu v2.0 — Android Test Plan

Use **synthetic/dummy credentials only** for all automated, emulator, and physical-device tests. Never report unexecuted tests as passed.

---

## 1. Automated Unit & Integration Tests (Remote Cloud + Local Windows)

Run via `npm test` (Vitest):

- **Existing 36 Windows/core tests** must continue passing 100% (`format`, `validation`, `persistence`, `vaultEngine`, `passwordGenerator`, `entryService`, `collectionService`, `search`, `envPreservation`, `backupRestore`, `autoLock`, `clipboard`).
- **New Android adapter tests (`tests/capacitorAdapter.test.js`):**
  - Atomic write (`vault.tmp` → read-back byte verify → copy `.prev` → rename `vault.pootu`).
  - Simulated write/verify failure cleans up `.tmp` and leaves existing `vault.pootu` intact.
  - Binary ↔ base64 round-trip fidelity with Unicode & arbitrary bytes (matching Windows `.pootu` fixtures).
  - Oversized file rejection (> 16 MiB `.pootu`, > 1 MiB `.env`).
- **New biometric state-machine tests (`tests/biometricService.test.js`):**
  - `AVAILABLE` → enroll succeeds → `biometricEnabled = true`.
  - `NONE_ENROLLED` → surfaces enrollment guidance, refuses to enable.
  - `NO_HARDWARE` / `HW_UNAVAILABLE` → gracefully hides or disables toggle, master password works.
  - `INVALIDATED` (`KeyPermanentlyInvalidatedException`) → deletes Keystore alias + encrypted blob, sets `biometricEnabled = false`, prompts master password.
  - `CANCELED` / `LOCKOUT` → falls back cleanly to master password without clearing vault.
  - Restoring a **different** vault automatically clears biometric enrollment.
- **New lifecycle tests (`tests/androidLifecycle.test.js`):**
  - `appStateChange(false)` locks immediately when unlocked and not suppressed.
  - `appStateChange(false)` does **not** lock while SAF picker, share sheet, or `BiometricPrompt` is open.
  - `backButton` closes modal → prompts on dirty editor → returns from detail to list → minimizes app.

---

## 2. Optional Android Emulator Smoke Tests (If Ever Used)

*(No emulator is installed on the user's laptop by design — Vivo V40 physical device is the primary test target.)*

If a remote or future machine has an emulator:
- Verify APK installs on API 35 x86_64.
- Verify cold launch shows Create Vault screen with zero errors in `logcat`.
- Test simulated fingerprint via `adb emu finger touch 1` and enrollment settings navigation.
- Test responsive layout at `360×800` and `412×915`.

---

## 3. Physical-Device Matrix — Vivo V40 (Phase A5 Local Only)

Every item below must be executed on the **real Vivo V40** and marked PASS / FAIL:

### Core Vault & Feature Parity
- [ ] First launch creates vault with mandatory master password & irreversible-loss warning.
- [ ] Restart / force-stop always starts locked with zero secrets visible.
- [ ] Wrong master password rejected cleanly.
- [ ] CRUD for all 5 entry types (`login`, `apiKey`, `environment`, `database`, `secureNote`).
- [ ] Collections: create, rename, delete (default **Move to Uncategorized** vs cascade delete).
- [ ] Search matches titles, API key providers, and collection names only (zero secret hits).
- [ ] Password generator honors length and enabled character groups.
- [ ] Fields masked by default; reveal resets when switching entries.
- [ ] Argon2id unlock & save timing benchmarked in Vivo V40 WebView Web Worker (verify UI stays responsive, zero ANR).

### Biometrics & Android Keystore
- [ ] With **no fingerprint enrolled**: shows guidance message and opens Android Security/Fingerprint settings.
- [ ] Enroll fingerprint on Vivo V40 → enable biometric unlock in Pootu Settings (requires prompt confirmation).
- [ ] Lock vault → unlock using **fingerprint** (`BIOMETRIC_STRONG`).
- [ ] Cancel fingerprint prompt → clean fallback to master-password input.
- [ ] Verify invalid biometric / failed attempts lock out safely → master-password fallback still works.
- [ ] Add a new fingerprint in Android Settings → verify Pootu detects `KeyPermanentlyInvalidatedException`, clears old Keystore enrollment, and unlocks via master password.
- [ ] Disable biometric unlock in Settings → verify fingerprint button disappears and only master password unlocks.
- [ ] Inspect app-private `shared_prefs` (on debuggable build via `adb shell run-as`) to confirm **no plaintext master password** exists anywhere on disk.

### Files, Sharing, Backup & Windows Compatibility
- [ ] Import `.env` with CRLF, LF, UTF-8 BOM, comments, quotes, multiline values, and Unicode `பூட்டு` via SAF picker.
- [ ] Export/share `.env` shows mandatory **plaintext Git-commit warning**; verify exported bytes match verbatim.
- [ ] **Windows → Android:** Export `.pootu` backup from Windows v1.0 → transfer to Vivo V40 → restore on Android → verify all 5 entry types, collections, `vaultId`, `revision`, Unicode, and CRLF `.env`.
- [ ] **Android → Windows:** Edit/add entry on Vivo V40 → export/share `.pootu` → transfer to laptop → restore on Windows v1.0 → verify round-trip.
- [ ] Restore edge cases: wrong password, corrupted/tampered `.pootu`, older revision warning, different vault warning (and clears biometric enrollment!), cancel leaves active vault untouched.
- [ ] Confirm `vault.prev.pootu` retained and tampered `vault.pootu` rejected.

### Security, Privacy & Lifecycle
- [ ] Attempt screenshot on unlocked vault → **blocked** by `FLAG_SECURE`.
- [ ] Open Recent Apps switcher on Vivo V40 → Pootu preview is **blank/protected**.
- [ ] Copy secret password → verify Gboard/Vivo clipboard preview hides plaintext (`EXTRA_IS_SENSITIVE`).
- [ ] Tap **Clear clipboard** → verify clipboard is emptied.
- [ ] Background app (Home button / screen lock) → reopen → **immediately locked**.
- [ ] Open SAF picker / Share sheet / BiometricPrompt → verify app does **NOT** lock mid-operation.
- [ ] Turn on **Airplane mode** → verify all core vault operations work completely offline.
- [ ] Confirm installed APK permissions (`adb shell dumpsys package com.pootu.vault`) contain zero broad storage/location/camera permissions (and verify `INTERNET` removed if WebView works cleanly without it).
- [ ] Verify FuntouchOS gesture navigation, punch-hole safe-area insets, and soft keyboard (`adjustResize`) do not cover inputs/buttons.
- [ ] Light and dark theme contrast check on Vivo V40 OLED display.

### Windows v1.0 Regression Check
- [ ] Confirm `npm test` and `npm run build` still pass.
- [ ] Confirm Electron `app.asar` contains zero `@capacitor/*` files and desktop UI (`> 768px`) has zero regressions.

---

## 4. APK Packaging Checks (Phase A5)

- [ ] Debug APK installs & runs via `adb install`.
- [ ] Release APK signed with local keystore **outside Git** (never committed).
- [ ] Release APK SHA-256 checksum & size recorded in `ANDROID_RELEASE_REPORT.md`.
- [ ] `git status` clean with zero `.apk`, `.jks`, `.keystore`, `.pootu`, or `local.properties` tracked.
