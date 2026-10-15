#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/native-env.sh
if [[ -z ${DISPLAY:-} ]]; then
  exec xvfb-run -a -s '-screen 0 1366x768x24 -nolisten tcp' bash "$0"
fi
export XL_NATIVE_PROFILE_DIR
XL_NATIVE_PROFILE_DIR=$(mktemp -d /tmp/xl-native-functional.XXXXXX)
bash scripts/run-native-cloud.sh > docs/evidence/native-launch.log 2>&1 &
XL_NATIVE_PID=$!
trap 'kill "$XL_NATIVE_PID" 2>/dev/null || true; wait "$XL_NATIVE_PID" 2>/dev/null || true' EXIT
python3 tests/native/smoke.py
