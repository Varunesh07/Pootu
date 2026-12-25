# Pootu v2.0 — Vivo V40 Physical-Device Validation Checklist (Phase A5)

Use **synthetic/dummy credentials only** during testing. Mark each box `[x]` with PASS/FAIL notes during Phase A5.

---

## A. Install, Permissions & Offline Posture

- [ ] `adb install -r app-debug.apk` succeeds on Vivo V40 (Android 14/15 FuntouchOS).
- [ ] App name displays **Pootu** with teal padlock adaptive launcher icon.
- [ ] `adb shell dumpsys package com.pootu.vault` shows ONLY `USE_BIOMETRIC`, `USE_FINGERPRINT`, and `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` — **zero** `INTERNET`, storage, camera, location, or contacts permissions.
- [ ] **Airplane mode ON:** Cold launch loads local WebView assets cleanly (confirms Capacitor local serving works with `INTERNET` removed!).
- [ ] Zero errors in `logcat` during cold launch, create, save, lock, and unlock.

## B. Core Vault & Feature Parity (`F01`–`F11`)

- [ ] First launch shows **Create your vault** with mandatory master password, confirmation, strength meter, irreversible-loss warning, AND **Import existing backup (.pootu)** button.
- [ ] Force-stop / swipe-away / relaunch always starts **locked** with zero secrets visible.
- [ ] Wrong master password rejected cleanly with safe message.
- [ ] Create/view/edit/delete all 5 entry types (`login`, `apiKey`, `environment`, `database`, `secureNote`).
- [ ] Collections: create, rename, delete (default **Move entries to Uncategorized** vs cascade delete).
- [ ] Search matches titles, API key providers, and collection names only — zero secret value matches.
- [ ] CSPRNG password generator works from drawer and inside Login/Database editors.
- [ ] Sensitive values masked by default; reveal resets when switching entries.
- [ ] Record real **Argon2id** (`m=32768, t=3, p=1`) Web Worker timing on Vivo V40:
  - Create vault time: `_______ ms`
  - Unlock vault time: `_______ ms`
  - Confirm UI stays responsive (zero ANR / freeze).

## C. Biometrics & Android Keystore (`A01`–`A06`)

- [ ] **No fingerprint enrolled:** shows guidance + **Open Fingerprint Settings** button launches Android enrollment settings.
- [ ] Enroll a fingerprint in Android Settings, return to Pootu, tap **Recheck status** / **Enable fingerprint unlock**.
- [ ] Confirm `BiometricSetupPrompt` appears right after creating a new vault or importing a different vault.
- [ ] Lock vault → tap **Unlock with fingerprint** → succeeds and decrypts real `.pootu` vault.
- [ ] Cancel `BiometricPrompt` (or tap **Use master password**) → clean fallback to password input; vault untouched.
- [ ] Trigger biometric lockout (5 failed touches) → clear warning shown; master-password unlock still works immediately.
- [ ] Enroll a **new fingerprint** in Android Settings → verify Pootu detects `KeyPermanentlyInvalidatedException`, wipes old Keystore enrollment, notifies user, and unlocks via master password.
- [ ] Disable fingerprint unlock in Settings → fingerprint button disappears from Unlock screen; only master password unlocks.
- [ ] Debuggable build inspection (`adb shell run-as com.pootu.vault cat shared_prefs/pootu_bio_store.xml`): confirm **only** `iv_b64` and `ct_b64` exist — **zero plaintext master password**.

## D. Files, Sharing, Backup & Windows Compatibility (`A07`, `F04`, `F11`)

- [ ] Import `.env` with UTF-8 BOM, CRLF, LF, comments, quotes, multiline values, `$`, `=`, and Unicode `பூட்டு` via SAF picker.
- [ ] **Export .env** and **Share .env** both show mandatory **plaintext Git-commit risk warning**; exported bytes match verbatim.
- [ ] **Windows → Android:** Export `.pootu` from Windows v1.0 → copy to Vivo V40 → import/restore on Android → verify all 5 types, collections, `vaultId`, `revision`, Unicode, CRLF/BOM `.env`.
- [ ] **Android → Windows:** Add/edit entry on Vivo V40 → export or share `.pootu` → restore on Windows v1.0 → verify round-trip fidelity.
- [ ] Restore edge cases: wrong password rejected, tampered file rejected, older revision warning shown, different vault warning shown (**and clears biometric enrollment!**), cancel leaves active vault untouched.
- [ ] Verify `pootu/vault.prev.pootu` retained after saves/restores.

## E. Security, Privacy & FuntouchOS UX (`A08`–`A10`)

- [ ] Screenshot while unlocked is **blocked** (`FLAG_SECURE`).
- [ ] Recent Apps switcher preview is **blank/protected**.
- [ ] Copy password → verify Gboard/Vivo clipboard preview masks plaintext (`EXTRA_IS_SENSITIVE`).
- [ ] Tap **Clear clipboard** → verify clipboard is empty.
- [ ] Press Home / lock screen while unlocked → reopen → **immediately locked** with background-lock notice.
- [ ] Open SAF picker / Share sheet / `BiometricPrompt` → return → app did **NOT** lock mid-operation.
- [ ] Hardware / gesture Back button follows exact order: close modal → close drawer → cancel dirty editor (with confirm) → leave Settings → detail to list → minimize app.
- [ ] Punch-hole cutout, FuntouchOS gesture bar, and soft keyboard (`adjustResize`) do not cover inputs or Save/Unlock buttons.
- [ ] Light and dark theme contrast verified on Vivo V40 OLED display.
- [ ] Signed release APK built with external `D:\Keys\pootu-release.jks`, installed cleanly, SHA-256 & size recorded.
