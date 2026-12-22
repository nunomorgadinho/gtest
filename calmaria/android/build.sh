#!/usr/bin/env bash
# Compila o APK do Calmaria sem Gradle.
# Precisa de: JDK 11+, Android SDK com build-tools;34.0.0 e platforms;android-34.
# Uso: ANDROID_SDK=/caminho/para/sdk ./build.sh   -> gera calmaria.apk
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK:?define ANDROID_SDK}"
BT="$SDK/build-tools/34.0.0"; JAR="$SDK/platforms/android-34/android.jar"
OUT=build; rm -rf "$OUT"; mkdir -p "$OUT/assets" "$OUT/classes" "$OUT/dex"
# assets: o jogo com as letras locais (gerado por make-assets.py)
python3 make-assets.py "$OUT/assets"
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml -R "$OUT/res.zip" -A "$OUT/assets" \
  --min-sdk-version 21 --target-sdk-version 34 --version-code 4 --version-name 3.1
javac -source 11 -target 11 -nowarn -classpath "$JAR" -d "$OUT/classes" $(find src -name '*.java') 2>/dev/null
"$BT/d8" --release --min-api 21 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
KS="${KEYSTORE:-debug.keystore}"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias calmaria \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Calmaria" >/dev/null 2>&1
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out calmaria.apk "$OUT/aligned.apk"
"$BT/apksigner" verify calmaria.apk && echo "OK: $(pwd)/calmaria.apk"
