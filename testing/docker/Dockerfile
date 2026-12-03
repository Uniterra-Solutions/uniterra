# The Linux verification image: Node 24.21.0, pnpm 11.28.5, git, a C toolchain,
# and the pinned installed dsh. Everything a flow model needs is baked in, so a
# run does not reach the host's Node, package manager or build outputs.
#
# The image is built from this repository's tree: changing the product changes
# the image, and the Docker layer cache keeps an unchanged vendored build.
FROM node:24.21.0-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl git rsync procps build-essential python3 unzip \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@11.28.5 --activate \
  && npm install -g --force pnpm@11.28.5 \
  && test "$(pnpm --version)" = "11.28.5"

WORKDIR /work

# The workspace's own manifests first, then the tree. A changed source file
# invalidates only the build layer below.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY scripts ./scripts
COPY manifests ./manifests
COPY profiles ./profiles
COPY bin ./bin
COPY testing ./testing
COPY vendor/dsh-harness ./vendor/dsh-harness

RUN pnpm install --frozen-lockfile

# The flow models boot the installed launcher, not this checkout's vendored
# build: the product's own bundles come from the home, and a launcher anchored
# outside /work is what lets the F5 desktop samples refuse "no checkout" instead
# of building this repository. The vendored tree is still here as source; the
# macOS job builds it for F6.
RUN npm install -g @deepseek-ai/dsh@0.2.2-rc.5

ENV HOME=/tmp/uniterra-test-home
RUN mkdir -p /tmp/uniterra-test-home

CMD ["bash", "testing/docker/run-inside.sh"]
