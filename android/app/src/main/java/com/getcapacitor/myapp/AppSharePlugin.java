package com.getcapacitor.myapp;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "AppShare")
public class AppSharePlugin extends Plugin {

    private static final String SHARED_APK_FILENAME = "Hisabat-Salla.apk";

    @PluginMethod
    public void shareApk(PluginCall call) {
        final Context context = getContext();
        final Activity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("Activity not available");
            return;
        }

        new Thread(() -> {
            try {
                String sourceApkPath = context.getApplicationInfo().sourceDir;
                if (sourceApkPath == null || sourceApkPath.isEmpty()) {
                    call.reject("Source APK path not found");
                    return;
                }

                File sourceFile = new File(sourceApkPath);
                if (!sourceFile.exists() || !sourceFile.isFile()) {
                    call.reject("Installed APK file not accessible");
                    return;
                }

                File cacheDir = context.getCacheDir();
                File destFile = new File(cacheDir, SHARED_APK_FILENAME);

                boolean needsCopy =
                    !destFile.exists() ||
                    destFile.length() != sourceFile.length() ||
                    destFile.lastModified() < sourceFile.lastModified();

                if (needsCopy) {
                    File tmpFile = new File(cacheDir, SHARED_APK_FILENAME + ".tmp");
                    try (
                        InputStream in = new FileInputStream(sourceFile);
                        OutputStream out = new FileOutputStream(tmpFile)
                    ) {
                        byte[] buffer = new byte[65536];
                        int bytesRead;
                        while ((bytesRead = in.read(buffer)) != -1) {
                            out.write(buffer, 0, bytesRead);
                        }
                        out.flush();
                    }
                    if (destFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        destFile.delete();
                    }
                    if (!tmpFile.renameTo(destFile)) {
                        call.reject("Failed to prepare APK file for sharing");
                        return;
                    }
                }

                String authority = context.getPackageName() + ".fileprovider";
                Uri apkUri = FileProvider.getUriForFile(context, authority, destFile);

                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("application/vnd.android.package-archive");
                shareIntent.putExtra(Intent.EXTRA_STREAM, apkUri);
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, "تطبيق حسابات سلة");
                shareIntent.putExtra(
                    Intent.EXTRA_TEXT,
                    "تطبيق حسابات سلة — إدارة حسابات المتجر الإلكتروني (ملف التثبيت APK)"
                );
                shareIntent.setClipData(ClipData.newRawUri(SHARED_APK_FILENAME, apkUri));
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(shareIntent, "مشاركة التطبيق (APK)");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                activity.runOnUiThread(() -> {
                    if (activity.isFinishing()) {
                        call.reject("Activity is closing");
                        return;
                    }
                    try {
                        activity.startActivity(chooser);
                        JSObject res = new JSObject();
                        res.put("shared", true);
                        res.put("fileName", SHARED_APK_FILENAME);
                        call.resolve(res);
                    } catch (Exception e) {
                        call.reject("Failed to open share chooser: " + e.getMessage(), e);
                    }
                });
            } catch (Exception e) {
                call.reject("Failed to share APK: " + e.getMessage(), e);
            }
        }).start();
    }
}
