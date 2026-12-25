# Pootu v2.0 — Android Project Progress

**Branch:** `development/android-v2`  
**Windows v1.0 Baseline:** `dc117f7` (preserved untouched)  
**Android Planning Checkpoint:** `78e88b3`  
**Target Device:** Vivo V40 (physical Android device, API 34+, FuntouchOS)  
**Status:** **Phases A1–A4 COMPLETE · Phase A5 PENDING (Local Windows + Vivo V40)**

---

## Requirement Coverage (`F01`–`F11`, `A01`–`A10`)

| ID | Requirement | Remote Implementation & Verification | Vivo V40 Runtime |
|---|---|---|---|
| `F01` | Create & unlock vault | Implemented; Vitest + Playwright Web Worker verified | PENDING (A5) |
| `F02` | Website credentials (`login`) | Shared core + mobile UI verified | PENDING (A5) |
| `F03` | API keys (`apiKey`) | Shared core + mobile UI verified | PENDING (A5) |
| `F04` | Environment files (`.env` verbatim I/O) | BOM/CRLF/LF/Unicode + Share warning verified | PENDING (A5) |
| `F05` | Database credentials (`database`) | Shared core + mobile UI verified | PENDING (A5) |
| `F06` | Secure notes (`secureNote`) | Shared core + mobile UI verified | PENDING (A5) |
| `F07` | Project collections | Create/rename/delete (move vs cascade) verified | PENDING (A5) |
| `F08` | In-memory search & filtering | Title/provider/collection only; zero secret hits | PENDING (A5) |
| `F09` | CSPRNG password generator | Rejection sampling + mobile modal verified | PENDING (A5) |
| `F10` | Manual, inactivity & background lock | Controller + lifecycle suppression tests passed | PENDING (A5) |
| `F11` | Encrypted backup & restore (`.pootu`) | Windows↔Android round-trip test passed | PENDING (A5) |
| `A01` | Mandatory master password on setup | Enforced on create & initial backup import | PENDING (A5) |
| `A02` | Native `BiometricPrompt` (`BIOMETRIC_STRONG`) | Implemented in `PootuBiometricPlugin.java`; compiled | PENDING (A5) |
| `A03` | `AndroidKeyStore` AES-256-GCM + `CryptoObject` | Implemented (`setInvalidatedByBiometricEnrollment(true)`) | PENDING (A5) |
| `A04` | Enrollment guidance | Implemented (`NONE_ENROLLED` → Android Settings intent) | PENDING (A5) |
| `A05` | Enable / disable biometric toggle | Implemented in `SettingsView.jsx` + `BiometricSetupPrompt` | PENDING (A5) |
| `A06` | Safe fallback to master password | Verified via mocked state-machine tests (`CANCELED`/`LOCKOUT`/`INVALIDATED`) | PENDING (A5) |
| `A07` | Native SAF open/save & `FileProvider` share | Implemented in `PootuFilesPlugin.java` + JUnit tested | PENDING (A5) |
| `A08` | `FLAG_SECURE` + `EXTRA_IS_SENSITIVE` | Implemented in `MainActivity.java` + `PootuClipboardPlugin.java` | PENDING (A5) |
| `A09` | Lifecycle-aware lock & back button | `androidLifecycle.js` tested + wired in `App`/`VaultWorkspace` | PENDING (A5) |
| `A10` | Mobile UI & light/dark themes | Verified via Playwright at `360×800`, `412×915`, `820×560`, `1120×760` | PENDING (A5) |

## Phase Commits on `development/android-v2`

1. `78e88b3` — `docs(android-v2): add Android requirements, architecture, plan, test plan, and remote handoff`
2. `7b1d467` — `feat(android-a1): scaffold Capacitor 7, native files/clipboard plugins, hardened manifest, and adapter`
3. `1c64faf` — `feat(android-a2): implement BiometricPrompt + AndroidKeyStore unlock and UI flows`
4. `d1019af` — `feat(android-a3): add responsive mobile UI, safe-area insets, drawer nav, and Android lifecycle`
5. *(Phase A4 final commit pushed next)*
