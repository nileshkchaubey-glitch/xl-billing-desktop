#!/usr/bin/env bash
# Reproduce the Debian 13 cloud preview; standard desktops use README prerequisites.
set -euo pipefail
cd /workspace/xl-billing-desktop
bash scripts/setup-native.sh
source scripts/native-env.sh
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-4}"
npm ci
cargo fetch --locked --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run build:bridge
npm run desktop:build:test
