# Pootu v2.0 — Android Implementation Plan

**Branch:** `development/android-v2` (branched from synchronized `main` at Windows v1.0 baseline)  
**Target:** Android APK for Vivo V40, coexisting cleanly with Windows v1.0  
**Execution Split:** Remote Agent implements **Phases A1–A4** (code, native Java/Kotlin plugins, Gradle config, unit tests, and Android compile check if JDK/SDK available in cloud); Local Windows session runs **Phase A5** (real Android build using `D:\Java\jdk-21` + `D:\Android\Sdk`, Vivo V40 USB testing, release keystore signing, and Windows v1.0 regression check).

---

## Phase Overview

| Phase | Scope | Where Executed | Est. Duration |
|---|---|---|---|
| **A1** | Capacitor 7 integration, `android/` project, manifest hardening (`FLAG_SECURE`, `allowBackup=false`), `capacitorAdapter.js`, `PootuFilesPlugin`, `PootuClipboardPlugin`, Electron exclusion guard | Remote Agent | 1.5–2.0 h |
| **A2** | `PootuBiometricPlugin` (`BiometricPrompt` + `AndroidKeyStore`), enrollment guidance, enable/disable toggle, safe fallback & invalidation cleanup | Remote Agent | 1.5–2.0 h |
| **A3** | Mobile responsive UI adaptation (`<= 768px`), safe-area insets, Android back-button & lifecycle auto-lock (`appStateChange` with suppression), touch-target polish | Remote Agent | 1.0–1.5 h |
| **A4** | Unit tests (adapter, biometric state machine, fallback/invalidation, lifecycle suppression, Windows coexistence), icon generation, docs & handback notes | Remote Agent | 0.75–1.0 h |
| **A5** | Local Gradle APK build (debug + release keystore outside Git), Vivo V40 physical device validation, Argon2id mobile benchmark, bidirectional Windows ↔ Android `.pootu` test, Windows v1.0 regression smoke test | Local (Windows + Vivo V40) | 1.5–2.0 h |

*Total estimated time: **6.25–8.5 hours**.*

---

## Detailed Tasks

### Phase A1 — Capacitor 7, Native Files/Clipboard Plugins & Hardened Manifest

- `A1-T01` Add `@capacitor/core`, `@capacitor/app`, `@capacitor/filesystem`, and (in `devDependencies`) `@capacitor/cli`, `@capacitor/android`. Add `"!node_modules/@capacitor/**/*"` to `package.json` `build.files` so Electron packaging stays completely isolated. Do **not** upgrade existing Windows dependencies (`electron`, `vitest`, `react`, `@noble/*`).
- `A1-T02` Create root `capacitor.config.json` (`appId: "com.pootu.vault"`, `appName: "Pootu"`, `webDir: "dist"`). Run `npx cap add android` (or scaffold `android/` cleanly if cloud lacks Android SDK) with **`minSdkVersion = 24`**, `compileSdkVersion = 35`, `targetSdkVersion = 35`.
- `A1-T03` Harden `android/app/src/main/AndroidManifest.xml` & `res/xml/data_extraction_rules.xml`:
  - `android:allowBackup="false"`, `android:dataExtractionRules="@xml/data_extraction_rules"`, `android:fullBackupContent="false"`
  - `android:windowSoftInputMode="adjustResize"`
  - Remove `android.permission.INTERNET` (document check for Phase A5 on Vivo V40)
  - Verify minimal permissions (no `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`)
- `A1-T04` Enable `FLAG_SECURE` in `MainActivity.java` and register local plugins (`PootuFilesPlugin`, `PootuClipboardPlugin`, placeholder for `PootuBiometricPlugin`). Also clean up `cacheDir/exports/` on startup/lock.
- `A1-T05` Implement `PootuFilesPlugin.java` (`pickOpenFile` via `ACTION_OPEN_DOCUMENT` with streaming size limit, `saveFile` via `ACTION_CREATE_DOCUMENT`, optional `shareFile` via `FileProvider`).
- `A1-T06` Implement `PootuClipboardPlugin.java` (`copyText` with `EXTRA_IS_SENSITIVE` API 33+ / fallback string API 24–32, `clear` via `clearPrimaryClip` API 28+ / empty clip API 24–27).
- `A1-T07` Implement `src/platform/capacitorAdapter.js` (atomic `Directory.Data` writes via `vault.tmp` → read-back verify → `.prev` copy → `rename`, delegating files/clipboard to native plugins) and wire into `src/platform/index.js`.
- **Acceptance criteria:** `npm test` (existing 36 tests) and `npm run build` remain green; Electron files untouched; Android Java syntax & Gradle structure clean; zero hardcoded `D:\` paths in tracked files.

### Phase A2 — BiometricPrompt & Android Keystore Unlock

- `A2-T01` Implement `PootuBiometricPlugin.java` (`getStatus`, `enroll`, `unlock`, `disable`):
  - `BIOMETRIC_STRONG` check via `BiometricManager`.
  - AES-256-GCM key in `AndroidKeyStore` (`pootu_vault_bio_key_v1`), `setUserAuthenticationRequired(true)`, `setInvalidatedByBiometricEnrollment(true)`, `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)` (API 30+).
  - Encrypt/decrypt master password bytes strictly inside `BiometricPrompt.CryptoObject` callback; zero temporary byte arrays (`Arrays.fill`) in `finally`.
  - Handle `KeyPermanentlyInvalidatedException` (wipe alias + prefs + return `INVALIDATED` code).
  - Return clear status codes: `AVAILABLE`, `NONE_ENROLLED`, `NO_HARDWARE`, `HW_UNAVAILABLE`, `LOCKOUT`, `CANCELED`, `INVALIDATED`.
  - `openEnrollmentSettings()` intent helper (`ACTION_BIOMETRIC_ENROLL` API 30+, fallback `ACTION_SECURITY_SETTINGS`).
- `A2-T02` Implement `src/platform/biometricService.js` (pure JS state/orchestration wrapper with clean mockability for Vitest tests — handles enroll, unlock fallback, invalidation cleanup, and non-secret `biometricEnabled` flag).
- `A2-T03` Wire into `SessionContext.jsx`, `UnlockView.jsx` (show "Unlock with fingerprint" button only when enrolled & available; auto-fallback to master password with safe error banner on cancel/lockout/invalidation), and `SettingsView.jsx` (toggle biometric unlock, show enrollment guidance button when `NONE_ENROLLED`, clear enrollment automatically after restoring a different vault!).
- **Acceptance criteria:** Master password remains mandatory on vault creation; plaintext password never written to disk/prefs; disabling or invalidation deletes Keystore key + encrypted blob; biometric unlock always runs inside `withDialogLockSuppression`; full fallback to master password on every error path.

### Phase A3 — Mobile Responsive UI, Safe-Area Insets & Android Lifecycle

- `A3-T01` Add responsive CSS (`@media (max-width: 768px)`) in `src/app/theme.css` keeping desktop (`> 768px`) visually identical:
  - Single-pane navigation (`list` ↔ `detail` / `editor` / `settings`) with Back button (`←`).
  - Collapsible drawer/sheet for Categories & Collections on mobile.
  - >= 44 px touch targets; `env(safe-area-inset-*)` padding for Vivo V40 punch-hole/gesture bar.
  - `viewport-fit=cover` in `index.html`.
- `A3-T02` Wire `@capacitor/app` lifecycle listeners in `SessionContext.jsx` / `VaultWorkspace.jsx`:
  - `appStateChange`: lock immediately when `!isActive && !isAutoLockSuppressed()` (clears Keystore-unlocked session, React state, reveal toggles, and temp export cache!).
  - `backButton`: close modal → cancel dirty editor (with confirm) → return to list → exit Settings → `App.minimizeApp()`.
- `A3-T03` Wire optional **Share** action on Android for `.pootu` backup export and `.env` export (still behind mandatory plaintext Git warning!).
- **Acceptance criteria:** Desktop `820×560` and `1120×760` layouts unchanged; mobile viewport `360×800` / `412×915` has zero horizontal overflow and comfortable touch targets; `appStateChange` suppresses lock during SAF/share/biometric dialogs and locks reliably on real backgrounding.

### Phase A4 — Automated Tests, Icons & Handback Docs

- `A4-T01` Add Vitest tests (all pure JS/mocked plugins, runnable in Linux cloud):
  - `tests/capacitorAdapter.test.js` (atomic write, verify-failure rollback, `.prev` rotation, base64 fidelity, dialog suppression)
  - `tests/biometricService.test.js` (`AVAILABLE`, `NONE_ENROLLED`, `INVALIDATED` auto-cleanup, `CANCELED` fallback, `LOCKOUT`, disable wipes blob, restore different vault clears enrollment)
  - `tests/androidLifecycle.test.js` (background lock fires when unlocked, suppressed during picker/biometric prompt, ignored while already locked)
- `A4-T02` Generate Android launcher icons (`mipmap-*` + adaptive icon XML) matching `build/icon.png` (teal `#0f766e` padlock).
- `A4-T03` Create `scripts/build-android.ps1` (uses `D:\Java\jdk-21`, `D:\Android\Sdk`, `D:\Caches\gradle`, `D:\Caches\npm`, optional local release keystore properties outside Git — never hardcoded secrets!).
- `A4-T04` Update `PROJECT_PROGRESS.md`, write `docs/reports/ANDROID_REMOTE_REPORT.md` listing exact cloud results and every check pending Phase A5 local execution. Push all commits to `origin/development/android-v2` and **STOP**.

### Phase A5 — Local Android Build, Vivo V40 Validation & Release APK *(Local Windows + Physical Device)*

- `A5-T01` Pull `development/android-v2`, run `npm ci`, `npm test`, `npm run build`.
- `A5-T02` Build debug APK via `scripts/build-android.ps1 -BuildType debug` (first verification) — verify clean Gradle compilation (fix any Java/AGP/Kotlin warnings if needed).
- `A5-T03` Install debug APK on **Vivo V40** via `adb install` and execute the full physical-device matrix from [ANDROID_TEST_PLAN.md](./ANDROID_TEST_PLAN.md).
- `A5-T04` Benchmark **Argon2id** (`m=32768, t=3, p=1` vs `m=16384, t=3, p=1`) inside Vivo V40 WebView Worker; confirm unlock latency is comfortable (<= ~1.5 s) and UI never freezes.
- `A5-T05` Verify **bidirectional Windows v1.0 ↔ Android v2.0 `.pootu` backup/restore** (including CRLF/BOM/Unicode `.env` entry and all 5 entry types).
- `A5-T06` Verify **Windows v1.0 regression**: run `scripts/build-win.ps1` or confirm `electron` launch + `app.asar` still excludes all `@capacitor/*` packages.
- `A5-T07` Generate/use **local release keystore stored strictly outside Git** (e.g., `D:\Keys\pootu-release.jks`), build signed release APK (`scripts/build-android.ps1 -BuildType release`), record SHA-256 hash & size, verify clean install on Vivo V40.
- `A5-T08` Write `docs/reports/ANDROID_RELEASE_REPORT.md`, update `PROJECT_PROGRESS.md` & `README.md`, wait for user review before merging `development/android-v2` → `main` or publishing any release.
