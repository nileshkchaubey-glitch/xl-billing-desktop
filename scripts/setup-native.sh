#!/usr/bin/env bash
# Non-root Debian 13 cloud setup. No global package state or repository code changes.
set -euo pipefail

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'This helper supports Debian 13 x86_64. On other hosts install the official Tauri 2 prerequisites.' >&2
  exit 1
fi
if ! rg -q '^VERSION_CODENAME=trixie$' /etc/os-release; then
  echo 'Use the native package manager and official Tauri prerequisites on this distribution.' >&2
  exit 1
fi

XL_TOOLCHAIN_ROOT="${XL_TOOLCHAIN_ROOT:-/workspace/.toolchains}"
XL_RUST_VERSION=1.96.0
mkdir -p "$XL_TOOLCHAIN_ROOT"/{downloads,cargo,rustup,sysroot}
export CARGO_HOME="$XL_TOOLCHAIN_ROOT/cargo" RUSTUP_HOME="$XL_TOOLCHAIN_ROOT/rustup"
export PATH="$CARGO_HOME/bin:$PATH"
if ! rustup toolchain list 2>/dev/null | rg -q "^$XL_RUST_VERSION-"; then
  (
    cd "$XL_TOOLCHAIN_ROOT/downloads"
    curl --proto '=https' --tlsv1.2 -fsSL --retry 2 https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o rustup-init
    curl --proto '=https' --tlsv1.2 -fsSL --retry 2 https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 -o rustup-init.sha256
    sha256sum -c rustup-init.sha256
    chmod +x rustup-init
    ./rustup-init -y --no-modify-path --profile minimal --default-toolchain "$XL_RUST_VERSION"
  )
fi
rustup component add rustfmt clippy --toolchain "$XL_RUST_VERSION"

XL_APT_ROOT="$XL_TOOLCHAIN_ROOT/apt"
mkdir -p "$XL_APT_ROOT"/{lists/partial,cache/archives/partial,empty-config}
cat > "$XL_APT_ROOT/sources.list" <<'EOF'
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian trixie main
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian trixie-updates main
deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian-security trixie-security main
EOF
cat > "$XL_APT_ROOT/apt.conf" <<EOF
Dir::Etc::main "$XL_APT_ROOT/empty-config/apt.conf";
Dir::Etc::parts "$XL_APT_ROOT/empty-config";
Dir::Etc::sourcelist "$XL_APT_ROOT/sources.list";
Dir::Etc::sourceparts "$XL_APT_ROOT/empty-config";
Dir::State::lists "$XL_APT_ROOT/lists";
Dir::Cache "$XL_APT_ROOT/cache";
APT::Sandbox::User "$(id -un)";
EOF
touch "$XL_APT_ROOT/empty-config/apt.conf"
export APT_CONFIG="$XL_APT_ROOT/apt.conf"
XL_APT_PROXY=()
if [[ -n ${HTTPS_PROXY:-} ]]; then XL_APT_PROXY=(-o "Acquire::https::Proxy=$HTTPS_PROXY"); fi
/usr/bin/apt-get "${XL_APT_PROXY[@]}" update
/usr/bin/apt-get "${XL_APT_PROXY[@]}" -o Debug::NoLocking=true --download-only --no-install-recommends --yes install \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
  patchelf xvfb xauth dbus-x11
# APT verifies release signatures, index hashes, and package hashes above.
shopt -s nullglob
for XL_DEB in "$XL_APT_ROOT/cache/archives/"*.deb; do
  dpkg-deb --extract "$XL_DEB" "$XL_TOOLCHAIN_ROOT/sysroot"
done

# Relocate only extracted pkg-config files; leave system files untouched.
# The compiler still uses installed system headers/libraries for base dependencies.
XL_SYSROOT="$XL_TOOLCHAIN_ROOT/sysroot" python3 - <<'PY'
import os
from pathlib import Path
root = Path(os.environ['XL_SYSROOT'])
for pc in root.rglob('*.pc'):
    source = pc.read_text()
    source = source.replace('=/usr', '=' + str(root) + '/usr')
    source = source.replace('=/lib', '=' + str(root) + '/lib')
    pc.write_text(source)
# APT omits runtime libraries already installed on the host. Development .so
# symlinks expect those beside the extracted headers, so link missing targets to
# the corresponding host library. Never replace extracted or system libraries.
for link in (root / 'usr/lib/x86_64-linux-gnu').glob('*.so'):
    if not link.is_symlink() or link.exists():
        continue
    target = Path(os.readlink(link))
    if target.is_absolute():
        continue
    local_target = link.parent / target
    host_target = Path('/') / local_target.relative_to(root)
    if host_target.exists() and not local_target.exists():
        local_target.symlink_to(host_target)
PY

echo "Native toolchain installed in $XL_TOOLCHAIN_ROOT"
echo 'Source scripts/native-env.sh before running Cargo or Tauri.'
echo 'For an embedded Linux smoke test with a fresh synthetic profile: bash scripts/run-native-cloud.sh'
echo 'The smoke runner uses a read-only library namespace; managed tool sandboxes may require an approved bwrap escalation.'
