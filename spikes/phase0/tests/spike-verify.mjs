import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encryptVault, decryptVault } from '../src/vault/vaultEngine.js';
import { bytesToBase64, base64ToBytes, decodeEnvelope, buildEnvelopeHeader, encodeEnvelope } from '../src/vault/format.js';

const DUMMY_PASSWORD = 'dummy-phase0-password!';
const DUMMY_PAYLOAD = {
  formatVersion: 1,
  vaultId: 'spike-00000000-dummy',
  revision: 1,
  collections: [{ id: 'c1', name: 'Demo Project' }],
  entries: [
    { id: 'e1', collectionId: 'c1', type: 'login', title: 'Dummy Site', url: 'https://example.invalid', username: 'user@example.invalid', password: 'DUMMY_PASSWORD_SECRET_999' },
    { id: 'e2', collectionId: 'c1', type: 'apiKey', title: 'Dummy API', provider: 'ExampleCloud', key: 'pk_test_DUMMY_000111' },
    { id: 'e3', collectionId: 'c1', type: 'environment', title: 'Dummy .env', environmentName: 'dev', filename: '.env.local', rawText: '# comment\r\nKEY="line1\nline2"\r\nUNI=பூட்டு\r\n' },
  ],
};

function writeAtomicVerified(dir, name, bytes, simulateFailAfterTmp = false) {
  fs.mkdirSync(dir, { recursive: true });
  const vault = path.join(dir, name);
  const tmp = path.join(dir, `${name}.tmp`);
  const prev = path.join(dir, `${name}.prev`);
  const buf = Buffer.from(bytes);

  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, buf, 0, buf.length, 0);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  if (simulateFailAfterTmp) {
    // Truncate tmp before verify to simulate interrupted write
    fs.writeFileSync(tmp, buf.subarray(0, Math.floor(buf.length / 2)));
  }

  const verify = fs.readFileSync(tmp);
  if (verify.length !== buf.length || !verify.equals(buf)) {
    fs.unlinkSync(tmp);
    throw new Error('ATOMIC_VERIFY_FAILED');
  }

  if (fs.existsSync(vault)) fs.copyFileSync(vault, prev);
  fs.renameSync(tmp, vault);
  return { vault, prev };
}

async function main() {
  console.log('=== Pootu Phase 0 Node Verification ===');

  // 1. Round-trip encrypt & decrypt
  const { bytes, kdfMs, header } = await encryptVault(DUMMY_PAYLOAD, DUMMY_PASSWORD, { m: 32768, t: 3, p: 1 }, false);
  assert.ok(bytes.length > 50, 'Encrypted vault should be non-trivial');
  const rawStr = Buffer.from(bytes).toString('utf8');
  for (const secret of ['DUMMY_PASSWORD_SECRET_999', 'pk_test_DUMMY_000111', 'Demo Project', 'Dummy Site', 'பூட்டு']) {
    assert.ok(!rawStr.includes(secret), `Plaintext leak detected for: ${secret}`);
  }
  const dec = await decryptVault(bytes, DUMMY_PASSWORD, false);
  assert.deepEqual(dec.payload, DUMMY_PAYLOAD);
  console.log(`[PASS] Round-trip encrypt/decrypt + zero plaintext leak (encrypt KDF=${kdfMs.toFixed(1)} ms, decrypt KDF=${dec.kdfMs.toFixed(1)} ms, size=${bytes.length} B)`);

  // 2. Wrong password rejected
  await assert.rejects(() => decryptVault(bytes, 'wrong-password!', false), /DECRYPTION_FAILED/);
  console.log('[PASS] Incorrect password rejected');

  // 3. Ciphertext tamper rejected
  const badBody = bytes.slice();
  badBody[badBody.length - 1] ^= 0x01;
  await assert.rejects(() => decryptVault(badBody, DUMMY_PASSWORD, false), /DECRYPTION_FAILED/);
  console.log('[PASS] Single-bit ciphertext tampering rejected');

  // 4. Header/AAD tamper rejected (change t from 3 to 2 or flip salt byte)
  const parsed = decodeEnvelope(bytes);
  const tamperedHeader = { ...parsed.header, t: 2 };
  const tamperedPrefix = buildEnvelopeHeader(tamperedHeader);
  const tamperedEnv = encodeEnvelope(tamperedPrefix, parsed.ciphertext);
  await assert.rejects(() => decryptVault(tamperedEnv, DUMMY_PASSWORD, false), /DECRYPTION_FAILED/);
  console.log('[PASS] Header/AAD tampering rejected');

  // 5. Truncated & invalid magic rejected
  await assert.rejects(() => decryptVault(bytes.slice(0, 20), DUMMY_PASSWORD, false), /FILE_TRUNCATED|INVALID_HEADER/);
  const badMagic = bytes.slice();
  badMagic[0] = 0x58;
  await assert.rejects(() => decryptVault(badMagic, DUMMY_PASSWORD, false), /INVALID_MAGIC/);
  console.log('[PASS] Truncation and invalid magic rejected');

  // 6. Excessive KDF params rejected BEFORE running Argon2id
  const hugeHeader = { ...header, m: 4 * 1024 * 1024 }; // 4 GiB
  const hugeEnv = encodeEnvelope(buildEnvelopeHeader(hugeHeader), new Uint8Array(32));
  await assert.rejects(() => decryptVault(hugeEnv, DUMMY_PASSWORD, false), /KDF_MEMORY_OUT_OF_BOUNDS/);
  console.log('[PASS] Excessive KDF memory parameter rejected safely');

  // 7. Base64 cross-platform fixture round trip
  const b64 = bytesToBase64(bytes);
  const fixtureDir = path.join(os.tmpdir(), 'pootu-phase0-check');
  fs.mkdirSync(fixtureDir, { recursive: true });
  const fixturePath = path.join(fixtureDir, 'dummy-cross-platform.pootu');
  fs.writeFileSync(fixturePath, Buffer.from(base64ToBytes(b64)));
  const loaded = new Uint8Array(fs.readFileSync(fixturePath));
  const decCross = await decryptVault(loaded, DUMMY_PASSWORD, false);
  assert.deepEqual(decCross.payload, DUMMY_PAYLOAD);
  console.log(`[PASS] Cross-platform binary/base64 round trip (sample written to ${fixturePath})`);

  // 8. Atomic file replacement & simulated write failure recovery
  const storeDir = path.join(fixtureDir, 'store');
  const v1 = await encryptVault({ ...DUMMY_PAYLOAD, revision: 1 }, DUMMY_PASSWORD, { m: 8192, t: 1, p: 1 }, false);
  const { vault, prev } = writeAtomicVerified(storeDir, 'vault.pootu', v1.bytes, false);
  assert.ok(fs.existsSync(vault));

  const v2 = await encryptVault({ ...DUMMY_PAYLOAD, revision: 2 }, DUMMY_PASSWORD, { m: 8192, t: 1, p: 1 }, false);
  assert.throws(() => writeAtomicVerified(storeDir, 'vault.pootu', v2.bytes, true), /ATOMIC_VERIFY_FAILED/);
  const afterFail = await decryptVault(new Uint8Array(fs.readFileSync(vault)), DUMMY_PASSWORD, false);
  assert.equal(afterFail.payload.revision, 1, 'Vault must still be rev 1 after failed write');
  assert.ok(!fs.existsSync(`${vault}.tmp`), 'Failed temp file must be cleaned up');

  writeAtomicVerified(storeDir, 'vault.pootu', v2.bytes, false);
  const afterSuccess = await decryptVault(new Uint8Array(fs.readFileSync(vault)), DUMMY_PASSWORD, false);
  const backupRev = await decryptVault(new Uint8Array(fs.readFileSync(prev)), DUMMY_PASSWORD, false);
  assert.equal(afterSuccess.payload.revision, 2);
  assert.equal(backupRev.payload.revision, 1);
  console.log('[PASS] Atomic save, verify-failure rollback, and .prev recovery verified');

  // 9. Argon2id benchmark across parameter sets (Node main thread)
  console.log('\n--- Argon2id Benchmark (Node 22 on Ryzen 7 7435HS) ---');
  for (const prof of [
    { m: 16384, t: 3, p: 1 },
    { m: 32768, t: 3, p: 1 },
    { m: 65536, t: 2, p: 1 },
    { m: 65536, t: 3, p: 1 },
  ]) {
    const res = await encryptVault(DUMMY_PAYLOAD, DUMMY_PASSWORD, prof, false);
    console.log(`  m=${prof.m} KiB (${prof.m / 1024} MiB), t=${prof.t}, p=${prof.p} -> ${res.kdfMs.toFixed(1)} ms`);
  }

  // Cleanup temp test folder
  fs.rmSync(fixtureDir, { recursive: true, force: true });
  console.log('\nALL NODE SPIKE CHECKS PASSED');
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
