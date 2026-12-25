import { argon2id } from '@noble/hashes/argon2.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/ciphers/utils.js';
import {
  buildEnvelopeHeader,
  bytesToBase64,
  decodeEnvelope,
  encodeEnvelope,
  KDF_BOUNDS,
} from './format.js';

export const DEFAULT_KDF = Object.freeze({
  m: 32768, // 32 MiB — tuned further after Vivo V40 benchmark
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
  return (passwordBytes, saltBytes, params) =>
    new Promise((resolve, reject) => {
      try {
        if (!worker) {
          worker = new Worker(new URL('./kdf.worker.js', import.meta.url), { type: 'module' });
        }
        const id = ++seq;
        const onMsg = (ev) => {
          if (ev.data?.id !== id) return;
          worker.removeEventListener('message', onMsg);
          worker.removeEventListener('error', onErr);
          if (ev.data.ok) {
            resolve({ key: new Uint8Array(ev.data.key), elapsedMs: ev.data.elapsedMs });
          } else {
            reject(new Error(ev.data.error || 'KDF_WORKER_ERROR'));
          }
        };
        const onErr = (err) => {
          worker.removeEventListener('message', onMsg);
          worker.removeEventListener('error', onErr);
          reject(new Error(err?.message || 'KDF_WORKER_CRASH'));
        };
        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', onErr);
        const pwCopy = passwordBytes.slice();
        const saltCopy = saltBytes.slice();
        worker.postMessage(
          { id, passwordBytes: pwCopy, saltBytes: saltCopy, m: params.m, t: params.t, p: params.p },
          [pwCopy.buffer, saltCopy.buffer]
        );
      } catch (e) {
        reject(e);
      }
    });
}

const deriveViaWorker = createWorkerDeriver();

export async function deriveKey(password, salt, params = DEFAULT_KDF, useWorker = true) {
  const pwBytes = new TextEncoder().encode(password);
  try {
    if (useWorker && deriveViaWorker) {
      return await deriveViaWorker(pwBytes, salt, params);
    }
    return deriveKeySync(pwBytes, salt, params);
  } finally {
    pwBytes.fill(0);
  }
}

export async function encryptVault(payloadObj, password, params = DEFAULT_KDF, useWorker = true) {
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
  }
}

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
      throw new Error('DECRYPTION_FAILED_WRONG_PASSWORD_OR_TAMPERED');
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
      return { payload: JSON.parse(text), header: parsed.header, kdfMs: elapsedMs };
    } finally {
      plaintext.fill(0);
    }
  } finally {
    key.fill(0);
  }
}
