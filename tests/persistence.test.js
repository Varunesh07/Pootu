import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomicVerified, createAsyncMutex, bytesEqual } from '../src/vault/persistence.js';
import { ERROR_CODES } from '../src/core/errors.js';

function makeNodeFsOps({ truncateTemp = false, failWrite = false } = {}) {
  return {
    mkdir: (dir) => fs.mkdirSync(dir, { recursive: true }),
    writeSyncFile: (filePath, bytes) => {
      if (failWrite) throw new Error('DISK_FULL');
      const buf = Buffer.from(truncateTemp ? bytes.subarray(0, Math.max(1, bytes.length - 4)) : bytes);
      const fd = fs.openSync(filePath, 'w');
      try {
        fs.writeSync(fd, buf, 0, buf.length, 0);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    },
    readFile: (filePath) => new Uint8Array(fs.readFileSync(filePath)),
    exists: (filePath) => fs.existsSync(filePath),
    copyFile: (src, dst) => fs.copyFileSync(src, dst),
    rename: (src, dst) => fs.renameSync(src, dst),
    unlink: (filePath) => fs.unlinkSync(filePath),
  };
}

describe('atomic persistence and write mutex', () => {
  it('writes, verifies, rotates .prev, and rolls back safely on truncated write or I/O error', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pootu-persist-test-'));
    const paths = {
      dir: tmpDir,
      vault: path.join(tmpDir, 'vault.pootu'),
      tmp: path.join(tmpDir, 'vault.tmp'),
      prev: path.join(tmpDir, 'vault.prev.pootu'),
    };

    try {
      const rev1 = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
      const rev2 = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90]);
      const rev3 = new Uint8Array([99, 98, 97, 96, 95, 94]);

      const r1 = await writeAtomicVerified(makeNodeFsOps(), paths, rev1);
      expect(r1.bytes).toBe(rev1.length);
      expect(r1.hasPrev).toBe(false);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.vault)), rev1)).toBe(true);

      // Update to rev2 rotates rev1 to .prev
      const r2 = await writeAtomicVerified(makeNodeFsOps(), paths, rev2);
      expect(r2.hasPrev).toBe(true);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.vault)), rev2)).toBe(true);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.prev)), rev1)).toBe(true);

      // Simulated truncated write must fail verify, remove .tmp, and preserve rev2
      await expect(
        writeAtomicVerified(makeNodeFsOps({ truncateTemp: true }), paths, rev3)
      ).rejects.toThrowError(expect.objectContaining({ code: ERROR_CODES.ATOMIC_VERIFY_FAILED }));
      expect(fs.existsSync(paths.tmp)).toBe(false);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.vault)), rev2)).toBe(true);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.prev)), rev1)).toBe(true);

      // Simulated disk error must preserve rev2 and clean up .tmp
      await expect(
        writeAtomicVerified(makeNodeFsOps({ failWrite: true }), paths, rev3)
      ).rejects.toThrowError(expect.objectContaining({ code: ERROR_CODES.STORAGE_WRITE_FAILED }));
      expect(fs.existsSync(paths.tmp)).toBe(false);
      expect(bytesEqual(new Uint8Array(fs.readFileSync(paths.vault)), rev2)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('serializes async mutex tasks in FIFO order even when one rejects', async () => {
    const run = createAsyncMutex();
    const order = [];

    const p1 = run(async () => {
      order.push('start-1');
      await new Promise((r) => setTimeout(r, 25));
      order.push('end-1');
      return 1;
    });

    const p2 = run(async () => {
      order.push('start-2');
      throw new Error('boom');
    });

    const p3 = run(async () => {
      order.push('start-3');
      return 3;
    });

    await expect(p1).resolves.toBe(1);
    await expect(p2).rejects.toThrow('boom');
    await expect(p3).resolves.toBe(3);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'start-3']);
  });
});
