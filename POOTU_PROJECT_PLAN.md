# Pootu (பூட்டு) — Personal Offline Vault

**Status:** Phase 0 COMPLETE — Pivoted to **Windows-only v1.0**; Phases 1–4 delegated to Remote Agent, Phase 5 local Windows validation & release.  
**Target:** Functional personal-use offline MVP (v1.0 Windows desktop).  
**Platforms:** **v1.0: Windows laptop (portable `.exe`).** *Future release (deferred): Android (Vivo V40).*  
**Purpose:** Store personal passwords and developer secrets locally in one convenient encrypted application.

## 1. Product scope

Pootu is a lightweight developer-oriented password and secrets vault. It is not a hosted password management service. It must work without internet after installation, with no account, backend, subscription or AI integration.

### Required features

| ID | Feature | Acceptance criterion |
|---|---|---|
| F01 | Create and unlock vault | First launch creates a vault with a master password; correct password unlocks it; incorrect password does not. |
| F02 | Website credentials | Create, view, edit, delete and copy website, username, password and optional notes. |
| F03 | API keys | Store provider, label, secret and optional notes; reveal/copy on demand. |
| F04 | Environment files | Import, view, edit and export `.env` text, grouped by project and environment. Preserve comments, ordering, quoting and multiline content by treating the original as text. |
| F05 | Database credentials | Store database type, host, username, password and/or connection URI. |
| F06 | Secure notes | Store arbitrary text including recovery codes and SSH key text. No SSH integration. |
| F07 | Project collections | Create, rename and delete collections; assign entries to collections; confirm deletion and avoid accidental cascading loss. |
| F08 | Search | Search titles, providers and project names only while unlocked. |
| F09 | Password generator | Generate random passwords with configurable length and character groups using a cryptographically secure random source. |
| F10 | Lock and auto-lock | Manual lock, inactivity timeout, and lock on restart (Android background lock deferred with Android release). |
| F11 | Encrypted backup and restore | Export a portable encrypted `.pootu` vault file and restore it using the master password. Reject invalid files and wrong passwords; confirm replacement and retain a recoverable backup. Format remains ready for future Android import/export. |

### Out of scope (v1.0)

Android native integration/packaging/testing (deferred to future release; Phase 0 spike preserved), Capacitor integration in production v1.0, master-password change UI (deferred post-MVP), automatic clipboard clearing (manual clear retained), cloud/LAN synchronization, browser extensions, autofill, automatic repository scanning, Git integration, secret rotation, sharing with other users, accounts, telemetry, AI, custom cryptography, enterprise access controls, SSH agent integration and biometric unlock. No background service required.

## 2. User experience

- First launch: create vault, confirm master password, explain that forgotten passwords cannot be recovered by the app.
- Returning user: unlock screen, no secret content visible while locked.
- Home: search, collections, category shortcuts, add entry, lock button.
- Entry editor: type-specific fields; masked secrets by default; reveal and copy buttons; save/cancel; delete confirmation.
- Environment editor: multiline monospace text editor, project/environment label, import and export. Warn that exported `.env` files are plaintext and may be accidentally committed to Git.
- Settings: theme, auto-lock interval, encrypted backup, restore, master password change only if supported safely by the selected library (otherwise defer).
- Android: touch-friendly navigation and native document picker/share sheet where feasible.
- Windows: sidebar and detail panel, keyboard-friendly controls, native file picker.
- Clean light/dark theme; avoid elaborate animations and dashboards. No secret values in notifications, logs or recent-entry previews.

## 3. Architecture and finalized stack (v1.0 Windows-only)

Production v1.0 uses:

- **Shared frontend & core logic:** React + **JavaScript (`.js`/`.jsx`)** + Vite
- **Desktop shell & packaging:** Electron + `electron-builder` (Windows portable `x64` `.exe`)
- **Vault crypto & format:** Single versioned encrypted **`.pootu`** file using **`@noble/hashes` (Argon2id)** inside an ES module Web Worker + **`@noble/ciphers` (XChaCha20-Poly1305)** with AAD-authenticated header
- **No Capacitor in production v1.0.** Keep clear module boundaries (`src/core`, `src/vault`, `src/platform`, `src/features`) so a future Android Capacitor adapter can plug in without rewriting core logic or UI.
- **No backend, cloud infrastructure, database server, or user accounts.**

*(Historical note: Phase 0 also validated a Capacitor 7 Android debug APK spike, preserved under `spikes/phase0/`. All local SDKs/JDKs remain installed on `D:` for the future Android release.)*

```mermaid
flowchart TD
  W[Windows UI / React] --> C[Shared application logic]
  C --> E[Entry and collection service]
  C --> L[Lock and session service]
  E --> V[Vault engine adapter]
  L --> V
  V --> S[Encrypted local .pootu vault file]
  V --> B[Encrypted backup and restore]
  C --> P[Platform adapters: Electron + Web fallback]
```

*(Future Android release adds a Capacitor adapter behind `src/platform/` with zero changes to `src/core/` or `src/vault/`.)*

### Minimal security baseline

Local-only does not protect against stolen devices, copied files or malware. Keep the baseline small and use tested libraries: password-based key derivation (prefer Argon2id, or an established supported KDBX KDF), authenticated encryption (AES-GCM or XChaCha20-Poly1305 for custom format; standard library-managed KDBX protection otherwise), secure random generation, and no stored plaintext master password. Encrypt entry titles, notes and collection metadata as well as secret values. Use library-generated salts/nonces and appropriate parameters; never reuse nonces under the same key. For custom formats authenticate version/header metadata and validate KDF parameter bounds on import. No plaintext vault files, debug logs, analytics, or persisted decrypted state. Clear UI state on lock and release key references; memory clearing and clipboard clearing are best-effort, not guarantees. Do not claim protection against a compromised unlocked device. Clipboard clearing must not overwrite newer user clipboard contents; defer automatic clearing if platform limitations prevent safe implementation.

## 4. Data model

Logical model independent of storage format:

- Vault: formatVersion, vaultId, revision, createdAt, updatedAt, collections, entries. Encryption metadata managed by selected engine.
- Collection: id, name, createdAt, updatedAt.
- Entry: id, collectionId (optional), type, title, fields, notes, createdAt, updatedAt.
- Types: login, apiKey, environment, database, secureNote.
- Login fields: url, username, password.
- API key fields: provider, key.
- Environment fields: environmentName, filename, rawText.
- Database fields: engine, host, port, database, username, password, connectionUri (all optional except title).
- Secure note fields: text.
- Preferences: theme, lock timeout; no secret content in unencrypted preferences.

Use stable random IDs. Validate entry type, input size and schema before committing. Treat environment content as text, never execute it. Avoid storing external plaintext paths in backups. Search in memory only after unlocking.

## 5. Internal interfaces

Suggested responsibilities, not mandatory method names:

- VaultEngine: create(password), unlock(password), lock(), load(), save(data), exportEncrypted(), validateAndRestore(bytes,password).
- EntryService: list, search, create, update, delete, moveToCollection.
- CollectionService: list, create, rename, delete (explicit confirmation and move/delete choice).
- PlatformFiles: pickInput, saveOutput, readBytes, writeAtomic where supported.
- ClipboardService: copySecret; optional safe timed clearing.
- SessionService: unlock, lock, resetInactivityTimer, handleBackground.

No HTTP API or server. Keep native permissions minimal. Store the primary vault in app-private storage, not a public downloads folder. Save via temporary encrypted file and atomic replacement where supported, retaining the previous valid encrypted revision. Serialize writes to avoid lost updates. On save failure keep the previous vault intact and report the error. Validate restored data before replacing anything.

## 6. Cross-device workflow

Manual encrypted backup transfer only. Export from Windows, transfer using existing phone/laptop file sharing, import on Android. Both platforms must use the same format. Import is an explicit replacement operation, not synchronization or merge. Show vault identity, revision and last modified time after successful authentication; warn before replacing newer local data or a different vault. Offer backup of current vault before replacement. No automatic conflict resolution in MVP. Users should keep one authoritative copy if editing on both devices.

## 7. Suggested repository structure

Adapt to selected stack; do not create redundant abstraction layers.

```text
Pootu/
  src/
    app/             # navigation, theme, session
    features/        # vault, entries, collections, backup, settings
    core/            # models, validation, errors
    vault/           # established library adapter, persistence
    platform/        # file picker, storage, clipboard
    components/      # reusable controls
  android/           # if Capacitor selected
  src-tauri/         # if Tauri selected
  tests/
  docs/reports/
  README.md
  POOTU_PROJECT_PLAN.md
  PHASE_WISE_IMPLEMENTATION_PLAN.md
  PROJECT_PROGRESS.md
```

## 8. Revised execution sequence (v1.0 Windows-only)

| Phase | Scope | Execution |
|---|---|---|
| 0 | Toolchain setup, crypto/vault spike, Windows EXE & Android APK feasibility builds | **DONE (Local)** |
| 1 | Application foundation, vault engine, authentication, encrypted persistence & desktop UI shell | **Remote Agent** |
| 2 | Credential management (all 5 types), collections, search & password generation | **Remote Agent** |
| 3 | `.env` management (verbatim import/export), encrypted backup & restore | **Remote Agent** |
| 4 | Windows platform integration, auto-lock, clipboard management & UI polish | **Remote Agent** |
| 5 | Local Windows runtime validation, end-to-end testing, portable `.exe` packaging & final release | **Local (Windows)** |

## 9. Phase 0 feasibility gate

After explicit approval, create a disposable spike using dummy data only. Verify actual library encryption/decryption, wrong password rejection, tampered file rejection, cross-platform import/export, native builds, file picker access and license. Test KDBX interoperability with a known compatible application if KDBX is selected. Measure unlock time and memory on both platforms; choose reasonable KDF parameters based on library guidance and mobile constraints. If phone unavailable, report device validation as pending. No production implementation until Phase 0 results reviewed and Phase 1 approved.

## 10. Test and release checklist

- Create, lock, reopen vault; wrong password fails.
- Create/edit/delete every entry type; collections and search behave correctly.
- Restart app and confirm encrypted persistence.
- Inspect saved vault with dummy known secrets; no plaintext fields in persisted data/logs (sanity check, not a security audit).
- Modify encrypted file; reject tampering or corruption without overwriting valid data.
- Import/export `.env` with comments, quotes, multiline values and Unicode; preserve content.
- Password generator honors requested length and enabled character groups.
- Export on Windows and restore on Android, and reverse direction.
- Wrong-password, invalid, older and different-vault restore cases; cancel leaves existing vault unchanged.
- Simulated write failure preserves previous valid encrypted revision.
- Lock on restart and inactivity; no secret content displayed while locked.
- Test file selection, copy, save and sharing where supported.
- All core operations work offline on both devices.
- Build installable Android APK and complete Windows portable release bundle; verify clean installation where possible.
- Document signing/update strategy; never commit keystores, credentials or real vaults. Use dummy fixtures only. Include appropriate dependency license notices.

## 11. Agent workflow and deliverables

First review this document and produce PHASE_WISE_IMPLEMENTATION_PLAN.md with task IDs, prerequisites, files, implementation approach, tests, acceptance criteria, time estimates, risks and definition of done for each phase. Inspect existing tooling read-only. Identify choices requiring user approval. Do not initialize a project, install tools or write implementation code before approval of Phase 0.

Execute exactly one explicitly approved phase at a time. After each phase, update PROJECT_PROGRESS.md, write docs/reports/PHASE_<NUMBER>_REPORT.md with actual results, files changed, blockers and acceptance criteria status, then stop. Never auto-advance. Ask before major installations, administrator actions or reboot. Prefer D: for large SDKs if available; do not modify unrelated projects or global environment settings unnecessarily.

Final deliverables: source, APK, Windows portable bundle, README with installation and backup/restore instructions, dependency licenses, test report, known limitations. A prototype is not a security-audited password manager; use dummy secrets until validated and retain independent backups of important credentials.
