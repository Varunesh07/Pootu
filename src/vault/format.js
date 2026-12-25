/**
 * Binary .pootu v1 envelope encoder/decoder.
 * Pure JS — zero React or Electron dependencies.
 *
 * Layout:
 *   [0..4]   Magic ASCII "POOTU" (5 bytes)
 *   [5]      Format version 0x01 (1 byte)
 *   [6..9]   Header JSON byte length, uint32 little-endian (4 bytes)
 *   [10..]   UTF-8 Header JSON { kdf, m, t, p, saltB64, cipher, nonceB64 }
 *   [..]     XChaCha20-Poly1305 ciphertext + 16-byte authentication tag
 *
 * AAD = bytes [0 .. 10 + headerLen) so any header/metadata tampering fails auth.
 */

import { ERROR_CODES, PootuError } from '../core/errors.js';

export const MAGIC = new Uint8Array([0x50, 0x4f, 0x4f, 0x54, 0x55]); // "POOTU"
export const FORMAT_VERSION = 1;
export const MAX_VAULT_BYTES = 16 * 1024 * 1024; // 16 MiB
export const MAX_HEADER_BYTES = 4096;
export const AUTH_TAG_BYTES = 16;

export const KDF_BOUNDS = Object.freeze({
  minM: 8192,     // 8 MiB (in KiB)
  maxM: 262144,   // 256 MiB
  minT: 1,
  maxT: 10,
  minP: 1,
  maxP: 4,
  saltLen: 16,
  nonceLen: 24,
});

const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * Encode Uint8Array to standard Base64.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function bytesToBase64(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new PootuError(ERROR_CODES.INVALID_INPUT);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Decode standard Base64 strictly into Uint8Array.
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0 || !BASE64_RE.test(b64)) {
    throw new PootuError(ERROR_CODES.INVALID_BASE64);
  }
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  }
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    throw new PootuError(ERROR_CODES.INVALID_BASE64);
  }
}

/**
 * Validate header KDF and cipher parameters before allocating Argon2id memory.
 * @param {Object} header
 * @returns {{ m: number, t: number, p: number, salt: Uint8Array, nonce: Uint8Array }}
 */
export function validateKdfParams(header) {
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new PootuError(ERROR_CODES.INVALID_HEADER);
  }
  if (header.kdf !== 'argon2id') {
    throw new PootuError(ERROR_CODES.UNSUPPORTED_KDF);
  }
  if (header.cipher !== 'xchacha20-poly1305') {
    throw new PootuError(ERROR_CODES.UNSUPPORTED_CIPHER);
  }

  const { m, t, p } = header;
  if (!Number.isInteger(m) || m < KDF_BOUNDS.minM || m > KDF_BOUNDS.maxM) {
    throw new PootuError(ERROR_CODES.KDF_MEMORY_OUT_OF_BOUNDS);
  }
  if (!Number.isInteger(t) || t < KDF_BOUNDS.minT || t > KDF_BOUNDS.maxT) {
    throw new PootuError(ERROR_CODES.KDF_ITERATIONS_OUT_OF_BOUNDS);
  }
  if (!Number.isInteger(p) || p < KDF_BOUNDS.minP || p > KDF_BOUNDS.maxP) {
    throw new PootuError(ERROR_CODES.KDF_PARALLELISM_OUT_OF_BOUNDS);
  }

  const salt = base64ToBytes(header.saltB64);
  const nonce = base64ToBytes(header.nonceB64);
  if (salt.length !== KDF_BOUNDS.saltLen) {
    throw new PootuError(ERROR_CODES.INVALID_SALT_LENGTH);
  }
  if (nonce.length !== KDF_BOUNDS.nonceLen) {
    throw new PootuError(ERROR_CODES.INVALID_NONCE_LENGTH);
  }

  return { m, t, p, salt, nonce };
}

/**
 * Build the authenticated header prefix bytes [0 .. 10 + headerLen).
 * @param {Object} headerObj
 * @returns {Uint8Array}
 */
export function buildEnvelopeHeader(headerObj) {
  const headerBytes = new TextEncoder().encode(JSON.stringify(headerObj));
  if (headerBytes.length === 0 || headerBytes.length > MAX_HEADER_BYTES) {
    throw new PootuError(ERROR_CODES.HEADER_TOO_LARGE);
  }

  const prefix = new Uint8Array(MAGIC.length + 1 + 4 + headerBytes.length);
  prefix.set(MAGIC, 0);
  prefix[5] = FORMAT_VERSION;
  const view = new DataView(prefix.buffer);
  view.setUint32(6, headerBytes.length, true);
  prefix.set(headerBytes, 10);
  return prefix;
}

/**
 * Concatenate header prefix and ciphertext into a single .pootu envelope.
 * @param {Uint8Array} prefix
 * @param {Uint8Array} ciphertext
 * @returns {Uint8Array}
 */
export function encodeEnvelope(prefix, ciphertext) {
  const total = prefix.length + ciphertext.length;
  if (total > MAX_VAULT_BYTES) {
    throw new PootuError(ERROR_CODES.VAULT_TOO_LARGE);
  }
  const out = new Uint8Array(total);
  out.set(prefix, 0);
  out.set(ciphertext, prefix.length);
  return out;
}

/**
 * Decode and validate a .pootu binary envelope without running Argon2id.
 * Safe to call early on untrusted imported files.
 * @param {Uint8Array} bytes
 * @returns {{ version: number, header: Object, kdf: { m: number, t: number, p: number, salt: Uint8Array, nonce: Uint8Array }, aad: Uint8Array, ciphertext: Uint8Array }}
 */
export function decodeEnvelope(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new PootuError(ERROR_CODES.INVALID_INPUT);
  }
  if (bytes.length > MAX_VAULT_BYTES) {
    throw new PootuError(ERROR_CODES.VAULT_TOO_LARGE);
  }
  if (bytes.length < 10 + AUTH_TAG_BYTES) {
    throw new PootuError(ERROR_CODES.FILE_TRUNCATED);
  }

  for (let i = 0; i < MAGIC.length; i += 1) {
    if (bytes[i] !== MAGIC[i]) {
      throw new PootuError(ERROR_CODES.INVALID_MAGIC);
    }
  }

  const version = bytes[5];
  if (version !== FORMAT_VERSION) {
    throw new PootuError(ERROR_CODES.UNSUPPORTED_VERSION);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(6, true);
  if (headerLen === 0 || headerLen > MAX_HEADER_BYTES) {
    throw new PootuError(ERROR_CODES.INVALID_HEADER_LENGTH);
  }

  const bodyStart = 10 + headerLen;
  if (bytes.length < bodyStart + AUTH_TAG_BYTES) {
    throw new PootuError(ERROR_CODES.FILE_TRUNCATED);
  }

  const headerBytes = bytes.slice(10, bodyStart);
  let header;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(headerBytes));
  } catch {
    throw new PootuError(ERROR_CODES.CORRUPT_HEADER_JSON);
  }

  const kdf = validateKdfParams(header);
  const aad = bytes.slice(0, bodyStart);
  const ciphertext = bytes.slice(bodyStart);

  return { version, header, kdf, aad, ciphertext };
}
