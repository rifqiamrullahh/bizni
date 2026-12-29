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
# Build the deliverable first, using only the production verification key.
mkdir -p build/release
cp build/main/base.apk build/release/base.apk
javac --release 8 -encoding UTF-8 -cp "$platform:build/barcode.jar" -d build/release src/*.java
"$tools/d8" --min-api 26 --lib "$platform" build/barcode.jar --output build/release build/release/id/bizni/kasir/*.class
(cd build/release && zip -q -j base.apk classes.dex)
"$tools/zipalign" -f 4 build/release/base.apk build/unsigned-1000.apk
# Use an ephemeral signer in instrumentation and its public key in the emulator build only.
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out build/qa.pem
qa_public=$(openssl pkey -in build/qa.pem -pubout -outform DER | openssl base64 -A)
qa_secret=$(openssl pkcs8 -topk8 -nocrypt -in build/qa.pem -outform DER | openssl base64 -A)
mkdir -p build/qa
cp src/*.java build/qa/
sed "s|PUBLIC=\"[^\"]*\"|PUBLIC=\"$qa_public\"|" src/IssuerKey.java >build/qa/IssuerKey.java
sed 's/IssuerKey/ShippingKey/' src/IssuerKey.java >build/ShippingKey.java
printf 'package id.bizni.kasir; final class TestSigner { static final String KEY="%s"; }\n' "$qa_secret" >build/TestSigner.java
javac --release 8 -encoding UTF-8 -cp "$platform:build/barcode.jar" -d build/main build/qa/*.java
javac --release 8 -encoding UTF-8 -cp "$platform:build/main:build/barcode.jar" -d build/test test/*.java build/ShippingKey.java build/TestSigner.java
python3 - "$qa_public" "$qa_secret" <<'PY'
import sys,zipfile,re
with zipfile.ZipFile('build/unsigned-1000.apk') as z:
 d=z.read('classes.dex')
 assert re.search(r'PUBLIC="([^"]+)"',open('src/IssuerKey.java').read())[1].encode() in d
 assert all(key.encode() not in d for key in sys.argv[1:])
PY
# Compile the pinned 0.11.0 sources with the same ephemeral QA issuer.
old="../../.qa-before/apps/kasir-android"
test -f "$old/src/Kasir.java"
mkdir -p build/before
cp "$old"/src/*.java build/before/
cp build/qa/IssuerKey.java build/before/
javac --release 8 -encoding UTF-8 -cp "$platform:build/barcode.jar" -d build/before build/before/*.java
"$tools/d8" --min-api 26 --lib "$platform" build/barcode.jar --output build/before build/before/id/bizni/kasir/*.class
"$tools/aapt2" compile --dir "$old/res" -o build/old-res.zip
"$tools/aapt2" link -I "$platform" --manifest "$old/AndroidManifest.xml" -o build/before.apk build/old-res.zip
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
(cd before && zip -q -j ../before.apk classes.dex)
"$tools/zipalign" -f 4 before.apk before-aligned.apk
"$tools/apksigner" sign --ks test.jks --ks-pass pass:android --out previous.apk before-aligned.apk

"$tools/aapt" dump badging unsigned-1000.apk > manifest.txt
grep -E 'package:|launchable-activity:' manifest.txt
grep -q 'android.permission.INTERNET' manifest.txt
grep -q "versionCode='1000' versionName='1.0.0'" manifest.txt
"$tools/apksigner" sign --ks test.jks --ks-pass pass:android --out smoke.apk unsigned-1000.apk
"$tools/apksigner" verify smoke.apk
sha256sum unsigned-1000.apk > SHA256SUMS.txt
