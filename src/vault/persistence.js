/**
 * Reusable serialized write queue and atomic vault replacement algorithm.
 * Works with any minimal filesystem adapter (used directly in Vitest/Node tests).
 *
 * Safe replacement order:
 *   1. Write complete bytes to temp file
 *   2. fsync temp file
 *   3. Read back temp file and verify exact byte equality
 *   4. Copy existing vault file to .prev backup (if it exists)
 *   5. Rename temp file over vault file
 */

import { ERROR_CODES, PootuError } from '../core/errors.js';
import { MAX_VAULT_BYTES } from './format.js';

/**
 * Create a promise-based FIFO mutex to serialize async operations.
 * @returns {<T>(fn: () => Promise<T>) => Promise<T>}
 */
export function createAsyncMutex() {
  let chain = Promise.resolve();
  return function runExclusive(fn) {
    const task = chain.then(fn, fn);
    // Keep queue alive even when an earlier task throws
    chain = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };
}

/**
 * Check exact byte equality between two Uint8Arrays.
 * @param {Uint8Array} a
 * @param {Uint8Array} b
 * @returns {boolean}
 */
export function bytesEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Atomically write and verify vault bytes using an injected fsOps contract.
 * Guarantees previous valid vault is untouched if write/fsync/verify fails.
 *
 * @param {{
 *   mkdir: (dir: string) => void | Promise<void>,
 *   writeSyncFile: (filePath: string, bytes: Uint8Array) => void | Promise<void>,
 *   readFile: (filePath: string) => Uint8Array | Promise<Uint8Array>,
 *   exists: (filePath: string) => boolean | Promise<boolean>,
 *   copyFile: (src: string, dst: string) => void | Promise<void>,
 *   rename: (src: string, dst: string) => void | Promise<void>,
 *   unlink: (filePath: string) => void | Promise<void>,
 * }} fsOps
 * @param {{ dir: string, vault: string, tmp: string, prev: string }} paths
 * @param {Uint8Array} bytes
 * @returns {Promise<{ path: string, bytes: number, hasPrev: boolean }>}
 */
export async function writeAtomicVerified(fsOps, paths, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_VAULT_BYTES) {
    throw new PootuError(ERROR_CODES.INVALID_INPUT, 'Vault bytes are empty or exceed 16 MiB.');
  }

  await fsOps.mkdir(paths.dir);

  try {
    await fsOps.writeSyncFile(paths.tmp, bytes);
  } catch {
    try {
      await fsOps.unlink(paths.tmp);
    } catch {
      // Ignore cleanup errors
    }
    throw new PootuError(ERROR_CODES.STORAGE_WRITE_FAILED);
  }

  let readBack;
  try {
    readBack = await fsOps.readFile(paths.tmp);
  } catch {
    try {
      await fsOps.unlink(paths.tmp);
    } catch {
      // Ignore cleanup errors
    }
    throw new PootuError(ERROR_CODES.ATOMIC_VERIFY_FAILED);
  }

  if (!bytesEqual(readBack, bytes)) {
    try {
      await fsOps.unlink(paths.tmp);
    } catch {
      // Ignore cleanup errors
    }
    throw new PootuError(ERROR_CODES.ATOMIC_VERIFY_FAILED);
  }

  if (await fsOps.exists(paths.vault)) {
    await fsOps.copyFile(paths.vault, paths.prev);
  }

  await fsOps.rename(paths.tmp, paths.vault);

  return {
    path: paths.vault,
    bytes: bytes.length,
    hasPrev: await fsOps.exists(paths.prev),
  };
}

/**
 * Create a lightweight in-memory storage adapter for tests or volatile web fallback.
 * @param {Uint8Array|null} [initialBytes]
 */
export function createMemoryVaultStorage(initialBytes = null) {
  let current = initialBytes ? initialBytes.slice() : null;
  let previous = null;
  return {
    async hasVault() {
      return current !== null;
    },
    async readVault() {
      return current ? current.slice() : null;
    },
    async readPreviousVault() {
      return previous ? previous.slice() : null;
    },
    async writeVault(bytes) {
      if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_VAULT_BYTES) {
        throw new PootuError(ERROR_CODES.INVALID_INPUT);
      }
      if (current) previous = current.slice();
      current = bytes.slice();
      return { path: 'memory://vault.pootu', bytes: current.length, hasPrev: previous !== null };
    },
    async getStorageInfo() {
      return {
        platform: 'memory',
        vaultPath: 'memory://vault.pootu',
        hasVault: current !== null,
        hasPrev: previous !== null,
      };
    },
  };
}
