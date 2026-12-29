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
echo no | avdmanager create avd --force --name store --device pixel_5 --package "$sys"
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
adb shell dumpsys package id.bizni.kasir.offline | grep 'versionCode=110 '
timeout 50 adb install build/test.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell settings put global airplane_mode_on 1
adb shell cmd connectivity airplane-mode enable
adb shell settings get global airplane_mode_on | grep -q 1
for phase in setup pay backup restart day lan phone tablet background; do
  if [[ "$phase" == phone ]]; then
    adb shell wm size 720x1520
    adb shell wm density 320
    sleep 2
  elif [[ "$phase" == tablet ]]; then
    adb shell wm size 1200x900
    adb shell wm density 160
    sleep 2
  fi
  adb shell wm size; adb shell wm density
  if [[ "$phase" == backup ]]; then
    adb shell am force-stop id.bizni.kasir.offline
    timeout 60 adb shell am instrument -w -r -e phase crash id.bizni.kasir.test/id.bizni.kasir.Check || true
    adb logcat -d -s BizniQA:I >build/crash-test
    grep -q UNCOMMITTED build/crash-test
  fi
  if [[ "$phase" == pay ]]; then
    timeout 50 adb install -r build/main.apk
    adb shell dumpsys package id.bizni.kasir.offline | grep 'versionCode=1000 '
  fi
  adb shell am force-stop id.bizni.kasir.offline
  timeout 180 adb shell am instrument -w -r -e phase "$phase" id.bizni.kasir.test/id.bizni.kasir.Check | tee build/result | grep -v "^INSTRUMENTATION_STATUS: picture="
  grep -q "PASS Bizni offline $phase" build/result
  if [[ "$phase" == phone || "$phase" == tablet ]]; then
    mkdir -p build/screens
    for screen in home pos settings; do
      sed -n "s/^INSTRUMENTATION_STATUS: picture=$screen //p" build/result | tr -d '\r\n' | base64 -d > "build/screens/$phase-$screen.png"
      test -s "build/screens/$phase-$screen.png"
    done
    adb shell wm size reset
    adb shell wm density reset
    sleep 2
  fi
done

# Android must start the previously paired service without a launcher activity.
wait_for_sync_service() {
  for tick in {1..60}; do
    timeout 8 adb shell dumpsys activity services id.bizni.kasir.offline >build/services || true
    if grep -q 'id.bizni.kasir.AutoSync' build/services && grep -q 'isForeground=true' build/services; then
      return 0
    fi
    sleep 2
  done
  cat build/services
  return 1
}
before=$(adb shell cat /proc/sys/kernel/random/boot_id)
adb reboot
sleep 6
timeout 160 adb wait-for-device
timeout 210 bash -c 'until [[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" == "1" ]];do sleep 2;done'
test "$before" != "$(adb shell cat /proc/sys/kernel/random/boot_id)"
adb shell input keyevent 82
wait_for_sync_service
echo "PASS Bizni offline reboot"
timeout 60 adb install -r build/main.apk
sleep 3
wait_for_sync_service
echo "PASS Bizni offline package replacement"

# Exercise release bytecode signed with the emulator certificate.
adb shell am force-stop id.bizni.kasir.offline
timeout 60 adb install -r build/smoke.apk
timeout 90 adb shell am instrument -w -r -e phase production id.bizni.kasir.test/id.bizni.kasir.Check | tee build/result
grep -q 'PASS Bizni offline production' build/result
