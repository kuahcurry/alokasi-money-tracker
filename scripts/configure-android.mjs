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

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("[configure-android] AndroidManifest.xml configured.");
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
