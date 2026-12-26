# Pootu v2.0 — Android Phase A2 Report

**Date:** 2026-12-25  
**Branch:** `development/android-v2`  
**Status:** **COMPLETE** (`BiometricPrompt` `BIOMETRIC_STRONG` + `AndroidKeyStore`, `biometricService.js`, UI flows, and debug APK compiled)

---

## 1. Completed Scope (`A2-T01` – `A2-T03`)

- **`A2-T01` `PootuBiometricPlugin.java`:**
  - Added `androidx.biometric:biometric:1.1.0` (`android/variables.gradle` + `android/app/build.gradle`) and registered `PootuBiometricPlugin` in `MainActivity.java`.
  - Uses `BiometricManager.canAuthenticate(BIOMETRIC_STRONG)` (Class 3 fingerprint only).
  - Creates a non-exportable AES-256-GCM key (`pootu_vault_bio_key_v1`) inside `AndroidKeyStore` with `setUserAuthenticationRequired(true)`, `setInvalidatedByBiometricEnrollment(true)`, and (API 30+) `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)`.
  - Encrypts/decrypts UTF-8 master password bytes strictly inside `BiometricPrompt.CryptoObject` callbacks; stores only `{ iv_b64, ct_b64 }` in `MODE_PRIVATE` `SharedPreferences` (`pootu_bio_store`); zeroes temporary byte arrays in `finally`.
  - Guards callbacks with `AtomicBoolean` against double-resolve crashes; keeps prompt open on `onAuthenticationFailed()`.
  - Handles `KeyPermanentlyInvalidatedException`, `UnrecoverableKeyException`, `AEADBadTagException`, and orphaned blobs by wiping the Keystore alias + prefs and returning `INVALIDATED`.
  - Exposes `getStatus`, `enroll`, `unlock`, `disable`, and `openEnrollmentSettings` (`ACTION_BIOMETRIC_ENROLL` API 30+ with fallback to `ACTION_SECURITY_SETTINGS`).
- **`A2-T02` `src/platform/biometricService.js` & `src/vault/vaultEngine.js`:**
  - Created injectable pure-JS orchestration wrapper handling status normalization, safe messages, enrollment suppression, `INVALIDATED` auto-cleanup, stale-vault-password mismatch cleanup, and `shouldClearBiometricsOnRestore()`.
  - Added `VaultEngine.withSessionPassword(fn)` (unlocked-only, zeroes copy in `finally`) and `VaultEngine.matchesSessionPassword(pw)` (constant-time byte compare, zeroes candidate copy).
  - **Bug fixed:** Removed `this._sessionEpoch = 0;` inside `VaultEngine._clearSessionBuffers()` so `lock()` epoch guards are strictly monotonic across concurrent async saves/unlocks.
- **`A2-T03` UI Integration:**
  - `SessionContext.jsx`: Integrated biometric state, `unlockVaultWithBiometric`, `enrollBiometric`, `disableBiometric`, `openBiometricSettings`, `showBioSetupPrompt`, automatic export cache cleanup on `lockVault()`, and automatic biometric reset when restoring a different vault or different password.
  - `CreateVaultView.jsx`: Kept master password mandatory on vault creation AND added **"Import existing backup (.pootu)"** requiring the existing master password on first launch.
  - `App.jsx`: Added dismissible **`BiometricSetupPrompt`** offered immediately after master-password vault creation or different-vault restore on Android (plus enrollment guidance when `NONE_ENROLLED`). Also added Android `appStateChange` background-lock listener (suppressed during dialogs/prompts) and plaintext `.env` share warning.
  - `UnlockView.jsx`: Added **"Unlock with fingerprint"** button (only when enrolled & available), background-lock alert, safe error notices, enrollment settings shortcut when `NONE_ENROLLED`, and guaranteed master-password fallback.
  - `SettingsView.jsx`: Added **"Fingerprint Unlock (Android Keystore)"** management section, **"Share backup (.pootu)"** button, and Android runtime mode label.

---

## 2. Verification Results

- **Vitest (`npm test`):** **12/12 files, 36/36 tests passed** in 3.35s.
- **Vite Build (`npm run build`):** **PASS** in 2.36s.
- **Gradle Debug Build (`./gradlew assembleDebug --no-daemon`):** **PASS** in 40s (`android/app/build/outputs/apk/debug/app-debug.apk`, `7.2 MB`). Zero errors or warnings in Pootu Java code.
- **Merged Manifest Permissions:** Only `USE_BIOMETRIC`, `USE_FINGERPRINT` (from `androidx.biometric`), and `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. Still zero `INTERNET` or storage permissions.

---

## 3. Pending Physical-Device Checks (Phase A5 — Vivo V40)

Real `BiometricPrompt` UI, Class 3 fingerprint sensor enrollment/unlock/lockout, `KeyPermanentlyInvalidatedException` after adding a new fingerprint, and `run-as` inspection of `pootu_bio_store` cannot execute without physical hardware and are queued for **Phase A5**.
