import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { VaultEngine } from '../src/vault/vaultEngine.js';
import { createMemoryVaultStorage } from '../src/vault/persistence.js';
import { createCapacitorAdapter } from '../src/platform/capacitorAdapter.js';
import { createCollection, createEntry } from '../src/core/models.js';
import { bytesToBase64 } from '../src/vault/format.js';
import { ERROR_CODES } from '../src/core/errors.js';

const FAST_KDF = { m: 8192, t: 1, p: 1 };
const MASTER_PW = 'Cross-Plat-Synthetic-01!';

function makeCapMemoryFs() {
  const map = new Map();
  return {
    Directory: { Data: 'DATA' },
    async mkdir() {},
    async stat({ path: p }) {
      if (!map.has(p)) throw new Error('ENOENT');
      return { size: map.get(p).length };
    },
    async writeFile({ path: p, data }) {
      map.set(p, new Uint8Array(Buffer.from(data, 'base64')));
    },
    async readFile({ path: p }) {
      return { data: bytesToBase64(map.get(p)) };
    },
    async copy({ from, to }) {
      map.set(to, map.get(from).slice());
    },
    async rename({ from, to }) {
      map.set(to, map.get(from).slice());
      map.delete(from);
    },
    async deleteFile({ path: p }) {
      map.delete(p);
    },
  };
}

describe('Windows <-> Android .pootu v1 compatibility & regression guards', () => {
  it('round-trips all 5 entry types, Unicode, UTF-8 BOM, LF, and CRLF verbatim across Windows and Android adapters', async () => {
    // 1. Create on Windows-style memory storage
    const winStorage = createMemoryVaultStorage();
    const winEngine = new VaultEngine({ storage: winStorage, kdfParams: FAST_KDF, useWorker: false });
    await winEngine.create(MASTER_PW, MASTER_PW);

    const bomCrlfEnv =
      '\uFEFF# பூட்டு Production config\r\nAPI_KEY="sk_live=abc$123"\r\nMULTI="line1\r\nline2"\r\nUNICODE="வணக்கம்"\r\n';
    const lfEnv = '# LF dev config\nHOST=127.0.0.1\nPORT=5432\n';

    await winEngine.save((v) => {
      const col = createCollection('பூட்டு Cloud');
      return {
        ...v,
        collections: [col],
        entries: [
          createEntry({
            type: 'login',
            title: 'GitHub Synthetic',
            collectionId: col.id,
            fields: { url: 'https://github.com', username: 'test@example.invalid', password: 'pw_login_1!' },
            notes: 'Synthetic login',
          }),
          createEntry({
            type: 'apiKey',
            title: 'Payment Key',
            collectionId: col.id,
            fields: { provider: 'MockPay', key: 'pk_test_synthetic_0001' },
          }),
          createEntry({
            type: 'environment',
            title: 'Prod .env',
            collectionId: col.id,
            fields: { environmentName: 'production', filename: '.env.prod', rawText: bomCrlfEnv },
          }),
          createEntry({
            type: 'environment',
            title: 'Dev .env',
            collectionId: col.id,
            fields: { environmentName: 'development', filename: '.env', rawText: lfEnv },
          }),
          createEntry({
            type: 'database',
            title: 'Primary Postgres',
            collectionId: col.id,
            fields: {
              engine: 'PostgreSQL',
              host: 'db.local',
              port: '5432',
              database: 'pootu_test',
              username: 'app',
              password: 'db_synthetic_pw',
              connectionUri: 'postgres://app:db_synthetic_pw@db.local:5432/pootu_test',
            },
          }),
          createEntry({
            type: 'secureNote',
            title: 'Recovery Codes',
            collectionId: null,
            fields: { text: 'AAAA-1111\nBBBB-2222\nபூட்டு' },
          }),
        ],
      };
    });

    const exportedFromWin = await winEngine.exportEncrypted();
    const winMeta = winEngine.getMetadata();

    // 2. Restore on Android Capacitor adapter
    const capAdapter = createCapacitorAdapter({ Filesystem: makeCapMemoryFs(), Directory: { Data: 'DATA' } });
    const androidEngine = new VaultEngine({ storage: capAdapter.storage, kdfParams: FAST_KDF, useWorker: false });
    await androidEngine.commitRestore(exportedFromWin, MASTER_PW);

    const androidPayload = androidEngine.getPayload();
    expect(androidPayload.vaultId).toBe(winMeta.vaultId);
    expect(androidPayload.revision).toBe(winMeta.revision);
    expect(androidPayload.collections[0].name).toBe('பூட்டு Cloud');
    expect(androidPayload.entries.length).toBe(6);
    expect(androidPayload.entries.find((e) => e.title === 'Prod .env').fields.rawText).toBe(bomCrlfEnv);
    expect(androidPayload.entries.find((e) => e.title === 'Dev .env').fields.rawText).toBe(lfEnv);

    // 3. Edit on Android and round-trip back to Windows
    await androidEngine.save((v) => ({
      ...v,
      entries: [
        ...v.entries,
        createEntry({
          type: 'secureNote',
          title: 'Added on Vivo V40',
          fields: { text: 'Android round-trip verified!' },
        }),
      ],
    }));
    const exportedFromAndroid = await androidEngine.exportEncrypted();

    const winEngine2 = new VaultEngine({
      storage: createMemoryVaultStorage(),
      kdfParams: FAST_KDF,
      useWorker: false,
    });
    await winEngine2.commitRestore(exportedFromAndroid, MASTER_PW);
    const backOnWin = winEngine2.getPayload();
    expect(backOnWin.vaultId).toBe(winMeta.vaultId);
    expect(backOnWin.revision).toBe(winMeta.revision + 1);
    expect(backOnWin.entries.length).toBe(7);
    expect(backOnWin.entries.find((e) => e.title === 'Prod .env').fields.rawText).toBe(bomCrlfEnv);
    expect(backOnWin.entries.some((e) => e.title === 'Added on Vivo V40')).toBe(true);
  });

  it('enforces withSessionPassword() locked guard and matchesSessionPassword() cleanly', async () => {
    const engine = new VaultEngine({
      storage: createMemoryVaultStorage(),
      kdfParams: FAST_KDF,
      useWorker: false,
    });
    await expect(engine.withSessionPassword(async (pw) => pw)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );
    expect(engine.matchesSessionPassword(MASTER_PW)).toBe(false);

    await engine.create(MASTER_PW, MASTER_PW);
    expect(engine.matchesSessionPassword(MASTER_PW)).toBe(true);
    expect(engine.matchesSessionPassword('Wrong!')).toBe(false);
    const decoded = await engine.withSessionPassword(async (pw) => pw);
    expect(decoded).toBe(MASTER_PW);

    engine.lock();
    expect(engine.matchesSessionPassword(MASTER_PW)).toBe(false);
    await expect(engine.withSessionPassword(async (pw) => pw)).rejects.toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VAULT_LOCKED })
    );
  });

  it('keeps Capacitor & Android artifacts strictly excluded from Windows Electron packaging', () => {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    expect(pkg.build.files).toContain('!node_modules/@capacitor/**/*');
    expect(pkg.build.files).toContain('!android/**/*');
    expect(pkg.build.files).toContain('!capacitor.config.json');
    expect(pkg.devDependencies).toHaveProperty('@capacitor/cli');
    expect(pkg.devDependencies).toHaveProperty('@capacitor/android');
  });
});
