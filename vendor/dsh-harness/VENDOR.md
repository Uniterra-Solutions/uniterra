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
| `apps/desktop/src/main.ts`, `apps/desktop/src/product-home.ts`, `apps/desktop/src/product-version.ts`, `apps/desktop/src/locale.ts`, `apps/desktop/src/welcome-window.ts`, `apps/desktop/src/preload-welcome.ts`, `apps/desktop/src/client/WelcomePage.tsx`, `apps/desktop/renderer/welcome.css`, `apps/desktop/tests/locale.spec.ts`, `apps/desktop/tests/main-startup.spec.ts`, `apps/desktop/tests/welcome-startup.spec.ts`, `apps/desktop/tests/welcome-renderer.client.spec.tsx`, `apps/desktop/tests/welcome-window.spec.ts`, `apps/desktop/tests/product-home.spec.ts`, `apps/desktop/tests/product-version.spec.ts` | the Electron shell always spawns its own `dsh-desktop-host` child before any profile plugin loads, names itself DeepSeek Harness in its menus and welcome copy, opens a developer-tools window in development only, derives its home and user data from the shared dsh home, and reports `app.getVersion()` in About | this product's shell: it names itself `uniterra` in the bundle, menu, welcome and failure copy, resolves `DSH_HOME` to a home it prepared while declining an inherited home it did not, owns its own Electron user-data directory, ensures the product's gateway when a launch carries no gateway record, attaches to that gateway instead of spawning a host, offers no developer tools when packaged, no update check, registers both URL schemes, presents the product delivery's version in About, and refuses an unprepared home by name | The product's CLI owns the headless backend, a packaged application must look and behave like a product rather than a development shell, a Finder launch has no CLI to hand it a record, and a launch must never write into another installation's home. These are the shell-side half of the desktop-application requirement. | **STILL APPLIED at this pin.** Re-apply if the host construction, the application menu, the home resolution or the brand copy moves. |
| `apps/desktop/src/remote-host.ts`, `apps/desktop/src/gateway-ensure.ts`, `apps/desktop/tests/gateway-ensure.spec.ts`, `apps/desktop/src/remote-switch.ts`, `apps/desktop/tests/remote-switch.spec.ts` | (absent) | added: a host-shaped adapter for an external gateway, and the discovery-or-start unit a CLI-less launch uses Also added: a remote-machine decision (`remote-switch.ts`) and the host path that attaches to a loopback tunnel, with the loopback rule unchanged. `remote-switch.ts` keeps a damaged list of machines apart from an absent one (a list that cannot be read is a named refusal, never "this computer"), and reports a dropped connection as either retrying with a delay or exhausted, never both at once. Its refusal class declares its field and assigns it in the constructor rather than using a parameter property: the rest of the tree uses parameter properties, but this file is meant to be loaded with `node --experimental-strip-types` for checking the window's decisions without a build, and that mode refuses parameter properties — which would take the file's whole import graph out of reach of the cheapest verification path (2026-12-06). | The adapter reports readiness from the gateway's owner-only record and health route, owns no stop, refuses update handoff, reports quit inspection as unknown, authorizes no file drag, and does not forward the platform-session IPC. The ensure unit reads the same record, takes the CLI's own start lock, writes the same launch fact, starts the bundled `dsh` with the `gateway` profile, and waits for the record — so the backend has one writer and two launchers, never two writers. It refuses a home with no environment record or gateway profile before spawning, and reports a started gateway that exits within one polling interval, naming `home-unavailable` and the command that repairs the home. | **STILL APPLIED at this pin.** |
| `apps/desktop/scripts/desktop-brand.mjs`, `apps/desktop/scripts/desktop-brand.d.mts`, `apps/desktop/tests/desktop-brand.spec.ts` | (absent) | added: the published identity read from the packaging environment, with upstream's values as the defaults | The packaging entry is the vendored one, so the product brands it from variables instead of editing the builder: `productName`, `appId`, `protocols`, the macOS icon, the small PNG, the microphone sentence the About panel shows, and the product version the application presents. An unset variable keeps upstream's value, so a maintainer packaging this tree is not silently re-branded. | **STILL APPLIED at this pin.** |
| `apps/desktop/scripts/electron-builder-config.mjs`, `apps/desktop/scripts/desktop-package-environment.mjs`, `scripts/client-build-environment.ts`, `scripts/client-build-environment.client.spec.ts` | `productName: 'DeepSeek Harness'`, `protocols: [{ name: 'DeepSeek Harness', schemes: ['dsh'] }]`, the upstream macOS icon, a hardcoded `com.deepseek.harness` in the unsigned local preset, and a client build title fixed to `DeepSeek Harness` | every one of those reads the brand; the unsigned local preset takes its identifier from the brand variable instead of the constant, a branded local client build carries the product title into the page, and the packaged manifest carries `dshProductVersion` | The product ships an unsigned local build, so the unsigned preset is the path it uses; a hardcoded identifier there would publish a bundle that collides with an independently installed Harness, and a page titled with the upstream product would name the wrong application in every window title. | **STILL APPLIED at this pin.** |
| `apps/desktop/scripts/package-target.ts`, `apps/desktop/scripts/package-macos.ts`, `apps/desktop/scripts/verify-retained-desktop.ts`, `apps/desktop/scripts/smoke-packaged-runtime.ts` | each computes the application bundle's path or executable as `DeepSeek Harness.app` / `DeepSeek Harness` | each derives the bundle name and the executable name from the brand | A branded run must find the bundle it just built: the packaged-runtime smoke, the notarization lanes and the retained-signature check all open the application by name. The signed and notarized lanes are not the product's path, but a name they cannot find is a trap for anyone who runs one. | **STILL APPLIED at this pin.** |
| `apps/desktop/scripts/desktop-build-commit.mjs` | reads the packaged commit and dirty state from Git only | falls back to `DSH_DESKTOP_BUILD_COMMIT` and `DSH_DESKTOP_BUILD_DIRTY` when the commit read fails, and keeps the Git error otherwise; a readable checkout still wins | The product's source is delivered as a tag archive, which carries no `.git`; the packaging entry must still record the commit it packaged, and the client rebuild inside it must still stamp the browser artifacts. 1.0.0 refused every `uniterra desktop` from its own delivery on `git rev-parse HEAD`, first in the entry and then in the client rebuild. | **STILL APPLIED at this pin.** |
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
| `apps/desktop/renderer/welcome.css` | `516d2ef3aabe2c4f29da6b93fb928c4404971a38170c6a7ffee438088c8a334f` |
| `apps/desktop/scripts/desktop-package-environment.mjs` | `f75a2db83dd358cbdf49d97e2c0738a0f5116fca954ae08f06c655ff354eca79` |
| `apps/desktop/scripts/electron-builder-config.mjs` | `bd419bab0da0d91b848bc7173ecf6cefbd12e44775b8fd7a74b586212136af6f` |
| `apps/desktop/scripts/package-macos.ts` | `85e420f145d0972525a5b4ea0b08ad7aa8b8e261486bd3448cc3fafcb769502b` |
| `apps/desktop/scripts/desktop-build-commit.mjs` | `c33e639b61ae6032c111f850a5f244471bacb472c6c2af1dd4fc8ff05134881c` |
| `apps/desktop/scripts/package-target.ts` | `078c1e5703498357c235c99b6bdc60161b71bbd46ab1fafb13dc9361d0946275` |
| `apps/desktop/scripts/smoke-packaged-runtime.ts` | `8b65f26ba06ee107df34feee75a72572741cae655f712dbaff299af01dd6a119` |
| `apps/desktop/scripts/verify-retained-desktop.ts` | `36dca3f0719c80879d1866edcc4e1fa1c899faf8b7609297ee32c4bc990e663a` |
| `apps/desktop/src/client/WelcomePage.tsx` | `183fd27ee876beee997b929d961247697f452a285308032518a112efed49647f` |
| `apps/desktop/src/locale.ts` | `641dd87abcb96fa563563f5f91e15708b144ca0bc851856cec99a88dabf2556f` |
| `apps/desktop/src/main.ts` | `cac3c5e982b2b8371c5dd3c5485c6ccf216138197fd0394f81b88e4b53a2c897` |
| `apps/desktop/src/preload-welcome.ts` | `759b6bb695f52afb4ac8b4ce28f09ff3d02a0056a6e5c56bbb70f5114d20ddcf` |
| `apps/desktop/src/welcome-window.ts` | `5bf06096e783f96541b0a1d5a7efa85c1588cb3db0d647d54475e07b5771767b` |
| `apps/desktop/tests/locale.spec.ts` | `396c38547010156b72e3bec7b4cee8a8e42aa5412f2a9ae68b1799768c869960` |
| `apps/desktop/tests/main-startup.spec.ts` | `a10633b9f9d7c3e3a3a6662c09d27a1a3dec98d59cc2bbf380d7ba1b3bf26b09` |
| `apps/desktop/tests/welcome-startup.spec.ts` | `697a1e8046eb9a78f9e9a25f47cb5d227ce391407614906c2096727c13421750` |
| `apps/desktop/tests/welcome-renderer.client.spec.tsx` | `ecd3e83f5a5bab1efce4a26f421399dea61f6e1b6de35b2cd8ae4f14fa7ff91c` |
| `apps/desktop/tests/welcome-window.spec.ts` | `a2db2900eb376c10c756da5eda58cee9b51d31863ccd7f285827e00c4a6774bf` |
| `scripts/client-build-environment.client.spec.ts` | `5e19ecdbd54f0d43e3b9990faa1427b45707191b3968c76230b7c3a7ed480e90` |
| `scripts/client-build-environment.ts` | `da9e63866be6a60c7154e7be58b742c2e1784435b4005aabbf6f12a8168ca5c6` |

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
the dry run reports exactly thirty-four source entries, and nothing else once the
tree's build outputs are absent (they are gitignored, and the audit refuses an
installed or built tree before it compares contents):

```
*deleting scripts/install-vendored-nopostinstall.mjs
*deleting apps/desktop/scripts/desktop-brand.d.mts
*deleting apps/desktop/scripts/desktop-brand.mjs
*deleting apps/desktop/src/gateway-ensure.ts
*deleting apps/desktop/src/product-home.ts
*deleting apps/desktop/src/product-version.ts
*deleting apps/desktop/src/remote-host.ts
*deleting apps/desktop/src/remote-switch.ts
*deleting apps/desktop/tests/desktop-brand.spec.ts
*deleting apps/desktop/tests/gateway-ensure.spec.ts
*deleting apps/desktop/tests/product-home.spec.ts
*deleting apps/desktop/tests/product-version.spec.ts
*deleting apps/desktop/tests/remote-switch.spec.ts
>fcsT.... package.json
>fcsT.... apps/desktop/renderer/welcome.css
>fcsT.... apps/desktop/scripts/desktop-build-commit.mjs
>fcsT.... apps/desktop/scripts/desktop-package-environment.mjs
>fcsT.... apps/desktop/scripts/electron-builder-config.mjs
>fcsT.... apps/desktop/scripts/package-macos.ts
>fcsT.... apps/desktop/scripts/package-target.ts
>fcsT.... apps/desktop/scripts/smoke-packaged-runtime.ts
>fcsT.... apps/desktop/scripts/verify-retained-desktop.ts
>fcsT.... apps/desktop/src/client/WelcomePage.tsx
>fcsT.... apps/desktop/src/locale.ts
>fcsT.... apps/desktop/src/main.ts
>fcsT.... apps/desktop/src/preload-welcome.ts
>fcsT.... apps/desktop/src/welcome-window.ts
>fcsT.... apps/desktop/tests/locale.spec.ts
>fcsT.... apps/desktop/tests/main-startup.spec.ts
>fcsT.... apps/desktop/tests/welcome-startup.spec.ts
>fcsT.... apps/desktop/tests/welcome-renderer.client.spec.tsx
>fcsT.... apps/desktop/tests/welcome-window.spec.ts
>fcsT.... scripts/client-build-environment.client.spec.ts
>fcsT.... scripts/client-build-environment.ts
```

The deletions are our added files; `package.json` differs by the single
`postinstall` line shown above; the shell and the packaging scripts differ by the
brand seam and the CLI-less backend described in the table. `diff -rq` reports the
same differences (its `Directory loop detected` lines are the
`.claude/skills -> ../.agents/skills` symlink, present on both sides, not a
difference).

The check prints each read separately:

- read 0 refuses `node_modules/` or `.dsh-build/`. They are install and build
  state, never committed source, and the ledger records no exception for them, so
  their presence is a difference and the failure names the file inside. Run the
  check on a checkout that has not been installed or built.

**This check's premise is an unbuilt tree.** `apps/desktop/.desktop-build/` and
the `lib/` outputs are gitignored build state too. The recorded rsync invocation
does not exclude `.desktop-build/`, so on a tree that has ever been packaged the
dry run cannot traverse it, `rsync` prints a `not empty, cannot delete` warning
per directory it cannot remove, and this check then refuses the lines it cannot
judge — `audit-output-unrecognized`, exit 2, on a tree whose source is untouched.
That is the check working as designed, not a difference: a built working copy is
not a source tree.

To run it reproducibly, take a clean worktree and run it there:

```sh
git worktree add /tmp/audit-clean <commit>
cd /tmp/audit-clean
node scripts/check-vendor-audit.mjs     # exit 0 on a clean tree
git worktree remove /tmp/audit-clean --force
```

Verified at `51122391`: exit **0** on a fresh worktree of that commit, with all
six reads passing; exit 2 on the same commit's built working copy.
- read 1 is the recorded rsync dry run: byte-level regular-file contents.
- read 1b is byte-level `package.json`: the one-line recorded substitution and
  nothing else. A reformat or a duplicate key fails here even though it parses to
  the same JSON.
- read 1c is JSON-level `package.json`: every leaf except `scripts.postinstall`
  equals upstream. The same read verifies the SHA-256 of every other changed file
  against the changed-file table above.
- read 2 is `git diff --stat <import-commit> HEAD -- <the 30 paths>` and against
  the working tree.
- read 3 compares all 13 symlink targets with `readlink` on both sides.
- read 4 compares the executable bit of every regular file; 10 are executable.
- read 5 binds the study class to the five globs above and the measured count of
  391; any other `AGENTS.md` fails by name.
- read 6 counts the divergence table: exactly nine rows, whose literal paths are
  the fenced exceptions and whose `AGENTS.md` row is the five globs. A row added
  without a matching fenced entry fails, and so does a fenced entry without a row.
