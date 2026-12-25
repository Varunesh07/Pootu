# Pootu v2.0 — Android Requirements

**Target Device:** Vivo V40 (physical Android device, API 34+ / Android 14–15+, FuntouchOS)  
**Minimum / Target SDK:** `minSdkVersion = 24` (Android 7.0 — enables `setInvalidatedByBiometricEnrollment(true)`), `compileSdkVersion = 35`, `targetSdkVersion = 35`  
**Baseline:** Coexists with completed Windows v1.0 (`dc117f7`) in the same repository without duplicating core logic or modifying the `.pootu` format.

---

## 1. Functional Parity with Windows v1.0 (`F01`–`F11`)

All existing Windows MVP capabilities must work identically on Android:

| ID | Feature | Android Acceptance Requirement |
|---|---|---|
| `F01` | Create & unlock vault | Mandatory master password setup with confirmation, strength indicator, and irreversible-loss warning. Unlock with master password or (if enabled) fingerprint. Always starts locked after cold launch. |
| `F02` | Website credentials (`login`) | Create, view, edit, delete, masked reveal, and copy URL, username, password, notes. |
| `F03` | API keys (`apiKey`) | Create, view, edit, delete, masked reveal, and copy provider, key, notes. |
| `F04` | Environment files (`environment`) | Grouped by project collection + `environmentName`. Monospace editor preserving comments, ordering, quotes, CRLF/LF, UTF-8 BOM, multiline values, Unicode, `$`, `=`. Native `.env` import and export/share with mandatory **plaintext Git-commit risk warning** before export. |
| `F05` | Database credentials (`database`) | Engine, host, port, database, username, password, connection URI — all optional except title. |
| `F06` | Secure notes (`secureNote`) | Arbitrary text (recovery codes, SSH key text). No SSH integration. |
| `F07` | Project collections | Create, rename, delete with explicit confirmation defaulting to **Move entries to Uncategorized** vs cascade delete. |
| `F08` | Search & filtering | Unlocked-only in-memory search matching titles, API key providers, and collection names (never secret values). Category and collection filters. |
| `F09` | Password generator | CSPRNG (`crypto.getRandomValues` + rejection sampling), length 8–128, toggleable character groups, >= 1 char per enabled group. |
| `F10` | Locking & auto-lock | Manual lock button, configurable inactivity timeout (default 5 min), lock on restart, **plus Android background/screen-off auto-lock** (suppressed safely while native file picker/share/biometric prompt is active). |
| `F11` | Encrypted backup & restore | Export/share portable `.pootu` backups and restore via Android SAF picker. Reject wrong passwords, invalid/tampered/oversized files, and out-of-bounds KDF params. Show `vaultId`, `revision`, and `updatedAt` comparison; warn on different vault or older revision; offer pre-replacement backup; cancel leaves active vault untouched. **Full bidirectional compatibility with Windows v1.0 `.pootu` backups.** |

---

## 2. New Android-Specific Requirements (`A01`–`A10`)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| `A01` | **Mandatory master password on setup** | Initial vault creation and restoring a different vault always require a master password (never biometric-only setup). |
| `A02` | **Native fingerprint authentication** | Uses **AndroidX `BiometricPrompt`** with `BIOMETRIC_STRONG` (Class 3 fingerprint). Never falls back silently to weak/face-only biometrics unless explicitly changed later. |
| `A03` | **Android Keystore-backed biometric unlock** | Master password bytes (or derived vault secret) are encrypted with a hardware-backed (where available) non-exportable `AES/GCM/NoPadding` key in `AndroidKeyStore`, bound via `BiometricPrompt.CryptoObject` and `setUserAuthenticationRequired(true)` + `setInvalidatedByBiometricEnrollment(true)`. Plaintext master password is **never** stored on disk or in `SharedPreferences`. |
| `A04` | **Enrollment guidance** | If the device supports biometrics but has **no enrolled fingerprint** (`BIOMETRIC_ERROR_NONE_ENROLLED`), show clear guidance and an optional shortcut to Android Security/Fingerprint settings (`Settings.ACTION_BIOMETRIC_ENROLL` or `ACTION_SECURITY_SETTINGS`). |
| `A05` | **Enable / disable biometric unlock** | User can toggle biometric unlock in Settings **only while unlocked** (requires verifying master password or current session + successful biometric prompt to enroll). Disabling immediately deletes the Keystore alias and encrypted blob. |
| `A06` | **Safe fallback to master password** | If biometrics fail, are canceled, locked out, hardware unavailable, or key is invalidated (e.g., new fingerprint enrolled), clear the broken Keystore enrollment cleanly (on permanent invalidation), notify the user without exposing secrets, and allow immediate master-password unlock. |
| `A07` | **Android-native file selection, saving & sharing** | Uses **Storage Access Framework (SAF)** (`ACTION_OPEN_DOCUMENT`, `ACTION_CREATE_DOCUMENT`) and Android Share Sheet (`FileProvider` from cache dir, deleted promptly after share/on lock) for `.pootu` and `.env` files. **No** `MANAGE_EXTERNAL_STORAGE` or broad storage permissions. |
| `A08` | **Screenshot & recent-apps protection** | `WindowManager.LayoutParams.FLAG_SECURE` enabled on `MainActivity` to block screenshots, screen recording, and recent-apps thumbnail previews. Copied secrets set `ClipDescription.EXTRA_IS_SENSITIVE` (API 33+, string fallback `"android.content.extra.IS_SENSITIVE"` on API 24–32). Manual **Clear clipboard** button retained. |
| `A09` | **Android lifecycle-aware locking** | Lock immediately when app moves to background (`appStateChange` `isActive: false`) — **suppressed cleanly** during active SAF pickers, share sheets, and `BiometricPrompt` UI so users are never locked out mid-operation. Handle hardware/gesture back button cleanly (close modal → cancel dirty editor → return to list → exit/minimize). |
| `A10` | **Mobile-friendly UI & themes** | Responsive single-column mobile navigation (list ↔ detail ↔ editor ↔ settings), >= 44 px touch targets, safe-area insets (`env(safe-area-inset-*)` for Vivo V40 punch-hole & gesture bar), `adjustResize` keyboard handling, light & dark themes. |

---

## 3. Non-Functional & Privacy Constraints

- **Offline-first:** No backend, cloud sync, database server, analytics, telemetry, ads, or AI.
- **No cloud auto-backup:** Set `android:allowBackup="false"` and disable Android Auto Backup / device-to-device transfer in `AndroidManifest.xml` / `data_extraction_rules.xml`.
- **Minimal permissions:** Remove `android.permission.INTERNET` if WebView asset serving works cleanly without it; zero camera, location, contacts, or broad storage permissions.
- **No Windows regressions:** Existing Windows v1.0 functionality, `electron/*`, and `Pootu-1.0.0-Portable.exe` build remain unchanged and decoupled.
- **No `.pootu` format changes:** Must read and write the exact existing `.pootu` v1 binary envelope (`POOTU` + `0x01` + uint32 headerLen + JSON KDF header + XChaCha20-Poly1305 ciphertext/tag with AAD).
- **Deferred (unchanged from v1.0):** Master-password change UI, automatic background clipboard clearing on Android (OS privacy toast/restriction), cloud/LAN sync, browser autofill, SSH agent integration.
