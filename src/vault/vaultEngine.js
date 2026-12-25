/**
 * Pootu VaultEngine: Argon2id (Web Worker + sync fallback) + XChaCha20-Poly1305
 * with AAD-authenticated headers, strict bounds checking, serialized writes,
 * fresh salt/nonce per save, and best-effort memory zeroing on lock.
 *
 * Pure JS — zero React or Electron dependencies.
 */

import { argon2id } from '@noble/hashes/argon2.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/ciphers/utils.js';
import { ERROR_CODES, PootuError } from '../core/errors.js';
import { createEmptyVault, nowIso } from '../core/models.js';
import { validateMasterPassword, validateVaultPayload } from '../core/validation.js';
import {
  buildEnvelopeHeader,
  bytesToBase64,
  decodeEnvelope,
  encodeEnvelope,
  KDF_BOUNDS,
} from './format.js';
import { createAsyncMutex } from './persistence.js';

export const DEFAULT_KDF = Object.freeze({
  m: 32768, // 32 MiB — benchmarked in Phase 0: 360ms Node / 441-494ms Electron Worker
  t: 3,
  p: 1,
});

function deriveKeySync(passwordBytes, saltBytes, params) {
  const start = performance.now();
  const key = argon2id(passwordBytes, saltBytes, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: 32,
  });
  return { key, elapsedMs: performance.now() - start };
}

function createWorkerDeriver() {
  if (typeof Worker === 'undefined') return null;
  let worker = null;
  let seq = 0;
  const pending = new Map();

  function rejectAllPending(err) {
    for (const entry of pending.values()) {
      entry.reject(err);
    }
    pending.clear();
  }

  function terminate() {
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignore terminate error
      }
      worker = null;
    }
    rejectAllPending(new PootuError(ERROR_CODES.VAULT_LOCKED, 'Operation canceled because vault was locked.'));
  }

  function derive(passwordBytes, saltBytes, params) {
    return new Promise((resolve, reject) => {
      try {
        if (!worker) {
          worker = new Worker(new URL('./kdf.worker.js', import.meta.url), { type: 'module' });
        }
        const id = ++seq;
        pending.set(id, { resolve, reject });
        const onMsg = (ev) => {
          if (ev.data?.id !== id) return;
          worker?.removeEventListener('message', onMsg);
          worker?.removeEventListener('error', onErr);
          const waiter = pending.get(id);
          pending.delete(id);
          if (!waiter) return;
          if (ev.data.ok) {
            waiter.resolve({ key: new Uint8Array(ev.data.key), elapsedMs: ev.data.elapsedMs });
          } else {
            waiter.reject(new PootuError(ERROR_CODES.KDF_FAILED, ev.data.error || 'KDF worker failed.'));
          }
        };
        const onErr = () => {
          worker?.removeEventListener('message', onMsg);
          worker?.removeEventListener('error', onErr);
          pending.delete(id);
          terminate();
          reject(new PootuError(ERROR_CODES.KDF_FAILED, 'KDF worker encountered an error.'));
        };
        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', onErr);
        const pwCopy = passwordBytes.slice();
        const saltCopy = saltBytes.slice();
        worker.postMessage(
          { id, passwordBytes: pwCopy, saltBytes: saltCopy, m: params.m, t: params.t, p: params.p },
          [pwCopy.buffer, saltCopy.buffer]
        );
      } catch {
        terminate();
        reject(new PootuError(ERROR_CODES.KDF_FAILED, 'Unable to run KDF worker.'));
      }
    });
  }

  return { derive, terminate };
}

const workerDeriver = createWorkerDeriver();

/**
 * Derive a 32-byte key from UTF-8 password bytes and salt using Argon2id.
 * Uses ES module Web Worker when available, with sync fallback for Node/Vitest.
 * @param {string|Uint8Array} password
 * @param {Uint8Array} salt
 * @param {{ m: number, t: number, p: number }} [params]
 * @param {boolean} [useWorker]
 * @returns {Promise<{ key: Uint8Array, elapsedMs: number }>}
 */
export async function deriveKey(password, salt, params = DEFAULT_KDF, useWorker = true) {
  const isBytes = password instanceof Uint8Array;
  const pwBytes = isBytes ? password.slice() : new TextEncoder().encode(password);
  try {
    if (useWorker && workerDeriver) {
      return await workerDeriver.derive(pwBytes, salt, params);
    }
    return deriveKeySync(pwBytes, salt, params);
  } finally {
    pwBytes.fill(0);
  }
}

/**
 * Encrypt a vault payload into a complete .pootu v1 binary envelope.
 * Always generates a fresh 16-byte salt and 24-byte nonce.
 * @param {import('../core/models.js').VaultPayload} payloadObj
 * @param {string|Uint8Array} password
 * @param {{ m: number, t: number, p: number }} [params]
 * @param {boolean} [useWorker]
 * @returns {Promise<{ bytes: Uint8Array, kdfMs: number, header: Object }>}
 */
export async function encryptVault(payloadObj, password, params = DEFAULT_KDF, useWorker = true) {
  validateVaultPayload(payloadObj);
  const salt = randomBytes(KDF_BOUNDS.saltLen);
  const nonce = randomBytes(KDF_BOUNDS.nonceLen);
  const { key, elapsedMs } = await deriveKey(password, salt, params, useWorker);

  try {
    const header = {
      kdf: 'argon2id',
      m: params.m,
      t: params.t,
      p: params.p,
      saltB64: bytesToBase64(salt),
      cipher: 'xchacha20-poly1305',
      nonceB64: bytesToBase64(nonce),
    };
    const aad = buildEnvelopeHeader(header);
    const plaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
    try {
      const cipher = xchacha20poly1305(key, nonce, aad);
      const ciphertext = cipher.encrypt(plaintext);
      return { bytes: encodeEnvelope(aad, ciphertext), kdfMs: elapsedMs, header };
    } finally {
      plaintext.fill(0);
    }
  } finally {
    key.fill(0);
    salt.fill(0);
  }
}

/**
 * Decrypt and schema-validate a .pootu v1 binary envelope.
 * Enforces KDF bounds before allocating Argon2id memory.
 * @param {Uint8Array} bytes
 * @param {string|Uint8Array} password
 * @param {boolean} [useWorker]
 * @returns {Promise<{ payload: import('../core/models.js').VaultPayload, header: Object, kdfMs: number }>}
 */
export async function decryptVault(bytes, password, useWorker = true) {
  const parsed = decodeEnvelope(bytes);
  const { key, elapsedMs } = await deriveKey(
    password,
    parsed.kdf.salt,
    { m: parsed.kdf.m, t: parsed.kdf.t, p: parsed.kdf.p },
    useWorker
  );
  try {
    const cipher = xchacha20poly1305(key, parsed.kdf.nonce, parsed.aad);
    let plaintext;
    try {
      plaintext = cipher.decrypt(parsed.ciphertext);
    } catch {
      throw new PootuError(ERROR_CODES.DECRYPTION_FAILED);
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
      let rawPayload;
      try {
        rawPayload = JSON.parse(text);
      } catch {
        throw new PootuError(ERROR_CODES.CORRUPT_PAYLOAD);
      }
      const payload = validateVaultPayload(rawPayload);
      return { payload, header: parsed.header, kdfMs: elapsedMs };
    } finally {
      plaintext.fill(0);
    }
  } finally {
    key.fill(0);
    parsed.kdf.salt.fill(0);
  }
}

/**
 * Inspect an encrypted .pootu buffer's header without decrypting or prompting for password.
 * @param {Uint8Array} bytes
 * @returns {{ valid: true, version: number, header: Object, byteLength: number }}
 */
export function inspectEnvelope(bytes) {
  const parsed = decodeEnvelope(bytes);
  return {
    valid: true,
    version: parsed.version,
    header: parsed.header,
    byteLength: bytes.length,
  };
}

function clonePayload(payload) {
  return structuredClone(payload);
}

/**
 * Stateful VaultEngine managing unlocked session lifecycle, serialized saves,
 * export, and safe explicit-replacement restore.
 */
export class VaultEngine {
  /**
   * @param {{
   *   storage: {
   *     hasVault: () => Promise<boolean>,
   *     readVault: () => Promise<Uint8Array|null>,
   *     writeVault: (bytes: Uint8Array) => Promise<any>,
   *   },
   *   kdfParams?: { m: number, t: number, p: number },
   *   useWorker?: boolean,
   * }} options
   */
  constructor({ storage, kdfParams = DEFAULT_KDF, useWorker = true }) {
    this._storage = storage;
    this._kdfParams = kdfParams;
    this._useWorker = useWorker;
    this._mutex = createAsyncMutex();
    /** @type {import('../core/models.js').VaultPayload|null} */
    this._payload = null;
    /** @type {Uint8Array|null} */
    this._passwordBytes = null;
    /** @type {Uint8Array|null} */
    this._activeBytes = null;
    this._unlocked = false;
    this._sessionEpoch = 0;
  }

  /** @returns {boolean} */
  isUnlocked() {
    return this._unlocked && this._payload !== null && this._passwordBytes !== null;
  }

  /** @returns {Promise<boolean>} */
  async hasVault() {
    return this._storage.hasVault();
  }

  /**
   * Read raw encrypted bytes from storage without decrypting.
   * @returns {Promise<Uint8Array|null>}
   */
  async load() {
    const bytes = await this._storage.readVault();
    if (bytes) {
      this._activeBytes = bytes.slice();
      return bytes.slice();
    }
    return null;
  }

  /**
   * Return safe non-secret metadata about the currently unlocked vault.
   */
  getMetadata() {
    if (!this.isUnlocked()) return null;
    return {
      vaultId: this._payload.vaultId,
      formatVersion: this._payload.formatVersion,
      revision: this._payload.revision,
      createdAt: this._payload.createdAt,
      updatedAt: this._payload.updatedAt,
      collectionCount: this._payload.collections.length,
      entryCount: this._payload.entries.length,
    };
  }

  /**
   * Return a cloned copy of the decrypted vault payload while unlocked.
   * @returns {import('../core/models.js').VaultPayload}
   */
  getPayload() {
    if (!this.isUnlocked()) {
      throw new PootuError(ERROR_CODES.VAULT_LOCKED);
    }
    return clonePayload(this._payload);
  }

  /**
   * Create a brand new encrypted vault and unlock it in memory.
   * @param {string} password
   * @param {string} [confirmation]
   * @returns {Promise<{ payload: import('../core/models.js').VaultPayload, kdfMs: number }>}
   */
  async create(password, confirmation) {
    validateMasterPassword(password, confirmation);
    const startEpoch = this._sessionEpoch;
    return this._mutex(async () => {
      const payload = createEmptyVault();
      const pwBytes = new TextEncoder().encode(password);
      try {
        const { bytes, kdfMs } = await encryptVault(payload, pwBytes, this._kdfParams, this._useWorker);
        if (this._sessionEpoch !== startEpoch) {
          throw new PootuError(ERROR_CODES.VAULT_LOCKED);
        }
        await this._storage.writeVault(bytes);
        if (this._sessionEpoch !== startEpoch) {
          throw new PootuError(ERROR_CODES.VAULT_LOCKED);
        }
        this._clearSessionBuffers();
        this._passwordBytes = pwBytes.slice();
        this._payload = clonePayload(payload);
        this._activeBytes = bytes.slice();
        this._unlocked = true;
        return { payload: clonePayload(payload), kdfMs };
      } finally {
        pwBytes.fill(0);
      }
    });
  }

  /**
   * Unlock an existing vault from storage.
   * @param {string} password
   * @returns {Promise<{ payload: import('../core/models.js').VaultPayload, kdfMs: number }>}
   */
  async unlock(password) {
    if (typeof password !== 'string' || password.length === 0) {
      throw new PootuError(ERROR_CODES.DECRYPTION_FAILED);
    }
    const startEpoch = this._sessionEpoch;
    return this._mutex(async () => {
      const bytes = await this._storage.readVault();
      if (!bytes) {
        throw new PootuError(ERROR_CODES.VAULT_NOT_FOUND);
      }
      const pwBytes = new TextEncoder().encode(password);
      try {
        const { payload, kdfMs } = await decryptVault(bytes, pwBytes, this._useWorker);
        if (this._sessionEpoch !== startEpoch) {
          throw new PootuError(ERROR_CODES.VAULT_LOCKED);
        }
        this._clearSessionBuffers();
        this._passwordBytes = pwBytes.slice();
        this._payload = clonePayload(payload);
        this._activeBytes = bytes.slice();
        this._unlocked = true;
        return { payload: clonePayload(payload), kdfMs };
      } finally {
        pwBytes.fill(0);
      }
    });
  }

  /**
   * Serialize and save an updated vault payload with fresh salt & nonce.
   * Uses a promise mutex so concurrent updates never overwrite each other.
   * @param {import('../core/models.js').VaultPayload | ((current: import('../core/models.js').VaultPayload) => import('../core/models.js').VaultPayload)} nextOrUpdater
   * @returns {Promise<{ payload: import('../core/models.js').VaultPayload, kdfMs: number }>}
   */
  async save(nextOrUpdater) {
    const startEpoch = this._sessionEpoch;
    return this._mutex(async () => {
      if (!this.isUnlocked() || this._sessionEpoch !== startEpoch) {
        throw new PootuError(ERROR_CODES.VAULT_LOCKED);
      }
      const base = clonePayload(this._payload);
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(base) : clonePayload(nextOrUpdater);
      next.vaultId = this._payload.vaultId;
      next.formatVersion = this._payload.formatVersion;
      next.createdAt = this._payload.createdAt;
      next.revision = this._payload.revision + 1;
      next.updatedAt = nowIso();

      validateVaultPayload(next);

      const { bytes, kdfMs } = await encryptVault(
        next,
        this._passwordBytes,
        this._kdfParams,
        this._useWorker
      );
      if (!this.isUnlocked() || this._sessionEpoch !== startEpoch) {
        throw new PootuError(ERROR_CODES.VAULT_LOCKED);
      }
      await this._storage.writeVault(bytes);
      if (!this.isUnlocked() || this._sessionEpoch !== startEpoch) {
        throw new PootuError(ERROR_CODES.VAULT_LOCKED);
      }

      this._payload = clonePayload(next);
      this._activeBytes = bytes.slice();
      return { payload: clonePayload(next), kdfMs };
    });
  }

  /**
   * Export the currently stored encrypted .pootu bytes without decrypting.
   * @returns {Promise<Uint8Array>}
   */
  async exportEncrypted() {
    if (this._activeBytes) {
      return this._activeBytes.slice();
    }
    const bytes = await this._storage.readVault();
    if (!bytes) {
      throw new PootuError(ERROR_CODES.NO_ACTIVE_BYTES);
    }
    return bytes.slice();
  }

  /**
   * Validate and decrypt a candidate backup .pootu file in memory without touching the active vault.
   * Computes identity/revision comparison against the currently unlocked vault (if any).
   * @param {Uint8Array} candidateBytes
   * @param {string} backupPassword
   */
  async validateAndRestore(candidateBytes, backupPassword) {
    inspectEnvelope(candidateBytes);
    const { payload, header, kdfMs } = await decryptVault(
      candidateBytes,
      backupPassword,
      this._useWorker
    );

    const current = this.isUnlocked() ? this.getMetadata() : null;
    const sameVault = current ? current.vaultId === payload.vaultId : null;
    let revisionRelation = 'none';
    if (current) {
      if (payload.revision < current.revision) revisionRelation = 'older';
      else if (payload.revision > current.revision) revisionRelation = 'newer';
      else revisionRelation = 'equal';
    }

    return {
      candidateBytes: candidateBytes.slice(),
      payload,
      header,
      kdfMs,
      comparison: {
        hasCurrentVault: current !== null,
        sameVault,
        revisionRelation,
        current,
        incoming: {
          vaultId: payload.vaultId,
          formatVersion: payload.formatVersion,
          revision: payload.revision,
          createdAt: payload.createdAt,
          updatedAt: payload.updatedAt,
          collectionCount: payload.collections.length,
          entryCount: payload.entries.length,
        },
      },
    };
  }

  /**
   * Explicitly replace the active vault with a previously validated backup file.
   * Writes atomically (rotating active vault to .prev.pootu).
   * @param {Uint8Array} candidateBytes
   * @param {string} backupPassword
   * @returns {Promise<{ payload: import('../core/models.js').VaultPayload }>}
   */
  async commitRestore(candidateBytes, backupPassword) {
    const startEpoch = this._sessionEpoch;
    return this._mutex(async () => {
      // Re-verify bytes & password immediately prior to replacement
      const pwBytes = new TextEncoder().encode(backupPassword);
      try {
        const { payload } = await decryptVault(candidateBytes, pwBytes, this._useWorker);
        if (this._sessionEpoch !== startEpoch) {
          throw new PootuError(ERROR_CODES.VAULT_LOCKED);
        }
        await this._storage.writeVault(candidateBytes);
        if (this._sessionEpoch !== startEpoch) {
          throw new PootuError(ERROR_CODES.VAULT_LOCKED);
        }
        this._clearSessionBuffers();
        this._passwordBytes = pwBytes.slice();
        this._payload = clonePayload(payload);
        this._activeBytes = candidateBytes.slice();
        this._unlocked = true;
        return { payload: clonePayload(payload) };
      } finally {
        pwBytes.fill(0);
      }
    });
  }

  /**
   * Transiently decode the active session password for a sensitive native operation
   * (such as encrypting it into AndroidKeyStore behind BiometricPrompt.CryptoObject).
   * Strictly unavailable while locked; zeroes the decoded byte buffer immediately after.
   * @template T
   * @param {(password: string) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async withSessionPassword(fn) {
    if (!this.isUnlocked() || !this._passwordBytes) {
      throw new PootuError(ERROR_CODES.VAULT_LOCKED);
    }
    const copy = this._passwordBytes.slice();
    try {
      const pw = new TextDecoder('utf-8', { fatal: true }).decode(copy);
      return await fn(pw);
    } finally {
      copy.fill(0);
    }
  }

  /**
   * Check whether the supplied password matches the currently unlocked session password
   * without exposing the password string.
   * @param {string} candidatePassword
   * @returns {boolean}
   */
  matchesSessionPassword(candidatePassword) {
    if (!this.isUnlocked() || !this._passwordBytes || typeof candidatePassword !== 'string') {
      return false;
    }
    const candidate = new TextEncoder().encode(candidatePassword);
    try {
      if (candidate.length !== this._passwordBytes.length) return false;
      let diff = 0;
      for (let i = 0; i < candidate.length; i += 1) {
        diff |= candidate[i] ^ this._passwordBytes[i];
      }
      return diff === 0;
    } finally {
      candidate.fill(0);
    }
  }

  /**
   * Best-effort wipe of secret buffers and decrypted payload state.
   */
  lock() {
    this._sessionEpoch += 1;
    this._clearSessionBuffers();
    if (workerDeriver && this._useWorker) {
      workerDeriver.terminate();
    }
  }

  _clearSessionBuffers() {
    if (this._passwordBytes) {
      this._passwordBytes.fill(0);
      this._passwordBytes = null;
    }
    this._payload = null;
    this._activeBytes = null;
    this._unlocked = false;
  }
}
