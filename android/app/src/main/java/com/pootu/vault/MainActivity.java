package com.pootu.vault;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import java.io.File;

/**
 * Pootu Android MainActivity.
 * - Registers local offline plugins (PootuFiles, PootuClipboard, PootuBiometric).
 * - Enforces FLAG_SECURE to block screenshots, screen recording, and recent-apps previews.
 * - Cleans up any stale temporary export files on startup.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register local Capacitor plugins before super.onCreate()
        registerPlugin(PootuFilesPlugin.class);
        registerPlugin(PootuClipboardPlugin.class);
        registerPlugin(PootuBiometricPlugin.class);

        super.onCreate(savedInstanceState);

        // Block screenshots, screen recording, and recent-app thumbnail previews
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );

        // Best-effort cleanup of any leftover temporary share exports
        cleanupExportCache();
    }

    private void cleanupExportCache() {
        File exportsDir = new File(getCacheDir(), PootuFilesPlugin.EXPORTS_DIR_NAME);
        if (!exportsDir.exists() || !exportsDir.isDirectory()) {
            return;
        }
        File[] files = exportsDir.listFiles();
        if (files != null) {
            for (File f : files) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }
}
