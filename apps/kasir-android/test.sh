#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sys="system-images;android-30;google_apis;x86_64"
sdkmanager "$sys" "emulator"
echo no | avdmanager create avd --force --name store --package "$sys"
sudo chmod 666 /dev/kvm
emulator -avd store -no-window -no-boot-anim -no-snapshot -no-audio -gpu swiftshader_indirect -camera-back none -memory 2048 >build/emulator.log 2>&1 &
pid=$!
trap 'if [ $? -ne 0 ]; then tail -35 build/emulator.log; adb logcat -d -s AndroidRuntime:E | tail -80; fi; kill "$pid" || true' EXIT
timeout 180 adb wait-for-device
timeout 210 bash -c 'until [[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" == "1" ]];do sleep 2;done'
adb shell input keyevent 82
adb install build/main.apk
adb install build/test.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell settings put global airplane_mode_on 1
adb shell am broadcast -a android.intent.action.AIRPLANE_MODE --ez state true
for phase in setup pay restart; do
  adb shell am force-stop id.bizni.kasir
  timeout 100 adb shell am instrument -w -r -e phase "$phase" id.bizni.kasir.test/id.bizni.kasir.Check | tee build/result
  grep -q "PASS Bizni offline $phase" build/result
done
