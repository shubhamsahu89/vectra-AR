#!/usr/bin/env bash
set -e

echo "====================================================="
echo "  VECTRA AR — Android Mobile APK Builder (Capacitor) "
echo "====================================================="

echo "[1/4] Installing dependencies and building production web bundle..."
npm install
npm run build

echo "[2/4] Ensuring Capacitor Android packages are installed..."
npm install @capacitor/core @capacitor/cli @capacitor/android

if [ ! -d "android/gradle" ]; then
  echo "[3/4] Initializing Capacitor Android platform..."
  npx cap add android || true
fi

echo "[3/4] Syncing web bundle & Rear Camera AndroidManifest..."
npx cap sync android

echo "[4/4] Compiling Android APK via Gradle..."
cd android
chmod +x gradlew
./gradlew assembleDebug

echo "====================================================="
echo "  SUCCESS! APK built at:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
echo "====================================================="
