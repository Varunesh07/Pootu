# Pootu (பூட்டு) — Phase-Wise Implementation Plan (v1.0 Windows-Only)

**Status:** **v1.0.0 COMPLETE** (Phases 0–5 done; Windows portable EXE built & verified locally — see [FINAL_RELEASE_REPORT.md](./FINAL_RELEASE_REPORT.md))  
**Source Specification:** [POOTU_PROJECT_PLAN.md](file:///d:/Pootu/POOTU_PROJECT_PLAN.md)  
**Approved Stack:** React 19 + **JavaScript (`.js`/`.jsx`)** + Vite 6 · Electron 37 + `electron-builder` 26 (`portable x64 .exe`) · `@noble/hashes` (Argon2id in Web Worker) · `@noble/ciphers` (XChaCha20-Poly1305) · single versioned `.pootu` vault file  
**Deferred (Future Release):** Android (Capacitor 7, Vivo V40 testing, release keystore APK). Existing Phase 0 Android spike is preserved under `spikes/phase0/` and local SDKs remain on `D:`. **Do not add Capacitor to production v1.0.**

---

## 1. Execution Model

| Phase | Scope | Where Executed | Est. Duration |
|---|---|---|---|
| **0** | Toolchain setup, crypto/tamper/atomic-save spike, Windows EXE & Android APK smoke builds | Local (Windows) | **DONE** |
| **1** | Application foundation, vault engine, authentication, encrypted persistence & desktop UI shell | **Remote Agent (Linux cloud)** | 1.0–1.5 h |
| **2** | Credential management (all 5 types), collections, search & password generation | **Remote Agent (Linux cloud)** | 1.25–1.75 h |
| **3** | `.env` management (verbatim import/export), encrypted backup & restore with revision safeguards | **Remote Agent (Linux cloud)** | 1.0–1.25 h |
| **4** | Windows platform integration (Electron IPC/dialogs), auto-lock, clipboard management & UI polish | **Remote Agent (Linux cloud)** | 0.75–1.0 h |
| **5** | Local Windows runtime validation, end-to-end testing, portable `.exe` packaging & final release | **Local (Windows laptop)** | **DONE** |

*Total remaining: ~5.0–7.0 hours across Phases 1–5 (Android deferred).*

---

## 2. Feature Coverage Matrix (F01–F11)

All finalized core features are preserved in v1.0:

| ID | Feature | Primary Phase | Verification |
|---|---|---|---|
| F01 | Create and unlock vault | Phase 1 | Phase 1 (unit), Phase 5 (Windows) |
| F02 | Website credentials (`login`) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F03 | API keys (`apiKey`) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F04 | Environment files (`.env`, verbatim text, import/export) | Phase 2 (editor), Phase 3 (I/O) | Phase 3 (unit), Phase 5 (Windows) |
| F05 | Database credentials (`database`) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F06 | Secure notes (`secureNote`) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F07 | Project collections (create/rename/safe delete) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F08 | Search (titles, providers, project names; unlocked only) | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F09 | CSPRNG password generator | Phase 2 | Phase 2 (unit), Phase 5 (Windows) |
| F10 | Manual lock, inactivity auto-lock, lock on restart | Phase 1 (manual/restart), Phase 4 (timeout) | Phase 4 (unit), Phase 5 (Windows) |
| F11 | Portable encrypted `.pootu` backup & restore | Phase 3 | Phase 3 (unit), Phase 5 (Windows) |

*(Deferred items: Android app & background lock, Capacitor integration, master-password change UI, automatic clipboard clearing.)*

---

## 3. Target Repository Layout (Production v1.0)

```text
Pootu/
  src/
    app/            # App.jsx, SessionContext.jsx, VaultWorkspace.jsx, autoLock.js, theme.css
    core/           # models.js, validation.js, errors.js, passwordGenerator.js
    vault/          # format.js, kdf.worker.js, vaultEngine.js, persistence.js
    platform/       # index.js, electronAdapter.js, webFallbackAdapter.js  (no Capacitor yet!)
    features/       # unlock/, entries/, collections/, environment/, generator/, backup/, settings/
    components/     # MaskedField.jsx, CopyButton.jsx, ConfirmDialog.jsx, EmptyState.jsx
  electron/         # main.cjs, preload.cjs (strict contextIsolation, sandbox, minimal IPC)
  tests/            # Vitest unit & integration tests + synthetic fixtures/
  scripts/          # build-win.ps1 (D:-drive caches for local Windows packaging)
  spikes/phase0/    # Preserved historical Phase 0 spike (do NOT import into production)
  docs/reports/     # PHASE_<NUMBER>_REPORT.md
  AGENTS.md
  REMOTE_HANDOFF.md
  POOTU_PROJECT_PLAN.md
  PHASE_WISE_IMPLEMENTATION_PLAN.md
  PROJECT_PROGRESS.md
```

---

## 4. Detailed Phase Plans

### Phase 0 — Toolchain Setup & Feasibility Gate *(DONE — Local)*

Completed on 2026-12-25. See [PHASE_0_REPORT.md](file:///d:/Pootu/docs/reports/PHASE_0_REPORT.md). Preserved spike under `spikes/phase0/`.

---

### Phase 1 — Application Foundation, Vault Engine, Authentication, Encrypted Persistence & Desktop UI Shell *(Remote Agent)*

- **Objective:** Initialize the clean root Vite + React + JavaScript + Vitest + Electron project (no Capacitor), port the validated `.pootu` vault engine from `spikes/phase0/`, implement schema validation, serialized atomic persistence (`tmp → verify → .prev → rename`), light/dark theme, and complete Create Vault / Unlock / Manual Lock / Lock-on-Restart flows (`F01`, partial `F10`).
- **Dependencies & Prerequisites:** Phase 0 complete. `spikes/phase0/` source available in repo for reference/porting.
- **Implementation Tasks:**
  - `P1-T01` Initialize root `package.json`, `vite.config.js` (`base: './'`, `worker: { format: 'es' }`), `vitest.config.js`, and `index.html` with strict offline CSP (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; img-src 'self' data:; connect-src 'none';`). Do **not** include Capacitor packages. Keep `spikes/phase0/` untouched for reference.
  - `P1-T02` Create `src/core/models.js` (JSDoc typedefs + factories for Vault, Collection, Entry, 5 field shapes, Preferences), `src/core/validation.js` (entry type, required fields, max size limits), and `src/core/errors.js` (secret-free error codes/messages).
  - `P1-T03` Port/refine `src/vault/format.js` (binary `POOTU` v1 header, AAD, KDF bounds checks `m ∈ [8192,262144]`, `t ∈ [1,10]`, `p ∈ [1,4]`, strict salt/nonce lengths).
  - `P1-T04` Port `src/vault/kdf.worker.js` (ES module Web Worker running `@noble/hashes/argon2.js` with default `m=32768, t=3, p=1`) + direct sync fallback when `Worker` is unavailable (Node/Vitest).
  - `P1-T05` Implement `src/vault/vaultEngine.js` (`create`, `unlock`, `lock`, `load`, `save`, `exportEncrypted`, `validateAndRestore`, `isUnlocked`, `getMetadata`), serialized write mutex (prevents lost updates), fresh 16-byte salt & 24-byte nonce per write, best-effort `key.fill(0)` on lock.
  - `P1-T06` Implement `src/platform/` adapter boundary (`index.js`, `electronAdapter.js`, `webFallbackAdapter.js`). Keep interface clean so a future Android adapter drops in seamlessly.
  - `P1-T07` Implement initial `electron/main.cjs` & `electron/preload.cjs` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, navigation/popup blocking, vault stored in `app.getPath('userData')`, atomic save `vault.tmp` → `fsync` → read-back verify → copy `vault.pootu` to `vault.prev.pootu` → `rename`).
  - `P1-T08` Implement `src/app/SessionContext.jsx`, `src/app/theme.css` (clean light/dark CSS variables), `src/features/unlock/CreateVaultView.jsx` (confirm password, irreversible-loss warning, strength meter, min length), `src/features/unlock/UnlockView.jsx` (masked input, loading state, generic error), and minimal unlocked desktop shell with Lock button + theme toggle.
  - `P1-T09` Write unit tests in `tests/format.test.js`, `tests/vaultEngine.test.js`, `tests/validation.test.js`, and `tests/persistence.test.js`.
- **Files to Create/Modify:** Root `package.json`, `package-lock.json`, `vite.config.js`, `vitest.config.js`, `index.html`, `src/main.jsx`, `src/app/*`, `src/core/*`, `src/vault/*`, `src/platform/*`, `src/features/unlock/*`, `electron/*`, `tests/*`, `PROJECT_PROGRESS.md`, `docs/reports/PHASE_1_REPORT.md`.
- **Testing Requirements:** Vitest tests pass for create/unlock/lock, wrong password, ciphertext/header tampering, truncation, invalid magic, KDF bounds, serialized concurrent saves, simulated write-failure preserving previous valid vault, and zero plaintext leaks in saved bytes/prefs. `npm run build` succeeds.
- **Acceptance Criteria:** `F01` implemented; restart always starts locked; zero secret content rendered/stored while locked; light/dark toggle persists only non-secret prefs; Electron IPC isolated with no Node globals in renderer; `npm test` and `npm run build` green.
- **Potential Blockers:** Electron binary download or GUI unavailable in Linux cloud sandbox (expected — defer Electron GUI/EXE verification to Phase 5!). Note: `npm install` can use `ELECTRON_SKIP_BINARY_DOWNLOAD=1` in cloud if desired.
- **Estimated Duration:** **1.0–1.5 hours**.
- **Definition of Done:** All `P1-T01`–`P1-T09` implemented, unit tests & Vite build green, `PROJECT_PROGRESS.md` and `docs/reports/PHASE_1_REPORT.md` updated, committed cleanly.

---

### Phase 2 — Credential Management, Collections, Search & Password Generation *(Remote Agent)*

- **Objective:** Implement full CRUD, masked reveal, and copy for all 5 entry types (`login`, `apiKey`, `environment`, `database`, `secureNote`), project collections with safe deletion, unlocked-only in-memory search, and CSPRNG password generation (`F02`–`F09`).
- **Dependencies & Prerequisites:** Phase 1 complete.
- **Implementation Tasks:**
  - `P2-T01` Implement `src/core/passwordGenerator.js` using `crypto.getRandomValues` with rejection sampling (zero modulo bias), length 8–128, toggleable uppercase/lowercase/digits/symbols, guaranteeing at least one char per enabled group.
  - `P2-T02` Implement `src/features/entries/entryService.js` and `src/features/collections/collectionService.js` (immutable validated updates, incrementing `revision` & `updatedAt`, persisted immediately via `VaultEngine.save`).
  - `P2-T03` Implement `src/features/entries/search.js` (in-memory only while unlocked; matches titles, API key providers, and assigned collection/project names; never indexes secret values).
  - `P2-T04` Build shared components: `MaskedField.jsx` (masked by default, resets when switching entries), `CopyButton.jsx` (delegates to `ClipboardService`), `ConfirmDialog.jsx`, `EmptyState.jsx`.
  - `P2-T05` Build desktop sidebar + detail workspace (`src/app/VaultWorkspace.jsx`): category shortcuts (All, Logins, API Keys, `.env` Files, Databases, Secure Notes), collections sidebar, search bar, Add Entry button.
  - `P2-T06` Build `EntryDetail.jsx` & `EntryEditor.jsx` for all 5 types:
    - `login`: title, url, username, password (+ generate/copy), notes, collection.
    - `apiKey`: title, provider, key (+ copy), notes, collection.
    - `environment`: title, collection (project), `environmentName`, `filename`, monospace multiline `rawText` (verbatim UTF-8, no parsing/re-serializing), notes.
    - `database`: title, engine, host, port, database, username, password (+ generate/copy), connectionUri (+ copy), notes, collection (all optional except title).
    - `secureNote`: title, text (toggleable reveal + copy), notes, collection.
  - `P2-T07` Build `CollectionManager.jsx`: create, rename, delete with explicit confirmation offering **"Move entries to Uncategorized" (default)** vs **"Delete collection and its entries"**.
  - `P2-T08` Build `PasswordGeneratorModal.jsx` (standalone + inline from login/database editors).
  - `P2-T09` Write unit tests in `tests/passwordGenerator.test.js`, `tests/entryService.test.js`, `tests/collectionService.test.js`, and `tests/search.test.js`.
- **Testing Requirements:** CRUD for all 5 types; revision increments; collection move vs delete; search excludes secret values; password generator honors length/groups over 200+ samples; validation rejects bad types/oversized fields; dirty-editor cancel confirmation.
- **Acceptance Criteria:** `F02`, `F03`, `F05`, `F06`, `F07`, `F08`, `F09` fully satisfied; `F04` editor/CRUD working (import/export completed in Phase 3); secrets masked by default; `npm test` and `npm run build` green.
- **Potential Blockers:** Large multiline `.env` or SSH key text responsiveness (set reasonable per-entry limit, e.g. 1 MB).
- **Estimated Duration:** **1.25–1.75 hours**.
- **Definition of Done:** All `P2-T01`–`P2-T09` complete, tests & Vite build green, `PROJECT_PROGRESS.md` and `docs/reports/PHASE_2_REPORT.md` updated, committed cleanly.

---

### Phase 3 — `.env` Management, Encrypted Backup & Restore *(Remote Agent)*

- **Objective:** Implement verbatim `.env` import/export with mandatory plaintext Git-commit warning (`F04`), plus portable encrypted `.pootu` backup export and explicit-replacement restore with password verification, tamper rejection, vault identity/revision warnings, and pre-replacement backup safety (`F11`).
- **Dependencies & Prerequisites:** Phase 2 complete.
- **Implementation Tasks:**
  - `P3-T01` Implement `src/features/environment/envFileService.js` (verbatim UTF-8 read/write preserving CRLF/LF, comments, quotes, blank lines, multiline values, Unicode, `$`/`=`; never executes content).
  - `P3-T02` Wire Import `.env` and Export `.env` actions into `environment` entry editor/detail with mandatory confirmation dialog warning that exported `.env` files are **plaintext** and risk accidental Git commits.
  - `P3-T03` Implement `src/features/backup/backupService.js`: export current encrypted `.pootu` bytes (`pootu-backup-YYYYMMDD-r<rev>.pootu`) via `PlatformFiles.saveOutput` without touching decrypted JSON.
  - `P3-T04` Implement safe restore flow (`RestoreConfirmDialog.jsx`): pick file (reject > 16 MB + invalid header/KDF bounds early) → prompt backup password → decrypt & schema-validate candidate in memory (active vault untouched) → show comparison (**`vaultId` match vs different vault warning**, **revision older/equal/newer warning**, `updatedAt`, entry/collection counts) → default-checked option to export/backup current vault first → atomic replace only on explicit confirm (retaining `vault.prev.pootu`) → cancel at any step leaves active vault unchanged.
  - `P3-T05` Build `src/features/settings/SettingsView.jsx`: theme, auto-lock interval selector, backup & restore panel (showing short `vaultId` fingerprint, `revision`, `updatedAt`), note that master-password change is deferred post-MVP, and vault storage location info.
  - `P3-T06` Write tests in `tests/envPreservation.test.js` and `tests/backupRestore.test.js`.
- **Testing Requirements:** Byte-for-byte `.env` round trip (comments, single/double quotes, multiline, Unicode, CRLF/LF, `$`, `=`); backup format matches primary `.pootu`; restore rejects wrong password, corrupt/tampered header & body, invalid schema, excessive KDF params; flags different vault & older revision; cancel preserves active vault; confirmed restore preserves `.prev`.
- **Acceptance Criteria:** `F04` and `F11` complete; plaintext `.env` warning enforced; restore never mutates active vault before explicit confirmation; `npm test` and `npm run build` green.
- **Potential Blockers:** None expected for logic/unit tests; native Windows Open/Save dialog behavior verified locally in Phase 5.
- **Estimated Duration:** **1.0–1.25 hours**.
- **Definition of Done:** All `P3-T01`–`P3-T06` complete, tests & Vite build green, `PROJECT_PROGRESS.md` and `docs/reports/PHASE_3_REPORT.md` updated, committed cleanly.

---

### Phase 4 — Windows Platform Integration, Auto-Lock, Clipboard Management & UI Polish *(Remote Agent)*

- **Objective:** Complete Electron main/preload integration for native Windows file pickers/save dialogs and manual clipboard clearing, implement inactivity auto-lock (`F10`), tighten Electron security/CSP hardening, add Windows keyboard shortcuts, polish desktop UI/layout, and prepare `scripts/build-win.ps1` + `electron-builder` packaging config (using `signExecutable: false`).
- **Dependencies & Prerequisites:** Phase 3 complete.
- **Implementation Tasks:**
  - `P4-T01` Complete `electron/main.cjs` & `electron/preload.cjs` IPC: native Open/Save dialogs for `.pootu` and `.env`, atomic verified vault writes inside `app.getPath('userData')` (never beside portable `.exe`), strict input type/size validation on every IPC handler, `clipboard:write` and manual `clipboard:clear` (no automatic background clearing), `shell` disabled/blocked, navigation & popup blocking, strict CSP verified.
  - `P4-T02` Implement `src/app/autoLock.js`: configurable inactivity timer (1 / 5 / 15 / 30 min / Never; default **5 min**), resets on throttled `pointerdown`/`keydown` while unlocked, suppresses auto-lock while an OS Open/Save dialog is open (`suppressAutoLock` counter in `try/finally`), clears all decrypted React state/search/reveal toggles/key bytes on lock.
  - `P4-T03` Implement manual **"Clear clipboard"** button in unlocked header/settings & toast indicator (never echoing copied secret text).
  - `P4-T04` Add Windows keyboard shortcuts (`Ctrl+F` focus search, `Ctrl+L` lock vault, `Esc` close modal/cancel editor, `Enter` submit Unlock/Create) and accessibility/focus states.
  - `P4-T05` Polish light/dark desktop layout (sidebar widths, readable monospace editors, clear error/empty states, zero elaborate animations).
  - `P4-T06` Configure `electron-builder` portable `x64` settings in `package.json` (`signExecutable: false`, clean productName/appId/metadata, exclude `spikes/`, `tests/`, `docs/`) and create `scripts/build-win.ps1` encapsulating `D:\Caches\{npm,electron,electron-builder}`.
  - `P4-T07` Write `tests/autoLock.test.js` and `tests/clipboard.test.js`.
  - `P4-T08` Update `THIRD_PARTY_NOTICES.md` draft and `README.md` draft documenting Windows installation, `%APPDATA%\Pootu\` storage, backup/restore, SmartScreen warning, and security disclaimer.
- **Testing Requirements:** Vitest tests for inactivity timer, activity reset, dialog lock suppression, lock state wipe, clipboard service adapter; `npm run build` green; code review of `electron/main.cjs` & `preload.cjs` confirming minimal IPC surface.
- **Acceptance Criteria:** `F10` complete (manual lock, inactivity auto-lock, lock on restart); zero unrestricted Node.js access in renderer; `scripts/build-win.ps1` ready for local Windows execution; `npm test` and `npm run build` green.
- **Potential Blockers:** Linux cloud cannot run Windows portable `.exe` packaging or test real Windows dialogs/SmartScreen — explicitly hand those off to Phase 5 checklist.
- **Estimated Duration:** **0.75–1.0 hour**.
- **Definition of Done:** All `P4-T01`–`P4-T08` complete, tests & Vite build green, `PROJECT_PROGRESS.md`, `docs/reports/PHASE_4_REPORT.md`, and handback notes updated, pushed to `origin/main` for local Phase 5.

---

### Phase 5 — Local Windows Runtime Validation, End-to-End Testing, Portable EXE Packaging & Final Release *(Local — Windows Laptop)*

- **Objective:** Pull remote agent work on the Windows laptop, verify all tests, build the final Windows portable `.exe`, execute the complete Windows end-to-end checklist (Section 10 of `POOTU_PROJECT_PLAN.md`) with dummy secrets, fix any Windows-specific defects, finalize docs & SHA-256 checksums, and prepare the v1.0 release.
- **Dependencies & Prerequisites:** Phases 1–4 completed and pushed to `origin/main`.
- **Implementation Tasks:**
  - `P5-T01` `git pull`, `npm ci` (with `D:\Caches\npm`), run `npm test` and `npm run build`, inspect `npm audit --omit=dev`.
  - `P5-T02` Build portable `.exe` via `scripts/build-win.ps1` (`electron-builder --win portable --x64`). Copy `.exe` to a separate temp folder outside the repo to verify standalone launch.
  - `P5-T03` Execute full Windows end-to-end verification using dummy fixtures only:
    - Create, lock, reopen; wrong password rejected.
    - Create/edit/delete all 5 entry types; collections (rename, move vs cascade delete); search.
    - Restart portable `.exe` and confirm encrypted persistence in `%APPDATA%\Pootu\`.
    - Inspect saved `vault.pootu` & prefs for plaintext dummy secrets (sanity check).
    - Tamper with `vault.pootu` → confirm rejection without overwriting `vault.prev.pootu`.
    - Import/export `.env` with comments, quotes, multiline values, Unicode → verify byte-for-byte match & plaintext warning.
    - Password generator honors length & character groups.
    - Backup export → restore (wrong password, corrupt file, older revision, different vault, cancel) → confirmed replace preserves previous backup.
    - Simulated write failure preserves previous valid vault.
    - Manual lock (`Ctrl+L`), inactivity timeout, restart lock, dialog-open lock suppression, manual clipboard clear.
    - Offline check (disconnect network / verify CSP `connect-src 'none'`).
    - Confirm `window.require` / `window.process` absent in DevTools.
  - `P5-T04` Fix any Windows runtime issues found and rebuild/re-test.
  - `P5-T05` Finalize `README.md`, `THIRD_PARTY_NOTICES.md`, `PROJECT_PROGRESS.md`, `docs/reports/PHASE_5_REPORT.md` (with SHA-256 checksum of portable `.exe`), and verify clean `git status` (no secrets, vaults, or binaries tracked).
- **Estimated Duration:** **1.0–1.5 hours**.
- **Definition of Done:** Portable `.exe` built, checksummed, tested offline from an external folder on Windows, all checklist items recorded as PASS/FAIL, docs finalized, zero critical defects.

---

## 5. Execution Rules

1. Execute only the approved phase; after finishing, update `PROJECT_PROGRESS.md` and write `docs/reports/PHASE_<NUMBER>_REPORT.md`.
2. **Never commit** real credentials, personal `.pootu` vaults, `.env` files, signing keystores, `node_modules/`, `dist/`, or `release/`.
3. **Never add** Capacitor, backend servers, cloud sync, databases, or custom crypto to v1.0.
4. Preserve `spikes/phase0/` untouched as historical Phase 0 evidence.
5. Note clearly any checks that cannot run in a Linux cloud environment so Phase 5 verifies them locally on Windows.
