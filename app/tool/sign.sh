#!/usr/bin/env bash
# Signs the APK built by GitHub with the key in signing/. Run from the repository root:
#   bash app/tool/sign.sh <folder with exam-duty-to-sign.apk and apksigner.jar> <output.apk>
set -euo pipefail
prop() { sed -n "s/^$1=//p" signing/key.properties | tr -d '\r'; }
export EXAM_DUTY_KEY="$(prop storePassword)"
java -jar "$1/apksigner.jar" sign --ks signing/exam-duty.jks --ks-key-alias "$(prop keyAlias)" --ks-pass env:EXAM_DUTY_KEY --out "$2" "$1/exam-duty-to-sign.apk"
java -jar "$1/apksigner.jar" verify --print-certs "$2"
