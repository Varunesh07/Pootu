import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { encryptVault, decryptVault } from './vault/vaultEngine.js';
import { bytesToBase64, base64ToBytes } from './vault/format.js';

const DUMMY_PASSWORD = 'dummy-phase0-password!';
const DUMMY_PAYLOAD = {
  formatVersion: 1,
  vaultId: 'spike-00000000-dummy',
  revision: 1,
  entries: [
    { id: 'e1', type: 'login', title: 'Dummy Example Site', username: 'alice@example.invalid', password: 'DUMMY_SECRET_VALUE_123' },
    { id: 'e2', type: 'environment', title: 'Dummy .env', rawText: '# comment\nKEY="line1\nline2"\nUNICODE=பூட்டு\n' },
  ],
};

const ANDROID_FILE = 'spike-vault.pootu';
const ANDROID_TMP = 'spike-vault.tmp';
const ANDROID_PREV = 'spike-vault.prev.pootu';

function detectPlatform() {
  if (window.pootuSpike) return 'electron';
  if (Capacitor.isNativePlatform()) return Capacitor.getPlatform();
  return 'web';
}

export default function App() {
  const [platform] = useState(detectPlatform);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [b64, setB64] = useState('');
  const [info, setInfo] = useState(null);
  const [tick, setTick] = useState(0);

  // Heartbeat proves UI thread stays responsive while Web Worker runs Argon2id
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (window.pootuSpike) {
      window.pootuSpike.getInfo().then(setInfo).catch(() => {});
    }
  }, []);

  const log = (msg) => {
    setLogs((prev) => [`[${new Date().toISOString().slice(11, 23)}] ${msg}`, ...prev]);
  };

  const runChecks = async () => {
    setBusy(true);
    try {
      log(`Platform=${platform}, Worker=${typeof Worker !== 'undefined'}`);
      log(`window.require present? ${typeof window.require !== 'undefined'} (should be false)`);

      // 1. Worker encrypt/decrypt round trip
      const { bytes, kdfMs } = await encryptVault(DUMMY_PAYLOAD, DUMMY_PASSWORD, { m: 32768, t: 3, p: 1 }, true);
      log(`Encrypt (32MiB, t=3, p=1, worker): ${bytes.length} bytes, KDF=${kdfMs.toFixed(1)} ms`);

      const dec = await decryptVault(bytes, DUMMY_PASSWORD, true);
      const match = JSON.stringify(dec.payload) === JSON.stringify(DUMMY_PAYLOAD);
      log(`Decrypt round-trip match=${match}, KDF=${dec.kdfMs.toFixed(1)} ms`);
      setB64(bytesToBase64(bytes));

      // 2. Wrong password rejection
      let wrongRejected = false;
      try {
        await decryptVault(bytes, 'wrong-password', true);
      } catch (e) {
        wrongRejected = true;
        log(`Wrong password rejected: ${e.message}`);
      }
      if (!wrongRejected) log('FAIL: Wrong password was NOT rejected!');

      // 3. Ciphertext tamper detection
      const badBody = bytes.slice();
      badBody[badBody.length - 1] ^= 0x01;
      let tamperRejected = false;
      try {
        await decryptVault(badBody, DUMMY_PASSWORD, true);
      } catch (e) {
        tamperRejected = true;
        log(`Tampered ciphertext rejected: ${e.message}`);
      }
      if (!tamperRejected) log('FAIL: Tampered ciphertext was NOT rejected!');

      // 4. Local persistence check
      if (window.pootuSpike) {
        const saved = await window.pootuSpike.saveVault(bytes);
        const loaded = await window.pootuSpike.loadVault();
        const check = await decryptVault(new Uint8Array(loaded), DUMMY_PASSWORD, true);
        log(`Electron atomic save OK: ${saved.path} (prev=${saved.hasPrev}), reload match=${check.payload.vaultId === DUMMY_PAYLOAD.vaultId}`);
      } else if (Capacitor.isNativePlatform()) {
        const encData = bytesToBase64(bytes);
        await Filesystem.writeFile({ path: ANDROID_TMP, data: encData, directory: Directory.Data, encoding: Encoding.UTF8 });
        const verify = await Filesystem.readFile({ path: ANDROID_TMP, directory: Directory.Data, encoding: Encoding.UTF8 });
        if (verify.data !== encData) throw new Error('ANDROID_VERIFY_FAILED');
        try {
          await Filesystem.copy({ from: ANDROID_FILE, to: ANDROID_PREV, directory: Directory.Data, toDirectory: Directory.Data });
        } catch {}
        await Filesystem.rename({ from: ANDROID_TMP, to: ANDROID_FILE, directory: Directory.Data, toDirectory: Directory.Data });
        const loaded = await Filesystem.readFile({ path: ANDROID_FILE, directory: Directory.Data, encoding: Encoding.UTF8 });
        const check = await decryptVault(base64ToBytes(loaded.data), DUMMY_PASSWORD, true);
        log(`Android atomic save OK, reload match=${check.payload.vaultId === DUMMY_PAYLOAD.vaultId}`);
      } else {
        log('Web mode: skipped native file persistence');
      }
    } catch (e) {
      log(`ERROR: ${e?.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  const runBenchmark = async () => {
    setBusy(true);
    try {
      const profiles = [
        { label: '16 MiB, t=3, p=1', m: 16384, t: 3, p: 1 },
        { label: '32 MiB, t=3, p=1', m: 32768, t: 3, p: 1 },
        { label: '64 MiB, t=2, p=1', m: 65536, t: 2, p: 1 },
        { label: '64 MiB, t=3, p=1', m: 65536, t: 3, p: 1 },
      ];
      for (const prof of profiles) {
        const { kdfMs } = await encryptVault(DUMMY_PAYLOAD, DUMMY_PASSWORD, { m: prof.m, t: prof.t, p: prof.p }, true);
        log(`Benchmark [${prof.label}] Worker KDF = ${kdfMs.toFixed(1)} ms`);
      }
    } catch (e) {
      log(`BENCH ERROR: ${e?.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  const decryptPasted = async () => {
    setBusy(true);
    try {
      const raw = base64ToBytes(b64.trim());
      const dec = await decryptVault(raw, DUMMY_PASSWORD, true);
      log(`Cross-platform decrypt OK! vaultId=${dec.payload.vaultId}, rev=${dec.payload.revision}, KDF=${dec.kdfMs.toFixed(1)} ms`);
    } catch (e) {
      log(`Cross-platform decrypt ERROR: ${e?.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: 16, maxWidth: 820, margin: '0 auto', lineHeight: 1.4 }}>
      <h2 style={{ marginBottom: 4 }}>Pootu Phase 0 Spike ({platform})</h2>
      <p style={{ marginTop: 0, fontSize: 13, color: '#555' }}>
        Dummy data only · UI heartbeat tick: <strong>{tick}</strong> · Worker Argon2id + XChaCha20-Poly1305 · Strict offline CSP
      </p>
      {info && (
        <pre style={{ background: '#f4f4f6', padding: 8, fontSize: 12, overflowX: 'auto' }}>
          {JSON.stringify(info, null, 2)}
        </pre>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button disabled={busy} onClick={runChecks}>Run Spike Checks</button>
        <button disabled={busy} onClick={runBenchmark}>Benchmark Argon2id</button>
        <button disabled={busy || !b64.trim()} onClick={decryptPasted}>Decrypt Base64 Payload</button>
      </div>
      <textarea
        value={b64}
        onChange={(e) => setB64(e.target.value)}
        placeholder="Paste base64 .pootu dummy fixture from another platform..."
        rows={4}
        style={{ width: '100%', fontFamily: 'monospace', fontSize: 11, marginBottom: 12 }}
      />
      <pre style={{ background: '#111', color: '#8f8', padding: 10, fontSize: 12, minHeight: 200, overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
        {logs.join('\n') || 'Ready. Click "Run Spike Checks" or "Benchmark Argon2id".'}
      </pre>
    </div>
  );
}
