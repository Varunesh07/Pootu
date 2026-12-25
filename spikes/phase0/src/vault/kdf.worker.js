import { argon2id } from '@noble/hashes/argon2.js';

self.onmessage = (event) => {
  const { id, passwordBytes, saltBytes, m, t, p } = event.data;
  try {
    const start = performance.now();
    const key = argon2id(passwordBytes, saltBytes, { m, t, p, dkLen: 32 });
    const elapsedMs = performance.now() - start;
    self.postMessage({ id, ok: true, key, elapsedMs }, [key.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || 'KDF_FAILED' });
  }
};
