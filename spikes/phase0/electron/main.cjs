'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, dialog } = require('electron');

const VAULT_FILE = 'spike-vault.pootu';
const TMP_FILE = 'spike-vault.tmp';
const PREV_FILE = 'spike-vault.prev.pootu';

function getVaultPaths() {
  const dir = app.getPath('userData');
  return {
    dir,
    vault: path.join(dir, VAULT_FILE),
    tmp: path.join(dir, TMP_FILE),
    prev: path.join(dir, PREV_FILE),
  };
}

// Strict safe replacement: write temp -> fsync -> read back & verify bytes match -> rotate prev -> rename temp
function writeAtomicVerified(paths, bytes) {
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
  if (verify.length !== buf.length || !verify.equals(buf)) {
    try { fs.unlinkSync(paths.tmp); } catch {}
    throw new Error('ATOMIC_VERIFY_FAILED');
  }

  if (fs.existsSync(paths.vault)) {
    fs.copyFileSync(paths.vault, paths.prev);
  }
  fs.renameSync(paths.tmp, paths.vault);
  return { path: paths.vault, bytes: buf.length, hasPrev: fs.existsSync(paths.prev) };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 960,
    height: 760,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Block unexpected navigations or popups
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  ipcMain.handle('spike:getInfo', () => {
    const p = getVaultPaths();
    return {
      platform: 'electron',
      userData: p.dir,
      execPath: process.execPath,
      vaultPath: p.vault,
      hasVault: fs.existsSync(p.vault),
      hasPrev: fs.existsSync(p.prev),
    };
  });

  ipcMain.handle('spike:saveVault', (_event, bytes) => {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 16 * 1024 * 1024) {
      throw new Error('INVALID_VAULT_BYTES');
    }
    return writeAtomicVerified(getVaultPaths(), bytes);
  });

  ipcMain.handle('spike:loadVault', () => {
    const p = getVaultPaths();
    if (!fs.existsSync(p.vault)) return null;
    return new Uint8Array(fs.readFileSync(p.vault));
  });

  ipcMain.handle('spike:exportFile', async (_event, bytes) => {
    if (!(bytes instanceof Uint8Array)) throw new Error('INVALID_BYTES');
    const res = await dialog.showSaveDialog({
      title: 'Export dummy .pootu spike file',
      defaultPath: 'dummy-spike.pootu',
      filters: [{ name: 'Pootu Vault', extensions: ['pootu'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath, Buffer.from(bytes));
    return { canceled: false, filePath: res.filePath };
  });

  ipcMain.handle('spike:importFile', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Import dummy .pootu spike file',
      properties: ['openFile'],
      filters: [{ name: 'Pootu Vault', extensions: ['pootu'] }],
    });
    if (res.canceled || !res.filePaths?.[0]) return { canceled: true };
    return { canceled: false, bytes: new Uint8Array(fs.readFileSync(res.filePaths[0])) };
  });

  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
