import { describe, it, expect } from 'vitest';
import { DEFAULT_KDF, decryptVault, encryptVault } from '../src/vault/vaultEngine.js';
import { createCollection, createEmptyVault, createEntry } from '../src/core/models.js';
import { filterAndSearchEntries } from '../src/features/entries/search.js';

const FAST_KDF = { m: 8192, t: 1, p: 1 };
const BENCH_PW = 'Perf-Benchmark-Pass-01!';

function makeSyntheticEntries(count, collectionId) {
  const types = ['login', 'apiKey', 'environment', 'database', 'secureNote'];
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const type = types[i % types.length];
    const fields =
      type === 'login'
        ? { url: `https://svc-${i}.example.invalid`, username: `user${i}@example.invalid`, password: `pw_${i}_SYNTHETIC` }
        : type === 'apiKey'
          ? { provider: `Provider${i % 25}`, key: `sk_dummy_${i}_abcdef` }
          : type === 'environment'
            ? { environmentName: i % 2 === 0 ? 'production' : 'staging', filename: '.env', rawText: `KEY_${i}=val_${i}\n` }
            : type === 'database'
              ? { engine: 'PostgreSQL', host: '127.0.0.1', port: '5432', database: `db_${i}`, username: 'u', password: 'p', connectionUri: '' }
              : { text: `Recovery note ${i} பூட்டு` };
    entries.push(
      createEntry({
        type,
        title: `Entry ${i} (${type})`,
        collectionId: i % 3 === 0 ? collectionId : null,
        fields,
      })
    );
  }
  return entries;
}

describe('performance & large-payload edge cases (synthetic data)', () => {
  it('benchmarks DEFAULT_KDF (32 MiB, t=3, p=1) encrypt & decrypt latency', async () => {
    const vault = createEmptyVault();
    const col = createCollection('Bench Collection');
    vault.collections.push(col);
    vault.entries.push(...makeSyntheticEntries(20, col.id));

    const enc = await encryptVault(vault, BENCH_PW, DEFAULT_KDF, false);
    const dec = await decryptVault(enc.bytes, BENCH_PW, false);
    expect(dec.payload.entries.length).toBe(20);
    console.log(
      `[BENCH] DEFAULT_KDF (32 MiB, t=3, p=1): encrypt=${enc.kdfMs.toFixed(1)}ms decrypt=${dec.kdfMs.toFixed(1)}ms size=${enc.bytes.length}B`
    );
    expect(enc.kdfMs).toBeGreaterThan(0);
    expect(dec.kdfMs).toBeGreaterThan(0);
  });

  it('scales cleanly with 100, 500, and 1,000 synthetic entries + search latency', async () => {
    for (const count of [100, 500, 1000]) {
      const vault = createEmptyVault();
      const col = createCollection('Bulk Project');
      vault.collections.push(col);
      vault.entries.push(...makeSyntheticEntries(count, col.id));

      const t0 = performance.now();
      const enc = await encryptVault(vault, BENCH_PW, FAST_KDF, false);
      const t1 = performance.now();
      const dec = await decryptVault(enc.bytes, BENCH_PW, false);
      const t2 = performance.now();
      const hits = filterAndSearchEntries(dec.payload.entries, dec.payload.collections, {
        query: 'Provider6',
        typeFilter: 'all',
        collectionFilter: 'all',
      });
      const t3 = performance.now();

      expect(dec.payload.entries.length).toBe(count);
      expect(hits.length).toBeGreaterThan(0);
      console.log(
        `[BENCH] entries=${count}: size=${(enc.bytes.length / 1024).toFixed(1)}KiB encTotal=${(t1 - t0).toFixed(1)}ms decTotal=${(t2 - t1).toFixed(1)}ms search=${(t3 - t2).toFixed(2)}ms hits=${hits.length}`
      );
    }
  });

  it('handles large ~512 KiB .env and secureNote payloads faithfully', async () => {
    const bigEnv = '# Large .env benchmark\r\n' + 'SAMPLE_VAR="0123456789abcdef0123456789abcdef"\r\n'.repeat(10000);
    const vault = createEmptyVault();
    vault.entries.push(
      createEntry({
        type: 'environment',
        title: 'Large .env',
        fields: { environmentName: 'load-test', filename: '.env.large', rawText: bigEnv },
      })
    );
    const enc = await encryptVault(vault, BENCH_PW, FAST_KDF, false);
    const dec = await decryptVault(enc.bytes, BENCH_PW, false);
    expect(dec.payload.entries[0].fields.rawText).toBe(bigEnv);
    console.log(
      `[BENCH] largeEnv=${(bigEnv.length / 1024).toFixed(1)}KiB encrypted=${(enc.bytes.length / 1024).toFixed(1)}KiB`
    );
  });
});
