package com.pootu.vault;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;

/**
 * Minimal offline SAF + FileProvider plugin for Pootu.
 * Zero broad storage permissions required (uses ACTION_OPEN_DOCUMENT / ACTION_CREATE_DOCUMENT).
 */
@CapacitorPlugin(name = "PootuFiles")
public class PootuFilesPlugin extends Plugin {

    public static final String EXPORTS_DIR_NAME = "exports";
    private static final int DEFAULT_MAX_BYTES = 16 * 1024 * 1024; // 16 MiB hard cap
    private static final int HARD_MAX_BYTES = 16 * 1024 * 1024;
    private static final int STREAM_CHUNK_BYTES = 8192;

    // Pending save payload held strictly in memory during SAF create dialog; zeroed immediately after.
    private byte[] pendingSaveBytes = null;
    private String pendingSaveDefaultName = "export";
    private int pendingMaxOpenBytes = DEFAULT_MAX_BYTES;

    @PluginMethod
    public void pickOpenFile(PluginCall call) {
        int requestedMax = call.getInt("maxBytes", DEFAULT_MAX_BYTES);
        pendingMaxOpenBytes = Math.max(1, Math.min(requestedMax, HARD_MAX_BYTES));

        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");

        JSArray mimeTypesArr = call.getArray("mimeTypes");
        if (mimeTypesArr != null && mimeTypesArr.length() > 0) {
            try {
                String[] mimes = new String[mimeTypesArr.length()];
                for (int i = 0; i < mimeTypesArr.length(); i++) {
                    mimes[i] = mimeTypesArr.getString(i);
                }
                if (mimes.length == 1) {
                    intent.setType(mimes[0]);
                } else {
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes);
                }
            } catch (Exception ignored) {
                intent.setType("*/*");
            }
        }

        String title = call.getString("title");
        if (title != null && !title.isEmpty()) {
            intent.putExtra(Intent.EXTRA_TITLE, title);
        }

        startActivityForResult(call, intent, "handlePickOpenResult");
    }

    @ActivityCallback
    private void handlePickOpenResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }

        String name = resolveDisplayName(uri, "file");
        int maxBytes = pendingMaxOpenBytes;
        ContentResolver resolver = getContext().getContentResolver();

        try (InputStream is = resolver.openInputStream(uri)) {
            if (is == null) {
                call.reject("Unable to open selected file stream.");
                return;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[STREAM_CHUNK_BYTES];
            int total = 0;
            int read;
            while ((read = is.read(buf)) != -1) {
                total += read;
                if (total > maxBytes) {
                    Arrays.fill(buf, (byte) 0);
                    JSObject oversized = new JSObject();
                    oversized.put("canceled", false);
                    oversized.put("oversized", true);
                    oversized.put("name", name);
                    oversized.put("size", total);
                    call.resolve(oversized);
                    return;
                }
                out.write(buf, 0, read);
            }
            Arrays.fill(buf, (byte) 0);
            byte[] data = out.toByteArray();
            String b64 = Base64.encodeToString(data, Base64.NO_WRAP);
            Arrays.fill(data, (byte) 0);

            JSObject res = new JSObject();
            res.put("canceled", false);
            res.put("oversized", false);
            res.put("name", name);
            res.put("size", total);
            res.put("dataBase64", b64);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to read selected file.");
        }
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String dataBase64 = call.getString("dataBase64");
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing file data.");
            return;
        }
        byte[] decoded;
        try {
            decoded = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 file data.");
            return;
        }
        if (decoded.length > HARD_MAX_BYTES) {
            Arrays.fill(decoded, (byte) 0);
            call.reject("File exceeds 16 MiB maximum size.");
            return;
        }

        String defaultName = sanitizeFilename(call.getString("defaultName", "export"));
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }

        clearPendingSaveBytes();
        pendingSaveBytes = decoded;
        pendingSaveDefaultName = defaultName;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, defaultName);

        startActivityForResult(call, intent, "handleSaveFileResult");
    }

    @ActivityCallback
    private void handleSaveFileResult(PluginCall call, ActivityResult result) {
        byte[] bytes = pendingSaveBytes;
        String fallbackName = pendingSaveDefaultName;
        pendingSaveBytes = null;
        pendingSaveDefaultName = "export";

        try {
            if (call == null) return;
            if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                JSObject canceled = new JSObject();
                canceled.put("canceled", true);
                call.resolve(canceled);
                return;
            }
            Uri uri = result.getData().getData();
            if (uri == null || bytes == null) {
                JSObject canceled = new JSObject();
                canceled.put("canceled", true);
                call.resolve(canceled);
                return;
            }
            ContentResolver resolver = getContext().getContentResolver();
            try (OutputStream os = resolver.openOutputStream(uri, "wt")) {
                if (os == null) {
                    call.reject("Unable to open destination file stream.");
                    return;
                }
                os.write(bytes);
                os.flush();
            }
            String savedName = resolveDisplayName(uri, fallbackName);
            JSObject res = new JSObject();
            res.put("canceled", false);
            res.put("name", savedName);
            call.resolve(res);
        } catch (Exception e) {
            if (call != null) {
                call.reject("Failed to write destination file.");
            }
        } finally {
            if (bytes != null) {
                Arrays.fill(bytes, (byte) 0);
            }
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String dataBase64 = call.getString("dataBase64");
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing file data.");
            return;
        }
        byte[] decoded;
        try {
            decoded = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 file data.");
            return;
        }
        if (decoded.length > HARD_MAX_BYTES) {
            Arrays.fill(decoded, (byte) 0);
            call.reject("File exceeds 16 MiB maximum size.");
            return;
        }

        String safeName = sanitizeFilename(call.getString("defaultName", "export"));
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }
        String title = call.getString("title", "Share file");

        try {
            deleteExportFiles();
            File exportsDir = new File(getContext().getCacheDir(), EXPORTS_DIR_NAME);
            if (!exportsDir.exists() && !exportsDir.mkdirs()) {
                call.reject("Unable to create temporary export directory.");
                return;
            }
            File outFile = new File(exportsDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                fos.write(decoded);
                fos.flush();
                fos.getFD().sync();
            }

            String authority = getContext().getPackageName() + ".fileprovider";
            Uri shareUri = FileProvider.getUriForFile(getContext(), authority, outFile);

            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(mimeType);
            sendIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, chooser, "handleShareFileResult");
        } catch (Exception e) {
            deleteExportFiles();
            call.reject("Failed to share file.");
        } finally {
            Arrays.fill(decoded, (byte) 0);
        }
    }

    @ActivityCallback
    private void handleShareFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("canceled", false);
        res.put("shared", true);
        call.resolve(res);
    }

    @PluginMethod
    public void cleanupExports(PluginCall call) {
        deleteExportFiles();
        clearPendingSaveBytes();
        JSObject res = new JSObject();
        res.put("cleaned", true);
        call.resolve(res);
    }

    @Override
    protected void handleOnDestroy() {
        clearPendingSaveBytes();
        deleteExportFiles();
        super.handleOnDestroy();
    }

    private void clearPendingSaveBytes() {
        if (pendingSaveBytes != null) {
            Arrays.fill(pendingSaveBytes, (byte) 0);
            pendingSaveBytes = null;
        }
    }

    private void deleteExportFiles() {
        File exportsDir = new File(getContext().getCacheDir(), EXPORTS_DIR_NAME);
        if (!exportsDir.exists() || !exportsDir.isDirectory()) return;
        File[] files = exportsDir.listFiles();
        if (files == null) return;
        for (File f : files) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    private String resolveDisplayName(Uri uri, String fallback) {
        try (Cursor cursor = getContext().getContentResolver().query(
            uri,
            new String[] { OpenableColumns.DISPLAY_NAME },
            null,
            null,
            null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String display = cursor.getString(idx);
                    if (display != null && !display.trim().isEmpty()) {
                        return display.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to default name
        }
        return fallback;
    }

    static String sanitizeFilename(String raw) {
        if (raw == null) return "export";
        String name = raw.trim();
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        name = name.replaceAll("[<>:\"|?*\\x00-\\x1f]", "_").trim();
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            return "export";
        }
        return name;
    }
}
