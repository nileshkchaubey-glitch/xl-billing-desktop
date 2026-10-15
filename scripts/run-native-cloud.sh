#!/usr/bin/env bash
# Launch an embedded test build with a fresh synthetic profile in a cloud Linux
# namespace. Requires user namespaces; the managed command sandbox may require
# an approved sandbox escalation for bwrap. No system files or binaries change.
set -euo pipefail
XL_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$XL_REPO_ROOT/scripts/native-env.sh"
XL_BINARY="$XL_REPO_ROOT/apps/desktop/src-tauri/target/debug/xl-billing-desktop"
if [[ ! -x "$XL_BINARY" ]]; then
  echo 'Build the embedded test app first: npm run desktop:build:test' >&2
  exit 1
fi
if [[ -z ${XL_NATIVE_SYSROOT:-} ]]; then
  echo 'Install local native prerequisites first: bash scripts/setup-native.sh' >&2
  exit 1
fi

# Production Debian WebKit has a fixed subprocess installation directory.
# A complete read-only library overlay provides that path without installing
# packages globally or changing signed package contents.
XL_OVERLAY="$XL_TOOLCHAIN_ROOT/runtime-overlay"
XL_OVERLAY_LIB="$XL_OVERLAY/usr/lib/x86_64-linux-gnu"
if [[ ! -f "$XL_OVERLAY/.ready" ]]; then
  mkdir -p "$XL_OVERLAY_LIB"
  cp -a --reflink=auto /usr/lib/x86_64-linux-gnu/. "$XL_OVERLAY_LIB/"
  cp -a --reflink=auto "$XL_NATIVE_SYSROOT/usr/lib/x86_64-linux-gnu/." "$XL_OVERLAY_LIB/"
  XL_OVERLAY_LIB="$XL_OVERLAY_LIB" python3 - <<'PY'
import os
import shutil
from pathlib import Path
source = Path(os.environ['XL_NATIVE_SYSROOT']) / 'usr/lib/x86_64-linux-gnu'
overlay = Path(os.environ['XL_OVERLAY_LIB'])
for link in source.rglob('*'):
    if not link.is_symlink():
        continue
    # setup-native.sh linked already-installed runtime dependencies to the
    # host. Restore the copied original so a bind mount cannot create a loop.
    if not os.readlink(link).startswith('/usr/lib/x86_64-linux-gnu/'):
        continue
    relative = link.relative_to(source)
    host = Path('/usr/lib/x86_64-linux-gnu') / relative
    copied = overlay / relative
    if host.exists() or host.is_symlink():
        copied.unlink(missing_ok=True)
        shutil.copy2(host, copied, follow_symlinks=False)
PY
  touch "$XL_OVERLAY/.ready"
fi

if [[ -z ${DISPLAY:-} ]]; then
  exec xvfb-run -a -s '-screen 0 1366x768x24 -nolisten tcp' "$0" "$@"
fi

XL_PROFILE="${XL_NATIVE_PROFILE_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/xl-native-test.XXXXXX")}"
mkdir -p "$XL_PROFILE"/{data,cache,config,runtime}
chmod 700 "$XL_PROFILE/runtime"
export XDG_DATA_HOME="$XL_PROFILE/data" XDG_CACHE_HOME="$XL_PROFILE/cache"
export XDG_CONFIG_HOME="$XL_PROFILE/config" XDG_RUNTIME_DIR="$XL_PROFILE/runtime"
echo "Synthetic native test profile: $XL_PROFILE"
exec bwrap --die-with-parent --ro-bind / / --proc /proc --dev /dev \
  --bind /workspace /workspace --bind /tmp /tmp \
  --ro-bind "$XL_OVERLAY_LIB" /usr/lib/x86_64-linux-gnu \
  -- dbus-run-session -- "$XL_BINARY" "$@"
