package com.pootu.vault;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.UnrecoverableKeyException;
import java.util.Arrays;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Hardware-backed AndroidX BiometricPrompt + AndroidKeyStore unlock plugin for Pootu.
 *
 * Security model:
 * - Uses BIOMETRIC_STRONG (Class 3 fingerprint).
 * - Non-exportable AES-256-GCM key in AndroidKeyStore with setUserAuthenticationRequired(true)
 *   and setInvalidatedByBiometricEnrollment(true) (API 24+).
 * - On API 30+, enforces setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG) so every
 *   operation requires a fresh biometric verification.
 * - Master password bytes are encrypted strictly inside BiometricPrompt.CryptoObject callback
 *   and NEVER stored in plaintext on disk or in SharedPreferences.
 * - All temporary byte arrays are zeroed in finally blocks.
 * - Any invalidation, lockout, cancellation, or error falls back safely to master password.
 */
@CapacitorPlugin(name = "PootuBiometric")
public class PootuBiometricPlugin extends Plugin {

    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "pootu_vault_bio_key_v1";
    private static final String PREFS_NAME = "pootu_bio_store";
    private static final String PREF_IV = "iv_b64";
    private static final String PREF_CIPHERTEXT = "ct_b64";
    private static final String CIPHER_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;

    private static final String STATUS_AVAILABLE = "AVAILABLE";
    private static final String STATUS_NONE_ENROLLED = "NONE_ENROLLED";
    private static final String STATUS_NO_HARDWARE = "NO_HARDWARE";
    private static final String STATUS_HW_UNAVAILABLE = "HW_UNAVAILABLE";
    private static final String STATUS_UNSUPPORTED = "UNSUPPORTED";
    private static final String STATUS_SECURITY_UPDATE_REQUIRED = "SECURITY_UPDATE_REQUIRED";
    private static final String STATUS_INVALIDATED = "INVALIDATED";

    private static final String CODE_CANCELED = "CANCELED";
    private static final String CODE_LOCKOUT = "LOCKOUT";
    private static final String CODE_LOCKOUT_PERMANENT = "LOCKOUT_PERMANENT";
    private static final String CODE_ERROR = "BIOMETRIC_ERROR";

    @PluginMethod
    public void getStatus(PluginCall call) {
        String status = queryBiometricStatus();
        boolean hasBlob = hasStoredBlob();
        boolean hasKey = hasKeystoreKey();
        boolean enrolled = hasBlob && hasKey;

        // Clean up orphaned blob if key disappeared externally
        if (hasBlob && !hasKey) {
            clearEnrollment();
            enrolled = false;
            if (STATUS_AVAILABLE.equals(status)) {
                status = STATUS_INVALIDATED;
            }
        }

        JSObject res = new JSObject();
        res.put("status", status);
        res.put("available", STATUS_AVAILABLE.equals(status));
        res.put("enrolled", enrolled);
        res.put("canPromptUnlock", STATUS_AVAILABLE.equals(status) && enrolled);
        call.resolve(res);
    }

    @PluginMethod
    public void enroll(PluginCall call) {
        String password = call.getString("password");
        if (password == null || password.isEmpty()) {
            call.reject("Password is required for biometric setup.");
            return;
        }

        String status = queryBiometricStatus();
        if (!STATUS_AVAILABLE.equals(status)) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("code", status);
            call.resolve(res);
            return;
        }

        FragmentActivity activity = getActivity();
        if (activity == null) {
            resolveFailure(call, CODE_ERROR, "Activity unavailable.");
            return;
        }

        final byte[] pwBytes = password.getBytes(StandardCharsets.UTF_8);
        final AtomicBoolean settled = new AtomicBoolean(false);

        try {
            clearEnrollment();
            SecretKey key = generateBiometricKey();
            Cipher cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key);

            BiometricPrompt.CryptoObject cryptoObject = new BiometricPrompt.CryptoObject(cipher);
            BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Enable fingerprint unlock")
                .setSubtitle("Verify your fingerprint to protect your vault unlock key")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButtonText("Cancel")
                .setConfirmationRequired(true)
                .build();

            activity.runOnUiThread(() -> {
                Executor executor = ContextCompat.getMainExecutor(activity);
                BiometricPrompt prompt = new BiometricPrompt(activity, executor, new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        if (!settled.compareAndSet(false, true)) {
                            Arrays.fill(pwBytes, (byte) 0);
                            return;
                        }
                        try {
                            BiometricPrompt.CryptoObject authorized = result.getCryptoObject();
                            Cipher authedCipher = authorized != null ? authorized.getCipher() : null;
                            if (authedCipher == null) {
                                clearEnrollment();
                                resolveFailure(call, CODE_ERROR, "Biometric cipher unavailable.");
                                return;
                            }
                            byte[] ciphertext = authedCipher.doFinal(pwBytes);
                            byte[] iv = authedCipher.getIV();
                            saveBlob(iv, ciphertext);
                            Arrays.fill(ciphertext, (byte) 0);
                            if (iv != null) Arrays.fill(iv, (byte) 0);

                            JSObject ok = new JSObject();
                            ok.put("ok", true);
                            ok.put("enrolled", true);
                            call.resolve(ok);
                        } catch (Exception e) {
                            clearEnrollment();
                            resolveFailure(call, CODE_ERROR, "Failed to save biometric key.");
                        } finally {
                            Arrays.fill(pwBytes, (byte) 0);
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        if (!settled.compareAndSet(false, true)) {
                            Arrays.fill(pwBytes, (byte) 0);
                            return;
                        }
                        Arrays.fill(pwBytes, (byte) 0);
                        clearEnrollment();
                        resolveFailure(call, mapErrorCode(errorCode), null);
                    }
                });
                prompt.authenticate(promptInfo, cryptoObject);
            });
        } catch (Exception e) {
            Arrays.fill(pwBytes, (byte) 0);
            clearEnrollment();
            resolveFailure(call, CODE_ERROR, "Unable to initialize Android Keystore.");
        }
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        String status = queryBiometricStatus();
        if (!STATUS_AVAILABLE.equals(status)) {
            if (STATUS_NONE_ENROLLED.equals(status) && hasStoredBlob()) {
                clearEnrollment();
            }
            resolveFailure(call, status, null);
            return;
        }

        byte[] iv = loadIv();
        byte[] ciphertext = loadCiphertext();
        if (iv == null || ciphertext == null) {
            clearEnrollment();
            resolveFailure(call, STATUS_INVALIDATED, null);
            return;
        }

        Cipher cipher;
        try {
            SecretKey key = getBiometricKey();
            if (key == null) {
                clearEnrollment();
                resolveFailure(call, STATUS_INVALIDATED, null);
                return;
            }
            cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        } catch (KeyPermanentlyInvalidatedException | UnrecoverableKeyException e) {
            Arrays.fill(iv, (byte) 0);
            Arrays.fill(ciphertext, (byte) 0);
            clearEnrollment();
            resolveFailure(call, STATUS_INVALIDATED, "Fingerprint enrollment changed.");
            return;
        } catch (Exception e) {
            Arrays.fill(iv, (byte) 0);
            Arrays.fill(ciphertext, (byte) 0);
            resolveFailure(call, CODE_ERROR, "Unable to initialize biometric cipher.");
            return;
        } finally {
            Arrays.fill(iv, (byte) 0);
        }

        FragmentActivity activity = getActivity();
        if (activity == null) {
            Arrays.fill(ciphertext, (byte) 0);
            resolveFailure(call, CODE_ERROR, "Activity unavailable.");
            return;
        }

        final AtomicBoolean settled = new AtomicBoolean(false);
        BiometricPrompt.CryptoObject cryptoObject = new BiometricPrompt.CryptoObject(cipher);
        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock Pootu")
            .setSubtitle("Authenticate with your fingerprint")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Use master password")
            .setConfirmationRequired(false)
            .build();

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(activity, executor, new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    if (!settled.compareAndSet(false, true)) {
                        Arrays.fill(ciphertext, (byte) 0);
                        return;
                    }
                    byte[] plaintext = null;
                    try {
                        BiometricPrompt.CryptoObject authorized = result.getCryptoObject();
                        Cipher authedCipher = authorized != null ? authorized.getCipher() : null;
                        if (authedCipher == null) {
                            resolveFailure(call, CODE_ERROR, "Biometric cipher unavailable.");
                            return;
                        }
                        plaintext = authedCipher.doFinal(ciphertext);
                        String password = new String(plaintext, StandardCharsets.UTF_8);

                        JSObject ok = new JSObject();
                        ok.put("ok", true);
                        ok.put("password", password);
                        call.resolve(ok);
                    } catch (AEADBadTagException e) {
                        clearEnrollment();
                        resolveFailure(call, STATUS_INVALIDATED, "Stored biometric key is no longer valid.");
                    } catch (Exception e) {
                        resolveFailure(call, CODE_ERROR, "Biometric decryption failed.");
                    } finally {
                        Arrays.fill(ciphertext, (byte) 0);
                        if (plaintext != null) {
                            Arrays.fill(plaintext, (byte) 0);
                        }
                    }
                }

                @Override
                public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                    if (!settled.compareAndSet(false, true)) {
                        Arrays.fill(ciphertext, (byte) 0);
                        return;
                    }
                    Arrays.fill(ciphertext, (byte) 0);
                    resolveFailure(call, mapErrorCode(errorCode), null);
                }
            });
            prompt.authenticate(promptInfo, cryptoObject);
        });
    }

    @PluginMethod
    public void disable(PluginCall call) {
        clearEnrollment();
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("enrolled", false);
        call.resolve(res);
    }

    @PluginMethod
    public void openEnrollmentSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                intent = new Intent(Settings.ACTION_BIOMETRIC_ENROLL);
                intent.putExtra(
                    Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED,
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                );
            } else {
                intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception primary) {
            try {
                Intent fallback = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception secondary) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
            }
        }
    }

    private String queryBiometricStatus() {
        BiometricManager bm = BiometricManager.from(getContext());
        int code = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        switch (code) {
            case BiometricManager.BIOMETRIC_SUCCESS:
                return STATUS_AVAILABLE;
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED:
                return STATUS_NONE_ENROLLED;
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
                return STATUS_NO_HARDWARE;
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE:
                return STATUS_HW_UNAVAILABLE;
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED:
                return STATUS_SECURITY_UPDATE_REQUIRED;
            case BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED:
            default:
                return STATUS_UNSUPPORTED;
        }
    }

    private String mapErrorCode(int errorCode) {
        switch (errorCode) {
            case BiometricPrompt.ERROR_NEGATIVE_BUTTON:
            case BiometricPrompt.ERROR_USER_CANCELED:
            case BiometricPrompt.ERROR_CANCELED:
                return CODE_CANCELED;
            case BiometricPrompt.ERROR_LOCKOUT:
                return CODE_LOCKOUT;
            case BiometricPrompt.ERROR_LOCKOUT_PERMANENT:
                return CODE_LOCKOUT_PERMANENT;
            case BiometricPrompt.ERROR_NO_BIOMETRICS:
                return STATUS_NONE_ENROLLED;
            case BiometricPrompt.ERROR_HW_NOT_PRESENT:
                return STATUS_NO_HARDWARE;
            case BiometricPrompt.ERROR_HW_UNAVAILABLE:
                return STATUS_HW_UNAVAILABLE;
            default:
                return CODE_ERROR;
        }
    }

    private SecretKey generateBiometricKey() throws Exception {
        KeyGenerator keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }

        keyGen.init(builder.build());
        return keyGen.generateKey();
    }

    private SecretKey getBiometricKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        return (SecretKey) ks.getKey(KEY_ALIAS, null);
    }

    private boolean hasKeystoreKey() {
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            return ks.containsAlias(KEY_ALIAS);
        } catch (Exception e) {
            return false;
        }
    }

    private void deleteKeystoreKey() {
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (ks.containsAlias(KEY_ALIAS)) {
                ks.deleteEntry(KEY_ALIAS);
            }
        } catch (Exception ignored) {
            // Best effort cleanup
        }
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private void saveBlob(byte[] iv, byte[] ciphertext) {
        prefs()
            .edit()
            .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .putString(PREF_CIPHERTEXT, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
            .apply();
    }

    private boolean hasStoredBlob() {
        SharedPreferences p = prefs();
        String iv = p.getString(PREF_IV, null);
        String ct = p.getString(PREF_CIPHERTEXT, null);
        return iv != null && !iv.isEmpty() && ct != null && !ct.isEmpty();
    }

    private byte[] loadIv() {
        String iv = prefs().getString(PREF_IV, null);
        if (iv == null || iv.isEmpty()) return null;
        try {
            return Base64.decode(iv, Base64.NO_WRAP);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private byte[] loadCiphertext() {
        String ct = prefs().getString(PREF_CIPHERTEXT, null);
        if (ct == null || ct.isEmpty()) return null;
        try {
            return Base64.decode(ct, Base64.NO_WRAP);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private void clearEnrollment() {
        deleteKeystoreKey();
        prefs().edit().remove(PREF_IV).remove(PREF_CIPHERTEXT).commit();
    }

    private void resolveFailure(PluginCall call, String code, String message) {
        JSObject res = new JSObject();
        res.put("ok", false);
        res.put("code", code);
        if (message != null && !message.isEmpty()) {
            res.put("message", message);
        }
        call.resolve(res);
    }
}
