#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
sys="system-images;android-30;default;x86_64"
timeout 300 sdkmanager "$sys" "emulator"
echo no | avdmanager create avd --force --name store --package "$sys"
if [[ ! -f "$ANDROID_AVD_HOME/store.ini" ]]; then
  profile=$(find "$HOME" -type f -name store.ini -print -quit)
  test -n "$profile"
  export ANDROID_AVD_HOME="$(dirname "$profile")"
fi
emulator -list-avds | grep -Fx store
sudo chown "$(id -u)" /dev/kvm
adb start-server
emulator -no-metrics -avd store -no-window -no-boot-anim -no-snapshot -no-audio -gpu swiftshader -camera-back none -memory 2048 >build/emulator.log 2>&1 &
pid=$!
trap 'if [ $? -ne 0 ]; then tail -35 build/emulator.log; timeout 8 adb logcat -d -s AndroidRuntime:E | tail -80 || true; fi; kill "$pid" || true' EXIT
for tick in {1..60}; do
  kill -0 "$pid" || exit 1
  if timeout 2 adb get-state 2>/dev/null | grep -q device; then break; fi
  sleep 1
done
timeout 5 adb wait-for-device
timeout 210 bash -c 'until [[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" == "1" ]];do sleep 2;done'
adb shell input keyevent 82
timeout 50 adb install build/previous.apk
timeout 50 adb install build/test.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell settings put global airplane_mode_on 1
adb shell cmd connectivity airplane-mode enable
adb shell settings get global airplane_mode_on | grep -q 1
for phase in setup pay restart lan; do
  if [[ "$phase" == pay ]]; then
    timeout 50 adb install -r build/main.apk
    adb shell dumpsys package id.bizni.kasir.offline | grep 'versionCode=50 '
  fi
  adb shell am force-stop id.bizni.kasir.offline
  timeout 100 adb shell am instrument -w -r -e phase "$phase" id.bizni.kasir.test/id.bizni.kasir.Check | tee build/result
  grep -q "PASS Bizni offline $phase" build/result
done
