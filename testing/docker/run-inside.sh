#!/usr/bin/env bash
#
# The Linux-only verification run, inside the image.
#
# It runs the architecture gates that are meaningful on a clean Linux tree, the
# installer and CLI in a scratch home, and the flow models whose surfaces do not
# need macOS. F6 (Electron and the app icon) stays on a macOS runner; the
# container never reports it as passed.
#
# The real user homes are absent by construction: HOME is the image's scratch
# directory and every sample names its own DSH_HOME. The script fails if either
# home appears, so a bench regression cannot quietly write into it.

set -euo pipefail

cd /work

node --version
pnpm --version

export PATH="/tmp/uniterra-verify-bin:${PATH}"
mkdir -p /tmp/uniterra-verify-bin

echo "== gates =="
node scripts/check-cli-lifecycle.mjs
node scripts/check-bench-monopoly.mjs
node scripts/check-runtime-environment.mjs

echo "== installer and CLI registration =="
rm -rf /tmp/uniterra-verify-cli-home /tmp/uniterra-verify-bin
DSH_HOME=/tmp/uniterra-verify-cli-home ./bin/uniterra install --bin-dir /tmp/uniterra-verify-bin
HELP_HOME=/tmp/uniterra-help-home
rm -rf "${HELP_HOME}"
DSH_HOME="${HELP_HOME}" ./bin/uniterra --help >/dev/null
if [ -e "${HELP_HOME}" ]; then
  echo 'the help command wrote its DSH_HOME; a first use must not pay for an install' >&2
  exit 1
fi
./bin/uniterra version

set +e
DSH_HOME=/tmp/uniterra-verify-cli-home ./bin/uniterra status >/dev/null 2>&1
status_code=$?
set -e
if [ "${status_code}" -ne 3 ]; then
  echo "status on a stopped home exited ${status_code}; expected 3" >&2
  exit 1
fi
DSH_HOME=/tmp/uniterra-verify-cli-home ./bin/uniterra doctor --bin-dir /tmp/uniterra-verify-bin \
  || { echo 'doctor refused the installed scratch home' >&2; exit 1; }

echo "== flow models =="
models="${UNITERRA_TEST_MODELS:-F1 F2 F3 F4 F5 F7}"
for model in ${models}; do
  echo "-- ${model}"
  node "testing/flows/${model}.harness.mjs"
done

if [ -e "${HOME}/.uniterra" ] || [ -e "${HOME}/.dsh" ]; then
  echo "the verification run wrote a real product home; refusing to pass" >&2
  exit 1
fi

echo "== linux verification passed =="
