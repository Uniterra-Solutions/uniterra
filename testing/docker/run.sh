#!/bin/sh
#
# Run the Linux verification image.
#
# The image is self-contained: Node, pnpm, the C toolchain and a built vendored
# dsh. Only the generated flow-model arrays are shared with the host, so a run
# cannot touch the host's product home, package caches or build outputs.
#
#   testing/docker/run.sh                 # build the image, run the default models
#   testing/docker/run.sh --no-build      # reuse the last image
#   UNITERRA_TEST_MODELS="F1 F5" testing/docker/run.sh
#
# F6 (Electron, the app icon and the macOS launch agent) is not run here; it
# belongs to a macOS runner.

set -eu

repo=$(cd "$(dirname "$0")/../.." && pwd)
image="${UNITERRA_TEST_IMAGE:-uniterra-verify}"

if ! command -v docker >/dev/null 2>&1; then
  echo "testing/docker/run.sh: docker is not installed; the Linux suite cannot run" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "testing/docker/run.sh: the docker daemon is not reachable; start it and retry" >&2
  exit 1
fi

if [ "${1:-}" != "--no-build" ]; then
  docker build -f "${repo}/testing/docker/Dockerfile" -t "${image}" "${repo}"
fi

mkdir -p "${repo}/testing/generated"

exec docker run --rm \
  -e UNITERRA_TEST_MODELS="${UNITERRA_TEST_MODELS:-F1 F2 F3 F4 F5 F7}" \
  -v "${repo}/testing/generated:/work/testing/generated" \
  "${image}" \
  bash testing/docker/run-inside.sh
