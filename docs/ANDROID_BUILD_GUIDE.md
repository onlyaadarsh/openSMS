# Android Build & Local Run Guide

This guide covers every workflow for running **openSMS** locally on Android emulators/devices, building standalone `.apk` and `.aab` binaries with Gradle, and building via **EAS (Expo Application Services)**.

---

## 1. Environment & SDK Configuration

Because `modules/android-ingest` implements real Android Kotlin receivers and services (`SmsBroadcastReceiver`, `SpendNotificationListener`, and `content://sms/inbox` backfill queries), native Android compilation uses the following versions configured via `expo-build-properties` in `app.json`:

- **Package ID:** `dev.opensms.app`
- **`compileSdkVersion`:** `37`
- **`targetSdkVersion`:** `36`
- **`buildToolsVersion`:** `36.0.0`
- **Minification & Resource Shrinking (Release):** Enabled (`R8` + `shrinkResources`)
- **Backup Policy:** `android:allowBackup="false"` enforced by `plugins/withAndroidPrivacy.js`

Make sure your local Android SDK (`$ANDROID_HOME`, typically `~/Library/Android/sdk` on macOS) has:
- `platforms;android-37.0` (or let Gradle auto-download it on first build)
- `build-tools;36.0.0`
- `platform-tools` (`adb`)
- `ndk;27.1.12297006`
- Java JDK 21 (`java -version`)

---

## 2. Running Locally on Android (Development Build)

### Option A: Android Emulator or USB Device (Full Build + Metro)

```bash
# Optional if native files or plugins changed:
npm run prebuild:android

# Build debug APK, install on device/emulator, and launch Metro:
npm run android
```

To explicitly pick a connected physical Android phone (with USB Debugging enabled):

```bash
npm run android:device
```

Verify your device or emulator is visible to ADB first if needed:

```bash
adb devices
```

### Option B: Fast JS Iteration (Dev Client Already Installed)

Once the development build APK is installed on your phone or emulator, you do not need to rebuild Gradle on JS/TS edits—just start Metro with a clean cache:

```bash
npm run start:dev
```

### Option C: Local Release Mode on Connected Device

To test R8-minified release behavior directly on a connected phone/emulator:

```bash
npm run android:release
```

---

## 3. Building Standalone Android Binaries Locally (Gradle)

Ensure `android/` exists (`npm run prebuild:android` if running on a fresh clone), then build directly with Gradle:

### Release APK (Sideload / Direct Share)

```bash
npm run android:apk
```
Output:
```text
android/app/build/outputs/apk/release/app-release.apk
```

### Debug APK

```bash
npm run android:apk:debug
```
Output:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```

### Release App Bundle (Google Play Store `.aab`)

```bash
npm run android:aab
```
Output:
```text
android/app/build/outputs/bundle/release/app-release.aab
```

> **Release Signing Note:** By default, Expo prebuild configures `release` builds in `android/app/build.gradle` with `signingConfigs.debug` so local `assembleRelease` builds work immediately. Before uploading `.aab` to Google Play, configure a production upload keystore in `android/app/build.gradle` (or let EAS manage credentials remotely via `eas build`).

---

## 4. Building with EAS (Expo Application Services)

Project ownership and EAS link are configured in `app.json` (`extra.eas.projectId`) and `eas.json`.

### Available Profiles in `eas.json`

- `development`: Builds `expo-dev-client` `.apk` for internal testing with native Kotlin bridge.
- `preview`: Builds standalone internal distribution `.apk`.
- `production`: Builds Play Store `.aab` with `autoIncrement: true`.

### Commands

```bash
# Ensure EAS CLI is authenticated
eas login
eas whoami

# Cloud builds on EAS servers
npm run eas:dev         # Development client APK
npm run eas:apk         # Preview APK
npm run eas:aab         # Production AAB

# Local EAS build on your machine
npm run eas:local:apk
```

---

## 5. Testing Native Permissions & SMS/Notification Ingestion

After installing the Android development or release build on a device/emulator:

1. Complete the 3-step onboarding and review the built-in **Prominent Disclosure** screen (`src/app/onboarding.tsx`) or revisit **Settings → Permissions & Default SMS** (`src/app/settings/permissions.tsx`).
2. Set openSMS as your **Default SMS App** (or grant `READ_SMS`, `RECEIVE_SMS`, `SEND_SMS`, and `READ_CONTACTS`).
3. Tap **Sync Past SMS** to import standard Android SMS & MMS inbox/sent history.
4. Enable **Notification Access** for **openSMS Local Spend Listener** to capture live GPay, PhonePe, Paytm, and banking app notifications.
5. On an emulator, inject simulated incoming SMS via **Extended Controls → Phone → SMS** or compose/reply directly in the app.

---

## 6. Troubleshooting

- **Metro cache / missing module after installing packages:**
  Run `npx expo start -c` (or `npm run start:dev`) to clear Metro transform caches.
- **Native Kotlin changes didn't appear after Fast Refresh:**
  Kotlin/manifest edits in `modules/android-ingest/` require rebuilding the native binary (`npm run android` or `npm run android:apk`).
- **Prebuild state out of sync after changing `app.json` plugins:**
  Run `npm run prebuild:android:clean` and then `npm run android`.
- **Clean Gradle caches inside project:**
  Run `npm run android:clean`.
- **Web SQLite (`wa-sqlite.wasm`) error:**
  Ensure you run via `npx expo start --web -c`; `metro.config.js` already adds `'wasm'` to `assetExts` and configures `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`.
