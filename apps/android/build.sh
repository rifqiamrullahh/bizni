#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p build/classes
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o build/base.apk
javac --release 8 -encoding UTF-8 -cp "$platform" -d build/classes src/id/bizni/companion/MainActivity.java
"$tools/d8" --min-api 26 --lib "$platform" --output build build/classes/id/bizni/companion/*.class
cd build
zip -q -j base.apk classes.dex
"$tools/zipalign" -f 4 base.apk aligned.apk
if [[ ! -e test.jks ]];then
 keytool -genkeypair -keystore test.jks -alias test -keyalg RSA -keysize 2048 -validity 3650 -storepass android -keypass android -dname "CN=Bizni LAN Test"
fi
"$tools/apksigner" sign --ks test.jks --ks-pass pass:android --out Bizni-LAN-0.1.9.apk aligned.apk
"$tools/apksigner" verify --verbose Bizni-LAN-0.1.9.apk
"$tools/aapt" dump badging Bizni-LAN-0.1.9.apk | grep -E 'package:|launchable-activity:'
sha256sum Bizni-LAN-0.1.9.apk > SHA256SUMS.txt
