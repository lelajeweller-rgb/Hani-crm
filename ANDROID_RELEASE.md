# HANI CRM — Capacitor Android Release

This project keeps the existing React/Vite CRM and Firebase Authentication/Firestore implementation. Capacitor wraps the built web app in a native Android shell.

## Android setup

Requirements: Node.js compatible with this Vite project, Android Studio, Android SDK, and a Java runtime managed by Android Studio. See the [Capacitor Android guide](https://capacitorjs.com/docs/android).

1. Install dependencies: `npm install`
2. Create the native Android project once: `npm run android:add`
3. Build and sync web assets: `npm run android:sync`
4. Open Android Studio: `npm run android:open`
5. Build a signed APK using Android Studio **Build → Generate Signed Bundle / APK → APK → Release**. Keep the keystore and passwords private and backed up.

CLI release option after a keystore is configured: `npm run android:release` (supply signing configuration securely; never commit keystore files or passwords).

## Firebase Authentication note

The existing Firebase Auth provider uses `signInWithPopup`, which is designed for browser popup flows. A native Android WebView may block or fail this flow. Before distributing the APK, test Google sign-in on a physical Android device. If it fails, integrate the official Capacitor Firebase Authentication native Google sign-in flow while retaining Firebase Auth users, UID, email verification checks, and the current Firestore rules/data model. Configure Android SHA-1/SHA-256 fingerprints and the Android OAuth client in Firebase/Google Cloud. Do not put service-account credentials or signing secrets in the repository.

## App identity

Current Android application ID: `com.hanicrm.app`. Confirm this identifier before publishing; changing it later creates a different Android app identity.

## Release checks

- Verify Google sign-in, sign-out, and persisted auth state on a real device.
- Verify verified-email gating and owner-scoped Firestore reads/writes.
- Verify offline/local storage behavior and cloud sync after reconnecting.
- Test customer, ledger, due list, daily balance, reminders, and export flows.
- Increment Android versionCode/versionName for every update.
- Never commit `.jks`, `.keystore`, passwords, or Firebase Admin/service-account keys.
