#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p build/main build/test
curl -fsSL --retry 3 https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o build/barcode.jar
if [[ ! -f build/test.jks ]]; then
 keytool -genkeypair -keystore build/test.jks -alias local -keyalg RSA -keysize 2048 -validity 3650 -storepass android -keypass android -dname "CN=Bizni Kasir Validation"
fi
"$tools/aapt2" compile --dir res -o build/resources.zip
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o build/main/base.apk build/resources.zip
"$tools/aapt2" link -I "$platform" --manifest test/AndroidManifest.xml -o build/test/base.apk
javac --release 8 -encoding UTF-8 -cp "$platform:build/barcode.jar" -d build/main src/*.java
javac --release 8 -encoding UTF-8 -cp "$platform:build/main:build/barcode.jar" -d build/test test/*.java
sed 's/versionCode="100"/versionCode="90"/;s/versionName="0.10.0"/versionName="0.9.0-qa"/' AndroidManifest.xml >build/AndroidManifest.xml
"$tools/aapt2" link -I "$platform" --manifest build/AndroidManifest.xml -o build/before.apk build/resources.zip
for kind in main test; do
  extra=(build/barcode.jar)
  if [[ $kind == test ]]; then extra=(--classpath build/main --classpath build/barcode.jar); fi
  "$tools/d8" --min-api 26 --lib "$platform" "${extra[@]}" --output build/$kind build/$kind/id/bizni/kasir/*.class
  (cd build/$kind && zip -q -j base.apk classes.dex)
  "$tools/zipalign" -f 4 build/$kind/base.apk build/$kind/aligned.apk
  "$tools/apksigner" sign --ks build/test.jks --ks-pass pass:android --out build/$kind.apk build/$kind/aligned.apk
  "$tools/apksigner" verify --verbose build/$kind.apk
done
cd build
(cd main && zip -q -j ../before.apk classes.dex)
"$tools/zipalign" -f 4 before.apk before-aligned.apk
"$tools/apksigner" sign --ks test.jks --ks-pass pass:android --out previous.apk before-aligned.apk
cp main/aligned.apk unsigned-100.apk
"$tools/aapt" dump badging main.apk > manifest.txt
grep -E 'package:|launchable-activity:' manifest.txt
grep -q 'android.permission.INTERNET' manifest.txt
sha256sum unsigned-100.apk > SHA256SUMS.txt
