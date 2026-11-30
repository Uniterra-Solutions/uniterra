# Uniterra

pnpm workspace root for the Uniterra product.

At this commit the workspace holds no product packages yet: it establishes the
workspace and vendors the DeepSeek Harness source that the product is developed
against.

## Layout

| Path                   | What it is                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `packages/*`           | Workspace members (none yet). A package placed here joins the root `pnpm install`.                                    |
| `vendor/dsh-harness/`  | The complete, pinned DeepSeek Harness monorepo at `dsh-v0.2.2-rc.5`. Not a workspace member; it keeps its own lockfile. |
| `scripts/`             | Repository scripts, chiefly `build-vendored-dsh.mjs`, the one entry point into the vendored tree's install and build.  |
| `CHANGELOG.md`         | Release history, continued from the previous project layout.                                                          |

## Toolchain

| Tool    | Version                                                         |
| ------- | --------------------------------------------------------------- |
| Node.js | `24.21.0` (`.nvmrc` / `.node-version`); engines `>=24.9.0`       |
| pnpm    | `11.28.5` (`packageManager`; pnpm installs it on demand)         |

Node 24 is not optional: the vendored tree declares `engines.node >= 24.9.0`,
and building it on an older runtime is unsupported upstream.

## Getting started

```sh
pnpm install                 # the workspace (currently root only)

pnpm run build:vendored-dsh  # install (frozen lockfile) + build the vendored dsh
```

The build is the slow step: it installs the vendored tree's dependency graph and
runs upstream's artifact build, producing `vendor/dsh-harness/apps/cli/lib/bin.js`.
After a server-side edit, `pnpm run build:vendored-dsh --no-install --host-only`
is the fast loop.

## Vendored dsh

The pin, the exact upstream commit and archive hash, the recorded local
divergences, the re-audit command, and the update procedure live in
`vendor/dsh-harness/VENDOR.md`. Never edit a vendored upstream file without
recording the divergence there, and never run `pnpm install` inside
`vendor/dsh-harness` expecting it to touch this repository's Git config.

## The dsh study

`vendor/dsh-harness` carries a `pdd-study` branch inventory: every one of its
391 workspace members has an `AGENTS.md` with entry points, a cited branch
table, and the mermaid selection paths that reach each branch. Start at the
root [AGENTS.md](AGENTS.md); the per-member index is
[docs/study-index.md](docs/study-index.md). Read the member's file before
editing that member, and re-check any citation against the pinned tree.
