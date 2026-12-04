import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const androidDir = path.join(rootDir, "android");
const manifestPath = path.join(androidDir, "app", "src", "main", "AndroidManifest.xml");
const buildGradlePath = path.join(androidDir, "app", "build.gradle");
const keystorePropsPath = path.join(androidDir, "keystore.properties");

if (!fs.existsSync(androidDir)) {
  console.log("[configure-android] android/ directory not found, skipping.");
  process.exit(0);
}

// 1. Configure AndroidManifest.xml permissions & speech recognizer query
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, "utf8");

  const permissions = [
    "android.permission.INTERNET",
    "android.permission.CAMERA",
    "android.permission.RECORD_AUDIO",
    "android.permission.USE_BIOMETRIC",
    "android.permission.USE_FINGERPRINT",
    "android.permission.VIBRATE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.REQUEST_INSTALL_PACKAGES",
  ];

  const missingPerms = permissions
    .filter((p) => !manifest.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`);

  if (missingPerms.length > 0) {
    manifest = manifest.replace(
      "<application",
      `${missingPerms.join("\n")}\n\n    <application`
    );
  }

  if (!manifest.includes("android.speech.RecognitionService")) {
    const queryBlock = [
      "    <queries>",
      "        <intent>",
      '            <action android:name="android.speech.RecognitionService" />',
      "        </intent>",
      "    </queries>",
    ].join("\n");

    manifest = manifest.replace(
      "<application",
      `${queryBlock}\n\n    <application`
    );
  }

  if (!manifest.includes('android:scheme="alokasi"')) {
    const deepLinkFilter = [
      "            <intent-filter>",
      '                <action android:name="android.intent.action.VIEW" />',
      '                <category android:name="android.intent.category.DEFAULT" />',
      '                <category android:name="android.intent.category.BROWSABLE" />',
      '                <data android:scheme="alokasi" />',
      "            </intent-filter>",
    ].join("\n");
    manifest = manifest.replace("</activity>", `${deepLinkFilter}\n        </activity>`);
  }

  if (!manifest.includes("android.intent.action.SEND")) {
    const shareFilter = [
      "            <intent-filter>",
      '                <action android:name="android.intent.action.SEND" />',
      '                <category android:name="android.intent.category.DEFAULT" />',
      '                <data android:mimeType="image/*" />',
      "            </intent-filter>",
    ].join("\n");
    manifest = manifest.replace("</activity>", `${shareFilter}\n        </activity>`);
  }

  if (!manifest.includes("android.app.shortcuts")) {
    const shortcutMeta = [
      "            <meta-data",
      '                android:name="android.app.shortcuts"',
      '                android:resource="@xml/shortcuts" />',
    ].join("\n");
    manifest = manifest.replace("</activity>", `${shortcutMeta}\n        </activity>`);
  }

  if (!manifest.includes("QuickAddWidgetProvider")) {
    const widgetReceiver = [
      "        <receiver",
      '            android:name=".QuickAddWidgetProvider"',
      '            android:exported="true"',
      '            android:label="@string/widget_quick_add_title">',
      "            <intent-filter>",
      '                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />',
      "            </intent-filter>",
      "            <meta-data",
      '                android:name="android.appwidget.provider"',
      '                android:resource="@xml/widget_quick_add_info" />',
      "        </receiver>",
    ].join("\n");
    manifest = manifest.replace("</application>", `${widgetReceiver}\n    </application>`);
  }

  if (!manifest.includes("UpdateFileProvider")) {
    const providerBlock = [
      "        <provider",
      '            android:name=".UpdateFileProvider"',
      '            android:authorities="${applicationId}.updateprovider"',
      '            android:exported="false"',
      '            android:grantUriPermissions="true">',
      "            <meta-data",
      '                android:name="android.support.FILE_PROVIDER_PATHS"',
      '                android:resource="@xml/update_file_paths" />',
      "        </provider>",
    ].join("\n");
    manifest = manifest.replace("</application>", `${providerBlock}\n    </application>`);
  }

  if (manifest.includes('android:allowBackup="true"')) {
    manifest = manifest.replace('android:allowBackup="true"', 'android:allowBackup="false"');
  } else if (!manifest.includes("android:allowBackup")) {
    manifest = manifest.replace("<application", '<application\n        android:allowBackup="false"');
  }

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("[configure-android] AndroidManifest.xml configured.");

  const mainDir = manifestPath.replace(/[/\\]AndroidManifest\.xml$/, "");
  writeQuickAddWidgetResources(mainDir);
}

function writeQuickAddWidgetResources(mainDir) {
  const files = {
    "res/values/ic_launcher_background.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#000000</color>
</resources>
`,
    "res/drawable/ic_launcher_foreground.xml": `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="192"
    android:viewportHeight="192">
    <group
        android:pivotX="96"
        android:pivotY="96"
        android:scaleX="0.72"
        android:scaleY="0.72">
        <path
            android:pathData="M96,44 A52,52 0 1,0 96,148 A52,52 0 1,0 96,44 Z"
            android:strokeColor="#1A1A20"
            android:strokeWidth="18" />
        <path
            android:pathData="M96,44 A52,52 0 1,1 44,96"
            android:strokeColor="#10B981"
            android:strokeLineCap="round"
            android:strokeWidth="18" />
        <path
            android:pathData="M44,96 A52,52 0 0,1 78.5,47"
            android:strokeColor="#3B82F6"
            android:strokeLineCap="round"
            android:strokeWidth="18" />
        <path
            android:fillColor="#F4F4F6"
            android:pathData="M96,84 A12,12 0 1,0 96,108 A12,12 0 1,0 96,84 Z" />
    </group>
</vector>
`,
    "res/mipmap-anydpi-v26/ic_launcher.xml": `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
    "res/mipmap-anydpi-v26/ic_launcher_round.xml": `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
    "res/values/alokasi_strings.xml": `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="shortcut_quick_add_short">Quick Add</string>
    <string name="shortcut_quick_add_long">Log Expense (+ Rp)</string>
    <string name="widget_quick_add_title">Alokasi Quick Add</string>
    <string name="widget_quick_add_subtitle">Tap to log Rp</string>
    <string name="widget_quick_add_badge">+ Rp</string>
</resources>
`,
    "res/drawable/widget_alokasi_bg.xml": `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#0A0A0A" />
    <stroke android:width="1dp" android:color="#27272A" />
    <corners android:radius="20dp" />
</shape>
`,
    "res/drawable/widget_alokasi_btn.xml": `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#10B981" />
    <corners android:radius="14dp" />
</shape>
`,
    "res/layout/widget_quick_add.xml": `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_alokasi_bg"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:padding="12dp">

    <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:background="@drawable/widget_alokasi_btn"
        android:paddingLeft="12dp"
        android:paddingTop="8dp"
        android:paddingRight="12dp"
        android:paddingBottom="8dp"
        android:text="@string/widget_quick_add_badge"
        android:textColor="#000000"
        android:textSize="14sp"
        android:textStyle="bold" />

    <LinearLayout
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_marginStart="10dp"
        android:layout_weight="1"
        android:orientation="vertical">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:maxLines="1"
            android:text="@string/shortcut_quick_add_short"
            android:textColor="#F4F4F5"
            android:textSize="14sp"
            android:textStyle="bold" />

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:maxLines="1"
            android:text="@string/widget_quick_add_subtitle"
            android:textColor="#A1A1AA"
            android:textSize="11sp" />
    </LinearLayout>
</LinearLayout>
`,
    "res/xml/widget_quick_add_info.xml": `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:initialLayout="@layout/widget_quick_add"
    android:minWidth="110dp"
    android:minHeight="40dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="2"
    android:targetCellHeight="1"
    android:updatePeriodMillis="0"
    android:widgetCategory="home_screen" />
`,
    "res/xml/shortcuts.xml": `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutId="quick_add"
        android:shortcutLongLabel="@string/shortcut_quick_add_long"
        android:shortcutShortLabel="@string/shortcut_quick_add_short">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="alokasi://add"
            android:targetClass="app.alokasi.tracker.MainActivity"
            android:targetPackage="app.alokasi.tracker" />
    </shortcut>
</shortcuts>
`,
    "res/xml/update_file_paths.xml": `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="apk_updates" path="updates/" />
</paths>
`,
    "java/app/alokasi/tracker/UpdateFileProvider.java": `package app.alokasi.tracker;

import androidx.core.content.FileProvider;

public class UpdateFileProvider extends FileProvider {
}
`,
    "java/app/alokasi/tracker/MainActivity.java": `package app.alokasi.tracker;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        AppUpdaterPlugin.handleSharedIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        AppUpdaterPlugin.handleSharedIntent(this, intent);
    }
}
`,
    "java/app/alokasi/tracker/AppUpdaterPlugin.java": `package app.alokasi.tracker;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final Object SHARED_LOCK = new Object();
    private static volatile AppUpdaterPlugin activeInstance;
    private static volatile JSObject pendingSharedReceipt = null;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static void handleSharedIntent(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        String mime = intent.getType();
        if (mime == null || !mime.startsWith("image/")) return;

        @SuppressWarnings("deprecation")
        Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (streamUri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0) {
            streamUri = intent.getClipData().getItemAt(0).getUri();
        }
        if (streamUri == null) return;

        intent.setAction(null);
        final Context appCtx = context.getApplicationContext();
        final Uri targetUri = streamUri;

        new Thread(() -> {
            try {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                try (InputStream boundsStream = appCtx.getContentResolver().openInputStream(targetUri)) {
                    if (boundsStream == null) return;
                    BitmapFactory.decodeStream(boundsStream, null, bounds);
                }
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return;

                int inSampleSize = 1;
                while ((bounds.outWidth / (inSampleSize * 2)) >= 1280
                    || (bounds.outHeight / (inSampleSize * 2)) >= 2600) {
                    if ((bounds.outWidth / (inSampleSize * 2)) < 900) break;
                    inSampleSize *= 2;
                }

                BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                decodeOpts.inSampleSize = inSampleSize;
                Bitmap decoded;
                try (InputStream imgStream = appCtx.getContentResolver().openInputStream(targetUri)) {
                    if (imgStream == null) return;
                    decoded = BitmapFactory.decodeStream(imgStream, null, decodeOpts);
                }
                if (decoded == null) return;

                int w = decoded.getWidth();
                int h = decoded.getHeight();
                float scale = Math.min(
                    w > 1280 ? 1280f / w : 1f,
                    h > 2400 ? 2400f / h : 1f
                );
                Bitmap finalBitmap = decoded;
                if (scale < 1f) {
                    int targetW = Math.max(1, Math.round(w * scale));
                    int targetH = Math.max(1, Math.round(h * scale));
                    finalBitmap = Bitmap.createScaledBitmap(decoded, targetW, targetH, true);
                    if (finalBitmap != decoded) {
                        decoded.recycle();
                    }
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                finalBitmap.compress(Bitmap.CompressFormat.JPEG, 82, baos);
                finalBitmap.recycle();

                String base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                JSObject payload = new JSObject();
                payload.put("base64", base64);
                payload.put("mimeType", "image/jpeg");
                payload.put("dataUrl", "data:image/jpeg;base64," + base64);
                payload.put("receivedAt", System.currentTimeMillis());

                synchronized (SHARED_LOCK) {
                    pendingSharedReceipt = payload;
                }
                AppUpdaterPlugin instance = activeInstance;
                if (instance != null) {
                    instance.emitSharedReceipt(payload);
                }
            } catch (Exception ignored) {
                // Ignore unreadable shared image URI
            }
        }).start();
    }

    private void emitSharedReceipt(JSObject payload) {
        notifyListeners("sharedReceipt", payload);
    }

    @PluginMethod
    public void consumePendingSharedReceipt(PluginCall call) {
        JSObject receipt;
        synchronized (SHARED_LOCK) {
            receipt = pendingSharedReceipt;
            pendingSharedReceipt = null;
        }
        JSObject ret = new JSObject();
        if (receipt != null) {
            ret.put("receipt", receipt);
        }
        call.resolve(ret);
    }

    private static boolean isAllowedHost(String host) {
        if (host == null) return false;
        String lower = host.toLowerCase();
        return lower.equals("github.com")
            || lower.endsWith(".github.com")
            || lower.endsWith(".githubusercontent.com");
    }

    @PluginMethod
    public void getBuildInfo(PluginCall call) {
        boolean isDebugBuild = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        boolean canInstallPackages = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || getContext().getPackageManager().canRequestPackageInstalls();
        String versionName = "";
        try {
            versionName = getContext()
                .getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0)
                .versionName;
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("isDebugBuild", isDebugBuild);
        ret.put("canInstallPackages", canInstallPackages);
        ret.put("versionName", versionName != null ? versionName : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void shareBackupToDrive(PluginCall call) {
        String json = call.getString("json");
        String rawName = call.getString("filename", "alokasi-backup.json");
        if (json == null || json.isEmpty()) {
            call.reject("Missing backup JSON payload");
            return;
        }
        String safeName = (rawName != null ? rawName : "alokasi-backup.json")
            .replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safeName.endsWith(".json")) {
            safeName = safeName + ".json";
        }
        try {
            File updatesDir = new File(getContext().getCacheDir(), "updates");
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                throw new IllegalStateException("Could not create share directory");
            }
            File outFile = new File(updatesDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(json.getBytes(StandardCharsets.UTF_8));
                fos.flush();
            }
            Uri contentUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".updateprovider",
                outFile
            );
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("application/json");
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, "Backup to Google Drive");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("shared", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Could not share backup");
        }
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("Missing APK download URL");
            return;
        }

        URI initialUri;
        try {
            initialUri = URI.create(rawUrl.trim());
        } catch (Exception e) {
            call.reject("Invalid APK URL");
            return;
        }

        if (!"https".equalsIgnoreCase(initialUri.getScheme()) || !isAllowedHost(initialUri.getHost())) {
            call.reject("APK download URL must be HTTPS on GitHub");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(permIntent);

            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            InputStream in = null;
            FileOutputStream out = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IllegalStateException("Could not create updates cache directory");
                }
                File apkFile = new File(updatesDir, "alokasi-update.apk");
                if (apkFile.exists()) {
                    apkFile.delete();
                }

                String currentUrl = initialUri.toString();
                int hops = 0;
                while (hops < 8) {
                    URI stepUri = URI.create(currentUrl);
                    if (!"https".equalsIgnoreCase(stepUri.getScheme()) || !isAllowedHost(stepUri.getHost())) {
                        throw new SecurityException("Blocked redirect to untrusted host");
                    }
                    URL url = stepUri.toURL();
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "Alokasi-Android-Updater");

                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (location == null || location.isEmpty()) {
                            throw new IllegalStateException("Redirect without Location header");
                        }
                        currentUrl = stepUri.resolve(location).toString();
                        hops++;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        throw new IllegalStateException("Download failed with HTTP " + code);
                    }
                    break;
                }

                if (conn == null) {
                    throw new IllegalStateException("Too many redirects while downloading APK");
                }

                long totalBytes = conn.getContentLengthLong();
                in = new BufferedInputStream(conn.getInputStream());
                out = new FileOutputStream(apkFile);
                byte[] buffer = new byte[16384];
                long downloaded = 0;
                long lastEmit = 0;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    downloaded += read;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit >= 120) {
                        lastEmit = now;
                        emitProgress(downloaded, totalBytes);
                    }
                }
                out.flush();
                out.close();
                out = null;
                in.close();
                in = null;
                conn.disconnect();
                conn = null;

                if (!apkFile.exists() || apkFile.length() == 0) {
                    throw new IllegalStateException("Downloaded APK file is empty");
                }

                emitProgress(downloaded, totalBytes > 0 ? totalBytes : downloaded);

                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".updateprovider",
                    apkFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getContext().startActivity(installIntent);

                JSObject ret = new JSObject();
                ret.put("status", "installer_opened");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "APK download failed");
            } finally {
                try { if (out != null) out.close(); } catch (Exception ignored) {}
                try { if (in != null) in.close(); } catch (Exception ignored) {}
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void emitProgress(long downloadedBytes, long totalBytes) {
        int pct = totalBytes > 0
            ? (int) Math.min(100, Math.round((downloadedBytes * 100.0) / totalBytes))
            : -1;
        JSObject payload = new JSObject();
        payload.put("progress", pct);
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }
}
`,
    "java/app/alokasi/tracker/QuickAddWidgetProvider.java": `package app.alokasi.tracker;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

public class QuickAddWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("alokasi://add"), context, MainActivity.class);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(context, appWidgetId, intent, flags);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);
            views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);
            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
`,
  };

  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = `${mainDir}/${relPath}`;
    fs.mkdirSync(fullPath.replace(/[/\\][^/\\]+$/, ""), { recursive: true });
    fs.writeFileSync(fullPath, content, "utf8");
  }
  console.log("[configure-android] Quick-Add widget & app shortcut resources generated.");
}

// 2. Configure versionCode, versionName, and optional release keystore signing
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, "utf8");

  const versionCode = process.env.ANDROID_VERSION_CODE || "1";
  const versionName = process.env.ANDROID_VERSION_NAME || "0.1.7";

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(
    /versionName\s+"[^"]+"/,
    `versionName "${versionName}"`
  );

  if (fs.existsSync(keystorePropsPath)) {
    if (!gradle.includes("keystoreProperties")) {
      const propsLoader = [
        "def keystorePropertiesFile = rootProject.file('keystore.properties')",
        "def keystoreProperties = new Properties()",
        "if (keystorePropertiesFile.exists()) {",
        "    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))",
        "}",
        "",
      ].join("\n");

      gradle = propsLoader + gradle;
    }

    if (!gradle.includes("signingConfigs")) {
      const signingBlock = [
        "    signingConfigs {",
        "        release {",
        "            if (keystoreProperties['storeFile']) {",
        "                storeFile file(keystoreProperties['storeFile'])",
        "                storePassword keystoreProperties['storePassword']",
        "                keyAlias keystoreProperties['keyAlias']",
        "                keyPassword keystoreProperties['keyPassword']",
        "            }",
        "        }",
        "    }",
        "    buildTypes {",
      ].join("\n");

      gradle = gradle.replace(/\s+buildTypes\s*\{/, `\n${signingBlock}`);
    }

    if (!gradle.includes("signingConfig signingConfigs.release")) {
      gradle = gradle.replace(
        /(buildTypes\s*\{\s*release\s*\{)/,
        "$1\n            signingConfig signingConfigs.release"
      );
    }
    console.log("[configure-android] Release keystore signing enabled.");
  }

  fs.writeFileSync(buildGradlePath, gradle, "utf8");
  console.log(
    `[configure-android] build.gradle updated (versionCode=${versionCode}, versionName=${versionName}).`
  );
}
