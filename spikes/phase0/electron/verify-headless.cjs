'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');

const VAULT_FILE = 'spike-headless.pootu';
const TMP_FILE = 'spike-headless.tmp';
const PREV_FILE = 'spike-headless.prev.pootu';

function getPaths() {
  const dir = app.getPath('userData');
  return { dir, vault: path.join(dir, VAULT_FILE), tmp: path.join(dir, TMP_FILE), prev: path.join(dir, PREV_FILE) };
}

function writeAtomic(paths, bytes) {
  fs.mkdirSync(paths.dir, { recursive: true });
  const buf = Buffer.from(bytes);
  const fd = fs.openSync(paths.tmp, 'w');
  try {
    fs.writeSync(fd, buf, 0, buf.length, 0);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const verify = fs.readFileSync(paths.tmp);
  if (!verify.equals(buf)) {
    fs.unlinkSync(paths.tmp);
    throw new Error('VERIFY_FAILED');
  }
  if (fs.existsSync(paths.vault)) fs.copyFileSync(paths.vault, paths.prev);
  fs.renameSync(paths.tmp, paths.vault);
  return { path: paths.vault, bytes: buf.length, hasPrev: fs.existsSync(paths.prev) };
}

app.whenReady().then(async () => {
  ipcMain.handle('spike:getInfo', () => ({ platform: 'electron-headless', userData: app.getPath('userData') }));
  ipcMain.handle('spike:saveVault', (_e, bytes) => writeAtomic(getPaths(), bytes));
  ipcMain.handle('spike:loadVault', () => {
    const p = getPaths();
    return fs.existsSync(p.vault) ? new Uint8Array(fs.readFileSync(p.vault)) : null;
  });

  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error('LOAD_FAIL:', code, desc);
    app.exit(1);
  });

  const consoleMsgs = [];
  win.webContents.on('console-message', (_e, _lvl, msg) => consoleMsgs.push(msg));

  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  try {
    const result = await win.webContents.executeJavaScript(`
      new Promise(async (resolve) => {
        const hasRequire = typeof window.require !== 'undefined';
        const hasProcess = typeof window.process !== 'undefined';
        const hasBridge = typeof window.pootuSpike === 'object';
        const buttons = Array.from(document.querySelectorAll('button'));
        const runBtn = buttons.find(b => b.textContent.includes('Run Spike Checks'));
        if (!runBtn) return resolve({ ok: false, error: 'RUN_BTN_MISSING' });
        runBtn.click();
        // Wait for React state flush + worker checks to finish
        let waited = 0;
        let logText = '';
        while (waited < 30000) {
          await new Promise(r => setTimeout(r, 200));
          waited += 200;
          const pre = document.querySelectorAll('pre');
          logText = pre[pre.length - 1]?.textContent || '';
          if (logText.includes('reload match=') || logText.includes('ERROR:') || logText.includes('FAIL:')) break;
        }
        let offlineBlocked = false;
        try {
          await fetch('https://example.com');
        } catch {
          offlineBlocked = true;
        }
        // Also run a quick benchmark click? Skip to stay fast; report worker encrypt/decrypt + tamper + save
        resolve({ ok: true, hasRequire, hasProcess, hasBridge, offlineBlocked, waited, logText });
      })
    `);
    console.log('HEADLESS_RESULT:', JSON.stringify(result, null, 2));
    if (consoleMsgs.length) console.log('CONSOLE_MSGS:', consoleMsgs);
    // Clean up test vault files
    const p = getPaths();
    for (const f of [p.vault, p.tmp, p.prev]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
    }
    app.exit(result.ok && !result.hasRequire && !result.hasProcess && result.hasBridge && !result.logText.includes('ERROR:') && !result.logText.includes('FAIL:') ? 0 : 1);
  } catch (err) {
    console.error('EVAL_FAIL:', err);
    app.exit(1);
  }
});
