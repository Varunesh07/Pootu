package com.pootu.vault;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.PersistableBundle;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Sensitive-aware Android clipboard plugin for Pootu.
 * Marks copied secrets with EXTRA_IS_SENSITIVE so Gboard/FuntouchOS hide clipboard previews.
 */
@CapacitorPlugin(name = "PootuClipboard")
public class PootuClipboardPlugin extends Plugin {

    // API 24-32 compatibility string equivalent to ClipDescription.EXTRA_IS_SENSITIVE
    private static final String EXTRA_IS_SENSITIVE_COMPAT = "android.content.extra.IS_SENSITIVE";

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text", "");
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            call.reject("Clipboard service unavailable.");
            return;
        }

        try {
            ClipData clip = ClipData.newPlainText("Pootu secret", text);
            PersistableBundle extras = new PersistableBundle();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true);
            } else {
                extras.putBoolean(EXTRA_IS_SENSITIVE_COMPAT, true);
            }
            clip.getDescription().setExtras(extras);
            clipboard.setPrimaryClip(clip);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to copy to clipboard.");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            call.reject("Clipboard service unavailable.");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                clipboard.clearPrimaryClip();
            } else {
                clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to clear clipboard.");
        }
    }
}
