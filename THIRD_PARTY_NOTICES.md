# Third-Party Notices — Pootu v1.0

Pootu v1.0 (`Pootu-1.0.0-Portable.exe`) bundles or builds with the following open-source packages. All direct runtime and build dependencies are **MIT** licensed (verified locally against `node_modules/*/package.json` during Phase 5 on 2026-12-25).

## Runtime Dependencies (Bundled inside `app.asar`)

| Package | Installed Version | License | Purpose |
|---|---|---|---|
| `react` | `19.3.1` | MIT | User interface library |
| `react-dom` | `19.3.1` | MIT | React DOM renderer |
| `@noble/hashes` | `2.5.1` | MIT | Argon2id key derivation (`@noble/hashes/argon2.js`) |
| `@noble/ciphers` | `2.5.0` | MIT | XChaCha20-Poly1305 AEAD & CSPRNG bytes (`@noble/ciphers/chacha.js`, `utils.js`) |

## Desktop Shell & Build Tooling (`devDependencies`)

| Package | Installed Version | License | Purpose |
|---|---|---|---|
| `electron` | `37.10.3` | MIT | Windows desktop shell (Chromium + Node.js runtime) |
| `electron-builder` | `26.18.0` | MIT | Portable `x64` Windows executable packaging |
| `vite` | `6.4.6` | MIT | Frontend bundler & ES module Web Worker build |
| `@vitejs/plugin-react` | `4.7.0` | MIT | React plugin for Vite |
| `vitest` | `3.2.7` | MIT | Unit & integration test runner |

## MIT License Notice

Copyright belongs to each respective package author or organization. Full license texts for all installed direct and transitive packages reside in `node_modules/<package>/LICENSE`. Note that `electron-builder`, `vite`, `@vitejs/plugin-react`, and `vitest` are **not** bundled inside the packaged `app.asar` (only the Chromium/Node runtime from `electron` and the 4 runtime dependencies above ship inside the executable).
