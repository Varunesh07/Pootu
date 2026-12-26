# Pootu v2.0 — Android Project Progress

**Branch:** `development/android-v2`  
**Windows v1.0 Baseline:** `dc117f7` (preserved untouched)  
**Target Device:** Vivo V40 (`V2348`, Android `16` / API `36`, FuntouchOS)  
**Status:** **Phases A1–A5 COMPLETE — Signed `Pootu-2.0.0.apk` Verified & Installed (Awaiting User Review Before Merging to `main`)**

---

## Release Artifact

- **APK:** `D:\Pootu\release\Pootu-2.0.0.apk` *(gitignored)*
- **Size:** `3.27 MB` (`3,429,120` bytes)
- **SHA-256:** `CE2337C58575A5DCDECA3FC0EA0BFC7AA50120E98508DC936EB46C6F614C4236`
- **Signature:** RSA 4096-bit APK Signature Scheme v2 verified (`apksigner`)
- **Full Report:** [ANDROID_FINAL_RELEASE_REPORT.md](./ANDROID_FINAL_RELEASE_REPORT.md) · [ANDROID_PHASE_A5_REPORT.md](./docs/reports/ANDROID_PHASE_A5_REPORT.md)

## Phase History on `development/android-v2`

| Phase | Summary | Status |
|---|---|---|
| A1 | Capacitor 7, `PootuFilesPlugin`, `PootuClipboardPlugin`, hardened manifest, `capacitorAdapter.js` | **COMPLETE** (`7b1d467`) |
| A2 | `PootuBiometricPlugin` (`BIOMETRIC_STRONG` + `AndroidKeyStore`), `biometricService.js`, UI | **COMPLETE** (`1c64faf`) |
| A3 | Responsive mobile UI, safe-area insets, drawer nav, `androidLifecycle.js` | **COMPLETE** (`d1019af`) |
| A4 | 53 JS tests, 2 Java tests, adaptive icons, `scripts/build-android.ps1`, remote report | **COMPLETE** (`8f07523`) |
| A5 | Local audit, Vivo V40 real-device & fingerprint tests, Windows↔Android interop, Windows regression, signed `Pootu-2.0.0.apk` | **COMPLETE** |
