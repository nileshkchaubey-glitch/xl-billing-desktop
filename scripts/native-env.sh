#!/usr/bin/env bash
# Source from the repository root: source scripts/native-env.sh
# Workspace-local toolchains are optional; standard developer installations work too.
XL_TOOLCHAIN_ROOT="${XL_TOOLCHAIN_ROOT:-/workspace/.toolchains}"
if [[ -d "$XL_TOOLCHAIN_ROOT/cargo/bin" ]]; then
  export CARGO_HOME="$XL_TOOLCHAIN_ROOT/cargo"
  export RUSTUP_HOME="$XL_TOOLCHAIN_ROOT/rustup"
  export PATH="$CARGO_HOME/bin:$PATH"
fi
if [[ -d "$XL_TOOLCHAIN_ROOT/sysroot/usr/lib/x86_64-linux-gnu/pkgconfig" ]]; then
  export XL_NATIVE_SYSROOT="$XL_TOOLCHAIN_ROOT/sysroot"
  export PATH="$XL_NATIVE_SYSROOT/usr/bin:$PATH"
  export PKG_CONFIG_PATH="$XL_NATIVE_SYSROOT/usr/lib/x86_64-linux-gnu/pkgconfig:$XL_NATIVE_SYSROOT/usr/share/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
  export LIBRARY_PATH="$XL_NATIVE_SYSROOT/usr/lib/x86_64-linux-gnu${LIBRARY_PATH:+:$LIBRARY_PATH}"
  export LD_LIBRARY_PATH="$XL_NATIVE_SYSROOT/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  # Extracted Debian development packages use relative paths after setup-native.sh.
  # Embed a local RUNPATH so build scripts and test executables find the same libs.
  XL_NATIVE_RPATH="-C link-arg=-Wl,-rpath,$XL_NATIVE_SYSROOT/usr/lib/x86_64-linux-gnu"
  if [[ " ${RUSTFLAGS:-} " != *" $XL_NATIVE_RPATH "* ]]; then
    export RUSTFLAGS="${RUSTFLAGS:+$RUSTFLAGS }$XL_NATIVE_RPATH"
  fi
  # Debian's production WebKit requires subprocesses at its system installation
  # path. run-native-cloud.sh provides a read-only namespace overlay for native
  # smoke tests; ordinary desktop installs use the system prerequisites.
fi
