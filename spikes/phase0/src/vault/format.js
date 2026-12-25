// Shared binary .pootu format encoder/decoder (Phase 0 spike, pure JS)
// Layout:
//   [0..4]   Magic ASCII "POOTU" (5 bytes)
//   [5]      Format version 0x01 (1 byte)
//   [6..9]   Header JSON byte length, uint32 little-endian (4 bytes)
//   [10..]   UTF-8 Header JSON { kdf, m, t, p, saltB64, cipher, nonceB64 }
//   [..]     XChaCha20-Poly1305 ciphertext + 16-byte tag
//
// AAD = bytes [0 .. 10 + headerLen) so any header/metadata tampering fails auth.

export const MAGIC = new Uint8Array([0x50, 0x4f, 0x4f, 0x54, 0x55]); // "POOTU"
export const FORMAT_VERSION = 1;
export const MAX_VAULT_BYTES = 16 * 1024 * 1024; // 16 MiB
export const MAX_HEADER_BYTES = 4096;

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

export function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new Error('INVALID_BASE64');
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function validateKdfParams(header) {
  if (!header || typeof header !== 'object') throw new Error('INVALID_HEADER');
  if (header.kdf !== 'argon2id') throw new Error('UNSUPPORTED_KDF');
  if (header.cipher !== 'xchacha20-poly1305') throw new Error('UNSUPPORTED_CIPHER');

  const { m, t, p } = header;
  if (!Number.isInteger(m) || m < KDF_BOUNDS.minM || m > KDF_BOUNDS.maxM) {
    throw new Error('KDF_MEMORY_OUT_OF_BOUNDS');
  }
  if (!Number.isInteger(t) || t < KDF_BOUNDS.minT || t > KDF_BOUNDS.maxT) {
    throw new Error('KDF_ITERATIONS_OUT_OF_BOUNDS');
  }
  if (!Number.isInteger(p) || p < KDF_BOUNDS.minP || p > KDF_BOUNDS.maxP) {
    throw new Error('KDF_PARALLELISM_OUT_OF_BOUNDS');
  }

  const salt = base64ToBytes(header.saltB64);
  const nonce = base64ToBytes(header.nonceB64);
  if (salt.length !== KDF_BOUNDS.saltLen) throw new Error('INVALID_SALT_LENGTH');
  if (nonce.length !== KDF_BOUNDS.nonceLen) throw new Error('INVALID_NONCE_LENGTH');

  return { m, t, p, salt, nonce };
}

export function buildEnvelopeHeader(headerObj) {
  const enc = new TextEncoder();
  const headerBytes = enc.encode(JSON.stringify(headerObj));
  if (headerBytes.length > MAX_HEADER_BYTES) throw new Error('HEADER_TOO_LARGE');

  const prefix = new Uint8Array(MAGIC.length + 1 + 4 + headerBytes.length);
  prefix.set(MAGIC, 0);
  prefix[5] = FORMAT_VERSION;
  const view = new DataView(prefix.buffer);
  view.setUint32(6, headerBytes.length, true);
  prefix.set(headerBytes, 10);
  return prefix;
}

export function encodeEnvelope(prefix, ciphertext) {
  const out = new Uint8Array(prefix.length + ciphertext.length);
  out.set(prefix, 0);
  out.set(ciphertext, prefix.length);
  return out;
}

export function decodeEnvelope(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error('INVALID_INPUT');
  if (bytes.length > MAX_VAULT_BYTES) throw new Error('VAULT_TOO_LARGE');
  if (bytes.length < 10 + 16) throw new Error('FILE_TRUNCATED');

  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) throw new Error('INVALID_MAGIC');
  }

  const version = bytes[5];
  if (version !== FORMAT_VERSION) throw new Error('UNSUPPORTED_VERSION');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(6, true);
  if (headerLen === 0 || headerLen > MAX_HEADER_BYTES) throw new Error('INVALID_HEADER_LENGTH');

  const bodyStart = 10 + headerLen;
  if (bytes.length < bodyStart + 16) throw new Error('FILE_TRUNCATED');

  const headerBytes = bytes.slice(10, bodyStart);
  let header;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(headerBytes));
  } catch {
    throw new Error('CORRUPT_HEADER_JSON');
  }

  const kdf = validateKdfParams(header);
  const aad = bytes.slice(0, bodyStart);
  const ciphertext = bytes.slice(bodyStart);

  return { version, header, kdf, aad, ciphertext };
}
