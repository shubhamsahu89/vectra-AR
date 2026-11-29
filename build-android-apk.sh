#!/usr/bin/env bash
set -e

echo "====================================================="
echo "  VECTRA AR — Android Mobile APK Builder (Capacitor) "
echo "====================================================="

echo "[1/3] Installing dependencies and building production web bundle..."
npm install --legacy-peer-deps
npm run build

echo "[2/3] Syncing web bundle to Android platform..."
npx cap sync android

echo "[4/4] Compiling Android APK via Gradle..."
cd android
chmod +x gradlew
./gradlew assembleDebug

echo "====================================================="
echo "  SUCCESS! APK built at:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
echo "====================================================="
