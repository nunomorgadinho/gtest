#!/bin/sh
# Builds the APK without Gradle.
# Usage: BUILD_TOOLS=<sdk>/build-tools/34.0.0 ANDROID_JAR=<sdk>/platforms/android-34/android.jar \
#        KEYSTORE=key.jks KEYSTORE_PASS=... ./build.sh out.apk
set -eu
out=$(realpath "$1"); KEYSTORE=$(realpath "$KEYSTORE"); export KEYSTORE_PASS
cd "$(dirname "$0")"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/assets" "$tmp/classes"
cp ../index.html ../levels.js ../game.js ../three.min.js "$tmp/assets/"
"$BUILD_TOOLS/aapt2" compile --dir res -o "$tmp/res.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -A "$tmp/assets" -o "$tmp/app.apk" "$tmp/res.zip"
javac -nowarn -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$tmp/classes" src/app/blockpuzzle/*.java
"$BUILD_TOOLS/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$tmp" $(find "$tmp/classes" -name '*.class')
(cd "$tmp" && zip -q app.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out "$out" "$tmp/aligned.apk"
