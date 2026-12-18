#!/usr/bin/env bash
# Build signed installable Desert-Pulse.apk (WebView wrapper, no Gradle).
set -euo pipefail
cd "$(dirname "$0")"
npm run build
rm -rf android/app/src/main/assets/www
mkdir -p android/app/src/main/assets/www
cp -r dist/* android/app/src/main/assets/www/
if [ -z "${JAVA_HOME:-}" ] && [ -x "$HOME/workspace/tools/jdk/bin/java" ]; then JAVA_HOME="$HOME/workspace/tools/jdk"; fi
if [ -z "${ANDROID_HOME:-}" ]; then ANDROID_HOME="${ANDROID_SDK_ROOT:-$HOME/workspace/tools/android-sdk}"; fi
if [ -n "${JAVA_HOME:-}" ]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
JAVA="${JAVA_HOME:+$JAVA_HOME/bin/}java"; JAVAC="${JAVA_HOME:+$JAVA_HOME/bin/}javac"; KEYTOOL="${JAVA_HOME:+$JAVA_HOME/bin/}keytool"
BT="$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1)"
ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
[ -n "$BT" ] && [ -f "$ANDROID_JAR" ] || { echo "Android SDK 34 not found under $ANDROID_HOME"; exit 1; }
echo "Java: $($JAVA -version 2>&1 | head -1)"; echo "Build tools: $BT"
rm -rf android/build && mkdir -p android/build/compiled android/build/classes android/build/apk
"$BT/aapt2" compile --dir android/app/src/main/res -o android/build/compiled/res.zip
"$BT/aapt2" link -o android/build/apk/app-unsigned.apk -I "$ANDROID_JAR" \
  --manifest android/app/src/main/AndroidManifest.xml -A android/app/src/main/assets \
  --min-sdk-version 26 --target-sdk-version 34 android/build/compiled/res.zip
"$JAVAC" -source 17 -target 17 -cp "$ANDROID_JAR" -d android/build/classes \
  android/app/src/main/java/com/youssef/desertpulse/MainActivity.java
"$BT/d8" --lib "$ANDROID_JAR" --min-api 26 --output android/build/apk $(find android/build/classes -name '*.class')
(cd android/build/apk && zip -q app-unsigned.apk classes.dex)
"$BT/zipalign" -f 4 android/build/apk/app-unsigned.apk android/build/apk/app-aligned.apk
KEYSTORE="${KEYSTORE:-android/build/debug.keystore}"
if [ ! -f "$KEYSTORE" ]; then
  "$KEYTOOL" -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi
mkdir -p release
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
  --out release/Desert-Pulse.apk android/build/apk/app-aligned.apk
"$BT/apksigner" verify --verbose release/Desert-Pulse.apk | head -5
"$BT/aapt2" dump badging release/Desert-Pulse.apk | head -8
ls -lh release/Desert-Pulse.apk
echo "APK ready: release/Desert-Pulse.apk"
