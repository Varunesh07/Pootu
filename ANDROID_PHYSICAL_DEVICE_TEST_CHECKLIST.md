# Pootu v2.0 — Vivo V40 Physical-Device Validation Checklist (Phase A5)

**Device tested:** Vivo V40 (`V2348`, Android `16` / API `36`, build `PD2363F_EX_A_16.2.17.0.W30`)  
**Date:** 2026-12-26

---

## A. Install, Permissions & Offline Posture

- [x] `adb install` succeeds on Vivo V40 (debug + signed release `Pootu-2.0.0.apk`).
- [x] App name displays **Pootu** with teal padlock adaptive launcher icon.
- [x] `dumpsys package com.pootu.vault` shows ONLY `USE_BIOMETRIC`, `USE_FINGERPRINT`, and `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` — **zero** `INTERNET`, storage, camera, location, or contacts permissions.
- [x] **Airplane mode ON:** Local WebView assets load cleanly (`https://localhost/` with `INTERNET` removed).
- [x] Zero errors in `logcat` during cold launch (`670 ms` release), create, save, lock, and unlock.

## B. Core Vault & Feature Parity (`F01`–`F11`)

- [x] First launch creates vault with mandatory master password, confirmation, strength meter, and irreversible-loss warning.
- [x] Restart / relaunch always starts **locked** with zero secrets visible.
- [x] Wrong master password rejected cleanly.
- [x] CRUD for all 5 entry types verified (`login`, `apiKey`, `environment`, `database`, `secureNote`).
- [x] Collections create/rename/delete verified.
- [x] Search matches titles, API key providers, and collection names only.
- [x] CSPRNG password generator works.
- [x] Sensitive values masked by default; reveal resets when switching entries.
- [x] Real **Argon2id** (`m=32768, t=3, p=1`) Web Worker timing measured on Vivo V40:
  - Create vault time: **`~344 ms`**
  - Unlock vault time: **`~369 ms`**
  - UI stays responsive (zero ANR / freeze).

## C. Biometrics & Android Keystore (`A01`–`A06`)

- [x] Fingerprint enrollment & setup after master-password auth succeeded on real Vivo V40 Class 3 sensor (`strength: 15`).
- [x] Lock vault → **Unlock with fingerprint** succeeded and decrypted real `.pootu` vault.
- [x] Cancel / fallback to master password confirmed working (user-verified).
- [x] `shared_prefs/pootu_bio_store.xml` inspected on debug build via `run-as`: **only** `iv_b64` and `ct_b64` exist — **zero plaintext master password**.
- [x] Different-vault restore rotated `pootu_bio_store.xml` cleanly to a new IV + ciphertext.
- [ ] *Not run on device (optional):* Triggering 5-failed-touch biometric lockout (covered by unit tests).
- [ ] *Not run on device (optional):* Adding a new fingerprint in Android Settings to live-test `KeyPermanentlyInvalidatedException` (skipped to avoid altering enrolled fingerprints; covered by unit tests).
- [ ] *Not run on device (optional):* Fresh `NONE_ENROLLED` state (device already had fingerprint enrolled).

## D. Files, Sharing, Backup & Windows Compatibility (`A07`, `F04`, `F11`)

- [x] **Windows → Android:** Restored synthetic `win-v1-interop.pootu` (`2,337 B`, `r2`, 5 types + `WinInteropProj` + `124 B` BOM/CRLF/LF/Unicode `பூட்டு` `.env`) via SAF picker (`scan_file` indexed on Android 16).
- [x] **Android → Windows:** Added entry `Hell`, exported `android-roundtrip.pootu` (`2,577 B`, `r3`), pulled via ADB, decrypted on Windows: **exact `124 B` `.env` byte match** and zero biometric data inside `.pootu`.
- [x] Pre-replacement backup saved (`Downloads/PootuTest/pootu-backup-20261226-r2.pootu`).
- [x] `files/pootu/vault.prev.pootu` retained after restore/saves (`2,337 B` `r2` beside `2,577 B` `r3`).

## E. Security, Privacy & FuntouchOS UX (`A08`–`A10`)

- [x] `FLAG_SECURE` active on window (`dumpsys window`: `SECURE`); screenshot blocked & Recent Apps preview blank (user-verified).
- [x] `EXTRA_IS_SENSITIVE` clipboard masking & manual **Clear clipboard** confirmed (user-verified).
- [x] Background auto-lock verified in `logcat` (`App paused` → `cleanupExports()`).
- [x] SAF picker lock suppression verified in `logcat` (~84 s picker pause did NOT lock session).
- [x] Edge-to-edge padding, `adjustResize` keyboard, light/dark themes checked on Vivo V40 (user-verified).
- [x] Signed release APK (`Pootu-2.0.0.apk`, `3.27 MB`, RSA 4096-bit v2) built with external `D:\Keys\pootu-release.jks`, `apksigner`-verified, and installed cleanly.
