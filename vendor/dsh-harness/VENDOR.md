# Vendored DeepSeek Harness source (dsh)

The complete source tree of the DeepSeek Harness monorepo, pinned by release
tag and copied into `vendor/dsh-harness/`, so this workspace builds and runs dsh
from source instead of from the installed npm packages.

## Pin ledger

| Directory             | Upstream                         | Pinned tag       | Pinned commit                              | License |
| --------------------- | -------------------------------- | ---------------- | ------------------------------------------ | ------- |
| `vendor/dsh-harness/` | `deepseek-ai/deepseek-harness`   | `dsh-v0.2.2-rc.5` | `9c2670d3bce5275e0d1610272958121af87787bb` | MIT     |

The tag is lightweight (it points at that commit directly); the commit was read
from `git ls-remote` on 2026-12-01. The source is the GitHub tag archive
`https://github.com/deepseek-ai/deepseek-harness/archive/refs/tags/dsh-v0.2.2-rc.5.tar.gz`,
41 MiB, SHA-256
`4e24e132a9fc267d5cdc5724525873db2575680e073fd2db4519b92553614215`.
It was unpacked and copied in with
`rsync -a --exclude node_modules --exclude .dsh-build`; the copy therefore has
no `.git` and must stay a plain directory inside the uniterra worktree.

The pin is the family the installed app runs: DeepSeek Harness 0.2.2-rc.5
(`dsh --version`, app bundle 0.2.2-rc.5).

## What is in the tree

- 21,062 regular files and 13 relative symlinks, 195 MiB on disk.
- 374 packages at `packages/<group>/<pkg>/` across 59 groups, plus 5 apps
  (`cli`, `desktop`, `desktop-host`, `plugin-market-generator`, `web`).
- Its own workspace manifest and install state: `pnpm-workspace.yaml`,
  `pnpm-lock.yaml` (lockfile version 9.0), and `patches/` (12 dependency
  patches applied through pnpm `patchedDependencies`). The tree is
  self-contained; it is never a member of this repository's workspace.
- Upstream toolchain: Node >= 24.9.0 and pnpm 11.28.5.
- Build entry `tsx scripts/build.ts` (`pnpm run build`), host-only entry
  `pnpm run build:lib:host`, and the CLI entry `apps/cli/lib/bin.js`
  (package `@deepseek-ai/dsh`, bin name `dsh`). Build outputs (`lib/`, `dist/`,
  `apps/web/dist/`, `node_modules/`, `.dsh-build/`) are ignored by the root
  `.gitignore` and never committed.

## Why source instead of the npm packages

A published tarball gives you compiled `lib/` and, at this pin, `src/` as well —
376 of 379 package manifests list `src` in `files`. What a tarball cannot give
you is the workspace: no tsconfig project graph, no `scripts/build.ts`, no
`patches/`, no test suites or recorded-session snapshots, and no lockfile. Any
change that spans packages, or that must be built and tested as upstream builds
it, needs this tree.

## Local divergences

Everything else is pristine upstream source at this tag. The audit in the next
section proves this; never edit an upstream file without recording the change
here.

| File                                                  | Upstream                                        | Change                                                       | Why                                                                                                                                                                                                                                                                        | Status at `dsh-v0.2.2-rc.5`                                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `package.json`                                        | `"postinstall": "node scripts/install-lefthook.mjs"` | `"postinstall": "node scripts/install-vendored-nopostinstall.mjs"` | Upstream's postinstall configures Git for the repository it runs in: it writes `extensions.worktreeConfig` and worktree-level `core.hooksPath` into that repository's config and installs lefthook hooks. This copy lives INSIDE the uniterra worktree, so the upstream script would reconfigure OUR Git hooks. | **STILL APPLIED.** The 0.2.2-rc.5 installer still writes those keys (`scripts/install-lefthook.mjs` sets `extensions.worktreeConfig` and `core.hooksPath`). |
| `scripts/install-vendored-nopostinstall.mjs`          | (absent)                                        | added: prints one line and exits                             | The no-op the row above points at. Keeps `pnpm install` in the vendored tree from mutating the parent repository.                                                                                                                                                            | **STILL APPLIED.**                                                                                                             |
| `apps/desktop/src/main.ts`                             | the Electron shell always spawns its own `dsh-desktop-host` child before any profile plugin loads | when the launcher supplies a gateway record, mount `DesktopRemoteHost` instead of `DesktopHostProcess`; the rest of the shell is unchanged | The product's CLI owns the headless backend, and the desktop must attach to it rather than start a second one. The seam is one `const` in `createHost`; no other Electron behaviour changes. | **STILL APPLIED at this pin.** Re-apply if the host construction moves. |
| `apps/desktop/src/remote-host.ts`                      | (absent)                                        | added: a host-shaped adapter for an external gateway                        | It reports readiness from the gateway's owner-only record and health route, owns no stop, refuses update handoff, reports quit inspection as unknown, authorizes no file drag, and does not forward the platform-session IPC. These are the named limits of an external backend, not silent successes. | **STILL APPLIED at this pin.** |
| `packages/*/*/AGENTS.md`, `packages/*/*/src/*/AGENTS.md`, `apps/*/AGENTS.md`, `apps/*/*/AGENTS.md`, `apps/*/src/*/AGENTS.md` | (absent)                                        | added: a `pdd-study` study block per workspace member and nested root; 391 files                             | Branch inventories an agent reads before editing that package. Upstream has no `AGENTS.md` at member level; its 30 files live at group/root paths and are untouched.                                                                                                          | **STILL APPLIED at this pin.** A re-pin invalidates them; see Study output.                                                    |

Ours, not upstream (excluded from the audit below): this `VENDOR.md` and the study files
listed in the row above.

### Changed vendored files

A divergence that modifies an upstream file is pinned by the SHA-256 of the
vendored bytes, so the audit can verify the change it records without carrying a
second copy of the file. The table is checked against the fenced exception
above: every `changed` exception other than `package.json` needs a row here.

| File | SHA-256 |
| --- | --- |
| `apps/desktop/src/main.ts` | `18e99db8946407431d7e668a5b881b6ca1f268e89343640c628fab3f6b5760a9` |

### Not applied at this pin

The earlier `dsh-v0.1.5-rc.2` pin carried two compatibility aliases
(`isJsonValue`/`snapshotJsonValue` re-exported from `dsh-session`, and
`CallId`/`assertNever`/`deepFreeze` re-exported from `dsh-llm`). They existed to
keep plugins built against the older npm family loadable against newer source.
This workspace installs no `@deepseek-ai/*` npm family, so neither alias is
applied and the tree is pristine there. Re-add one only if a package here pins
an npm family that still imports the retired spellings.

## Study output (pdd-study)

Every study file whose body is wrapped in `<!-- study:begin -->` /
`<!-- study:end -->` is a `pdd-study` branch inventory of that workspace member or
nested root, generated against this pin. The globs in the table above describe all
391 of them; they are ours, not upstream source:

- It describes upstream code **at this pin**. Its provenance block names the commit
  the study read (`generated:`) plus `by: pdd-study round 1`; a `delta` refresh
  rewrites `by:` and the rows whose evidence moved.
- A re-pin invalidates it. After extracting a new tag, re-run the study as a delta
  against the recorded base (Workflow B of the skill) rather than trusting the old
  rows; delete any study file whose unit no longer exists.
- The files are the only upstream-absent members of this tree, so the audit below
  excludes every `AGENTS.md` plus this ledger — nothing else. The 30 upstream-owned
  `AGENTS.md` files are covered by a second read: `git diff --stat <import-commit>
  HEAD -- <the 30 paths>` must be empty. The check also measures the study class
  itself: every `AGENTS.md` in the tree must be one of those 30 or match one of the
  five globs above, and the tree must carry exactly 391 study files. An added
  `AGENTS.md` at another path fails by name.

## Audit (audited, not assumed)

Run against the extracted archive and the vendored copy for this pin:

```sh
rsync -rlcn --delete --exclude node_modules --exclude .dsh-build --exclude '/VENDOR.md' \
  --exclude '**/AGENTS.md' \
  <extract>/deepseek-harness-dsh-v0.2.2-rc.5/ vendor/dsh-harness/
```

`-c` compares regular file contents (byte-level) and `--delete` makes an added or
removed file visible, so the dry run reports every regular-file content difference
outside its excludes. It does **not** compare the target of a symlink that already
exists in the destination (this platform's `openrsync`), file modes, or anything
under an excluded directory, and it skips every `AGENTS.md`. The check measures
those classes itself; read 1 is the only byte-level rsync comparison, read 1b is
byte-level `package.json`, and read 1c is JSON-level `package.json` plus the digest of the other
changed file. At this pin
the dry run reports exactly four entries:

```
*deleting scripts/install-vendored-nopostinstall.mjs
>f.st...... apps/desktop/src/main.ts
*deleting apps/desktop/src/remote-host.ts
>fcsT.... package.json
```

The deletion is our added no-op script; `package.json` differs by the single
`postinstall` line shown above; the two `apps/desktop/src/` entries are the
external-gateway seam and its adapter. `diff -rq` reports the same two differences
(its `Directory loop detected` lines are the `.claude/skills -> ../.agents/skills`
symlink, present on both sides, not a difference).

The check prints each read separately:

- read 0 refuses `node_modules/` or `.dsh-build/`. They are install and build
  state, never committed source, and the ledger records no exception for them, so
  their presence is a difference and the failure names the file inside. Run the
  check on a checkout that has not been installed or built.
- read 1 is the recorded rsync dry run: byte-level regular-file contents.
- read 1b is byte-level `package.json`: the one-line recorded substitution and
  nothing else. A reformat or a duplicate key fails here even though it parses to
  the same JSON.
- read 1c is JSON-level `package.json`: every leaf except `scripts.postinstall`
  equals upstream. The same read verifies the SHA-256 of `apps/desktop/src/main.ts`
  against the changed-file table above.
- read 2 is `git diff --stat <import-commit> HEAD -- <the 30 paths>` and against
  the working tree.
- read 3 compares all 13 symlink targets with `readlink` on both sides.
- read 4 compares the executable bit of every regular file; 10 are executable.
- read 5 binds the study class to the five globs above and the measured count of
  391; any other `AGENTS.md` fails by name.
- read 6 counts the divergence table: exactly five rows, whose literal paths are
  the two fenced exceptions and whose `AGENTS.md` row is the five globs. Adding a
  fourth exception row fails.

## Updating the pin

1. Resolve the tag commit:
   `git ls-remote https://github.com/deepseek-ai/deepseek-harness.git 'refs/tags/<tag>'`.
2. Download `https://github.com/deepseek-ai/deepseek-harness/archive/refs/tags/<tag>.tar.gz`,
   record its SHA-256, and unpack it.
3. `rsync -a --delete --exclude node_modules --exclude .dsh-build --exclude 'packages/*/*/AGENTS.md' --exclude 'apps/*/AGENTS.md' <extract>/ vendor/dsh-harness/`
   (the two study excludes keep the knowledge base; delete the study files of any
   package the new tag removed).
4. Re-apply each divergence above (or retire it with the stated condition) and
   rewrite this ledger with the new tag, commit, archive hash, and tree facts.
5. Run the audit command above and confirm only the recorded differences appear.
6. Re-run `pdd-study` as a delta against each file's recorded base: a re-pin moves
   every cited line, so the study files must be refreshed before they are trusted.
7. `pnpm run build:vendored-dsh` from the repository root, then commit the tree,
   this ledger, the study refresh, and the lockfile together.

## Development loop

From the repository root:

```sh
# one-time, and after every pin update: install (frozen lockfile) + full build
pnpm run build:vendored-dsh

# after changing only a host (server-side) package under vendor/dsh-harness
pnpm run build:vendored-dsh --no-install --host-only

# verify the built CLI standalone
node vendor/dsh-harness/apps/cli/lib/bin.js --version   # 0.2.2-rc.5
```

`pnpm run build:vendored-dsh` refuses to run on Node older than 24.9.0, which is
upstream's own engine floor. It runs `pnpm install --frozen-lockfile` inside the
vendored tree and then upstream's `pnpm run build`; `--host-only` runs
`pnpm run build:lib:host` instead (the fast loop for server-side edits).
