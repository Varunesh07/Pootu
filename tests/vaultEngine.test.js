import { describe, it, expect } from 'vitest';
import {
  VaultEngine,
  DEFAULT_KDF,
  encryptVault,
  decryptVault,
} from '../src/vault/vaultEngine.js';
import { createMemoryVaultStorage } from '../src/vault/persistence.js';
import { createEmptyVault, createCollection, createEntry } from '../src/core/models.js';
import { decodeEnvelope, bytesToBase64 } from '../src/vault/format.js';
import { ERROR_CODES } from '../src/core/errors.js';

const FAST_KDF = { m: 8192, t: 1, p: 1 };
const DUMMY_PASSWORD = 'Synthetic-Master-Pass-01!';

describe('vaultEngine encryption, tamper resistance & lifecycle', () => {
  it('round-trips with DEFAULT_KDF (32 MiB, t=3, p=1) and leaks zero plaintext secrets', async () => {
    const vault = createEmptyVault();
    const col = createCollection('பூட்டு Demo Project');
    const entry = createEntry({
      type: 'apiKey',
      title: 'Dummy Provider Token',
      collectionId: col.id,
      fields: { provider: 'SyntheticCloud', key: 'sk_dummy_TESTONLY_987654' },
      notes: 'Synthetic note containing பூட்டு Unicode',
    });
    vault.collections.push(col);
    vault.entries.push(entry);

    const { bytes } = await encryptVault(vault, DUMMY_PASSWORD, DEFAULT_KDF, false);
    const asText = new TextDecoder('latin1').decode(bytes);
    expect(asText.includes('sk_dummy_TESTONLY_987654')).toBe(false);
    expect(asText.includes('Dummy Provider Token')).toBe(false);
    expect(asText.includes('SyntheticCloud')).toBe(false);
    expect(asText.includes('பூட்டு')).toBe(false);

    const decrypted = await decryptVault(bytes, DUMMY_PASSWORD, false);
    expect(decrypted.payload).toEqual(vault);
    expect(decrypted.header.m).toBe(32768);
    expect(decrypted.header.t).toBe(3);
    expect(decrypted.header.p).toBe(1);
  });

  it('rejects wrong password, ciphertext bit-flip, header/AAD edit, and excessive KDF memory', async () => {
    const vault = createEmptyVault();
    const { bytes } = await encryptVault(vault, DUMMY_PASSWORD, FAST_KDF, false);

    // Wrong password
    await expect(decryptVault(bytes, 'Wrong-Password-999!', false)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );

    // Single-bit ciphertext tamper
    const flipped = bytes.slice();
    flipped[flipped.length - 5] ^= 0x01;
    await expect(decryptVault(flipped, DUMMY_PASSWORD, false)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );

    // Header/AAD tamper (change t: 1 -> 2 with same length byte)
    const headerTampered = bytes.slice();
    const view = new DataView(headerTampered.buffer);
    const headerLen = view.getUint32(6, true);
    const headerStr = new TextDecoder().decode(headerTampered.slice(10, 10 + headerLen));
    const idx = headerStr.indexOf('"t":1');
    expect(idx).toBeGreaterThan(-1);
    headerTampered[10 + idx + 4] = '2'.charCodeAt(0);
    await expect(decryptVault(headerTampered, DUMMY_PASSWORD, false)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.DECRYPTION_FAILED })
    );

    // Excessive KDF memory rejected before running Argon2id
    const prefixObj = {
      kdf: 'argon2id',
      m: 4 * 1024 * 1024, // 4 GiB
      t: 1,
      p: 1,
      saltB64: bytesToBase64(new Uint8Array(16).fill(1)),
      cipher: 'xchacha20-poly1305',
      nonceB64: bytesToBase64(new Uint8Array(24).fill(2)),
    };
    const headerBytes = new TextEncoder().encode(JSON.stringify(prefixObj));
    const evil = new Uint8Array(10 + headerBytes.length + 32);
    evil.set([0x50, 0x4f, 0x4f, 0x54, 0x55, 0x01], 0);
    new DataView(evil.buffer).setUint32(6, headerBytes.length, true);
    evil.set(headerBytes, 10);

    await expect(decryptVault(evil, DUMMY_PASSWORD, false)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.KDF_MEMORY_OUT_OF_BOUNDS })
    );
  });

  it('uses fresh random salt and nonce on every save and serializes concurrent saves without lost updates', async () => {
    const storage = createMemoryVaultStorage();
    const engine = new VaultEngine({ storage, kdfParams: FAST_KDF, useWorker: false });

    await engine.create(DUMMY_PASSWORD, DUMMY_PASSWORD);
    const bytes1 = await engine.exportEncrypted();
    const env1 = decodeEnvelope(bytes1);

    // Fire 3 concurrent saves using updater callbacks
    await Promise.all([
      engine.save((v) => ({
        ...v,
        entries: [...v.entries, createEntry({ type: 'login', title: 'Entry 1', fields: { username: 'u1', password: 'p1', url: '' } })],
      })),
      engine.save((v) => ({
        ...v,
        entries: [...v.entries, createEntry({ type: 'login', title: 'Entry 2', fields: { username: 'u2', password: 'p2', url: '' } })],
      })),
      engine.save((v) => ({
        ...v,
        entries: [...v.entries, createEntry({ type: 'login', title: 'Entry 3', fields: { username: 'u3', password: 'p3', url: '' } })],
      })),
    ]);

    const payload = engine.getPayload();
    expect(payload.revision).toBe(4);
    expect(payload.entries.map((e) => e.title)).toEqual(['Entry 1', 'Entry 2', 'Entry 3']);

    const bytes2 = await engine.exportEncrypted();
    const env2 = decodeEnvelope(bytes2);
    expect(env2.header.saltB64).not.toBe(env1.header.saltB64);
    expect(env2.header.nonceB64).not.toBe(env1.header.nonceB64);

    // Lock clears unlocked state and blocks reads/saves
    engine.lock();
    expect(engine.isUnlocked()).toBe(false);
    expect(() => engine.getPayload()).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );
    await expect(engine.save((v) => v)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );

    // Reopen from encrypted storage confirms persisted entries
    const reopened = await engine.unlock(DUMMY_PASSWORD);
    expect(reopened.payload.revision).toBe(4);
    expect(reopened.payload.entries.length).toBe(3);
  });

  it('does not re-populate state if lock() is called during an in-flight save()', async () => {
    let releaseWrite;
    const gate = new Promise((resolve) => {
      releaseWrite = resolve;
    });
    const baseStorage = createMemoryVaultStorage();
    const slowStorage = {
      ...baseStorage,
      async writeVault(bytes) {
        if (await baseStorage.hasVault()) {
          await gate;
        }
        return baseStorage.writeVault(bytes);
      },
    };
    const engine = new VaultEngine({ storage: slowStorage, kdfParams: FAST_KDF, useWorker: false });
    await engine.create(DUMMY_PASSWORD, DUMMY_PASSWORD);

    const savePromise = engine.save((v) => ({
      ...v,
      entries: [
        ...v.entries,
        createEntry({ type: 'secureNote', title: 'In-flight note', fields: { text: 'DUMMY_RACE_SECRET' } }),
      ],
    }));

    await new Promise((r) => setTimeout(r, 80));
    engine.lock();
    releaseWrite();

    await expect(savePromise).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );
    expect(engine.isUnlocked()).toBe(false);
    expect(() => engine.getPayload()).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );
  });
});
