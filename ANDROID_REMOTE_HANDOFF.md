# ANDROID_REMOTE_HANDOFF.md — Pootu v2.0 Remote Agent Handoff

This document gives an **Antigravity Remote Agent** everything needed to implement **Android v2.0 (Phases A1–A4)** on branch **`development/android-v2`** without access to prior local conversations.

Read together with:
- [AGENTS.md](./AGENTS.md)
- [docs/android/ANDROID_REQUIREMENTS.md](./docs/android/ANDROID_REQUIREMENTS.md)
- [docs/android/ANDROID_ARCHITECTURE.md](./docs/android/ANDROID_ARCHITECTURE.md)
- [docs/android/ANDROID_IMPLEMENTATION_PLAN.md](./docs/android/ANDROID_IMPLEMENTATION_PLAN.md)
- [docs/android/ANDROID_TEST_PLAN.md](./docs/android/ANDROID_TEST_PLAN.md)
- [FINAL_RELEASE_REPORT.md](./FINAL_RELEASE_REPORT.md) (Windows v1.0 baseline)
- [docs/reports/PHASE_0_REPORT.md](./docs/reports/PHASE_0_REPORT.md) (Phase 0 Android spike results)

---

## 1. Repository & Branch Rules

- **Stable Windows v1.0 baseline:** `main` (commit `dc117f7` + Android planning docs commit). **Do NOT push Android work directly to `main`.**
- **Your working branch:** **`development/android-v2`**. Commit and push all Android v2.0 work ONLY to `development/android-v2`.
- **Windows v1.0 must stay untouched:** Do NOT modify `electron/main.cjs`, `electron/preload.cjs`, `scripts/build-win.ps1`, or upgrade existing Windows dependencies (`react`, `vite`, `vitest`, `electron`, `electron-builder`, `@noble/*`).
- **Keep `spikes/phase0/` untouched** as historical Phase 0 reference.

---

## 2. Existing Windows v1.0 Baseline (Verified)

- **Stack:** React `19.3.1` + **JavaScript (`.js`/`.jsx`)** + Vite `6.4.6` + Vitest `3.2.7` + Electron `37.10.3` + `electron-builder` `26.18.0` + `@noble/hashes` `2.5.1` + `@noble/ciphers` `2.5.0`.
- **Vault format:** `.pootu` v1 binary envelope (`POOTU` + `0x01` + uint32 LE header len + UTF-8 JSON header `{ kdf: "argon2id", m: 32768, t: 3, p: 1, saltB64, cipher: "xchacha20-poly1305", nonceB64 }` + XChaCha20-Poly1305 ciphertext/tag using full header prefix as AAD). **Do NOT alter this format.**
- **Existing tests:** 12 Vitest files / **36 tests passing** (`npm test` runs in ~2s).
- **Existing build:** `npm run build` outputs `dist/` including `dist/assets/kdf.worker-*.js` (ES module Web Worker).
- **Existing reusable modules:**
  - `src/core/{models,validation,errors,passwordGenerator}.js`
  - `src/vault/{format,kdf.worker,persistence,vaultEngine}.js`
  - `src/platform/{index,electronAdapter,webFallbackAdapter}.js`
  - `src/features/{unlock,entries,collections,environment,generator,backup,settings}/*`
  - `src/components/{MaskedField,CopyButton,ConfirmDialog,EmptyState,BrandMark}.jsx`
  - `src/app/{App,SessionContext,VaultWorkspace,autoLock,theme}.*`
- **Local packaged EXE:** `D:\Pootu\release\Pootu-1.0.0-Portable.exe` (88.52 MB, SHA-256 `A345BECAEB8A610EE6BA37DFB2F880C97CA1C91FD7B50AF1170E8DEB340FD9D7`, gitignored).

---

## 3. Phase 0 Android Feasibility Findings (Reference)

Verified on 2026-12-25 in `spikes/phase0/` before the v1.0 Windows pivot:

- **Capacitor 7** (`@capacitor/core@7.6.11`, `@capacitor/app@7.1.2`, `@capacitor/filesystem@7.1.9`, `@capacitor/cli`, `@capacitor/android`) compiled a working `app-debug.apk` (**4.1 MB**) cleanly with **JDK 21 + Gradle 8.11.1 + AGP 8.7.2 + Android API 35**.
- **`assets/public/assets/kdf.worker-*.js`** was confirmed bundled inside the APK.
- **Gotcha #1:** Always use **`capacitor.config.json`** (NOT `.js` — root `"type": "module"` breaks Capacitor 7 CLI's loader for `.js`).
- **Gotcha #2:** Put `@capacitor/cli` and `@capacitor/android` in `devDependencies` AND exclude `"!node_modules/@capacitor/**/*"` in `package.json` `build.files` so `electron-builder` never scans/bundles Capacitor tooling into the Windows portable `.exe`.
- **Gotcha #3:** Default Capacitor `AndroidManifest.xml` has `android:allowBackup="true"` and `android.permission.INTERNET` — **disable backup (`allowBackup="false"` + `data_extraction_rules.xml`) and remove `INTERNET` permission** (verify on Vivo V40 in Phase A5).
- **Gotcha #4:** Default `variables.gradle` had `minSdkVersion = 23`; bump to **`minSdkVersion = 24`** so `setInvalidatedByBiometricEnrollment(true)` is guaranteed supported.
- **Gotcha #5:** `@capacitor/filesystem` Kotlin compile emitted 4 harmless upstream deprecation/nullability warnings (non-blocking).

---

## 4. Local Windows Toolchain Paths (NOT Available in Remote Linux Cloud!)

On the user's Windows laptop (for **Phase A5** only):

- `D:\Java\jdk-21` (Eclipse Temurin OpenJDK `21.0.13.1` LTS)
- `D:\Android\Sdk` (`cmdline-tools;latest`, `platform-tools`, `platforms;android-35`, `build-tools;35.0.0`, `build-tools;34.0.0`)
- `D:\Caches\gradle` (Gradle 8.11.1 + Android dependency cache)
- `D:\Caches\npm` (npm cache)

> **CRITICAL:** These `D:\` paths **do NOT exist** in the remote Linux cloud sandbox!
> - **Never hardcode `D:\` paths** inside `android/gradle.properties`, `build.gradle`, or tracked source files.
> - Only reference `D:\` paths inside Windows PowerShell script `scripts/build-android.ps1` (which the user runs locally in Phase A5).
> - In the cloud sandbox, check if Java/Android SDK exist before trying `./gradlew`; if not, write clean, accurate Java/Gradle files, run `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install`, `npm test`, and `npm run build`, and clearly list Gradle/APK compilation as **PENDING for Phase A5 (Local Windows)**.

---

## 5. Exact Remote Agent Scope (Phases A1–A4)

Follow [docs/android/ANDROID_IMPLEMENTATION_PLAN.md](./docs/android/ANDROID_IMPLEMENTATION_PLAN.md):

1. **Phase A1:** Capacitor 7 packages (`capacitor.config.json`, `build.files` exclusion), `android/` scaffold (`minSdkVersion = 24`, `compileSdk`/`targetSdk = 35`), hardened manifest (`allowBackup="false"`, `data_extraction_rules.xml`, `adjustResize`, remove `INTERNET`), `FLAG_SECURE` in `MainActivity.java`, `PootuFilesPlugin.java` (SAF + FileProvider share), `PootuClipboardPlugin.java` (`EXTRA_IS_SENSITIVE` + `clear`), `src/platform/capacitorAdapter.js` (atomic `Directory.Data` writes).
2. **Phase A2:** `PootuBiometricPlugin.java` (`BiometricPrompt` `BIOMETRIC_STRONG` + `AndroidKeyStore` AES-256-GCM key with `CryptoObject` and `setInvalidatedByBiometricEnrollment(true)`), `src/platform/biometricService.js`, UI integration in `UnlockView.jsx` & `SettingsView.jsx` (enrollment guidance, toggle, safe master-password fallback, auto-clear on different-vault restore).
3. **Phase A3:** Responsive mobile CSS (`<= 768px`, single-pane nav, collapsible sidebar drawer, >= 44 px touch targets, safe-area insets, `viewport-fit=cover`) — **zero desktop regression**; `@capacitor/app` `appStateChange` background lock (suppressed during SAF/share/biometric dialogs!) + `backButton` navigation.
4. **Phase A4:** Unit tests (`capacitorAdapter`, `biometricService`, `androidLifecycle`), Android launcher icons matching `build/icon.png`, `scripts/build-android.ps1` (using `D:\` paths + external release keystore properties), updated `PROJECT_PROGRESS.md`, and `docs/reports/ANDROID_REMOTE_REPORT.md`.

**STOP after Phase A4**, push all commits to **`origin/development/android-v2`**, and summarize everything pending local Windows + Vivo V40 testing (Phase A5).

---

## 6. Cloud Sandbox Commands

```bash
# Switch to Android development branch
git checkout development/android-v2

# Install dependencies without downloading Electron desktop binary
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --no-audit --no-fund

# Verify tests & Vite production bundle
npm test
npm run build
```

---

## 7. Security Non-Negotiables

- Never store plaintext master passwords in `localStorage`, `SharedPreferences`, JS files, or logs.
- Always encrypt biometric-cached password bytes using an `AndroidKeyStore` AES-256-GCM key bound to `BiometricPrompt.CryptoObject` (`BIOMETRIC_STRONG`, `setInvalidatedByBiometricEnrollment(true)`).
- Always allow master-password unlock on any biometric error, cancel, lockout, or invalidation.
- Never commit `.apk`, `.aab`, `.jks`, `.keystore`, `signing.properties`, `local.properties`, real `.env`, or personal `.pootu` files.
- Never weaken `.pootu` encryption, KDF bounds, AAD authentication, or atomic write guarantees.
- Clearly mark every Gradle/APK/Vivo V40 runtime test that could not execute in Linux cloud as **PENDING for Phase A5**.
