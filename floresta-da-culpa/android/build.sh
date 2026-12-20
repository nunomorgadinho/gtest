#!/usr/bin/env bash
# Gera o APK do jogo. Precisa de: JDK e Android SDK (build-tools 34.0.0, platforms;android-34).
# Uso: ANDROID_SDK=/caminho/do/sdk ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_SDK:?define ANDROID_SDK}
BT=$SDK/build-tools/34.0.0; JAR=$SDK/platforms/android-34/android.jar
rm -rf build && mkdir -p build/gen build/classes build/assets
cp ../index.html build/assets/index.html
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml -A build/assets \
  --java build/gen --min-sdk-version 21 --target-sdk-version 34 build/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java') 2>&1 | grep -v '^warning' || true
"$BT/d8" --lib "$JAR" --min-api 21 --output build $(find build/classes -name '*.class')
(cd build && zip -q -u base.apk classes.dex)
"$BT/zipalign" -f 4 build/base.apk build/aligned.apk
[ -f jogo.keystore ] || keytool -genkeypair -keystore jogo.keystore -storepass floresta -keypass floresta \
  -alias jogo -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Floresta da culpa" >/dev/null 2>&1
"$BT/apksigner" sign --ks jogo.keystore --ks-pass pass:floresta --key-pass pass:floresta \
  --out ../floresta-da-culpa.apk build/aligned.apk
echo "APK criado: $(cd .. && pwd)/floresta-da-culpa.apk"
