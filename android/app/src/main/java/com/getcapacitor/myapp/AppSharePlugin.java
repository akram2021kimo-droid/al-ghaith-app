package com.getcapacitor.myapp;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "AppShare")
public class AppSharePlugin extends Plugin {

    private static final String SHARED_APK_FILENAME = "Hisabat-Salla.apk";
    private static final String UPDATE_APK_FILENAME = "Hisabat-Salla-update.apk";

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

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String downloadUrl = call.getString("url", "");
        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("Invalid HTTPS download URL");
            return;
        }

        final Context context = getContext();
        final Activity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("Activity not available");
            return;
        }

        new Thread(() -> {
            File cacheDir = context.getCacheDir();
            File destFile = new File(cacheDir, UPDATE_APK_FILENAME);
            File tmpFile = new File(cacheDir, UPDATE_APK_FILENAME + ".part");
            HttpURLConnection conn = null;

            try {
                String currentUrl = downloadUrl;
                int redirects = 0;
                while (true) {
                    if (conn != null) {
                        conn.disconnect();
                    }
                    URL parsedUrl = new URL(currentUrl);
                    conn = (HttpURLConnection) parsedUrl.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(45000);
                    conn.setRequestProperty("User-Agent", "HisabatSalla-AndroidUpdater/1.0");
                    conn.connect();

                    int code = conn.getResponseCode();
                    if (
                        code == HttpURLConnection.HTTP_MOVED_PERM ||
                        code == HttpURLConnection.HTTP_MOVED_TEMP ||
                        code == HttpURLConnection.HTTP_SEE_OTHER ||
                        code == 307 ||
                        code == 308
                    ) {
                        if (redirects >= 8) {
                            call.reject("Too many redirects while downloading update");
                            return;
                        }
                        String location = conn.getHeaderField("Location");
                        if (location == null || location.isEmpty()) {
                            call.reject("Invalid redirect location");
                            return;
                        }
                        URL nextUrl = new URL(parsedUrl, location);
                        if (!"https".equalsIgnoreCase(nextUrl.getProtocol())) {
                            call.reject("Insecure redirect URL rejected");
                            return;
                        }
                        currentUrl = nextUrl.toString();
                        redirects++;
                        continue;
                    }

                    if (code < 200 || code >= 300) {
                        call.reject("HTTP " + code + " while downloading update");
                        return;
                    }
                    break;
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0;
                int lastReportedPct = -1;
                long lastNotifyTime = 0L;

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    OutputStream out = new FileOutputStream(tmpFile)
                ) {
                    byte[] buffer = new byte[32768];
                    int bytesRead;
                    boolean checkedMagic = false;

                    while ((bytesRead = in.read(buffer)) != -1) {
                        if (!checkedMagic && bytesRead >= 2) {
                            if (buffer[0] != 0x50 || buffer[1] != 0x4B) {
                                call.reject("Downloaded file is not a valid APK package");
                                return;
                            }
                            checkedMagic = true;
                        }
                        out.write(buffer, 0, bytesRead);
                        downloadedBytes += bytesRead;

                        long now = System.currentTimeMillis();
                        int pct = totalBytes > 0
                            ? (int) Math.min(100, (downloadedBytes * 100L) / totalBytes)
                            : -1;
                        if ((pct != lastReportedPct && pct >= 0) || now - lastNotifyTime >= 250L) {
                            lastReportedPct = pct;
                            lastNotifyTime = now;
                            JSObject progress = new JSObject();
                            progress.put("progress", pct);
                            progress.put("downloadedBytes", downloadedBytes);
                            progress.put("totalBytes", totalBytes);
                            notifyListeners("apkDownloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                if (tmpFile.length() < 100_000L) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                    call.reject("Downloaded APK is incomplete");
                    return;
                }

                if (destFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    destFile.delete();
                }
                if (!tmpFile.renameTo(destFile)) {
                    call.reject("Failed to save update APK");
                    return;
                }

                JSObject doneProgress = new JSObject();
                doneProgress.put("progress", 100);
                doneProgress.put("downloadedBytes", destFile.length());
                doneProgress.put("totalBytes", destFile.length());
                notifyListeners("apkDownloadProgress", doneProgress);

                launchPackageInstaller(call, context, activity, destFile);
            } catch (Exception e) {
                if (tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                call.reject("Failed to download update: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }).start();
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        final Context context = getContext();
        final Activity activity = getActivity();
        if (context == null || activity == null) {
            call.reject("Activity not available");
            return;
        }
        File destFile = new File(context.getCacheDir(), UPDATE_APK_FILENAME);
        if (!destFile.exists() || destFile.length() < 100_000L) {
            call.reject("Update APK not downloaded yet");
            return;
        }
        launchPackageInstaller(call, context, activity, destFile);
    }

    private void launchPackageInstaller(
        PluginCall call,
        Context context,
        Activity activity,
        File apkFile
    ) {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing()) {
                call.reject("Activity is closing");
                return;
            }
            try {
                if (
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    !context.getPackageManager().canRequestPackageInstalls()
                ) {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + context.getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(permIntent);
                    JSObject res = new JSObject();
                    res.put("status", "permission_required");
                    res.put("fileReady", true);
                    call.resolve(res);
                    return;
                }

                String authority = context.getPackageName() + ".fileprovider";
                Uri apkUri = FileProvider.getUriForFile(context, authority, apkFile);

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );
                activity.startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("status", "installer_opened");
                res.put("fileReady", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to open package installer: " + e.getMessage(), e);
            }
        });
    }
}
