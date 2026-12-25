# Pootu v2.0 — Android Phase A4 Report

**Date:** 2026-12-25  
**Branch:** `development/android-v2`  
**Status:** **COMPLETE** (Automated tests, JUnit tests, Android Lint, launcher icons, build script, Playwright mobile/desktop UI checks, and debug APK verified)

---

## 1. Completed Scope (`A4-T01` – `A4-T04`)

- **`A4-T01` New Automated & Native Unit Tests:**
  - `tests/capacitorAdapter.test.js` (3 tests): atomic write, verify-failure rollback, safe `.prev` overwrite, flexible base64 decoding, SAF open/save/share/cleanup, empty `.env`, oversized rejection, clipboard delegation, non-secret preference sanitization.
  - `tests/biometricService.test.js` (6 tests): `AVAILABLE` enrollment under dialog suppression, `NONE_ENROLLED`/`NO_HARDWARE` guidance, transient password unlock, `INVALIDATED` + stale-vault mismatch auto-cleanup, `CANCELED`/`LOCKOUT`/`LOCKOUT_PERMANENT` safe fallback, disable, and restore reset rules.
  - `tests/androidLifecycle.test.js` (2 tests): background lock firing/suppression/already-locked guards and 6-tier Android hardware back-button priority stack.
  - `tests/crossPlatformCompat.test.js` (3 tests): bidirectional Windows ↔ Android `.pootu` v1 round-trip (all 5 entry types, Unicode `பூட்டு`, UTF-8 BOM, LF, CRLF, `vaultId`, `revision`), `withSessionPassword()`/`matchesSessionPassword()` guards, and `package.json` Electron exclusion guard.
  - `tests/performanceBench.test.js` (3 tests): `DEFAULT_KDF` latency, 100/500/1,000 synthetic entry scaling + search timing, and ~459 KiB `.env` verbatim round-trip.
  - `android/app/src/test/java/com/pootu/vault/PootuFilesPluginTest.java` (1 JUnit test): `sanitizeFilename()` traversal/invalid-char hardening.
- **`A4-T02` Android Launcher Icons:** Generated `#0f766e` teal padlock adaptive icons (`ic_launcher.png`, `ic_launcher_round.png`, `ic_launcher_foreground.png`) across `mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi` plus `#0f766e` `ic_launcher_background.xml`.
- **`A4-T03` Local Windows Build Script:** Added `scripts/build-android.ps1` using `D:\Java\jdk-21`, `D:\Android\Sdk`, `D:\Caches\gradle`, `D:\Caches\npm`, supporting `-BuildType debug|release` with external keystore loading and SHA-256 output.
- **`A4-T04` Documentation & Handoff:** Updated `PROJECT_PROGRESS.md`, created `ANDROID_PROJECT_PROGRESS.md`, `ANDROID_LOCAL_HANDOFF.md`, `ANDROID_PHYSICAL_DEVICE_TEST_CHECKLIST.md`, `docs/reports/ANDROID_PHASE_A4_REPORT.md`, and `docs/reports/ANDROID_REMOTE_REPORT.md`.

---

## 2. Verification Results

- **Vitest (`npm test`):** **17/17 files, 53/53 tests passed** in 5.78s (zero stderr noise).
- **Gradle JUnit (`testDebugUnitTest`):** **2/2 passed** (`PootuFilesPluginTest`, `ExampleUnitTest`).
- **Android Lint (`lintDebug`):** **0 errors, 18 minor warnings** (only `commit()` in `PootuBiometricPlugin.clearEnrollment()`, which is intentionally synchronous; remaining 17 are upstream template/dependency notices).
- **Gradle Debug APK (`assembleDebug`):** **PASS** in 23s (`7,539,958` bytes / `7.19 MB`, SHA-256 `d054009da6332979979e238a4f019a820f684ea3653d2cf29ae2044b0e6a7989`).
- **Playwright Mobile + Desktop UI Suite:** **PASS** — 0 console errors, 0 page errors, 0 horizontal overflow across `360×800`, `412×915`, `820×560`, and `1120×760`. Screenshots saved under `docs/reports/screenshots/android/`.
  - *Polish bugs caught & fixed during screenshot audit:*
    1. `.drawer-tools` laid out horizontally instead of vertically on mobile (`flex-direction: column` fix in `src/app/theme.css`).
    2. Transient `"Entry saved."` toast persisted over the locked screen after `lockVault()` (cleared immediately in `SessionContext.lockVault()`).
    3. Duplicate `registerPlugin()` stderr noise in Vitest (lazily cached in `capacitorAdapter.js`).
    4. Active `Settings` header button dark-mode text contrast (explicit `.app-header-right .btn-primary { color: var(--text-inverse); }`).
