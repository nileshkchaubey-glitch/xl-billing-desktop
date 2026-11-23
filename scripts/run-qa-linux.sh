#!/usr/bin/env bash
# Run trusted source in a disposable worktree and keep only synthetic evidence.
set -euo pipefail

if [[ $(uname -s) != Linux || $EUID == 0 || $# -lt 1 || $# -gt 2 || ! $1 =~ ^[a-f0-9]{40}$ ]]; then
  echo 'Usage (as an unprivileged Linux user): bash scripts/run-qa-linux.sh source-sha [base-sha]' >&2
  exit 2
fi

source_sha=$1
base=${2-}
repo=$(git -C "$(dirname -- "$0")" rev-parse --show-toplevel)
origin=$(git -C "$repo" remote get-url origin)
case "$origin" in
  https://github.com/nileshkchaubey-glitch/xl-billing-desktop.git|git@github.com:nileshkchaubey-glitch/xl-billing-desktop.git) ;;
  *) echo 'Expected the XL Billing Desktop GitHub origin' >&2; exit 2 ;;
esac
git -C "$repo" cat-file -e "$source_sha^{commit}"

umask 077
qa_home="$HOME/.local/share/xl-billing-qa"
mkdir -p "$qa_home"/{evidence,cache/npm,cache/chromium,cache/cargo}
exec 9>"$qa_home/runner.lock"
if ! flock -n 9; then
  echo 'A QA run is already active on this host' >&2
  exit 3
fi

receipt=$(mktemp -d "$qa_home/evidence/${source_sha:0:12}.XXXXXX")
scratch=$(mktemp -d)
worktree="$scratch/source"
cleanup() {
  if [[ -d "$worktree" ]] && ! git -C "$repo" worktree remove --force "$worktree"; then
    echo "Cleanup failed for disposable worktree $worktree" >&2
    return 1
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$scratch"/{home,config,data,state,cache,tmp}
git -C "$repo" worktree add --detach --quiet "$worktree" "$source_sha"

run_suites() (
  cd -- "$worktree"
  [[ $(node -p 'process.versions.node.split(".")[0]') == 24 ]] || { echo 'Node 24 is required' >&2; exit 2; }
  local suite
  suite=$(node scripts/qa-check.mjs plan ${base:+"$base"})
  printf 'Source %s\nLinux suite %s\n' "$source_sha" "$suite"
  npm ci --prefer-offline --no-audit --no-fund
  if [[ "$suite" == docs ]]; then
    git diff --check "$base" HEAD
    node scripts/qa-check.mjs docs
    return
  fi
  [[ $(rustc --version) == 'rustc 1.96.0 '* ]] || { echo 'Rust 1.96.0 is required' >&2; exit 2; }
  node scripts/qa-check.mjs core
  npx --no-install playwright install chromium
  node scripts/qa-check.mjs browser
  node scripts/qa-check.mjs pdf
  node scripts/qa-check.mjs scale
)
# Keep only toolchain and QA cache locations. Exclude the caller's tokens and app profile.
set +e
env -i PATH="$PATH" LANG=C.UTF-8 CI=1 \
  HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/config" XDG_DATA_HOME="$scratch/data" \
  XDG_STATE_HOME="$scratch/state" XDG_CACHE_HOME="$scratch/cache" TMPDIR="$scratch/tmp" \
  CARGO_HOME="$qa_home/cache/cargo" RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}" \
  RUSTUP_TOOLCHAIN=1.96.0 CARGO_BUILD_JOBS=2 npm_config_cache="$qa_home/cache/npm" \
  PLAYWRIGHT_BROWSERS_PATH="$qa_home/cache/chromium" \
  worktree="$worktree" source_sha="$source_sha" base="$base" \
  bash -c "set -euo pipefail; $(declare -f run_suites); run_suites" 2>&1 | tee "$receipt/run.log"
codes=("${PIPESTATUS[@]}")
set -e
if [[ ${codes[1]} != 0 ]]; then exit "${codes[1]}"; fi
for path in artifacts/rapid-mvp playwright-report test-results; do
  if [[ -d "$worktree/$path" ]]; then cp -R -- "$worktree/$path" "$receipt/"; fi
done
printf 'Source %s\nExit %s\nEvidence %s\n' "$source_sha" "${codes[0]}" "$receipt" | tee "$receipt/result.txt"
exit "${codes[0]}"
