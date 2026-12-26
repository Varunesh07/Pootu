# Pootu (பூட்டு) v2.0 — Android Remote Execution Report (Phases A1–A4)

**Date:** 2026-12-25  
**Repository:** `Varunesh07/Pootu`  
**Branch:** `development/android-v2`  
**Planning Checkpoint:** `78e88b3`  
**Stable Windows Baseline:** `dc117f7` *(preserved untouched — zero changes to `electron/*`, `scripts/build-win.ps1`, or existing Windows dependencies)*  
**Status:** **Phases A1–A4 COMPLETE — Ready for Phase A5 Local Windows + Vivo V40 Validation**

---

## 1. Executive Summary

All four authorized remote phases (**A1, A2, A3, A4**) for **Pootu Android v2.0.0** were implemented, compiled into a real Android debug APK, linted, unit-tested, benchmarked, visually verified across mobile (`360×800`, `412×915`) and desktop (`820×560`, `1120×760`) viewports, documented, and pushed to `origin/development/android-v2`.

Because `/dev/kvm` is absent in this cloud VM, **Android emulator execution and physical Vivo V40 hardware tests** were **not** run and are explicitly queued for **Phase A5**. Every test result below reflects only checks that actually executed.

---

## 2. Cloud Build Environment Inspected

| Component | Detected Value |
|---|---|
| Node.js / npm | `v22.23.5` / `12.2.2` |
| JDK | OpenJDK `21.0.13.0.3` |
| Android SDK | `/opt/android-sdk` (`android-34`, `android-35`, `android-36`, `build-tools 33.0.2/34.0.0/35.0.0`, `platform-tools`) |
| Gradle Wrapper | `8.11.1` (AGP `8.7.2`) |
| Memory / Disk | `15 GiB` RAM / `85 GiB` free disk |
| KVM / Emulator | **Unavailable** (`/dev/kvm` absent) — emulator tests deferred |
| Headless Browser | Google Chrome + Playwright + Pillow `13.0.0` |

*Remote Maven Central note:* `repo.maven.apache.org` returned HTTP 429 on this shared cloud NAT IP. Remote Gradle builds used a temporary scratch `--init-script` (outside Git) redirecting Maven Central to Google's official GCS mirror (`maven-central.storage-download.googleapis.com`). Tracked repository Gradle files use standard `google()` + `mavenCentral()`.

---

## 3. Feature & Security Architecture Summary

### Functional Parity (`F01`–`F11`) & Android Requirements (`A01`–`A10`)
- Reused 100% of `src/core/`, `src/vault/` (`.pootu` v1 Argon2id + XChaCha20-Poly1305 with AAD), and business services (`entryService`, `collectionService`, `search`, `envFileService`, `backupService`).
- **Storage (`capacitorAdapter.js`):** App-private `Directory.Data` (`pootu/vault.pootu`) reusing `writeAtomicVerified()` (`vault.tmp` → read-back byte equality → safe `.prev` rotation → `rename`).
- **Native Files (`PootuFilesPlugin.java`):** Offline SAF `ACTION_OPEN_DOCUMENT` (streaming hard cap up to 16 MiB), `ACTION_CREATE_DOCUMENT`, and scoped `FileProvider` `ACTION_SEND` share sheet (`cacheDir/exports/`, wiped on startup, lock, destroy, and next share). Zero broad storage permissions.
- **Native Clipboard (`PootuClipboardPlugin.java`):** Sets `EXTRA_IS_SENSITIVE` (API 33+) / `"android.content.extra.IS_SENSITIVE"` (API 24–32) and manual `clearPrimaryClip()` (API 28+).
- **Hardened Manifest:** `android:allowBackup="false"`, `android:fullBackupContent="false"`, `data_extraction_rules.xml` excluding all domains, `android:usesCleartextTraffic="false"`, `android:windowSoftInputMode="adjustResize"`, `FLAG_SECURE` in `MainActivity.java`, `INTERNET` stripped via `tools:node="remove"`.
- **Biometric Unlock (`PootuBiometricPlugin.java` + `biometricService.js`):**
  - Class 3 `BIOMETRIC_STRONG` + non-exportable `AndroidKeyStore` AES-256-GCM key (`pootu_vault_bio_key_v1`) with `setUserAuthenticationRequired(true)`, `setInvalidatedByBiometricEnrollment(true)`, and (API 30+) `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)`.
  - Encrypts/decrypts UTF-8 master password bytes strictly inside `BiometricPrompt.CryptoObject`; stores only `{ iv_b64, ct_b64 }` in `MODE_PRIVATE` `SharedPreferences` (`pootu_bio_store`); zeroes temporary byte arrays in `finally`.
  - Mandatory master password on vault creation **and** first-launch backup import (`CreateVaultView`).
  - Offers `BiometricSetupPrompt` immediately after master-password creation or different-vault restore.
  - Handles `NONE_ENROLLED` (enrollment settings intent), `NO_HARDWARE`, `HW_UNAVAILABLE`, `CANCELED`, `LOCKOUT`, `LOCKOUT_PERMANENT`, `INVALIDATED` (auto-wipes key + blob), stale vault mismatch, disable, and automatic clear on different-vault/different-password restore.
- **Mobile UI & Lifecycle (`theme.css`, `VaultWorkspace.jsx`, `androidLifecycle.js`):**
  - Single-pane navigation (`<= 768px`), slide-over drawer, full-width mobile search, `>= 44 px` touch targets, `16px` input font, `100dvh`, `viewport-fit=cover` + `env(safe-area-inset-*)`.
  - Immediate background auto-lock (`appStateChange` `isActive: false`), suppressed cleanly during SAF/share/biometric dialogs.
  - 6-level hardware back-button priority stack (modal → drawer → dirty editor → Settings → detail-to-list → minimize).

---

## 4. Actual Test, Lint & APK Packaging Results

### Automated Tests
- **Vitest (`npm test`):** **17/17 files, 53/53 tests passed** in `5.78s` (0 failed, 0 stderr).
  - Existing 36 Windows/core tests: **36/36 passed** (zero regression).
  - New Android/compat/perf tests: **17/17 passed** (`capacitorAdapter`, `biometricService`, `androidLifecycle`, `crossPlatformCompat`, `performanceBench`).
- **Gradle JUnit (`testDebugUnitTest`):** **2/2 passed** (`PootuFilesPluginTest.sanitizeFilename_stripsTraversalAndInvalidChars`, `ExampleUnitTest`).
- **Android Lint (`lintDebug`):** **0 errors, 18 minor warnings** (`ApplySharedPref` for intentionally synchronous `clearEnrollment().commit()`, plus upstream Capacitor template/dependency notices).
- **Vite Build (`npm run build`):** **PASS** (`dist/assets/kdf.worker-CoGKvzkd.js` bundled cleanly).
- **Electron Exclusion Guard:** Confirmed `package.json` `build.files` excludes `!node_modules/@capacitor/**/*`, `!android/**/*`, and `!capacitor.config.json`.

### Debug APK Audit (`app-debug.apk` — gitignored)
| Metric | Value |
|---|---|
| Path | `android/app/build/outputs/apk/debug/app-debug.apk` |
| App Name / ID | `Pootu` / `com.pootu.vault` |
| Version | `versionName="2.0.0"`, `versionCode="2"` |
| SDK Levels | `minSdkVersion=24`, `targetSdkVersion=35`, `compileSdkVersion=35` |
| Size | **`7,539,958` bytes (`7.19 MB`)** |
| SHA-256 | `d054009da6332979979e238a4f019a820f684ea3653d2cf29ae2044b0e6a7989` |
| Permissions | `USE_BIOMETRIC`, `USE_FINGERPRINT`, `com.pootu.vault.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` *(zero `INTERNET`, storage, camera, location, contacts)* |
| Sensitive Leaks Check | Zero `.pootu`, `.env`, `.jks`, `.keystore`, `signing.properties`, or `tests/` bundled |
| Web Worker Check | `assets/public/assets/kdf.worker-CoGKvzkd.js` (`18,415 B`) confirmed inside APK |

### Performance Measurements (Synthetic Data — Cloud VM CPU)
| Benchmark | Result |
|---|---|
| Node 22 `DEFAULT_KDF` (`32 MiB, t=3, p=1`) | Encrypt **`790.7 ms`** · Decrypt **`747.4 ms`** (`6,600 B`) |
| Chrome Web Worker `DEFAULT_KDF` (`32 MiB, t=3, p=1`) | Create **`865.3 ms`** · Unlock **`838.6 ms`** |
| 100 synthetic entries (`FAST_KDF`) | `30.3 KiB` · enc `130.0 ms` · dec `103.9 ms` · search `13.16 ms` |
| 500 synthetic entries (`FAST_KDF`) | `150.4 KiB` · enc `94.7 ms` · dec `73.5 ms` · search `0.72 ms` |
| 1,000 synthetic entries (`FAST_KDF`) | `300.6 KiB` · enc `59.6 ms` · dec `63.9 ms` · search `2.27 ms` |
| Large `.env` (`459.0 KiB`, CRLF) | Encrypted `498.7 KiB` · verbatim round-trip **PASS** |

*Physical Vivo V40 Argon2id timing remains **PENDING for Phase A5**.*

### Playwright UI Verification & Screenshots (`docs/reports/screenshots/android/`)
- **0 console errors, 0 page errors, 0 horizontal overflow** at `360×800`, `412×915`, `820×560`, and `1120×760`.
- Captured: `mobile_01_create_light.png`, `mobile_02_list_360_light.png`, `mobile_03_drawer_dark.png`, `mobile_04_env_detail_412_dark.png`, `mobile_05_generator_412_dark.png`, `mobile_06_settings_412_dark.png`, `mobile_07_unlock_412_dark.png`, `desktop_01_workspace_dark.png`, `desktop_02_resize_820x560_dark.png`.

---

## 5. Bugs Discovered & Fixed During Remote Execution

1. **`VaultEngine._clearSessionBuffers()` reset `_sessionEpoch = 0`**, weakening `lock()` monotonic race protection → removed reset.
2. **Duplicate `registerPlugin()` warnings** in Vitest when invoking `createCapacitorAdapter()` with injected mocks → added lazy plugin proxy cache.
3. **Mobile `.drawer-tools` laid out horizontally** (`.mobile-only { display: flex !important }` lacked `flex-direction: column`) → fixed in `src/app/theme.css`.
4. **Transient `"Entry saved."` toast lingered on the Lock screen** after locking → cleared toast timer & state in `SessionContext.lockVault()`.
5. **Active `Settings` button dark-mode text contrast** during theme/view switch → explicit `.app-header-right .btn-primary { color: var(--text-inverse); }`.

---

## 6. Unexecuted Tests & Known Limitations (Deferred to Phase A5)

- **Not executed (no KVM / no physical Vivo V40 in cloud):**
  - Android emulator install/run tests.
  - Real `BiometricPrompt` hardware UI, fingerprint enrollment, lockout, and `KeyPermanentlyInvalidatedException` after adding a new fingerprint.
  - `run-as` inspection of `shared_prefs/pootu_bio_store.xml` confirming zero plaintext password on device.
  - `FLAG_SECURE` screenshot/recent-apps blocking and `EXTRA_IS_SENSITIVE` keyboard preview masking on FuntouchOS.
  - Real SAF open/save/share dialogs and Airplane Mode WebView loading with `INTERNET` removed.
  - On-device Vivo V40 Argon2id benchmark.
  - Release keystore generation & signed release APK (`D:\Keys\pootu-release.jks`).
  - Live Windows `electron-builder` rebuild verifying `app.asar` excludes `@capacitor/*`.
- **Note on `scripts/build-android.ps1`:** Written cleanly for Windows PowerShell (`D:\` paths) — not executed inside Linux cloud.

---

## 7. Next Steps (Phase A5 Local)

Follow [ANDROID_LOCAL_HANDOFF.md](../../ANDROID_LOCAL_HANDOFF.md) and [ANDROID_PHYSICAL_DEVICE_TEST_CHECKLIST.md](../../ANDROID_PHYSICAL_DEVICE_TEST_CHECKLIST.md).  
Estimated remaining Phase A5 effort: **1.5–2.0 hours**.
