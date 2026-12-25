# Third-Party Notices — Pootu v1.0 (Draft)

Pootu v1.0 bundles or builds with the following open-source packages. Final exact transitive license verification should be confirmed during Phase 5 local Windows release packaging.

## Runtime Dependencies

| Package | Version Range | License | Purpose |
|---|---|---|---|
| `react` | `^19.1.1` | MIT | User interface library |
| `react-dom` | `^19.1.1` | MIT | React DOM renderer |
| `@noble/hashes` | `^2.0.1` | MIT | Argon2id key derivation (`@noble/hashes/argon2.js`) |
| `@noble/ciphers` | `^2.1.1` | MIT | XChaCha20-Poly1305 AEAD & CSPRNG bytes (`@noble/ciphers/chacha.js`, `utils.js`) |

## Build & Packaging Tooling (devDependencies)

| Package | Version Range | License | Purpose |
|---|---|---|---|
| `electron` | `^37.4.0` | MIT | Windows desktop shell (Chromium + Node.js runtime) |
| `electron-builder` | `^26.0.12` | MIT | Portable `x64` Windows executable packaging |
| `vite` | `^6.3.5` | MIT | Frontend bundler & ES module worker build |
| `@vitejs/plugin-react` | `^4.7.0` | MIT | React plugin for Vite |
| `vitest` | `^3.2.4` | MIT | Unit & integration test runner |

## MIT License Notice

Copyright belongs to each respective package author/organization. Full license texts for all installed direct and transitive dependencies reside in `node_modules/<package>/LICENSE`.
