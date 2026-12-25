import { describe, it, expect } from 'vitest';
import {
  MAGIC,
  FORMAT_VERSION,
  MAX_VAULT_BYTES,
  MAX_HEADER_BYTES,
  KDF_BOUNDS,
  bytesToBase64,
  base64ToBytes,
  buildEnvelopeHeader,
  encodeEnvelope,
  decodeEnvelope,
  validateKdfParams,
} from '../src/vault/format.js';
import { ERROR_CODES } from '../src/core/errors.js';

function makeValidHeader(overrides = {}) {
  return {
    kdf: 'argon2id',
    m: 32768,
    t: 3,
    p: 1,
    saltB64: bytesToBase64(new Uint8Array(16).fill(0xab)),
    cipher: 'xchacha20-poly1305',
    nonceB64: bytesToBase64(new Uint8Array(24).fill(0xcd)),
    ...overrides,
  };
}

describe('binary .pootu format', () => {
  it('encodes and decodes a valid envelope preserving AAD and ciphertext', () => {
    const header = makeValidHeader();
    const prefix = buildEnvelopeHeader(header);
    const ciphertext = new Uint8Array(32).fill(0x42);
    const envelope = encodeEnvelope(prefix, ciphertext);

    expect(Array.from(envelope.slice(0, 5))).toEqual(Array.from(MAGIC));
    expect(envelope[5]).toBe(FORMAT_VERSION);

    const decoded = decodeEnvelope(envelope);
    expect(decoded.version).toBe(FORMAT_VERSION);
    expect(decoded.header).toEqual(header);
    expect(decoded.kdf.m).toBe(32768);
    expect(decoded.kdf.t).toBe(3);
    expect(decoded.kdf.p).toBe(1);
    expect(decoded.kdf.salt.length).toBe(16);
    expect(decoded.kdf.nonce.length).toBe(24);
    expect(decoded.aad).toEqual(prefix);
    expect(decoded.ciphertext).toEqual(ciphertext);
  });

  it('round-trips base64 and rejects malformed base64', () => {
    const sample = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
    expect(base64ToBytes(bytesToBase64(sample))).toEqual(sample);
    expect(() => base64ToBytes('')).toThrowError(expect.objectContaining({ code: ERROR_CODES.INVALID_BASE64 }));
    expect(() => base64ToBytes('not!valid!base64')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_BASE64 })
    );
  });

  it('rejects non-Uint8Array, truncated files, oversized files, and bad magic', () => {
    expect(() => decodeEnvelope('not-bytes')).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_INPUT })
    );
    expect(() => decodeEnvelope(new Uint8Array(10))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.FILE_TRUNCATED })
    );

    const huge = new Uint8Array(MAX_VAULT_BYTES + 1);
    expect(() => decodeEnvelope(huge)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_TOO_LARGE })
    );

    const badMagic = encodeEnvelope(buildEnvelopeHeader(makeValidHeader()), new Uint8Array(24));
    badMagic[0] = 0x58; // 'X'
    expect(() => decodeEnvelope(badMagic)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_MAGIC })
    );
  });

  it('rejects unsupported version, corrupt JSON header, and invalid header length', () => {
    const valid = encodeEnvelope(buildEnvelopeHeader(makeValidHeader()), new Uint8Array(24));

    const badVer = valid.slice();
    badVer[5] = 0x02;
    expect(() => decodeEnvelope(badVer)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.UNSUPPORTED_VERSION })
    );

    const badLen = valid.slice();
    new DataView(badLen.buffer).setUint32(6, MAX_HEADER_BYTES + 10, true);
    expect(() => decodeEnvelope(badLen)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.INVALID_HEADER_LENGTH })
    );

    const corruptJson = new Uint8Array(10 + 16 + 16);
    corruptJson.set(MAGIC, 0);
    corruptJson[5] = FORMAT_VERSION;
    new DataView(corruptJson.buffer).setUint32(6, 16, true);
    corruptJson.set(new TextEncoder().encode('{broken-json-123'), 10);
    expect(() => decodeEnvelope(corruptJson)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.CORRUPT_HEADER_JSON })
    );
  });

  it('enforces strict KDF and cipher bounds before running Argon2id', () => {
    expect(() => validateKdfParams(makeValidHeader({ kdf: 'pbkdf2' }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.UNSUPPORTED_KDF })
    );
    expect(() => validateKdfParams(makeValidHeader({ cipher: 'aes-gcm' }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.UNSUPPORTED_CIPHER })
    );
    expect(() => validateKdfParams(makeValidHeader({ m: 4 * 1024 * 1024 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_MEMORY_OUT_OF_BOUNDS })
    );
    expect(() => validateKdfParams(makeValidHeader({ m: KDF_BOUNDS.minM - 1 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_MEMORY_OUT_OF_BOUNDS })
    );
    expect(() => validateKdfParams(makeValidHeader({ t: 0 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_ITERATIONS_OUT_OF_BOUNDS })
    );
    expect(() => validateKdfParams(makeValidHeader({ t: 11 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_ITERATIONS_OUT_OF_BOUNDS })
    );
    expect(() => validateKdfParams(makeValidHeader({ p: 0 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_PARALLELISM_OUT_OF_BOUNDS })
    );
    expect(() => validateKdfParams(makeValidHeader({ p: 5 }))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_PARALLELISM_OUT_OF_BOUNDS })
    );
    expect(() =>
      validateKdfParams(makeValidHeader({ saltB64: bytesToBase64(new Uint8Array(15)) }))
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.INVALID_SALT_LENGTH }));
    expect(() =>
      validateKdfParams(makeValidHeader({ nonceB64: bytesToBase64(new Uint8Array(12)) }))
    ).toThrowError(expect.objectContaining({ code: ERROR_CODES.INVALID_NONCE_LENGTH }));
  });
});
