#!/usr/bin/env bash
# Compila o APK da Mirante sem Gradle: aapt2 + javac + d8 + apksigner.
# Uso: ANDROID_HOME=/caminho/sdk KEYSTORE=chave.jks KS_PASS=... ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:?defina ANDROID_HOME}; BT=$SDK/build-tools/35.0.0; JAR=$SDK/platforms/android-35/android.jar
OUT=build; rm -rf $OUT; mkdir -p $OUT/assets/www $OUT/gen $OUT/classes $OUT/dex
cp ../videoapp/index.html ../videoapp/icon.svg ../videoapp/manifest.webmanifest $OUT/assets/www/
$BT/aapt2 compile --dir res -o $OUT/res.zip
$BT/aapt2 link -I $JAR --manifest AndroidManifest.xml --min-sdk-version 30 --target-sdk-version 35 \
  -A $OUT/assets --java $OUT/gen -o $OUT/base.apk $OUT/res.zip
javac --release 11 -classpath $JAR -d $OUT/classes $(find src $OUT/gen -name '*.java') 2>&1 | grep -v '^warning\|^Note' || true
$BT/d8 --release --min-api 30 --lib $JAR --output $OUT/dex $(find $OUT/classes -name '*.class')
(cd $OUT/dex && zip -q ../base.apk classes.dex)
$BT/zipalign -f 4 $OUT/base.apk $OUT/aligned.apk
$BT/apksigner sign --ks "${KEYSTORE:?defina KEYSTORE}" --ks-pass "pass:${KS_PASS:?defina KS_PASS}" --out $OUT/Mirante.apk $OUT/aligned.apk
$BT/apksigner verify $OUT/Mirante.apk && echo "APK: $(pwd)/$OUT/Mirante.apk"
