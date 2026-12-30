#!/usr/bin/env bash
# Runs inside the emulator job: does the real APK install, open and stay open?
set -euo pipefail
mkdir -p pictures; P=com.examduty.app
alive() { sleep "$2"; adb exec-out screencap -p > "pictures/$1.png"; adb shell pidof $P || { echo "The app closed: $1"; adb logcat -d -b crash | tail -60; exit 1; }; }
start() { adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity; }
adb install apk/exam-duty-to-sign.apk
adb shell pm grant $P android.permission.POST_NOTIFICATIONS
start; alive sign-in 25
# The same app with saved (made-up) Firebase values and the demo: the start-up path of a phone that has notifications set up.
adb root; sleep 4; adb wait-for-device
D=/data/data/$P/shared_prefs; O=$(adb shell stat -c %u /data/data/$P | tr -d '\r')
cat > prefs.xml <<X
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map><string name="flutter.demo">faculty</string><string name="flutter.fb_app_id">1:123456789012:android:0123456789abcdef012345</string><string name="flutter.fb_api_key">not-a-real-key</string><string name="flutter.fb_project_id">made-up</string><string name="flutter.fb_sender_id">123456789012</string></map>
X
adb shell am force-stop $P; adb shell mkdir -p $D; adb push prefs.xml $D/FlutterSharedPreferences.xml
adb shell "chown -R $O:$O $D && chmod 771 $D && chmod 660 $D/FlutterSharedPreferences.xml && restorecon -R $D"
start; alive demo-home 20
adb shell dumpsys notification | grep -A1 "$P" | grep -oE "mId='(urgent|duties)'" | sort -u || true
adb logcat -d | grep -iE "FirebaseApp|FirebaseInit|flutter *:" | tail -20 || true
adb logcat -d -b crash | grep -A20 "$P" && exit 1 || echo "No crash"
