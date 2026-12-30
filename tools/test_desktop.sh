#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
python3 -B tools/fetch.py
if [[ -z "${ELECTRON_BIN:-}" ]]; then
  if [[ ! -e ".runtime/engine/Electron.app/Contents/MacOS/Electron" ]]; then
    ditto -x -k "${ELECTRON_ZIP:-.runtime/electron-v45.8.2-darwin-arm64.zip}" .runtime/engine
  fi
  ELECTRON_BIN="$PWD/.runtime/engine/Electron.app/Contents/MacOS/Electron"
fi
mkdir -p .test
worker_runner="$PWD/.test/worker-runner"
xcrun clang -DISORA_TEST_LAUNCH -O2 -Wall -Wextra -Werror tools/worker-pipes.c -o "$worker_runner"
run_qa() {
  local tag="$1"
  shift
  local output=".test/$tag.log"
  mkdir -p .test
  env "$@" "$worker_runner" "$ELECTRON_BIN" tests/local.cjs 2>&1 | tee "$output"
  grep -q '^PASS' "$output"
  if grep -qE '^(FAILED|TIMEOUT)|UnhandledPromiseRejectionWarning:|AssertionError \[ERR_ASSERTION\]' "$output"; then exit 1; fi
}
key=$(uuidgen)
run_qa "$key-web-locale" "ISORA_SET=$key-web" ISORA_WEB_LOCALE=1
run_qa "$key-web-reread" "ISORA_SET=$key-web" ISORA_WEB_LOCALE=1 ISORA_STAGE=read ISORA_LOCALE_EDIT=1 ISORA_LOCALE_STRESS=1
run_qa "$key-web-network" "ISORA_SET=$key-net" ISORA_WEB_LOCALE=network
run_qa "$key-web-editor" "ISORA_SET=$key-web-ui" ISORA_WEB_LOCALE=ui
run_qa "$key-language" "ISORA_SET=$key-language" ISORA_LOCALE=write
run_qa "$key-language-reopen" "ISORA_SET=$key-language" ISORA_LOCALE=read
run_qa "$key-write" "ISORA_SET=$key-data"
run_qa "$key-read" "ISORA_SET=$key-data" ISORA_STAGE=read
run_qa "$key-flow" "ISORA_SET=$key-flow" ISORA_FLOW=1
run_qa "$key-ui" "ISORA_SET=$key-ui" ISORA_UI=full
run_qa "$key-subscriptions" "ISORA_SET=$key-subscriptions" ISORA_SUBSCRIPTIONS=1
run_qa "$key-sources-read" "ISORA_SET=$key-subscriptions" ISORA_SUBSCRIPTIONS=1 ISORA_STAGE=read
run_qa "$key-power" "ISORA_SET=$key-power" ISORA_POWER=1
run_qa "$key-editor" "ISORA_SET=$key-editor" ISORA_EDITOR=1
run_qa "$key-extensions" "ISORA_SET=$key-ext" ISORA_EXTENSIONS=1
run_qa "$key-ext-reopen" "ISORA_SET=$key-ext" ISORA_EXTENSIONS=1 ISORA_STAGE=read
grep -q '^PASS extension library' ".test/$key-ext-reopen.log"
run_qa "$key-network" "ISORA_SET=$key-network" ISORA_NETWORK=1
grep -q '^PASS network watch' ".test/$key-network.log"
run_qa "$key-interfaces" "ISORA_SET=$key-interfaces" ISORA_NIC=1
grep -q '^PASS interface UI' ".test/$key-interfaces.log"
run_qa "$key-regions" "ISORA_SET=$key-regions" ISORA_REGIONS=1
grep -q '^PASS regions actual' ".test/$key-regions.log"
run_qa "$key-folders" "ISORA_SET=$key-folders" ISORA_WORKSPACES=write ISORA_UPDATE=v1.20.0
run_qa "$key-reopen" "ISORA_SET=$key-folders" ISORA_WORKSPACES=read
run_qa "$key-preview" "ISORA_SET=$key-preview" ISORA_WORKSPACES=preview
if [[ -n "${QA_LEGACY:-}" ]]; then
  run_qa "$key-previous" "ISORA_SET=$key-upgrade" ISORA_STAGE=legacy
  run_qa "$key-migration" "ISORA_SET=$key-upgrade" ISORA_STAGE=read
  grep -q 'same profile IDs' ".test/$key-migration.log"
fi
grep -q '^PASS write' ".test/$key-write.log"
grep -q '^PASS read' ".test/$key-read.log"
grep -q 'FLOW COMPLETE' ".test/$key-flow.log"
grep -q '^PASS UI' ".test/$key-ui.log"
grep -q '^PASS editor' ".test/$key-editor.log"
grep -q '^PASS subscriptions complete' ".test/$key-subscriptions.log"
grep -q '^PASS power' ".test/$key-power.log"
echo "PASS desktop, batch $key"
