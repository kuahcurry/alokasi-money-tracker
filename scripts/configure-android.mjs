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

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("[configure-android] AndroidManifest.xml configured.");

  const mainDir = manifestPath.replace(/[/\\]AndroidManifest\.xml$/, "");
  writeQuickAddWidgetResources(mainDir);
}

function writeQuickAddWidgetResources(mainDir) {
  const files = {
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
  const versionName = process.env.ANDROID_VERSION_NAME || "1.0.0";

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
