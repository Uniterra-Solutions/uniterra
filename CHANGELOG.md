# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed

- **The `testing/` tree.** The seven flow models (`F1`–`F7`), the shared bench and its samples, the
  bug-1 reproducer and the Linux container went whole; `scripts/check-bench-monopoly.mjs`, which policed
  where a flow model may write, went with them, and `verify:linux` left `package.json`. `BUG-1`'s reproducer
  and the `F*` harnesses named below no longer exist in the working tree; they resolve at the tag that
  carries them. A replacement suite is to be built.

### Added

- **Biome as the formatter and the linter.** `biome.json` and `pnpm run format` / `pnpm run lint` /
  `pnpm run format:write`; every source file was reformatted once in a mechanical commit so the check is
  green from the start rather than red on history.
- **`verify.yml` runs three small parallel jobs** — format, lint, unit tests — instead of the container and
  Electron jobs that always ended cancelled. None waits on another, and none can pass by tolerating a
  failure.

## [1.1.1] — 2026-12-05

### Fixed

- **A damaged installed copy no longer wedges the desktop verb.** `uniterra desktop` read any destination
  without a readable `Info.plist` as another product's application and refused forever with
  `foreign-application: no Info.plist at … Nothing was replaced.` A path that is not a bundle cannot launch
  anything, and it is what this product's own interrupted replacement leaves behind; it is now reported as
  damaged and a fresh copy is installed, so the next start opens the application again. A readable bundle
  carrying another identifier is still refused and left untouched.
- **Replacing the application no longer deletes the installed copy before the new one exists.** The old
  copy is renamed aside, the staged copy is renamed into its name, and only then is the old copy removed; a
  failed rename restores it. An interrupted delete can no longer leave an empty `~/Applications/uniterra.app`
  that every later start refuses, and `uniterra install --app` and `uniterra update` inherit the repair.

## [1.1.0] — 2026-12-05

### Added

- **The product now knows what it occupies.** A durable record of the delivery's own footprint is written
  when a measurement happens — at the end of an install, a build and a clean — and every presenting path
  reads that record instead of walking the tree. `uniterra space` answers what is in use, what can be
  reclaimed and what a report is worth, with the age of the number beside it; a path that never measured
  says so rather than reporting zero, and a record that cannot be read says it is damaged rather than
  pretending it never existed.
- **Reclaiming has a door.** `uniterra space --reclaim` lists each item with its size, separates the
  rebuildable artifacts from the download cache, names what each costs to restore, and asks for
  confirmation before it removes anything. It deletes only what it listed, and rewrites the record after.
- **An update says what it costs, before and after.** The disk a delivery will take and the net change on
  the home are printed around an update instead of being discovered later.
- **A first install states the price first.** Disk, time and the tools it needs are named before anything
  downloads, the stages are named as they run, and a cancelled install leaves no partial tree behind.
- **One calm banner when the footprint crosses a threshold**, in the window and not over it, shown once
  until the reader answers, and a one-line recent-updates timeline beside it.
- **`uniterra status` says how many background services are running and who started them**, and the
  application that starts a backend now records itself as the one that did.
- **`packages/uniterra-space`**, the bundle behind the banner, mounted in the desktop and gateway profiles.

### Fixed

- **The version repair now repairs.** A profile whose bundle sat at another version took a forwarder that
  answered `Already up to date` without reading the tree, so a home left by an earlier delivery stayed
  broken while the install reported it finished. A profile at the wrong version now takes a direct install
  that looks at the tree, and one whose lockfile records an older pin is repaired rather than trusted.
- **The CLI entry could not load, and nothing tested that it could.** `bin/uniterra` imported an export that
  had moved; every unit test passed because no test ever loaded the entry. An import-graph check and a real
  load now stand in front of it.
- **Installing over a machine that never had an application printed no residual list.** `uninstall` crashed
  on the missing record before it reached the list — on exactly the machines the list exists for.
- **Failure messages a person reads are now in a person's words**, including the entry's own, and a standing
  check keeps the forbidden vocabulary out.
- **A peer suffix no longer rides into the version a pin is compared with.**

## [1.0.2] — 2026-12-05

### Fixed

- **An update closes the processes the older delivery left running.** Installing a new delivery relinks the
  profiles under whatever runs on the home. A gateway from before the update kept serving after the new
  installation, and the new application attached to it and failed at its first client-plugin script (a
  `plugins/??…` request whose revision the old gateway no longer served). `install` now stops the running
  gateway and closes the installed application before the home moves, whenever the home belongs to another
  delivery — another version, or the same version from another tree. The same happens on the paths that
  prepare a home for a frontend (`start`, `desktop`, `tui`, `plugin`). A same-delivery install closes
  nothing, so a repair never interrupts a session.

## [1.0.1] — 2026-12-05

### Fixed

- **A source tree delivered by `npx` can be packaged.** The product's source is a tag archive, which carries
  no `.git`, so `uniterra desktop` and `uniterra install --app` from a fresh `npx` installation refused with
  `git rev-parse HEAD` before they packaged anything — first inside the vendored packaging entry, then inside
  the client rebuild it starts. The delivery's own record names the release commit; the verb now passes it to
  the packaging run, and the vendored commit reader falls back to that recorded commit only when the Git read
  fails. A checkout still reads its own commit and uncommitted state. The fix carries unit regressions over
  both halves, mutation-checked against the code they pin.

## [1.0.0] — 2026-12-05

### Changed

- **The delivery is declared stable.** `1.0.0` carries the `0.24.0` changes unchanged and marks the first
  stable release. From here the CLI's command surface, the profile format and the product home layout are the
  product's stable contract — a breaking change to any of them takes a new major version. The bundled shell
  stays the pinned `dsh-v0.2.2-rc.5`.

## [0.24.0] — 2026-12-04

### Added

- **The desktop is an ordinary macOS application.** `uniterra desktop` now packages the application from this
  delivery on its first run — branded as `uniterra`, identifier `com.uniterra.desktop`, with the product's own
  icon and the `dsh`/`uniterra` URL schemes — installs it in `~/Applications`, registers it with LaunchServices
  and opens it. Every later run finds the recorded publication and the installed copy and only opens it, so the
  application also starts from the Dock, the Finder or Spotlight with no terminal and no checkout.
- **`uniterra install --app`** finishes an installation's desktop application without opening it; the first
  `uniterra desktop` publishes automatically, and the packaging output is recorded in
  `<home>/uniterra/desktop-app.json` so a second run does neither.
- **The application ensures its own backend.** A packaged launch with no `UNITERRA_GATEWAY_STATE` reads the
  gateway record under the product home, attaches when that gateway still answers for it, and otherwise starts
  the bundled `gateway` profile under the CLI's own start lock — one record writer, two launchers. The gateway
  outlives the window, so the next window, or `uniterra status`, finds the same one.
- **`uniterra uninstall` removes the desktop application** and its LaunchServices registration along with the
  command registration, and refuses while the application or the gateway is running. `uniterra update` refuses
  while the application is running. `uniterra doctor` gained `desktop app` and `desktop record` rows.
- **The packaging identity is one declaration.** `packages/uniterra/src/brand.js` states the product's name,
  identifier, home and schemes; the packaging path reads it from the environment, the packaged shell carries the
  same literals, and `scripts/check-cli-lifecycle.mjs` refuses a tree where the three disagree.
- **`uniterra update` replaces a recorded application.** When `<home>/uniterra/desktop-app.json` records a
  publication, update runs the profile's `install-app` verb after the home sync and after the gateway is back, so
  a shell change reaches `~/Applications/uniterra.app`. A failed replacement is `app-update-failed` and names
  `uniterra install --app`; the first publication still belongs to the first desktop start.

### Changed

- **The packaged application has no developer tools.** A packaged launch disables renderer developer tools, the
  menu carries no developer item and no F12 shortcut, and there is no update check: this product's CLI owns
  updates. An unpackaged launch keeps every development affordance.
- **The packaged shell owns its own data.** It defaults `DSH_HOME` to `~/.uniterra` (a Finder launch inherits no
  home) and its Electron user-data directory to `uniterra`, instead of sharing `~/.dsh` and the upstream
  application-support directory.
- **The application's mark is packaged, not patched.** `uniterra-app-icon` now publishes the artwork paths the
  packaging run uses (`uniterraAppIcon.assets()`); the staging that patched the development bundle is gone,
  because the product no longer launches a development bundle.

### Fixed

- **A launch never writes into another installation's home.** An explicit `DSH_HOME` is honoured only when it is
  the product's own home or a home an uniterra install prepared (`runtime/record.json`); a value inherited from a
  shell that points at `~/.dsh` or another directory is logged and replaced with `~/.uniterra`, so the application
  no longer writes a gateway record, lock or log into an independently installed Harness's home.
- **An unprepared home is refused by name, at once.** A packaged launch whose home carries no product environment
  or no `gateway` profile now throws `home-unavailable` before it spawns anything, and a gateway that exits while
  starting is reported within a polling interval instead of after the 180 s budget. The message names the missing
  part and `uniterra install`, so the fatal dialog says what repairs the home.
- **The application names itself on every surface.** The menu, About panel, welcome window and failure dialogs now
  substitute the product name into the shell's localized copy, the welcome page draws `uniterra` instead of the
  upstream wordmark, and the browser page and window titles carry the product name (`DSH_CLIENT_TITLE`).
- **About reports the product version, not the bundled shell's.** The packaging run writes the delivery's version
  into the packaged manifest, and the About panel, the gateway launch fact and `uniterra doctor` name
  `0.24.0` beside the application bundle's `0.2.2-rc.5`; the bundle version stays the updater's comparison.
- **A launch no longer inherits the Electron marker.** `open` now starts the application without the
  `ELECTRON_*` variables (and without `NODE_OPTIONS`/`NODE_PATH`), so a CLI run from an Electron-spawned shell
  cannot turn the packaged application into a plain Node process that reports `opened` and opens nothing.
- **A packaged bundle with an app-side update feed is refused.** `publishApplication` refuses a bundle carrying
  `Contents/Resources/app-update.yml`; the product's CLI is the only update owner.
- **The desktop verb no longer races the profile's other bundles.** The row read its environment and artwork
  services at apply time while the launcher mounts plugin rows concurrently, so a boot could observe them absent
  and refuse a home whose environment was provisioned with `environment-not-configured`. It now declares the two
  services as required, so it is mounted only once they exist. (The flow model F6 found this: the same machine
  refused on one boot and published on the next.)
- **A branded packaging run finds the bundle it built.** The packaged-runtime smoke and the notarization and
  retained-signature checks derive the bundle and executable names from the brand instead of assuming
  `DeepSeek Harness.app`.

## [0.23.4] — 2026-12-04

### Fixed

- **A `npx`-delivered tree's desktop uses the build the delivery already completed.** The desktop verb
  rebuilds when its home build record names another checkout, but an archive delivered by `npx` has no
  `.git`, so the rebuild died on `git rev-parse HEAD` — the vendored browser build's commit stamp. The
  remote entry writes that build's completion record beside the tree; the verb now adopts it when the
  tree carries the record and both launch artifacts, records it in the home and launches, with no rebuild
  and no Git needed. A checkout (`--from`) has no such record, so a contributor's tree still builds.
- **The delivery record names the release commit.** The `.uniterra-source.json` the remote entry leaves
  beside a downloaded tree now carries `commit`, the release commit that tree's build was stamped with,
  as well as the version and install time.
- **`uniterra desktop --start` prepares the home once.** It ran the installer twice and printed its log
  twice; one preparation now serves both the gateway start and the verb.

## [0.23.3] — 2026-12-04

### Fixed

- **A new delivery takes over the command the previous one registered.** `npx @uniterra-solutions/uniterra`
  over an existing installation fetched and built the new version, reconciled the home, and then failed at
  the last step: `register` refused `~/.local/bin/uniterra` because the symlink named the _previous_
  delivery's tree, not this one. The process exited 1, never wrote `<home>/source.json`, and left the
  machine running the old CLI against a home the new one had just rewritten. The refusal is meant for a
  foreign file; a link to another installation of this product is exactly the registration an upgrade
  replaces. `registrationConflict` now recognises a link whose target carries this product's package
  manifest and replaces it, while a regular file or a link elsewhere is still refused.
- **A foreign command refuses before the home is touched.** The install reads `registrationConflict` before
  `prepareHome`; previously the home was reconciled first and the refusal arrived after it, so a refused
  registration could leave the profile records of one delivery beside the bundles of another.

## [0.23.2] — 2026-12-03

### Fixed

- **A home that is missing a declared bundle is repaired, not just reported.** `0.23.1` reconciled a
  profile whose declared bundles were at the wrong version, but a bundle that was _gone_ still failed:
  the launcher refuses to run its own `plugin install` forwarder when it cannot resolve the profile, so
  the install that would restore the bundle never ran, and a plain `pnpm install` over a hoisted tree
  answered "up to date" without touching the missing package. Such a profile now gets `pnpm install
  --force` in its own directory — the invocation the forwarder would have run, forced, because pnpm
  does not re-check a package its own record says is installed. The reconcile then reads the home back
  and fails by name if the bundle is still absent.

## [0.23.1] — 2026-12-03

### Fixed

- **A home that already exists is reconciled with the delivery, instead of being refused by it.** The
  install step now makes an existing profile carry the bundles the manifest declares at the versions it
  pins: an absent bundle is installed, a bundle installed at another version (a skills pin the manifest
  moved, a profile outliving the delivery that made it) is replaced, and an own bundle linked from an
  earlier tree is relinked to this one. Until now only a profile the run created was installed, so a fresh
  `npx` delivery over an old home stopped at the startup check with `member-version-mismatch` — the state
  found on this machine on 2026-12-03 (`pdd-software-development` at 1.18.2 while the manifest pins 3.1.0).
  A non-interactive reconcile passes `--config.confirmModulesPurge=false`, because replacing the modules
  an earlier layout installed is exactly the step pnpm would otherwise ask a terminal about.
- **The launcher is the delivery's, not the machine's.** `bin/lib/paths.mjs` used to prefer a `dsh` on
  `PATH` over the vendored CLI this tree built. A `dsh` is an installation of its own: it resolves a
  profile's bundles from _its_ install directory before the profile, so an unrelated copy of one of this
  product's bundles beside that installation was loaded in place of the one the tree ships — on this
  machine a global `@uniterra-solutions/uniterra@0.21.0` shadowed the freshly installed 0.23.0 and the
  startup check refused the start. The vendored CLI now wins; `UNITERRA_DSH` stays the explicit seam (the
  bench's readiness shim sets it), and a `dsh` on `PATH` remains the fallback for a tree that has not been
  built yet. The installer is told the same launcher the run will boot, so the two cannot disagree.

## [0.23.0] — 2026-12-03

### Added

- **The product installs with one `npx`.** The published `@uniterra-solutions/uniterra` used to be only the
  desktop verb bundle, and own bundles are linked from a checkout rather than installed from the registry, so
  nothing on npm could put the product on a machine. The package now carries a `bin`: it downloads this
  version's source from its release tag, provisions the `pnpm` the tree pins, runs the one vendored build
  entry, and hands the tree to its own `bin/uniterra install` — which still owns the home and the
  registration. Every other word is forwarded to the installed CLI, so repeating the command installs the
  version and then runs the command. The source tree lives under
  `~/.local/share/uniterra/source/<version>`, and `uninstall --purge` removes it with the home. `--from DIR`
  and `--no-build` cover a checkout on this machine.
- **The installer can be told which launcher to use.** `scripts/install-uniterra.mjs` honors `UNITERRA_DSH`,
  the launcher the remote entry built, instead of probing `PATH` for a `dsh` that a fresh machine does not
  have; `uniterra install` names its own built vendored CLI the same way when `PATH` supplies none.
- **`doctor` reports where the delivery came from**, and `uninstall --purge` removes the source trees the
  remote entry recorded in `<home>/source.json`.

## [0.22.0] — 2026-12-03

### Added

- **The product has a headless gateway and a CLI that owns its lifecycle.** `uniterra-gateway` is a sixth
  own bundle, mounted only by the new generated `gateway` profile. On the activation that makes the
  profile ready it publishes one owner-only record — listening origin, authenticated URL, process id,
  start time, version and boot injections — and removes it on disposal. A health route answers whether
  the process the record names still answers; the CLI asks before it signals a pid.
- **`bin/uniterra` is a CLI, not a two-job shell.** It provides `install`, `update`, `uninstall`, `doctor`,
  `start`, `gateway`, `stop`, `restart`, `status`, `logs`, `desktop`, `tui`, `plugin`, `help` and `version`.
  `help` and `version` answer without touching the home; every command that needs a profile prepares it
  first. `install` registers a symlink this tree owns, bash and zsh completions, and — on request — a
  per-user launch agent. `status` exits 0 running and 3 stopped. The default home is still
  `~/.uniterra`, and an explicit `~/.dsh` is refused.
- **The desktop attaches to an external gateway when one is running.** A recorded vendored divergence in
  `apps/desktop/src/main.ts` selects `DesktopRemoteHost` when the CLI supplies a gateway record; the shell
  no longer spawns a backend of its own in that mode, and closing the window leaves the gateway running.
  Update handoff is refused, quit inspection is unknown (the shell asks), and file drag is not authorized —
  named limits in `VENDOR.md`. With no gateway, `uniterra desktop` keeps the embedded mode; `--start`
  starts one first.
- **An isolated Linux suite.** `testing/docker/` builds a Node 24 image with pnpm, git, the C toolchain and
  a built vendored dsh, runs the architecture gates, the installer/CLI and F1–F5/F7 on scratch homes, and
  fails if a real product home appears. `.github/workflows/verify.yml` runs it on Linux and F6 on macOS.
- **`scripts/check-cli-lifecycle.mjs`** replaces the shell-handover gate: one CLI entry, every help command
  dispatched, one installer path, the gateway profile on loopback, one state writer, one owned registration,
  the product home, and the external-gateway seam.

### Changed

- `manifests/bundled.json` declares three profiles and six own members; the generated
  `profiles/gateway/package.json` mirrors the desktop set minus the Electron-specific app icon.
- `scripts/check-runtime-environment.mjs` judges the CLI's one environment resolution (`bin/lib/paths.mjs`)
  instead of the shell's guarded PATH block.

## [0.21.0] — 2026-12-03

### Changed

- **The bundled PDD skill set is pinned at 3.1.0.** `manifests/bundled.json` moves
  `pdd-software-development` from `1.18.2` to `3.1.0`, and its `spec` from commit `d780ca57` to
  `a42bad94` — the commit whose `package.json` and `plugin.yaml` declare `3.1.0`, and the head of the
  set's public repository at this release. Both generated profiles carry the new pin, so a start
  installs the new set and the startup check compares the installed package against `3.1.0`. The set
  now ships `pdd:verify` as its own skill, gives `pdd:annotate` a full description, and reorganises
  the per-skill references; the plugin's `dsh` entry is unchanged.

## [0.20.0] — 2026-12-02

### Added

- **The app runs on an environment the product installs into its own home.** `packages/uniterra-runtime` is a
  fourth bundle, mounted after the base layer and the startup check in both profiles. On a start whose home has no
  environment, or one made for another version of the product, it fetches the pinned Node `24.21.0` and pnpm
  `11.28.5`, verifies each download against its published digest, installs both under `<home>/runtime/`, checks
  that both run, and writes `<home>/runtime/record.json` last — the only claim that the environment is
  configured. Every start after that verifies the record's pieces and runs the kernel on the environment's node;
  a record whose pieces are missing or do not run is refused as `environment-broken`, naming the piece, and is
  never repaired in place. The bundle provides `uniterraRuntime` — the environment's node, its package manager and
  the scrubbed variables — to every bundle that starts a child process. The shell's whole use of it is one guarded
  PATH prefix (`bin/uniterra`), and the home's layout is named nowhere else but that one directory and the install
  step's judgement.
- **A fourth architecture gate, `scripts/check-runtime-environment.mjs`.** It refuses a read of `process.env` or
  `process.execPath` outside the environment bundle, a `uniterraRuntime` seam present on one side only, and a
  second copy of the environment's layout in the shell or in the install step. `scripts/check-shell-handover.mjs`
  gained the `environment-prefix` rule: one guarded `runtime/bin` PATH entry, after the sync and before the
  handover.
- **The desktop application carries the product's own icon from its first launch.** `packages/uniterra-app-icon`
  is a fifth bundle, mounted after the runtime and before the plugin manager in both profiles, and it owns
  the product's mark: the supplied 1600×1600 JPEG, the generated `.icns`, and the plugin's own icon.
  Immediately before the desktop verb launches, the verb asks its `uniterraAppIcon` service to stage the icon:
  the installed Electron template's icon file — named by the bundle's own `Info.plist`, never assumed — is
  replaced, and a development application bundle already on disk that carries another icon is removed so the
  launcher recreates it from the patched template. That is what makes the _first_ application after a build
  carry the icon, not the second; a second run writes nothing when the bytes already match. An icon that
  cannot be staged — a checkout with no vendored desktop, a refused write, a non-macOS platform, a profile
  without the bundle — is one named `app-icon-unavailable` line, and the application still launches: the icon
  is cosmetic and never decides whether a window opens. The artwork keeps its white background; the supplied
  image's outer box is composed at about three quarters of the square canvas, with one eighth of white on each
  side, and both generated files are re-derivable from the source with macOS's own `sips` and `iconutil`.

### Fixed

- **The build no longer runs on the machine's node, and the launch no longer inherits the machine's Electron
  switch.** The desktop verb takes the profile's `uniterraRuntime` service, runs the build entry on the
  environment's node with the environment's variables, and launches through the environment's package manager; a
  host that supplies no service is refused as `environment-not-configured` before anything is built. Both children
  get the environment the bundle builds: every `ELECTRON_*`, `NODE_OPTIONS`, `NODE_PATH`,
  `npm_config_*`/`pnpm_config_*`, `PNPM_HOME` and `COREPACK_HOME` variable is removed, and the environment's bin
  directory, package store and cache are set. A terminal that makes a process believe it is Electron, injects a
  loader option or redirects a package manager's cache, prefix or store can no longer fail or redirect the build.
- **A machine-only tool is refused by name instead of surfacing as a compiler- or fetch-shaped error.** The two
  things the product cannot ship — the version-control client the dependency specs are fetched with, and a C
  compiler for native modules — are checked before the build starts; a missing one ends the build as
  `machine-tool-missing`, naming the tool and what it is used for.
- **The install step refuses a home whose environment record cannot be honoured**, as `environment-broken`, before
  it writes anything; it verifies and never provisions or repairs, so a refusal cannot become a repair.

## [0.19.1] — 2026-12-02

### Fixed

- **The product keeps its own Harness home.** `bin/uniterra` now hands the launcher
  `DSH_HOME=${DSH_HOME:-$HOME/.uniterra}` and exports it, and `scripts/install-uniterra.mjs` defaults to the same
  directory. 0.19.0 defaulted to `~/.dsh`, the home an independently installed dsh owns, so on a machine that
  already had dsh the installer would seed `~/.dsh/profiles/{uniterra,desktop}`, link our bundles there, run
  `pnpm install` there, and hand the Electron application a `desktop` profile carrying our startup check and
  plugin manager — the user's own desktop profile, judged and extended by our product. Measured on a copy of one
  such profile: `--sync` added seven of our members to `dsh.profile.bundles`, rewrote two `link:` specs to our
  `github:` pins, and appended a `uniterra` bookkeeping field.
  Everything now lives under `~/.uniterra`: both profiles, their packages, sessions, credentials and the desktop
  build record. `~/.dsh` is never read or written. An explicit `$DSH_HOME` still wins, which is how the bench and
  a caller point the product at a scratch home, and `scripts/check-shell-handover.mjs` refuses a shell that
  declares no home, declares `~/.dsh`, drops the export, or exports it after the sync.
  **Upgrading from 0.19.0:** if that release already ran on your machine, it may have written
  `~/.dsh/profiles/{uniterra,desktop}`. `~/.dsh/profiles/desktop` is your own dsh desktop profile — check its
  `dsh.profile.bundles` for `uniterra-startup-check`, `uniterra-plugin-manager`, `dshmarket`, `ds-bot`,
  `dsh-context`, `dsh-pet`, or `@xmanrui/dsh-im` and remove them, and restore any `link:` dependency the sync
  replaced with a `github:` pin. `~/.dsh/profiles/uniterra` was ours and can be deleted. This tree's own
  `~/.dsh` was verified untouched: the three profile manifests still carry their pre-0.19.0 checksums and no
  `profiles/uniterra` appeared.

## [0.19.0] — 2026-12-02

The product is rebuilt, under the same npm name. The previous layout — an Electron desktop shell, a
`setup`/`update` installer CLI, a provider, a bundled skill package and an updater — is gone. What ships now is
three layers in one direction (PRD §5): `bin/uniterra` hands a profile name over and does nothing else,
`profiles/uniterra` and `profiles/desktop` are ordered bundle lists generated from one manifest, and the three
bundles under `packages/` sit on the same layer as the third-party bundled ones, with no privileged channel.
`0.18.1` was the previous layout's last release; this is the new one's first, and the version line continues on the
same npm page.

### Added

- **The shell** (`bin/uniterra`). It is the whole terminal entry and it does two things: it runs
  `scripts/install-uniterra.mjs`, and when that succeeded it `exec`s `dsh --profile <name>` with the caller's words.
  It interprets exactly one word — `desktop`, which selects the profile carrying the desktop verb — and gives every
  other word to the launcher untouched. `scripts/check-shell-handover.mjs` enforces both the two-job count and the
  sync-then-handover order, so a third working command fails a gate rather than a review.
- **One manifest, two generated profiles** (`manifests/bundled.json`, `scripts/build-bundled.mjs`). The manifest is
  the single authority: 13 members — 2 carried by the installation (`@deepseek-ai/dsh-base` and the web surface), 3
  ours, 8 third-party. The generator refuses a member the manifest does not describe, pins an own member at the
  version its package declares (`0.0.0-workspace` is a named not-built state, never a version), and writes the
  bundle list, the dependency table and the `uniterra.ownVersions` record. Only third-party members become
  dependencies — that is exactly what the market's Installed tab offers to remove — so a member published nowhere
  carries a pinned `spec` instead of a bare version: `pdd-software-development` at `d780ca57` and
  `tidy-up-your-thoughts` at `945e3eaf`, installed from their own public repositories at first start.
- **The installer** (`scripts/install-uniterra.mjs`). It seeds a Harness home on a first start and reconciles it on
  every later one: an own bundle is linked from `packages/<name>`, a member the manifest dropped leaves, a bundle
  the user installed stays. The shell refuses the boot when it fails rather than starting a profile it could not
  make usable.
- **Three bundles** (`packages/uniterra`, `packages/uniterra-plugin-manager`, `packages/uniterra-startup-check`):
  the `desktop` verb (build the vendored desktop when the build is missing, launch it, pass its exit code back), the
  manager page that presents the bundled and user-installed classes apart and gives a bundled plugin no remove or
  switch-off control, and the admission gate that refuses a start by name or quietly disables a plugin whose
  declared requirements nothing on disk meets.
- **The seven flow models and the shared bench** (`testing/`). `F1`–`F7` carry the decision tables, the `k`-audit
  arrays and the untested lists; `testing/bench/` builds one machine per sample under a temporary home, boots the
  real launcher against it, reads back what the boot left, and throws a named fault when it cannot. A model is
  verified by running its harness, not by reading it.
- **The product's study** (`bin/`, `packages/*/`, `scripts/`, `testing/*/`): seven `AGENTS.md` files, 283 cited
  branch rows, one writer per unit, every `site` re-resolved mechanically and every mermaid block rendered.
- **The vendored Harness and its study** (`vendor/dsh-harness`): the complete upstream monorepo at
  `dsh-v0.2.2-rc.5`, with `VENDOR.md` recording the pin, the divergences and the audit command; each of its 391
  workspace members carries a cited `AGENTS.md` (6,261 branch rows), indexed at `docs/study-index.md`.
- **The project's history** (`docs/history/`). The previous day's plan is gone from disk and its reasoning is not:
  26 decisions (`D001`–`D026`), a timeline, and one file per era, each with the alternatives it rejected.
- **The release workflow** (`.github/workflows/release.yml`). It was deleted with the previous layout
  (`1b1217ca`); it returns publishing `packages/uniterra` to npm as `@uniterra-solutions/uniterra` and creating the
  GitHub Release for the tag with generated notes. npm is authenticated by trusted publishing — the runner's OIDC
  token is exchanged for a short-lived credential, so no token is stored in the repository, which is why the job
  carries `id-token: write`. Two guards remain, both about the registry rather than about correctness: the
  package's declared version must equal the tag's (npm cannot replace a published version), and a version already
  on the registry is skipped. The gate that used to run first — the CI matrix, the clean-container installer replay
  and the `windows-latest` install verification — is removed on request, so nothing has to pass before a tag
  reaches users; `README.md` names the harnesses and the three checks to run by hand, and the workflow's own header
  says the same.

### Changed

- **The `desktop` verb's bundle publishes under the previous line's name** — `@uniterra-solutions/uniterra`, at
  `0.19.0`. The directory stays `packages/uniterra` and the package declares that scoped name; the manifest follows
  (`bundle`, `version`) with the generated profile, its `uniterra.ownVersions` record and the version pin behind it.
  No directory had to move, because nothing in the tree spells a path from a package name any more: the generator
  (`treePackages`) and the installer (`ownPackageDirs`) already resolved an own member by the name its
  `package.json` declares, and the bench's `ownPackageDir` — which spelled `packages/<bundle>` from the name — now
  does the same. That was a latent bug for any scoped package, not only this one. The plugin's `name` export and
  the loader row's `id` stay the short `uniterra`, so the diagnostics prefix stays `uniterra: …`; the row's `name`
  is the scoped package, because the loader resolves it as a module specifier from the profile directory and a
  short name there fails to import — the start then proceeds with one entry unactivated, which is how it hid from
  the models that never assert the verb. The other two bundles stay at `0.0.0` because they are not published.
- **Upgrading needs the old global CLI gone, and the check says so.** Reusing the name put the bundle in the same
  resolution slot as the `0.18.1` CLI the previous layout installed globally: a profile bundle is resolved from the
  installation's require paths first and the profile's second
  (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:654`), and
  `packages/uniterra-startup-check/src/packages.js` mirrors that order. On a machine that still carries
  `@uniterra-solutions/uniterra@0.18.1` next to the dsh installation, the start is refused with
  `bundled member "cli" (@uniterra-solutions/uniterra) at <path> declares no dsh.bundle.patch`, naming the stale
  copy — remove or upgrade that global install, and `npm i -g @uniterra-solutions/uniterra@0.19.0` replaces it with
  the bundle itself.
- **The two skill sets are no longer packages in this tree.** The PDD skill set and the tidy-up-your-thoughts set
  are bundled members carried by their own public repositories and installed from them at first start, like the
  other third-party bundled members. `manifests/bundled.json` gains a member field `spec`: the install spec of a
  third-party member that is published nowhere, pinned to the full commit that carries its `version`. The
  dependency a generated profile writes for such a member is the spec, not the bare version.

### Removed

- **The previous layout's packages** — `packages/uniterra-desktop` (the Electron shell), `packages/uniterra-cli`
  (the `setup`/`update` installer), `packages/uniterra-provider`, `packages/uniterra-skills` and
  `packages/uniterra-updater`, together with the tree that carried them (`1b1217ca`). The desktop application did
  not leave the product: it is the vendored Harness's, and the `desktop` verb builds and launches that one.
- **The rest of the previous layout's furniture**: `.plan/` (archived into `docs/history/`), `patches/`,
  `scripts/verify-cli-container/`, `scripts/verify-windows-install/`, the ESLint/Prettier/TypeScript toolchain, the
  husky hook and the `vendor/dsh-plugins/` tree. There is no `pnpm test` and no `pnpm lint`; a change is verified by
  running the flow models and the three checks.

## [0.18.1] — 2026-09-13

The v0.18.0 tag never published: its release gate failed on two suite defects that only the Linux runners expose, so **this is the release that carries the 0.18.0 content** — the entries below are unchanged apart from these fixes, and 0.18.0 is skipped on npm.

### Fixed

- **The desktop updater-spawn test can no longer cancel its neighbours** (`packages/uniterra-desktop/test/update-progress-pbt.test.mjs`). `spawnUpdater` unrefs the child ON PURPOSE (the app quits right after the spawn), so awaiting its `exit` let the event loop drain first: the runner cancelled that test — and the two after it — with "Promise resolution is still pending but the event loop has already resolved". The test now keeps the child referenced and kills it in a `finally`; the macOS run had merely been lucky.
- **The container PBT models a real installed copy** (`scripts/verify-cli-container/pbt/provisioning-pbt.test.mjs`). Its `STALE_DETECTION` fixture wrote a `package.json`-only stub for every built-in, which the strengthened staleness rule (every implementation file the SOURCE ships must exist in the copy, or the copy is stale) correctly reads as drift — so the property could never observe the matching-copy case. The fixture now materializes a copy of the source and damages only the generated target.

## [0.18.0] — 2026-09-13

_Tagged, never published — its release gate failed on the two suite defects fixed in 0.18.1 above, so nothing reached npm or the GitHub releases. The 0.18.1 release ships exactly the content below._

### Added

- **Machine-readable update progress with a durable completion record (issue #15)** (`packages/uniterra-cli/src/update-progress.ts`, `packages/uniterra-desktop/src/update-progress.ts`, `packages/uniterra-desktop/src/update-launch.ts`). `uniterra setup` and `uniterra update` now emit NDJSON progress events on stdout beside the untouched human output: every event line starts with the fixed sentinel `@@uniterra `, the key set is CLOSED (`v`/`run`/`seq`/`at`/`event`/`stage`/`status`/`message`), `seq` starts at 0 and increments by exactly one per run, and no human line may start with the sentinel — the prefix compare alone partitions the two streams. The human half stays exactly one init notice, one start/end line per EXECUTED stage and one run summary. With `UNITERRA_UPDATE_PROGRESS_FILE` set, the same events are mirrored line for line into a durable record; the desktop reads that record on its next boot and shows the last UNCONSUMED terminal run exactly once (`pendingSummary` → `progressDialogContent`, then a consumption marker, so the following boot is silent). That record is the only channel that survives an update: Update Now quits the app and the updater then replaces the CLI itself, so no process is left to be told the outcome. The updater hand-off lives in its own module, `src/update-launch.ts` — the one spawn site, detached and `unref`ed, which is also what puts the record path into the child's environment.
- **The Skill Market built-in (issue #27)** (`vendor/dsh-plugins/dsh-skill-market/`, `packages/uniterra-desktop/src/builtin.ts`). `QQ-M/dsh-skill-market` is vendored at its pinned main-branch commit (there is no npm release) and registered as a `kind: 'vendor'` built-in, so it rides the existing copy + staleness + retirement provisioning. It adds a "Skill Market" page to the settings UI that searches GitHub for skill repositories and installs them with one click into dsh's USER SKILL ROOT (`<DSH_HOME>/skills` — the root the model's `skill` tool reads), served by the host half as a same-origin JSON API. Five LOCAL PATCHES are recorded in `vendor/dsh-plugins/VENDOR.md` and the vendor-plugins doc row, each with a removal condition: the bare `schemastery` import (no dsh profile resolves the scoped one), a pure `resolveSkillRoot()` (the author's `/root/.dsh/skills` default and his token-file path are gone), the dropped `@deepseek-ai/dsh-client-runtime` inject row/peer (absent from the pinned family), READMEs that no longer name author paths, and the containment fix recorded under Fixed below.
- **`planSurfaces` — the launch-surface plan of one run (issue #28)** (`packages/uniterra-cli/src/install-logic.ts`). Over every (command, open, dryRun, platform, destination) combination a run yields at most one Electron surface, exactly one iff `open` && !`dryRun`, ZERO browser surfaces, and the Electron target is a path rather than a URL — the machine-checkable half of "one update leaves exactly the desktop window".

### Changed

- **The bundled `dsh-skill-creator` skill writes to the user skills root by default** (`packages/uniterra-skills/src/skills/dsh-skill-creator/SKILL.md`). It used to say "the narrowest root that matches who needs it" with no default; a personal skill now defaults to `<dshHome>/skills` (`~/.dsh/skills`, rank 400 — the list the `skill` tool and the user both see), a project root is for a repository-bound skill only, and a new pitfall covers filing a personal habit inside one repository. The catalog description carries the default and stays inside the 500-character window.
- **The project docs follow the release**: `AGENTS.md` (the desktop and CLI responsibility-map entries), `docs/modules/uniterra-cli.md` (a new Progress Stream section with the export table, the sentinel and the cross-package wire contract, the durable record, and the single-surface decision), `docs/modules/uniterra-desktop.md` (the two new modules, the boot step that reports the last update once, and the rebuilt staleness rule), `docs/modules/uniterra-skills.md` and `docs/testing.md` (the new suites plus the rule that a property asserts the STANDARD's literal, never the constant under test).

### Fixed

- **The update sentinel matches the plan of record** (`packages/uniterra-cli/src/update-progress.ts`, `packages/uniterra-desktop/src/update-progress.ts`). Both packages shipped `@uniterra ` while the PRD fixes `@@uniterra `, and the shipped tests took their expected bytes from the module constant they were testing, so they passed on either spelling. Both codecs, both golden vectors and two new property suites now pin the documented bytes.
- **A one-click skill install copies repository bytes only** (`vendor/dsh-plugins/dsh-skill-market/index.js`). `copyTree()` followed symlinks, so a market repository shipping `leak -> ~/.ssh/id_ed25519` made the install copy bytes from OUTSIDE the downloaded tree into the model-readable skill root. An entry is now copied by its own kind: anything that is not a regular file is skipped.
- **Built-in provisioning is total and foreign-preserving** (`packages/uniterra-desktop/src/builtin.ts`). A manifest body that is not a JSON object (`null`, an empty string, `42`, an array) is left alone instead of throwing out of the boot pass; a `bundles` value in ANY shape — the flat list this pass writes, a name→flag map another tool writes, a nested list — keeps every row it names, so a foreign profile no longer loses its rows; and staleness is judged by the implementation files the SOURCE ships, every one of which must exist in the installed copy, so a copy that lost a runtime file to an interrupted update is healed on the next boot.
- **The dsh spawn contract cannot be re-opened through an option value** (`packages/uniterra-desktop/src/dsh-process.ts`). A profile beginning with `--` would have been parsed by dsh as a flag, re-enabling the OS browser handoff the shell suppresses; such a value is now attached to its option (`--profile=<value>`), which every parser reads as a value.
- **The acceptance table names the suite that exists** (`.plan/13-09-2026/issues-15-27-28/ACCEPTANCE.md`). All twelve evidence rows cited `pnpm --filter @uniterra-solutions/uniterra-cli test`, which matches no package: it printed "No projects matched the filters" and exited 0, so the gate could never fail. The rows now name the real package.

## [0.17.1] — 2026-09-13

### Added

- **Two bundled authoring skills: `dsh-skill-creator` and `dsh-prompt-writer`** (`packages/uniterra-skills/src/skills/dsh-skill-creator/SKILL.md`, `packages/uniterra-skills/src/skills/dsh-prompt-writer/SKILL.md`). `dsh-skill-creator` teaches the dsh skill contract end to end: the six roots a skill can live in and their precedence (project `.dsh/skills` → `.agents/skills` → custom dirs → user `<dshHome>/skills` → the agents home → the read-only bundled root), kebab-case naming plus the two supported layouts (`<name>/SKILL.md`, `<name>.md`), the frontmatter fields (`name`, `description`, `whenToUse`, `disable-model-invocation`, `user-invocable`) and the visibility combination each produces, body-writing principles, resource layout, and how to verify discovery. `dsh-prompt-writer` turns a request into one self-contained executor order: the six beats (recon with real tools → settle every decision in one `ask_user_question` call → write the complete order → deliver it as a single four-backtick fenced block → hand it to the executor → verify with real tools), the canonical order structure, the dsh dispatch specifics (a `subagent` sees no conversation, so the order carries everything; `run_workflow` args stay tiny) and `references/pbt-first-dev-mode.md` with the tests-first rules every software order bakes in. Both are provisioned from `SKILL_NAMES` and asserted by `packages/uniterra-skills/test/provision.test.mts`.
- **Retired workflow capsules are healed out of already-provisioned profiles** (`packages/uniterra-desktop/src/builtin.ts`). `RETIRED_WORKFLOW_CAPSULES` names the capsule files uniterra itself provisioned for skills that left the bundle, and `ensureWorkflowCapsules` removes them from `$DSH_HOME/workflows` unconditionally — before its `skillsDir` check — so a profile heals even when the bundle no longer resolves; the copy loop also skips those basenames, and the `true` return now reports a removal as well as a write. Pinned by `packages/uniterra-desktop/test/workflow-capsule-provision-pbt.test.mjs` (including a deterministic case for an undefined or missing skills dir) and `test/builtin-pbt.test.mjs`.

### Changed

- **The bundled review workflow is the only persisted `dsh.workflow` capsule** (`packages/uniterra-skills/scripts/build-workflow-capsules.mjs`): the builder now emits `src/skills/uniterra-review/workflows/review.workflow.json` alone — its prompt still composed from the skill's `references/*.md`, its provenance timestamp still fixed, so a rebuild stays byte-identical — and the `implementSource()` / `simplifySource()` builders plus the `extractPrompt()` helper they needed are gone.
- **The registry, the test suites and the docs follow the new set** (`packages/uniterra-skills/src/index.ts`, `test/`, `AGENTS.md`, `README.md`, `docs/`). `SKILL_NAMES` now provisions eight skills — `uniterra-pbt-debugging`, `uniterra-review`, `manage-agents-md`, `manage-git-repo`, `project-documentation`, `uniterra-qa`, `dsh-skill-creator`, `dsh-prompt-writer` — and the capsule-contract, orchestration-PBT and deterministic-regression suites cover the review capsule only, with every REVIEW invariant (single pass, the standard documents verbatim in both prompts, `compliance` pass-through, a failed fixer surfacing as `failed`) preserved. Every live reference to the retired pipeline is gone; the retired-name lists and this changelog are the only remaining mentions.
- **The two rule documents — `AGENTS.md` and `docs/conventions.md` — are compressed under a 32,000-byte combined budget** (19,641 bytes after the change). They are the always-loaded orientation surface: AGENTS.md's per-package narratives became one-line responsibility-map entries that link the module doc which already owns the detail, and conventions.md's wide rule tables (whose prettier pipe-padding alone cost roughly 14 KB) became compact bullet lists plus a new Workflow Capsules section. Every rule survived, and both files now state the budget with the `wc -c` check, so the next edit cannot silently regrow them.

### Removed

- **The `uniterra-plan` / `uniterra-implement` / `uniterra-simplify` pipeline skills and their capsules** (`packages/uniterra-skills/src/skills/uniterra-plan/`, `uniterra-implement/`, `uniterra-simplify/`, their `scripts/init_plan.mjs` / `scripts/init_task.mjs` scaffolding CLIs, `workflows/implement.workflow.json`, `workflows/simplify.workflow.json`, and `test/scripts.test.mts`). The three phase skills were stages of ONE workflow rather than independently useful capabilities, and what they carried now ships as the two authoring skills above plus `uniterra-review`. The names joined `RETIRED_SKILL_NAMES` (`packages/uniterra-skills/src/index.ts`), so a profile provisioned by an earlier version drops the three skill directories on the next boot, and `RETIRED_WORKFLOW_CAPSULES` drops the two capsules from `$DSH_HOME/workflows`.

## [0.17.0] — 2026-09-13

**The DeepSeek Harness moves to the 0.1.5-rc.2 family, which raises the session-log format to v3 — the session layer of this upgrade is ONE-WAY. Back up `~/.dsh` before the first 0.1.5 launch** ([setup.md](docs/setup.md#upgrading-a-012-era-profile-session-v3-is-one-way)). A resumed pre-upgrade conversation also keeps the tool roster it was created with, so start a NEW conversation after upgrading ([setup.md](docs/setup.md#start-a-new-conversation-after-upgrading)).

### Added

- **Turn-completion notifications: a finished turn raises one native OS notification carrying the session title and how the turn ended** (`packages/uniterra-desktop`, `src/notifications.ts` / `src/turn-observer.ts` / `src/dsh-observer.ts`). The shell owns the whole path — this replaces the retired `dsh-notifier` plugin rather than extending it, so there is no bundle row to reconcile. The preference lives in the profile's `.uniterra.json` (`notifications.turnComplete`, **default ON**) and is driven by a native application-menu checkbox; the file is shared with the optional-plugin toggle, so a write is additive and an illegible user file is never rewritten. Only user-facing sessions are followed — an intermediate subagent turn never notifies — and one `turn/end` frame produces exactly one notice however often a follow stream replays it (the stream replays its opening window on every reconnect by design). **Fail-soft by construction:** no auth cookie, a refused socket, a malformed frame or a dead runtime all degrade to silence and a log line, never an error, and nothing blocks boot. The transport deliberately never opens the `$events` waterfall stream — its `approval/request` and `user-questions/request` frames stall host settlement process-wide unless the subscriber answers each one. Guarantees pinned by `test/turn-notification-pbt.test.mjs`, `test/turn-notification-preference-pbt.test.mjs`, `test/turn-observer-pbt.test.mjs` and `test/turn-observer-transport.test.mjs`, plus a LIVE harness (`scripts/verify-turn-notification/run.sh`) that boots the bundled dsh in a throwaway `DSH_HOME` and drives the real transport — because a wire seam read out of the vendored sources is a claim about the shipped runtime, not a fact.
- **`dsh-ego-browser` is vendored and registered as a built-in** (`vendor/dsh-plugins/ego-browser`, `packages/uniterra-desktop/src/builtin.ts`): 32 `ego_*` browser-automation tools plus a realtime watch panel (live SSE screencast, direct mouse interaction, download capture, human-verification notice). It is vendored **without a local patch** — the deliberate, documented exception to the "vendor only to customize" policy: npm's only ever release peers on `@deepseek-ai/dsh-client-runtime`, a package the pinned family no longer ships, so an npm import cannot resolve, while this pin declares `dsh.engines.dsh >=0.1.2-rc.1` and self-inserts its own Loader row. Upstream verbatim, **MIT**; its bare `schemastery` runtime dependency is installed as a profile runtime dep (`PROFILE_RUNTIME_DEPS`).
- **A live verification harness for the turn observer** (`scripts/verify-turn-notification/`): re-runnable, boots the bundled dsh in a throwaway `DSH_HOME` and asserts the real transport end to end (root-token cookie exchange, `session/list`, `session/follow`). `AGENTS.md` now requires it after any `dsh-observer.ts` change or dsh pin bump.

### Changed

- **Every `@deepseek-ai/*` dependency is pinned exact at 0.1.5-rc.2 and `vendor/dsh-harness` is re-pinned to the `dsh-v0.1.5-rc.2` tag** (commit `fb2c4b9e`) — the desktop devDependency, the provider's peers, and the vendored tree stay consistent, and the pin ledger records the status of each local divergence. The two pnpm patches are re-derived against the 0.1.5 tarballs: same alias-only semantics, renamed to the 0.1.5-rc.2 targets, each now carrying a `REMOVAL CONDITION` header.
- **Session logs move to format v3, and the upgrade is one-way** (`docs/setup.md`, `docs/architecture.md`). The first 0.1.5 launch migrates a pre-upgrade session in place — header and events rewritten, `agentPreset: "code"` → `ptc`, the original log left untouched beside the new `session.v3.jsonl.zstd` — and a 0.1.2-era app can no longer read it. Resuming an upgraded session in the older app appends to the frozen pre-upgrade file while 0.1.5 keeps writing the v3 file: two logs, one session id, silently diverging, with no downgrade migration in either direction. The docs carry the backup command and the rollback guidance.
- **A resumed pre-upgrade conversation keeps the tool set it was created with** (`docs/setup.md`). dsh rebuilds a live session from its own log, so the request replayed to the model carries the roster recorded when that session was created: measured at **75 tools with 17 retired `browser_*` and no `ego_*`** for a resumed pre-upgrade session versus **93 tools with 32 `ego_*`** for a new one. An old conversation that decides to browse calls a tool that no longer exists; everything else (chat, files, bash, git, `computer_*`, workflow) is unaffected, and a new conversation is always current. This is a session-log property of dsh, not something the app can migrate.
- **The desktop shell is adapted to every 0.1.5 surface it owns** (`packages/uniterra-desktop/src/`). `ensureProfileInitialized` asks the CLI for a boot-free `--profile web --dump-config` before provisioning, so a machine that has never run dsh gets a real profile instead of the bare shipped template — without it the first boot ended with no built-ins and `run_workflow` unavailable. `ensureWorkflowCapsules` provisions the three pipeline capsules into `$DSH_HOME/workflows` byte-idempotently. `startDsh` now passes `--no-open` (dsh otherwise hands its readiness URL to the operating system's default browser, and the shell IS this app's browser) and fails fast when the child dies before readiness — racing the exit against the 60 s readiness window and cancelling the losing wait, which is also what took the spawn suite from 60.1 s to 2.1 s. `resolveDshCliPath`'s Windows `.pnpm`-store scan now takes the NEWEST `@deepseek-ai+dsh@*` shard; `readdir` order had resolved a stale 0.1.2-rc.1.
- **`preset-compat` converges on 0.1.5: only the settings half still needs it** (`packages/uniterra-desktop/src/preset-compat.ts`). Session HEADERS migrate natively — the installed `v0 → v1 → v2 → v3` catalog rewrites `agentPreset: "code"` → `ptc` in every old header and `agent-preset/selected` event, and deliberately leaves a native v3 header alone — so resuming an old session no longer needs the shim. The settings row `agent-presets.default: code` is NOT migrated by upstream and is read verbatim as the roster's default preset id, so a session naming no preset still fails until the row exists; the user-preset shim is kept, never overwrites an existing file, and carries its removal condition. The measurement is recorded in the module doc.
- **The developer toolchain is upgraded** (`package.json`, `eslint.config.mjs`, `tsconfig.base.json`): eslint + `@eslint/js` 9 → 10, typescript 5.9 → 6.0.3 (deliberately not 7.x), `typescript-eslint` 8.70.x, `@types/node` 22.20.2, `lint-staged` 16 → 17. Rule intent and thresholds are unchanged — `strictTypeChecked`, `--max-warnings 0`, the same `vendor/`/`lib/`/`dist/` ignores — with no `@ts-ignore`/`@ts-expect-error` escape hatch added anywhere.
- **The vendored plugin pins move with the family** (`vendor/dsh-plugins/`): `@dsh-external/workflow` → v0.1.4 (metadata-only over v0.1.3 — `lib/engine.js` byte-identical, only the version stamps move; its five content patches stay under the same package version), `dsh-deep-whale` → v0.1.2, and `dsh-shortcuts` gets two further client seams re-planted on the native 0.1.5 API (`ctx.sidebarRight.toggleExpanded()` for the details toggle, the transient `assistant/live-chunk` entry for the streaming copy fallback) with the four 0.1.2 patches intact — all 34 shortcuts individually re-verified with zero missing seams.
- **`dsh-better-sidebar` moves to the native sidebar API and the built-in set is re-verified end to end** (`packages/uniterra-desktop/src/builtin.ts`, `docs/modules/vendor-plugins.md`). Every npm built-in is evaluated on 0.1.5 with a recorded verdict covering load plus one key action; no entry is silently disabled — a failure is an explicit recorded degradation or a follow-up issue.
- **Docs and specs synced with the code** (`AGENTS.md`, `README.md`, `docs/`). The turn-notification feature is documented for the first time (module doc, README, architecture diagrams and flow, testing lanes, conventions), the desktop module doc's staleness rule is corrected (vendored AND workspace copies are compared by `package.json` version OR a content fingerprint of the shared implementation files — the text claimed version-only for workspace copies), the vendor update policy's pinned-family reference is corrected to 0.1.5-rc.2, and the project-structure doc's package count, vendor-plugin table and script rows match the tree again.

### Removed

- **`packages/uniterra-systemprompt` and its `@earendil-works/pi-coding-agent` (pi-ai) dependency are gone** — with the root `tsconfig.json` project reference, the CI step that ran its test, its documentation page and its rows in the docs and `AGENTS.md`. The working-rules injection it implemented is deliberately not reimplemented here.
- **Three npm built-ins are retired into the 0.1.5 core instead of shipping twice** (`packages/uniterra-desktop/src/builtin.ts`): `dsh-file-upload` (the web app now carries its own `id: file-upload` Loader row, and 0.1.5's loader REJECTS a duplicate entry id — a profile still listing the plugin cannot boot 0.1.5 at all, `duplicate loader entry id: file-upload`), the browser-automation plugin (superseded by the vendored `dsh-ego-browser`), and the subagent model picker (the native `subagent` tool selects `provider`/`model` per delegation). Each stays declared `retired: true` in the same registry, so an already-provisioned profile is healed by removal on its next ensure pass — bundle rows, `dependencies` entries and installed copies — idempotently, and user-installed copies are never touched. Their `minimumReleaseAgeExclude` entries and docs rows are gone.

### Fixed

- **Both provider serializers handle the `file` content block dsh 0.1.5 added** (`packages/uniterra-provider`, `src/serialize-chat.ts` / `src/serialize-response.ts`). The block-type switches are exhaustive, so the new variant was a build error (`switch-exhaustiveness-check: Cases not matched: "file"`) before it could ever be a wire problem; each serializer now projects it explicitly through the harness's `fileHandleText` helper with no blanket `default`, so a future variant still fails the build by name. Regression net: `test/config-compatibility.test.mjs` pins that a pre-upgrade provider configuration still loads (unknown keys tolerated, missing keys defaulted), so an upgraded profile keeps its gateway and model rows.
- **The CLI's update-CLI failure now carries its cause** (`packages/uniterra-cli`, `src/cli.ts`) — the npm error survives the rethrow instead of collapsing into a bare wrapper message.

## [0.16.4] — 2026-09-13

### Changed

- **The plan is now a requirements list plus its acceptance criteria — the architecture design is gone from the whole pipeline** (`packages/uniterra-skills`, `src/skills/uniterra-plan/`). `init_plan.mjs` scaffolds exactly two documents (`prd.md` + `acceptance.md`) and the plan skill gained a read-only reconnaissance step before clarification: it reads the relevant modules, existing tests and conventions first (so every acceptance evidence entry cites a real path or command in the repo), then clarifies ONLY the requirements, the acceptance criteria, and the facts/constraints the repo cannot answer (external-system behavior, compatibility commitments, organizational conventions, irreversible choices) — anything the repo can answer must not be asked, and the implementation is never co-designed with the user. `prd.md`'s `## Assumptions` section became `## Assumptions & Constraints` (a constraint that cannot be derived from the repo lands as a requirement or an acceptance row, never as design prose), and `acceptance.md` now asks for evidence that already exists in this repo. The plan skill, the scaffolding CLI, `README.md` and the project docs were synced; no design artifact is scaffolded, read or referenced anywhere in the pipeline any more.
- **`uniterra-implement` now executes against the acceptance criteria as the specification** (`packages/uniterra-skills`, `src/skills/uniterra-implement/`, `scripts/build-workflow-capsules.mjs`). The red suite is written as **test as spec** — every acceptance line maps to at least one test and every test traces back to a requirement — and the decomposition step gained a **seam rule**: every cross-task seam (an interface, a serialized shape, an event one task emits and another consumes) must already be pinned by a test or be promoted to a requirement / acceptance line, with seam-sharing tasks dispatched in the same batch (each mocking the seam) or in separate batches with the provider first. Each task brief now carries its own requirements + acceptance + allocated tests (`## Requirements & Acceptance` in `init_task.mjs`'s template), so a subagent holds only its own slice of the spec. The `implement` capsule returns per-task evidence — `{ status: 'done', agents, reports }` or `{ status: 'failed', batch, reports }`, each report a `{ id, ...structured }` entry in dispatch order (a child that returned nothing stays visible as `{ id, failed: true }`) — and the skill gained a reconciliation step: every requirement must be claimed by some report's `satisfied_requirements`, and every one-line `deviations` entry is adjudicated (a spec problem goes back to the user and into `acceptance.md`; an interface change is checked against the affected tasks' tests). The design-deviation rule is gone: the fixed rules now forbid weakening, narrowing or deleting an allocated test (a test believed wrong stays RED and is recorded), which is the only remaining spec-issue channel.
- **`uniterra-review` reviews against the requirements of record — requirement as standard — and produces the compliance table itself** (`packages/uniterra-skills`, `src/skills/uniterra-review/`, `scripts/build-workflow-capsules.mjs`). `run_workflow('review', { task, standard })` takes an optional `standard = { requirements, acceptance }` (repo-relative paths to the plan's `prd.md` + `acceptance.md`); both documents are read at run time and inlined VERBATIM into the review AND the fixer prompt under `## Standard (authoritative — the requirements + acceptance of record)` — documents in, main-agent narrative out, so the anti-pollution boundary is structural rather than advisory. The review agent audits every requirement line (acceptance line → the test it names → exists / passes / non-hollow) and returns `compliance` rows (`pass` / `fail` / `missing` / `contradiction`, an optional additive schema field) plus the three instrument findings — **coverage gap**, **hollow test**, **spec contradiction** — while the three-layer PBT verification stays as the standard-external axis; the fixer receives the standard too and never repairs against a requirement (a conflicting report is refused, explained, and reported as `failed` under the existing semantics); the main agent aggregates the compliance summary (requirements X/Y, acceptance M/N) next to the severity report, still trusting the reported evidence instead of re-running the tests. With no `standard` the review behaves exactly as before (pure code modelling), which the capsule contract tests pin. The same authority shift reaches `uniterra-simplify`: its binding context is now `requirements` + `acceptance`, the legacy `design` block is optional, and its absence is never a reason to simplify away required machinery.

## [0.16.3] — 2026-09-10

### Fixed

- **DeepSeek rejected the continuation of any tool-call turn whose answer carried no reasoning** (`packages/uniterra-provider`, `src/serialize-chat.ts` / `src/serialize-response.ts`). Both serializers gated the thinking-mode passback on "reasoning appeared somewhere earlier in the conversation" (`sawReasoning`), so the FIRST tool-call turn — and every turn before the model produced its first chain of thought — replayed a call the gateway could not recognize: Chat omitted `reasoning_content`, Responses omitted the `reasoning` item, and the next request failed with "The `reasoning_content` in the thinking mode must be passed back to the API". Chat now carries the field on EVERY tool-call turn (a reasoningless turn round-trips as the empty marker `""`) and Responses emits a `reasoning` item before every tool-call turn — the turn's own reasoning, else the conversation's most recent real chain of thought, else a single-space placeholder (an EMPTY reasoning item is rejected too). Regression net: `test/reasoning-preservation.test.mjs` (deterministic agent-loop cases for both directions plus the seeded serialize properties).
- **Responses tool calls were replayed under an id the gateway never minted** (`packages/uniterra-provider`, `src/translate-response.ts`). The translator keyed a translated `function_call` on the per-response item id, while DeepSeek's Responses API validates a thinking-mode continuation against the id it minted itself (`call_id`) — so replaying the item id forced a reasoning passback on turns whose answer produced none. The translator now adopts the upstream `call_id` (the bare item id is only the fallback for gateways that omit it), and the done/terminal item is authoritative for the id, refreshing a block that already streamed from deltas. Regression net: `test/reasoning-preservation.test.mjs` (adoption, fallback, and translate → serialize round-trip cases plus a seeded per-shape property) and the smoke wire assertions.
- Existing profiles pick both fixes up on their next launch without a version bump: the desktop's `copyBuiltinsStale()` compares the installed copy against the source by `package.json` version AND the shared-file content fingerprint, so the same-version provider bundle is re-provisioned.

### Changed

- **Docs and specs synced with the code** (`docs/`, `README.md`, `AGENTS.md`). The provider README + module doc now state the passback rule as implemented (every tool-call turn) and the call-id adoption, and the module doc gained the matching maintenance rule; `docs/testing.md` and `AGENTS.md` mirror what the suites lock, including the corrected built-ins staleness rule (version AND shared-file content identity — the text claimed workspace copies are compared by version alone). The built-in inventory was resynced with the registry: `dsh-notifier` is retired (`README.md`, `docs/tech-stack.md`, `docs/modules/vendor-plugins.md`), `dsh-git-worktree` and the vendored `@dsh-external/workflow` layer are listed, the npm built-in count is 9, and the README quick start no longer names the pre-rename Windows install path (`%LOCALAPPDATA%\Programs\cardo` → `\Uniterra`). The retired `dsh-notifier` entry also left the root `pnpm-workspace.yaml` `minimumReleaseAgeExclude`, and four test files were restored to Prettier compliance.

## [0.16.2] — 2026-09-09

### Fixed

- **The `llm-uniterra` settings page could not load when dsh mounted the settings provider after the provider plugin** (`packages/uniterra-provider`, `src/index.ts`). The plugin read the settings service with a synchronous `ctx.get('settings')` at apply time, which resolves to `undefined` whenever the settings provider mounts later in the boot order (the real dsh boot order, confirmed against a live `web` profile): the namespace never registered, so the settings page's `llm-uniterra` section lookup and the model directory both came up empty. The section now attaches through `ctx.inject(['settings'], …)` + `installSection` — it registers under either mount order and hands the composition entry back when the provider detaches. Regression net: `test/provider-recognition.test.mjs` (mount-order property plus the exact late-mount deterministic case).
- **Multimodal models behind an OpenAI-compatible gateway were not recognised as multimodal** (`packages/uniterra-provider`, `src/adapter.ts` / `src/serialize-chat.ts` / `src/serialize-response.ts` / `src/client/`). The catalog reported `inputModalities: ['text']` for every row, so dsh's image preflight replaced attachments with its text placeholder, and the serializers refused image blocks outright. Catalog rows now declare `inputModalities` (`['text', 'image']` marks a vision model; an omitted row stays text-only), models.dev matches fill it from `entry.modalities.input`, and the settings page gained a per-row vision toggle. A request carrying an image now resolves every durable attachment through the profile's attachment service (`readImageRequest`, 4 MP / 4 MiB budget) and serializes it as chat `image_url` data URLs or Responses `input_image` parts — tool-result images are lifted onto the following user message, and an image with no attachment service mounted is refused loudly instead of silently dropped. Regression net: `test/image-modality.test.mjs` (seeded properties over the model directory and the wire bytes, deterministic per-protocol cases plus the text-only projection).

## [0.16.1] — 2026-09-06

### Changed

- **The `uniterra-plan` skill no longer runs an automatic plan-document review** (`packages/uniterra-skills`, `src/skills/uniterra-plan/`). The planning phase now stops at the user-confirmed `prd.md` / `design.md` / `acceptance.md`: the three review-agent prompts (`prompts/requirement-list-review.md` / `design-review.md` / `acceptance-review.md`), the historical `scripts/review-workflow.md`, and the persisted `plan-review` workflow capsule (`workflows/plan-review.workflow.json`) were removed; `build-workflow-capsules.mjs` and its capsule contract / orchestration tests now cover only the three remaining pipeline workflows (`implement` / `review` / `simplify`). The skill steps, `AGENTS.md`, `README.md`, and the project docs were updated accordingly — review or simplify the implemented changes later with `uniterra-review` / `uniterra-simplify` instead.

## [0.16.0] — 2026-09-05

### Changed

- **dsh-notifier retired as a bundled built-in** (`packages/uniterra-desktop`, `src/builtin.ts`, per `docs/proposals/2026-09-02/retire-dsh-notifier/PROPOSAL.md`). The plugin no longer ships in the default built-in set: the registry declares it `retired: true`, `removeRetiredBuiltins()` heals its bundle row, dependency entry, and `node_modules` copy out of already-provisioned profiles, and the expected-bundle set no longer includes it — users can still install it manually via `dsh plugin add`. Regression net: `packages/uniterra-desktop/test/builtin-pbt.test.mjs` (registry + retired-heal cases).

### Fixed

- **Four dsh-shortcuts client seams were broken after the `0.1.2-rc.1` host update** (`vendor/dsh-plugins/dsh-shortcuts`, local patch). (1) `⌘N` and the palette New Session row called `workspaces.startSession`, which does not exist on the pinned `IWorkspaces` (create/rename/delete/insertBefore/archiveSession/insertSessionBefore only) — the action threw and created nothing; it now creates through `sessions.create({ workspaceId? })` (target = current session's workspace, else the most recently active one) and opens the new id via `sessions.open`, mirroring `ui-workspace.startSession`. (2) Copy-last-message read the `conversation` session projection, which the pinned family does not provide (keys: modelSelection/title/todos/permissions/plan/goal/tokenUsage/contextPressure/contextBreakdown/sessionStats/imageLimits/sessionListMetadata) — a permanent no-op; it now reads `binding.eventSource` (last `assistant/message` text blocks, falling back to the last `chunkrow/text-chunks` run while streaming). (3) Focus-composer probed `textarea`, but the pinned composer is the contentEditable div with `role="textbox"` (ComposerContentEditable, the only such element in the client) — nothing was focused; it now focuses `[role="textbox"]`. (4) Theme toggle hardcoded the light/dark pair, so a registered non-built-in theme (skin, e.g. the deep-whale maid-dark theme) was dropped to the base `light`; it now toggles only the built-in pair and leaves a skin theme active. Regression net: `packages/uniterra-desktop/test/dsh-shortcuts-plugin-contract.test.mjs` (plugin-side surface table), `dsh-shortcuts-dsh-api.test.mjs` (oracle over `vendor/dsh-harness` sources), `dsh-shortcuts-behavior.test.mjs` (behavior + PBT), and `scripts/verify-dsh-shortcuts-smoke/run.sh` (real dsh web boot). Ledger and docs updated (`vendor/dsh-plugins/VENDOR.md`, `docs/modules/vendor-plugins.md`, `docs/testing.md`, `docs/conventions.md`, `AGENTS.md`).

## [0.15.2] — 2026-09-05

### Fixed

- **`run_workflow` crashed and marked every finished child agent failed after the `0.1.2-rc.1` host update** (`@dsh-external/workflow`, vendored patch). dsh `0.1.2-rc.1` removed the public `Session#events` accessor (the session-API refactor replaced it with `snapshotEvents()` / `ownEvents()` / `eventAt()`), so the engine's result-collection helpers (`usageOf`, `observedToolEvidence`, `latestAssistantText`, `childRecordedCompleted`) threw `TypeError: agent.session.events is not iterable` immediately after a child settled: `driveTask`'s catch then recorded `agent-completed { outcome: 'failed' }` for work that had already landed in the workspace, batches stopped advancing, and a run hung in `running` or was cancelled on host teardown ("jobs service disposed"). The engine now reads the child log through `sessionEventsOf()` (the legacy `events` array when present, else `snapshotEvents()`, else `[]`) and every collection call site is wrapped in `collect()` with auxiliary-data fallbacks, so a log-shape surprise can never fail a completed task; the plugin's handoff detection uses the same adapter. Regression net: `packages/uniterra-desktop/test/workflow-engine-session-events.test.mjs` (new-family `snapshotEvents` session, legacy `events` session, and an event-less session — each completes and is collected). Ledger updated (`vendor/dsh-plugins/VENDOR.md`, `docs/modules/vendor-plugins.md`).

## [0.15.1] — 2026-09-04

### Fixed

- **Sessions could not be opened or created after the `0.1.2-rc.1` migration** (`packages/uniterra-desktop`, `src/preset-compat.ts`). dsh `0.1.2-rc.1` renamed the shipped `code` agent preset (Code Mode, the PTC-style TypeScript-program presentation) to `ptc`, but an upgraded profile still names the legacy id in two places: `$DSH_HOME/settings.yaml` (`agent-presets: default: code`) and every pre-upgrade session log header (`agentPreset: "code"` in the version-0 header line). dsh resolves presets by id, so every session create/resume failed with `agent-presets: preset "code" not found (available: standard, ptc, minimal, cordis)` and the web UI surfaced it as unresolvable sessions ("session not found" / resume failed) while the session logs remained on disk. The desktop now provisions a user preset named `code` (a byte copy of the shipped `ptc` composition + metadata) into `$DSH_HOME/.agent-presets/code` at boot via `ensureAgentPresetCompatibility(dshHome, sourceRoot)`; the legacy id therefore resolves to its PTC-mode successor without rewriting settings or log headers, an existing user-authored preset is never overwritten, provisioning is idempotent and fail-soft, and the row is removable once upstream ships a rename migration itself. Regression net: `packages/uniterra-desktop/test/preset-compat-pbt.test.mjs` (write-plan / never-clobber / byte-identity + idempotence / fail-soft / roster invariants) and `packages/uniterra-desktop/test/preset-compat-regressions.test.mjs` (the 0.1.1-rc.2 → 0.1.2-rc.1 upgrade scenario: `default: code` settings row plus a `code`-header session; user-preset protection). Docs and `AGENTS.md` updated.

## [0.15.0] — 2026-09-04

### Added

- **Git worktree session targets as a built-in** (`dsh-git-worktree@0.7.4`, npm — `wloops/dsh-git-worktree`). Isolated sessions per Git worktree with review checkpoints, human-confirmed delivery, and safe recovery. Its peers target the pinned dsh `0.1.2-rc.1` family exactly, so it rides the same `dsh plugin add` npm path as the other built-ins.

### Changed

- **Bundled DeepSeek Harness bumped to the `0.1.2-rc.1` family** (the current `latest`/npm release): the vendored source tree was re-pinned to the `dsh-v0.1.2-rc.1` tag (`a66e4702…`, 2026-09-03) and rebuilt (`vendor/dsh-harness`, ledger + divergences re-applied), the desktop's `@deepseek-ai/dsh` pin moved to `0.1.2-rc.1`, and the workspace lockfile refreshed. Breaking changes absorbed: `@deepseek-ai/dsh-client-runtime` was removed (the web client runtime is `@deepseek-ai/dsh-cordis-client-runner`, composed by the shell), the client wire face moved from `connection.api` (IApiClient) to the typed Remote namespaces on `ctx.remote` (`dsh-api-remotes` assembly — `remote.settings` / `remote.credentials` / `remote.llm`), the settings-section slot gained the `locale` registration field and the owner `close` prop, `ctx.settings.register` replaced the removed `installSettingsSection` helper, cordis bumped to 4.0.2 (strict `inject` guards — optional seams now resolve through `ctx.get`), and `@deepseek-ai/dsh-llm`'s `CallId` was renamed `ToolCallId` — a rename the community plugin ecosystem (including `dsh-git-worktree@0.7.4`, published for this family) has not caught up with, so every plugin still imports `CallId` and the whole plugin layer fails to load on the new family. A TEMPORARY compatibility alias (`export { ToolCallId as CallId }`) ships in both the vendored source (`vendor/dsh-harness` brand.ts — divergence ledger) and as a pnpm patch on the npm family (`patches/@deepseek-ai__dsh-llm@0.1.2-rc.1.patch`), to be removed when the plugins republish against the renamed surface. `uniterra-provider` and the vendored `@dsh-external/workflow` / `dsh-shortcuts` / `dsh-deep-whale` copies were migrated and re-verified (`dsh-shortcuts`'s `dsh.client.inject` + peers now omit the removed runtime package; `dsh-deep-whale` re-pinned to the v0.1.1 tag declaring `dshCompatibility: 0.1.2rc1`; the profile's pnpm settings now disable `autoInstallPeers` — disjoint pre-release families cannot co-resolve in one tree, and only peers can be auto-installed into a conflict).
- **Built-in plugin versions refreshed** to the current `0.1.2-rc.1`-family releases: `dshmarket` 1.21.2 → 1.41.0, `dsh-notifier` 0.8.6 → 0.9.0, `dsh-better-sidebar` 0.15.2 → 0.18.0, `dsh-computer-use` 0.1.0 → 0.2.0. The others (`dsh-file-upload`, `dsh-find-plugin`, `dsh-subagent-model-picker`, `dsh-tool-git`, `dsh-browser-playwright`) are already at their latest.
- Pipeline workflow capsules (`minDshVersion` / `dshVersion`) regenerated for the new family; docs, pin ledgers (`vendor/dsh-harness/VENDOR.md`, `vendor/dsh-plugins/VENDOR.md`), README, `docs/`, and `AGENTS.md` updated.
- App version bumped to `0.15.0` (root / CLI / desktop), provider `0.1.4`, skills `0.5.1`.

## [0.14.12] — 2026-09-03

### Fixed

- **`run_workflow` was denied without asking the user in Code Mode (the PTC agent preset)** (`@dsh-external/workflow`, vendored patch). Two root causes fixed: (1) the approval gate keyed on the session's approval-policy knob instead of the sandbox-mode knob the `/permission` presets actually switch — a `danger-full-access` session whose policy still said `ask` ran the gate and the run was auto-rejected/raced away; `needsApproval` now resolves the session's sandbox mode (`danger-full-access` → the approval step is skipped entirely; `read-only` / `workspace-write` → the user's approval popup), with the policy-based behaviour kept only as the no-sandbox-seam fallback. (2) the run controller permanently forwarded the launching tool step's signal; in Code Mode that signal IS the `run_code` controller, aborted the moment the model's program settles ("run_code settled"), so a background launch (`wait: false`) had its still-pending approval ask settled as `cancelled` ("workflow approval cancelled" — no user prompt) or an already-running fan-out cancelled ~100 ms after start; the run handle now exposes `detach()`, invoked when a launch is handed to the DSH job system, so the run and its pending approval outlive the tool step — synchronous launches keep the binding so cancelling the parent turn still cancels the workflow. Regression net: `packages/uniterra-desktop/test/workflow-engine-approval-mode-pbt.test.mjs` + `workflow-engine-detach.test.mjs`; ledger and conventions updated (`vendor/dsh-plugins/VENDOR.md`, `docs/modules/vendor-plugins.md`, `docs/conventions.md`).

## [0.14.11] — 2026-09-01

### Changed

- **App-wide working rules reworded to plain positive phrasing** (`packages/uniterra-systemprompt`). The 12 injected rules now state what to do instead of what not to do: rule 1 "use plain text in replies — leave emoji out of every message", rule 6 "keep the change scoped to the task" (unrequested refactors stay out), rule 8 "write exactly the code the user's requirements need", rule 9 "write only what you have verified against real documentation", and rule 12 keeps the background-tool start-then-STOP rule but points the meantime at independent work. The rule test suite was extended to pin the new phrasing with dedicated tests for the scoped-change and external-API-verification rules.
- **Pipeline skill contracts reworded to positive phrasing** (`packages/uniterra-skills`). The `uniterra-plan` / `uniterra-implement` / `uniterra-review` / `uniterra-simplify` skills replace "Do NOT / never" negative directives with positive statements ("Use uniterra-implement to execute a plan…", "Leave the plan as it is — author tests and tasks, not a new plan document", "Start from the allocated failing test as the acceptance target and extend it", "Keep a pass verdict over a cosmetic-nit report", "Finish with the `structured_output` call — that call is the result"). The four workflow capsules (`plan-review` / `implement` / `review` / `simplify`) were regenerated from the reworded templates.
- Project docs and conventions (`docs/`, `AGENTS.md`) describe the reworded rules and skill contracts.

## [0.14.10] — 2026-08-31

### Fixed

- **Workflow runs were aborted after 1 h by the engine's whole-run wall timeout** (`@dsh-external/workflow`, vendored patch). `scriptWallTimeoutMs` defaulted to `3_600_000` (1 h), armed as the wall deadline of the WHOLE restricted script — including the time `run(wf, args)` spent awaiting subagents. A long multi-agent fan-out therefore hit "system timeout" while its children were still working: the deadline fired `engine.stop(runId, 'workflow script timed out')`, cancelled every still-running child, and `run_workflow(..., { wait: true })` surfaced a `stopped` run with `workflow script timed out after 3600000ms`. The default is now 8 h (`28_800_000`, in both the schema `z.default` and the `resolveConfig` fallback), so an unconfigured profile gets a wall limit that covers legitimate long runs; the limit stays overridable per profile via the plugin config. Regression net: `packages/uniterra-desktop/test/workflow-wall-timeout-default.test.mjs` (`scriptWallTimeoutMs default is at least 8 hours` + fallback-agreement). Documented in `vendor/dsh-plugins/VENDOR.md`.

## [0.14.9] — 2026-08-29

### Added

- **Three-layer, all-PBT review** (`packages/uniterra-skills`). The `uniterra-review` review agent now models and proves THREE verification layers, every one by property-based tests — (1) **intra-module**: the module's own business logic + lifecycle (state / transition / composition / lifecycle / data invariants via random operation-sequence PBT); (2) **interaction**: the module × each counterpart's contract (emit/accept compatibility, event order, ownership, error propagation) with the counterpart mocked to its contract and its states injected; (3) **integration**: the system slices involving the module with the external world mocked (fs / network / env / clock) — end-to-end no loss / no duplication, leak-free teardown, restart/replay correctness, failures injected at any point. Pure business-rule functions retain oracle-backed properties (inverse / round-trip, reference-implementation differential, algebraic laws, relationally complete contracts, purity laws). "All verification by PBT" is a hard rule; the only exceptions are the security checklist's inherently non-property items (a hardcoded secret, a known-vulnerable dependency).
- **Review knowledge split into responsibility-separated reference files** (`packages/uniterra-skills`). `uniterra-review` now organizes its knowledge as `references/review-agent.md` (core operating manual: mission, anti-bias, three-layer spine, rules, severity, output), `references/model-construction.md` (module / counterpart / system-slice models), `references/invariant-taxonomy.md` (invariant kinds per layer + data oracles + security), `references/test-patterns.md` (sequence / environment-mock fault-injection / input-generating patterns + purpose-naming + >10k background run + shrink), plus the existing fix / main / security-checklist files; `SKILL.md` documents each file's responsibility. The capsule generator composes the one self-contained `REVIEW_PROMPT` from these files at build time (a missing/empty reference fails the build loudly) and the fixer prompt from `references/fix-agent.md`, so `run_workflow('review', { task })` always ships the full knowledge into the agent context with no runtime path lookup; the historical `assets/workflow-template.md` was trimmed to a migrated pointer doc.

### Changed

- README and module docs describe the three-layer review.

## [0.14.8] — 2026-08-29

### Added

- **Whole-business-model review** (`packages/uniterra-skills`). `uniterra-review` no longer cherry-picks suspicious paths: the review agent models the WHOLE business logic + lifecycle of the modules in scope — every public operation, every state, happy paths included — into a formal spec table (state / transition / composition / lifecycle / data / security invariants) and proves it with model-based PBT (random operation sequences, asserted after every step and at teardown/restart) plus input-generating properties. Pure business-rule functions get oracle-backed properties (inverse/round-trip, reference-implementation differential, algebraic laws, relationally complete contracts, purity laws) while trivial helpers get cheap structural checks; a DISCRIMINATIVE gate forces every property to be one a deliberately wrong implementation would fail. The method maps per software type (backend / desktop-UI / CLI / data-schema / CI) and states its boundaries: measured performance and liveness are acceptance-suite territory (maintainer-defined targets), pixel correctness is QA's domain, deterministic complexity smells stay review findings.
- **Minute-second implement run dirs + per-project task.json** (`packages/uniterra-skills`). `init_task.mjs` is now `node init_task.mjs <project-name> <task-id> <task-name> [timestamp]` and scaffolds `.dsh/<YYYYMMDD-HHmmss>/<project-name>/<task-name>.md`; the task manifest (`task.json`) lives INSIDE the project directory, so multiple projects under one timestamp never overwrite each other.

### Changed

- Project docs and conventions (README, `docs/`, skill docs) describe the new implement layout and the whole-model review — hidden-state hunt, internal composition invariants, pure-function oracle sources, and the out-of-scope boundaries (perf/liveness → acceptance suites, pixels → QA).

## [0.14.7] — 2026-08-28

### Added

- **Workflow prompts require dsh's built-in `structured_output` tool** (`packages/uniterra-skills`). Every pipeline agent prompt — the plan-review reviewers, the `implement` subagents, and the review/simplify review + fix agents — now requires reporting the result via dsh's built-in `structured_output` tool exactly once with the exact schema, and forbids finishing with a plain-text JSON string or a markdown code block. This kills the failure mode where an agent printed the output JSON as a string in its final message (which fell into a slow "structured output repair" path or failed validation). Also fixed: prompt extraction now masks escaped backticks, so the `implement` capsule's FIXED_RULES is no longer silently truncated at `\`owned_files\`;` — the subagents were missing the forbidden-files / strengthen-tests / conventions rules.
- **`plan-review` runs a SINGLE parallel review pass** (`packages/uniterra-skills`). The `plan-review` capsule dispatches the three review agents once — no repair agent, no re-review loop (`maxRounds` removed) — and returns `{ status, pass, passed, failures }`; the main agent applies each failing axis's issues itself and may re-run the review as a fresh, independent single pass.
- **Scaffolding CLIs for the pipeline skills** (`packages/uniterra-skills`). `uniterra-plan` ships `scripts/init_plan.mjs` — scaffold `<repo>/.plan/<YYYYMMDD>/<plan-name>/` with the `prd.md` / `design.md` / `acceptance.md` templates the agent fills in. `uniterra-implement` ships `scripts/init_task.mjs` — scaffold `.dsh/<YYYYMMDD>/<task-name>/task.md` per task and maintain the run's `tasks.json` manifest, so the agent fills in placeholders and dispatches; the skill also states explicitly that NO separate plan document is written.
- **`wf.readFile` on the workflow API** (`@dsh-external/workflow`, vendored patch). The engine exposes `wf.readFile(path)` — repo-relative, workspace-contained, UTF-8, `WorkflowControlError` on escape / ENOENT — so a capsule can inline a file's content into a subagent prompt. The `implement` capsule uses it to inline each task's brief (the subagent does not read the file itself) while `run_workflow` args stay tiny (paths, not briefs). Regression net: `packages/uniterra-desktop/test/workflow-engine-readfile.test.mjs`.
- **Background-tool wait rule** (`packages/uniterra-systemprompt`). Working rule 12: after starting a background subagent/job, stop and wait for the completion notification instead of polling or sleep-waiting to burn tokens — use the meantime for independent work, else end the turn and let the notification wake the agent.

### Changed

- Project docs and conventions (README, `docs/`, AGENTS.md) now describe the single-pass plan review, the scaffolding CLIs, the inlined subagent briefs, and the `structured_output` reporting requirement.

## [0.14.6] — 2026-08-28

### Fixed

- **Workflow agents were truncated by an absurdly small output-token ceiling** (`@dsh-external/workflow`, vendored patch). The plugin's built-in model tiers defaulted `maxTokens` to 4_096 (`fast`) / 8_192 (`balanced`) / 16_384 (`deep`). Every `run_workflow` child without an explicit `maxTokens` resolved to the `balanced` tier and was handed `agentOptions.maxTokens = 8_192`, which the provider forwards verbatim as `max_output_tokens`. A reasoning-heavy child — e.g. the review workflow's FIXER AGENT — spent the whole 8_192 ceiling inside one giant chain-of-thought trace, and the upstream gateway ended the response as `response.incomplete` → `INCOMPLETE` ("response not completed"). Normal subagent/main-agent calls never route through the plugin's `modelTiers`, so they use the model's real default and are not truncated — which is exactly why the failure only ever appeared on workflow agents. All three tier ceilings are now the model's real max output (384_000), so a workflow agent is never capped below the model's own capability. Regression net: `packages/uniterra-desktop/test/workflow-tier-defaults.test.mjs` (`{fast,balanced,deep}MaxTokens default ceiling is not artificially small`). Documented in `vendor/dsh-plugins/VENDOR.md`.

## [0.14.5] — 2026-08-28

### Changed

- **Adversarial tests are named by test purpose** (`uniterra-review`). The review agent and the fixer now name every property test and deterministic regression after the TEST PURPOSE it pins — the guarantee the test enforces — never a finding id, a placeholder, or a where-only label, so a maintainer sees at a glance what it tests. An at-a-glance gate requires each name to state the property it enforces, and the property test + its minimal-input regression share the same purpose-named title. The main agent's aggregation adds a naming gate that flags any hidden-meaning test.

### Fixed

- **`run_workflow('implement', …)` args were frequently malformed** (`packages/uniterra-skills`). Each task's full markdown brief was embedded inline in the `args` JSON, which the model often corrupted (`invalid arguments: "arguments" must be an object`) or degraded to a silent `{ status: 'done', agents: 0 }`. Tasks now carry only `{ id, name, promptFile }` — a repo-relative path to a file holding the task brief, which the subagent reads with the `read` tool. The `implement` capsule requires `promptFile` and fails loudly when a task lacks it. Convention synced across `AGENTS.md`, `docs/conventions.md`, `docs/workflows.md`, `docs/modules/uniterra-skills.md`, `README.md`.

## [0.14.4] — 2026-08-27

### Fixed

- **Pipeline workflow agents were read-only** (`packages/uniterra-skills`). The `plan-review` / `review` / `simplify` workflows spawned their review/planner agents with `readOnly: true`, which makes the `@dsh-external/workflow` engine hand the child a read-only `toolFilter` allow-list (`read`/`glob`/`grep`/`lsp`/`skill`/`web_search` only). Those agents therefore never inherited the parent agent's write tools and could not write the code/tests that prove their conclusion — the reported "workflow agent did not inherit the main agent's toolset". All four pipeline workflows are write-capable by design; every `runAgent` now sets `readOnly: false`, so each child inherits the full parent toolset with no read-only restriction. Regression net: `packages/uniterra-skills/test/workflow-templates.test.mts` (`every pipeline workflow agent is write-capable (no readOnly:true runAgent)`).

## [0.14.3] — 2026-08-27

### Fixed

- **Vendored-plugin patch not propagating to existing profiles** (`packages/uniterra-desktop`, `@dsh-external/workflow`). The desktop detected a copy-based built-in as stale by comparing ONLY the `package.json` `version`. A customized vendored plugin hand-edited under the SAME version — the `@dsh-external/workflow` full-access approval patch, version stayed `0.1.3` — was therefore never re-provisioned: on update the profile kept running the OLD workflow engine, so `run_workflow` was still denied (`"workflow approval rejected"` under the `never`-approval policy). `copyEntryStale` now also compares the SHA-256 bytes of the implementation files the source and installed copy share (ignoring `package.json`/`node_modules`/`.git`), so a content-only local patch propagates into an already-provisioned profile on its next launch. The fingerprint compares only shared files: an earlier full-source-dir comparison marked an already-matching copy stale and failed the release gate (`scripts/verify-cli-container` STALE_DETECTION), which is corrected here. Regression net: `packages/uniterra-desktop/test/builtin-pbt.test.mjs` (`STALE regression: a customized copy with the SAME version but DIFFERENT content is stale`).

## [0.14.1] — 2026-08-27

### Added

- Vendoring convention: we vendor a plugin **only because we customize it** (edit its copied source in place). A plugin we do not modify stays a `node_modules`/npm import. The divergence + pending-upstream note is recorded in the `vendor/dsh-plugins/VENDOR.md` pin-ledger row (a **LOCAL PATCH** note). Synced across `AGENTS.md`, `docs/conventions.md`, `docs/modules/vendor-plugins.md`, `docs/workflows.md`, `README.md`.

### Fixed

- **Full-access mode workflow failure** (`@dsh-external/workflow`, vendored patch). When the DSH session's effective approval policy is `never` (the `danger-full-access` / no-approval-preset mode), `run_workflow` for a `capability-generated` / `trusted-local` workflow was DENIED before any child started: the workflow engine's static `approvalMode` gate still requested approval, and the DSH approval service auto-rejects every request under `never` (fail-closed). `DynamicWorkflowEngine.needsApproval` now honors the live session approval policy — a `never` session runs a workflow ungated. Regression net: `packages/uniterra-desktop/test/workflow-engine-approval-pbt.test.mjs` (PBT + deterministic anchors, via `workflow-engine-stub-loader.mjs`). Documented in `vendor/dsh-plugins/VENDOR.md`.

## [0.14.0] — 2026-08-27

### Added

- Rebuild the four pipeline workflows (`uniterra-plan` / `uniterra-implement` / `uniterra-review` / `uniterra-simplify`) as persisted `dsh_workflow` capsules (`src/skills/<skill>/workflows/*.workflow.json`, `format: dsh.workflow`). The skills now invoke them by name via `run_workflow('<name>', args)` — no more copying a large JS block into the `workflow` tool, which removes the milestone's copy-failure failure mode.
- `@dsh-external/workflow` (v0.1.3) is now a vendored built-in exposing `workflow_list` / `run_workflow` / `workflow_manage`; `ensureWorkflowCapsules` provisions the bundled capsules into the profile's `$DSH_HOME/workflows` at boot (byte-idempotent). `quickjs-emscripten@0.32.0` is installed as a profile runtime dependency (the copy-based mechanism cannot auto-install it).

### Changed

- `uniterra-review`: the fixer now adds a DETERMINISTIC unit regression test per counterexample (a concrete minimal input + the exact outcome the invariant requires), so the bug is instantly reproducible without RNG — those deterministic regressions are permanent. The review agent's property tests remain.
- The workflow-capsule orchestration is now pinned by `test/workflow-(templates|orchestration-pbt|orchestration-regressions).test.*` and `test/workflow-capsule-provision-pbt.test.mjs`.

## [0.13.2] — 2026-08-25

### Changed

- `uniterra-review`: the review agent is now injected ONLY the review scope (`args.task`) — the orchestrator's goal / requirements / design / acceptance framing is removed from its prompt, and the main agent no longer pre-reads or re-summarizes the code (it only names the scope), so the review is not polluted by the main agent's reading before it starts. Security is a mandatory axis: the review agent runs the security checklist (`references/security-checklist.md`) and proves each applicable security property with a property-based test (non-property items checked deterministically), so logic security is verified via PBT, not just correctness — a security hole is critical. Read all business logic in one pass, write all tests in one pass, run them together in a background job (> 10,000 runs). Docs (`README.md`, `docs/modules/uniterra-skills.md`, `docs/project-structure.md`, `docs/workflows.md`) synced.

## [0.13.1] — 2026-08-25

### Changed

- `uniterra-review`: the workflow script now orchestrates only two subagents (review → fix) — there is no in-workflow main-agent step. The fixer reports straight back to the main agent, which aggregates the counterexamples + fixes by severity (critical / medium / low) and states which logic is wrong, why, and the user impact, **without ever re-running the property tests** (the review agent already ran them > 10,000 runs each and the fixer re-confirmed its fixes). The review agent now reads all business logic in one pass, writes all the property tests in one pass, then runs them together in a **background** terminal job (> 10,000 runs) — so execution is faster and does not time out the turn. The review agent follows the repo's own test + property-testing stack and conventional test location (no forced framework). Docs (`README.md`, `docs/modules/uniterra-skills.md`, `docs/project-structure.md`, `docs/workflows.md`) synced.

## [0.13.0] — 2026-08-25

### Added

- `uniterra-review`: new `references/main-agent.md` aggregator prompt.

### Changed

- `uniterra-review`: reworked into a **property-based 3-agent workflow** (review → fix → aggregate) running in a single pass (the re-review loop is removed — a >10,000-run PBT per invariant is a statistically strong proof). The review agent reads the business modules in scope, extracts each conditional branch's pre/post-conditions and invariants into a formal specification table, writes a property test per invariant in the repo's existing test + property-testing stack and conventional test location (never assumes fast-check or a test dir), executes >10,000 runs, and shrinks every counterexample into a structured error report (file, line, input, expected/actual). The fixer repairs each reported branch and re-runs its counterexample green, returning a diff + result + explanation; the main agent aggregates every counterexample + fix by severity (critical / medium / low), stating which logic is wrong, why, and the user impact. References/security-checklist.md is now an optional invariant focus list.

## [0.12.0] — 2026-08-24

### Changed

- Upgraded the bundled DeepSeek Harness (dsh) runtime and every `@deepseek-ai/dsh-*` client/SDK package from the `0.1.0-rc.6` family to `0.1.1-rc.2` across the desktop shell and `uniterra-provider` — all still pinned exact (no caret) — and refreshed the workspace lockfile.
- Raised the pinned dsh plugin-add builtins to their current published versions (`dshmarket` 1.9.0 → 1.21.2, `dsh-notifier` 0.6.2 → 0.8.6, `dsh-better-sidebar` 0.12.2 → 0.15.2, `dsh-file-upload` 0.4.2 → 0.4.3, `dsh-find-plugin` 0.3.6 → 0.3.7) and widened the `minimumReleaseAgeExclude` set to match.
- Re-pinned the vendored plugins to commits targeting the `0.1.1-rc.2` family per the `VENDOR.md` bump policy: `dsh-deep-whale` → `d3d7ff2b…` (`skin.json` now declares `dshCompatibility: 0.1.1rc2`) and `dsh-shortcuts` → `bf392410…` (v1.1.4); the pin ledger and docs rows updated.

## [0.11.12] — 2026-08-22

### Changed

- `uniterra-implement`: consolidated the orchestration into a **single fixed workflow script** (`assets/workflow-template.md`, copied verbatim), matching the structure that already makes `uniterra-plan` / `uniterra-review` / `uniterra-simplify` reliable. The script branches on `args.tasks` (flat, full parallel) vs `args.batches` (array of task arrays, serial batches) — both shapes, one script; the agent only fills `meta` + `args`. `references/parallel-workflow.md` and `references/batched-workflow.md` are now decision guides only; `assets/workflow-script-example.md` is removed (its shared blocks are inlined).
- The four pipeline workflow skills now instruct the dsh `workflow` tool as **ONE call** — `meta` + `script` + `args` as three properties of one `arguments` object, never split across parallel calls (each partial call fails `missing required property "meta"/"script"`) and never wrapped under an `arguments` field (fails `"arguments" must be an object`). Subagent reports to the workflow are JSON via the `schema` option on each `agent()` call; only the subagent input prompt is text. Docs (`docs/modules/uniterra-skills.md`, `docs/conventions.md`, `docs/workflows.md`) synced.

## [0.11.11] — 2026-08-22

### Changed

- The four pipeline workflow skills (`uniterra-plan` / `uniterra-implement` / `uniterra-review` / `uniterra-simplify`) instructed the `workflow` tool with `meta`, `script`, and `args` as three comma-separated sibling items. The agent model read that as three separate tool calls and split them into parallel invokes, each of which failed with `missing required property "meta"/"script"` or `"arguments" must be an object`. The templates now present a single-call `arguments` object and explicitly forbid splitting across parallel calls or wrapping the three in an `arguments` field.
- `uniterra-implement`: the task list is flattened — each task now carries a pre-rendered markdown `prompt` (goal/context/requirements/conventions/constraints) instead of a deeply nested JSON object, since the deep nesting is what corrupted the tool-call arguments. Subagent reports to the workflow remain JSON via the `schema` option on each `agent()` call.

## [0.11.10] — 2026-08-22

### Changed

- `uniterra-skills`: `create-skill` is no longer a bundled skill — removed from the bundled skill registry (the bundled count drops from 10 to 9) and its source is deleted, so fresh installs no longer provision it. Docs and spec (`AGENTS.md`) synced.
- `uniterra-implement`: each dispatched subagent is now instructed to prioritize STRENGTHENING / completing the failing property tests written in the first step — extend the property, add the missing edge cases and invariant asserts — before making them green, rather than writing a brand-new property test from scratch for a requirement that already has an allocated failing test. Aligns SKILL.md and the shared fixed rules in `assets/workflow-script-example.md`.

## [0.11.9] — 2026-08-21

### Added

- `uniterra-plan`: the plan is now confirmed with the user before the automated three-agent review — the workflow reads back `prd.md` / `design.md` / `acceptance.md` with a short summary and asks via `ask_user_question` whether the content is broadly correct and matches the user's needs, applies their edits, and re-shows them until they confirm, then proceeds to review.

### Changed

- `uniterra-desktop`: the Deep Whale skin (`dsh-deep-whale`) is no longer forced on every profile. A new `optional` registry kind and `reconcileOptionalPlugins()` enforce the per-profile `.uniterra.json` toggle at boot: fresh installs never install or activate the skin (optional entries are excluded from the expected bundles and from stale detection, so a disabled skin can't force a re-provision on every boot); existing row-bearing profiles migrate with the skin preserved and persisted as enabled (nothing is deleted); enabled ⇒ bundle row + fresh copy ensured (self-healing to the shipped source), disabled ⇒ row and copy removed idempotently; an illegible toggle file is never destructive and never overwritten. Also removes the legacy `src/profile.ts` (+ its test) and the orphaned `scripts/prepare-runtime.mjs`.

## [0.11.8] — 2026-08-21

### Changed

- `uniterra-plan`: the review workflow no longer stops at "apply the issues yourself and re-run all three". A failing axis's `issues` are handed to a single repair agent that applies them to the documents itself; after a repair, only the axes that FAILED the previous round are re-dispatched — an axis that already passed is never re-reviewed, so the review-agent count shrinks from 3 toward 0 as fixes land. Aligns SKILL.md and `scripts/review-workflow.md` (the plan workflow now embeds the repair agent prompt and tracks a `passed` set per axis).
- `uniterra-review`: the repro agent is merged into the review agent. The review agent now CONFIRMS each finding before reporting it — it writes a failing regression test in the repo's conventional test location (descriptive, invariant-based name, never a finding id) and reports ONLY confirmed findings, dropping unconfirmed ones. It also stops reporting low-value non-logic issues (stale documentation, stale comments, formatting/style nits) and focuses on the code logic itself; each reported finding carries the path of its confirming test. The workflow is now review → fix → re-review (no separate repro stage). Aligns SKILL.md, the review-agent prompt, the fix-agent prompt, and the workflow template; `references/repro-agent.md` is removed.

## [0.11.7] — 2026-08-21

### Fixed

- `uniterra-review` and `uniterra-simplify`: the review agents could never let a review through — the workflow loop kept forcing repro → fix rounds on any finding or recommendation, however minor, so a single low-severity nit or cosmetic suggestion blocked the pipeline. Each review agent now returns a verdict (`pass` | `fail`) alongside its findings / recommendations: `pass` means the code is ready — no findings, or only low-severity non-blocking ones — and ends the loop immediately, returning those items with the result instead of fixing them; `fail` means at least one finding (medium or above for `uniterra-review`) or recommendation with real simplification value (for `uniterra-simplify`) goes to repro / fix. Aligns SKILL.md, the review-agent prompts, and the workflow templates.

### Added

- Workflow-template contract tests now also lock the pass-verdict short-circuit: a review agent's `verdict: "pass"` ends the review / simplify workflow as `done` with the non-blocking items returned, and no repro / fix round runs (`packages/uniterra-skills/test/workflow-templates.test.mts`).

## [0.11.6] — 2026-08-21

### Fixed

- Bundled pipeline skills (`uniterra-plan` / `uniterra-implement` / `uniterra-review` / `uniterra-simplify`): the workflow templates only instructed the `workflow` tool's `args` — the REQUIRED `meta` parameter (`name` + `description`) was never mentioned, so a workflow submitted straight from a template failed tool-call validation before the script ran, and `uniterra-implement`'s examples hinted at meta only in a `// meta:` comment inside the script (a step away from the `export const meta` body dsh rejects with `SCRIPT_PARSE`). Every template now spells out the full submission (`meta` + `script` + `args`) and warns that dsh rejects any meta field beyond name/description/whenToUse/phases (`META_INVALID`).

### Added

- Regression lane `packages/uniterra-skills/test/workflow-templates.test.mts` locking the templates to the dsh `workflow` tool contract: every embedded script parses under dsh's `(async () => { body })()` wrapper, no body opens with `export const meta`, every template instructs the `meta` parameter, and the single-script templates execute to a terminal JSON result under stubbed hooks. The contract is documented in `AGENTS.md`, `docs/conventions.md`, `docs/modules/uniterra-skills.md`, and `docs/workflows.md`.

## [0.11.5] — 2026-08-21

### Fixed

- `uniterra-provider`: the harness-selected reasoning effort was dropped at serialization — the effort selector had no effect on the wire. Chat Completions now carries `reasoning_effort`, Responses carries `reasoning: { effort }`, both passed through verbatim.
- `uniterra-provider`: a catalog row without an explicit `defaultReasoningEffort` defaulted to the highest declared rung (`max` when available), which over-thinks routine tasks. The default is now `high` when the model offers it (the officially recommended default across DeepSeek and Anthropic), with the settings-page dropdown mirroring the same preference.
- `uniterra-systemprompt`: the app-wide working rules now frame thinking as a cost — reason only far enough to set direction, then verify conclusions against the real system (run code, read files, execute tests, query APIs) and correct them from the evidence; a conclusion the evidence contradicts is a dropped hypothesis, not a defended fact. Output rules are tightened to essentials only (outcome, evidence, next step), cutting filler and process recap.

### Changed

- `uniterra-review`: the repro stage no longer spawns one agent per finding in parallel — a single repro agent now pins ALL findings of a round and returns one result entry per finding (un-reproducible findings stay invalid and dropped). The repro tests are promoted to formal source code that stays in the repo as permanent regression coverage: each failing test goes to the repo's conventional test location (the package's `test/` dir, picked up by its `test` script) with a descriptive, invariant-based name — never a finding id — matching the package's test framework and lint conventions, so a verified finding keeps its regression test after the fix instead of a throwaway `f1-*` file. Existing regression tests for an invariant are re-run rather than duplicated. Aligns SKILL.md, the repro-agent prompt, and the workflow template.

## [0.11.3] — 2026-08-21

### Changed

- `uniterra-simplify`: the plan's `design` context is now an AUTHORITATIVE constraint for both workflow agents. The review agent only proposes simplifications that preserve the architecture and engineering needs stated in the design (module boundaries, layers, interfaces, data shapes, testability, observability, security, error handling, performance, extensibility) — design-mandated machinery (a layer, interface, config flag, guard, or error path) is not over-engineering and is never flagged, and the over-engineering checklist applies only where the design is silent. The fix agent receives the Design block too and refuses (skipped with reason `violates design`) any recommendation that contradicts it. Aligns SKILL.md, the review/fix agent prompts, the checklist, and the workflow template.

## [0.11.2] — 2026-08-21

### Fixed

- CI: all four GitHub Actions in the workflows (checkout / setup-node / cache / pnpm-action-setup) targeted the deprecated Node 20 action runtime, which the runner force-runs on Node 24 with no compatibility guarantee — on the v0.11.1 release the `verify-windows-install` job's setup-node post-run cache save failed with "Path Validation Error" (the Windows verification itself passed, but the gate blocked the release). The actions are upgraded to their Node-24-native majors (checkout v7, setup-node v7, cache v6, pnpm-action-setup v6), and the Windows job now pins the pnpm store to the runner temp volume before setup-node runs, so the cache path it computes (`pnpm store path`) always matches the store that installs actually use.

## [0.11.1] — 2026-08-21

### Changed

- `verify-windows-install` replays the closer-to-real user flow instead of the always-copy `--source` dev path (issue #3): the job first relocates the fresh checkout onto the TEMP volume (the runner workspace is on another volume, `D:\a`, so without this every embed would cross volumes), then the new `--move-source` opt-in lets the disposable checkout be embedded via the same same-volume rename a downloaded release source gets — dropping the full-tree robocopies that were ~96% of the job's ~18 min. The install-destination dir (`%LOCALAPPDATA%\Programs`) is added to the runner's Defender exclusions so the final `copyInstalled` rename no longer degrades to a robocopy fallback under AV locks; the junction re-point (`remapJunctionTarget`) is now exercised end-to-end by the gate (a moved tree preserves pnpm junctions, which a robocopy-materialized tree never did). `embedStrategy(platform, downloaded, moveSource?)` and `parseArgs` (`--move-source` requires `--source`) are PBT-locked.
- `uniterra-simplify`: a fix round now applies EVERY recommendation — `risky` ones go through a test-first equivalence gate (behaviour pinned with property/equivalence tests before the change, kept green after; revert with evidence otherwise) instead of being skippable, and skipped items accumulate across rounds as `{ id, reason }` so the reviewer always sees the full skip history.

## [0.11.0] — 2026-08-20

### Changed

- Redesigned the four bundled pipeline skills (`uniterra-plan` → `uniterra-implement` → `uniterra-simplify` / `uniterra-review`) from an `execution-plan.json`-centric subagent pipeline to workflow-based agent orchestration. `uniterra-plan` writes `prd.md` / `design.md` / `acceptance.md` and reviews them with three parallel agents (feasibility, over-engineering, verifiable acceptance); `uniterra-implement` decomposes into a task list and runs a batched / full-parallel workflow of subagents (each returning structured changed-files / satisfied-requirements / deviations); `uniterra-review` loops review → repro → fix with findings graded critical/high/medium/low and pinned as failing property tests; `uniterra-simplify` loops review → fix against an over-engineering checklist. `execution-plan.json` is no longer produced or consumed.

### Added

- `uniterra-review`: a 12-item code-security checklist (injection, prompt injection, IDOR, SSRF, insecure deserialization, broken auth/JWT, hardcoded secrets, weak crypto/randomness, path traversal, information disclosure, TOCTOU races, insecure dependencies).
- `uniterra-simplify`: a 10-item over-engineering checklist (unnecessary abstraction, premature generalization, design patterns for their own sake, premature architecture, premature optimization, speculative features, excessive defensiveness, reinventing the wheel, boilerplate ceremony, copy-paste drift).

## [0.10.1] — 2026-08-19

### Changed

- Declarative built-in plugin registry: the four parallel built-in constants (`BUILTIN_NPM_PLUGINS`, `BUILTIN_VENDOR_PLUGINS`, `BUILTIN_WORKSPACE_PLUGINS`, `RETIRED_BUILTINS`) and the two staleness helpers (`vendoredPluginsStale` / `workspacePluginsStale`) are replaced by one kind-aware `registerBuiltinPlugin()` registry; `copyBuiltinsStale()` unifies vendored/workspace staleness (content identity for vendored, version for workspace copies), and retirement is now a registry flag healed by `removeRetiredBuiltins()`. The built-in set itself is unchanged.

### Fixed

- Pre-rename leftovers in existing profiles: the rename shipped the same provider and skills under new names, but old profiles kept loading BOTH — `RETIRED_BUILTINS` now heals `@cardo/cardo-provider` (removed alongside its bundle row), and the skills provisioner now removes the retired `cardo-*` skill dirs (`cardo-plan`, `cardo-implement`, `cardo-simplify`, `cardo-review`, `cardo-pbt-debugging`, `cardo-qa`, plus legacy `cardo-planmode` / `qa`) so `uniterra-*` is the only copy left
- Windows install shipped dead pnpm junctions — the desktop showed no window and exited silently after the 60 s readiness timeout: `uniterra setup` embedded the source via robocopy/rename, which preserve pnpm's absolute junction targets verbatim, so every `.pnpm` link pointed at the deleted staging dir and dsh boot died with `ERR_MODULE_NOT_FOUND`. The installer now re-points junctions after embedding (`remapJunctionTarget`), and the desktop surfaces startup failures to `userData/startup-error.log` plus a first-boot error dialog instead of quitting silently

## [0.9.0] — 2026-08-18

### Changed

- **The Deep Whale skin (`dsh-deep-whale`) is now an optional plugin** instead of a forced built-in: fresh installations no longer install or activate it. The desktop reads the profile's `.uniterra.json` toggle (`{"version": 1, "optionalPlugins": {"@dsh-external/dsh-client-ui-skin-maid-atelier": true}}`) at every boot and provisions the skin only when enabled — disabling removes the bundle row and the installed copy. Profiles that already carry the skin (no toggle file yet) migrate automatically: the row is preserved and persisted as enabled, nothing is deleted. An illegible toggle file is never destructive and never overwritten. The registry's new `optional` kind (`reconcileOptionalPlugins()` in `packages/uniterra-desktop/src/builtin.ts`) owns the whole lifecycle; `copyBuiltinsStale()` now ignores optional entries so a disabled skin never forces a re-provision on boot. Enabled optionals still self-heal to the shipped source version.

### Removed

- `packages/uniterra-desktop/src/profile.ts` and its test (`profile.test.mjs`): legacy profile-bootstrap constants that contradicted the live `builtin.ts` registry and were never imported at runtime.
- `packages/uniterra-desktop/scripts/prepare-runtime.mjs`: orphaned since the 0.5.0 `vendor/dsh-runtime` model — no script, CI step, or boot path referenced it, and the output directory no longer exists.

- **Project renamed from Cardo to Uniterra.** The repository, npm packages (`@uniterra-solutions/cardo` → `@uniterra-solutions/uniterra`), CLI command (`cardo` → `uniterra`), desktop app identity (`Uniterra`, `com.uniterra.uniterra`), provider route (`llm-cardo` → `llm-uniterra`), bundled skills (`cardo-*` → `uniterra-*`), and environment variables (`CARDO_*` → `UNITERRA_*`) all use the new name. The old `@uniterra-solutions/cardo` package remains on npm at v0.8.3 for existing installs; earlier entries in this changelog keep the old names as historical record.

### Fixed

- `@uniterra-solutions/uniterra-provider` still intermittently crashed agent turns in thinking mode with "The `reasoning_text` in the thinking mode must be passed back to the API." (Responses) / "The `reasoning_content` …" (Chat): DeepSeek's thinking mode is all-or-nothing — once any assistant message carried reasoning, every later tool-call turn must carry it too, including turns the model answered with zero reasoning (`reasoning_tokens: 0`). The serializers now (Chat) replay a reasoning block verbatim on every assistant message and emit the empty marker (`reasoning_content: ""`) on later tool-call turns that lack one, and (Responses) emit a `reasoning` item before every tool-call turn — carrying the conversation's most recent actual chain of thought forward when the turn's own reasoning is missing or empty (empty reasoning items are rejected upstream). Locked by two new deterministic regressions plus two seeded property tests; verified live against the gateway (the pre-fix wire shape reproduces the 400, the fixed shape completes)
- `@uniterra-solutions/uniterra-provider` bumps 0.1.2 → 0.1.3: the desktop's `workspacePluginsStale()` guard compares the workspace plugin's source vs installed `version`, so existing profiles re-provision the fixed `lib/` on their next launch

## [0.8.3] — 2026-08-18

### Fixed

- `cardo setup` on Windows failed for ordinary users: electron-builder downloaded its `winCodeSign` tool, whose 7z archive contains macOS symlinks (`darwin/*/lib/*.dylib`) that 7-Zip cannot create without Developer Mode or administrator privileges (`SeCreateSymbolicLinkPrivilege`), so packaging aborted with "Cannot create symbolic link" (shown garbled on non-UTF-8 consoles). The Windows build now sets `signAndEditExecutable: false` — Cardo ships unsigned, so the sign + rcedit step (and the `winCodeSign` download it triggers) is skipped entirely, and `app.getVersion()` still reads `package.json`, not the exe resource.

## [0.8.2] — 2026-08-18

### Fixed

- `@cardo/cardo-provider` dropped the prior turn's chain-of-thought when serializing a Responses API tool-call turn back to DeepSeek: `serializeInput` emitted the `function_call` items but no `reasoning` item, so a multi-turn agent loop in thinking mode failed with "The `reasoning_text` in the thinking mode must be passed back to the API." Every assistant turn (tool-call and non-tool-call) now emits a `reasoning` item before its `function_call` items / assistant message, locked by a new deterministic regression plus a seeded property test (`test/reasoning-preservation.test.mjs`).

## [0.8.1] — 2026-08-18

### Added

- `cardo setup` now downloads the release's prebuilt source asset (`cardo-src-<tag>.tar.gz`) when the release carries one — the release workflow builds the workspace on Linux (tsc/esbuild output is platform-independent, so one asset serves macOS and Windows) and uploads it. When the source carries the `.cardo-prebuilt` marker, the CLI skips `pnpm run build`, cutting install time; releases without the asset fall back to the auto-generated archive and build as before.
- pnpm self-provisioning: when `pnpm` is not on `PATH`, the CLI fetches the exact version pinned by the source tree's `packageManager` field via `npx pnpm@<pin>`, so installs no longer fail on machines without a global pnpm.

### Changed

- A downloaded Windows source is embedded into the packaged app via a same-volume rename (instant, with a `robocopy` fallback on `EXDEV`/`EPERM`) instead of a full `robocopy` copy; `--source` checkouts are still copied and never moved away from the user's tree.

### Fixed

- Subprocess failures now surface their stderr and exit code (e.g. electron-builder's binary-download error) instead of only "Command failed: …", which hid the real reason a `cardo setup` failed.

## [0.8.0] — 2026-08-17

### Changed

- Split the `cardo-planmode` skill into four pipeline skills: `cardo-plan` (clarify → PRD/design subagents → execution-plan.json with an explicit per-task `requirements` list → approval), `cardo-implement` (PBT-first: simple tasks inline — invariants → failing property tests → code; complex tasks write ALL failing property tests then run a batched/full-parallel dynamic workflow chosen by task overlap), and `cardo-simplify` / `cardo-review` (scope-bound fix ↔ review loops — each usable standalone with just an explicit review scope). `provisionBuiltinSkills()` now removes the retired `cardo-planmode` from already-provisioned skill dirs.
- Renamed the `qa` skill to `cardo-qa` (the retired `qa` is removed from already-provisioned skill dirs) and split its workflow into two pipelines: UI apps verify DOM geometry with the playwright-backed browser tools, pixel-analyze screenshots of every key state, then operate the UI via external tools (computer-use etc.) or playwright end-to-end when none exist; pure backend apps replay the full install + smoke-boot flow inside a clean container before API/CLI journeys.
- Removed `dsh-lan-gateway` from the profile spec (`packages/cardo-desktop/src/profile.ts`), the packaged runtime deps (`prepare-runtime.mjs`), and the root `pnpm-workspace.yaml` `minimumReleaseAgeExclude` — it was never part of the built-in set in `builtin.ts`.
- `cardo update` is now the one-command full update: it refreshes the CLI itself first (`npm install -g @uniterra-solutions/cardo@latest` — fail fast before the long build), then rebuilds + reinstalls the desktop app exactly like `cardo setup` and relaunches it (unless `--no-open`). The stage plan is pure and PBT-locked (`installPlan` in `packages/cardo-cli/src/install-logic.ts`), so users never need a separate `cardo setup`.
- Desktop Update Now closes the app and spawns the updater detached before quitting; `cardo update` relaunches the app when it finishes — the relaunch IS the restart. The prompt-response → action mapping and the spawn spec are pure and PBT-locked (`resolveUpdateAction` / `updateInvocation` in `@cardo/cardo-updater`): the default invocation runs `npx --yes @uniterra-solutions/cardo@latest update`, so the LATEST updater executes even on machines whose global `cardo` CLI predates the one-command update. The clean-container verification (`scripts/verify-cli-container/verify.sh`) now smoke-tests `cardo update --dry-run` (offline, deterministic).

### Removed

- Retired four built-in plugins whose function overlaps another built-in: `dsh-hotkeys` (covered by `dsh-shortcuts`), `dsh-subagent-monitor` and `dsh-git-graph` (covered by dsh-better-sidebar's Tasks/Git pages), and `dsh-thinking-effort` (covered by `@cardo/cardo-provider`'s models.dev reasoningEfforts). The vendored dirs are gone (`vendor/dsh-plugins/` now ships `dsh-deep-whale` + `dsh-shortcuts`), and a new `RETIRED_BUILTINS` heal (`removeRetiredBuiltins()` in `packages/cardo-desktop/src/builtin.ts`) strips their bundle rows, dependency entries, and installed copies from already-provisioned profiles on the next ensure pass.

## [0.7.1] — 2026-08-17

### Added

- Windows installer support (`cardo setup`): platform branches in the CLI — `electron-builder --win --dir` produces the `win-unpacked/` layout (the NSIS installer cannot carry the source embedded afterwards), the source tree embeds under `resources/src`, the app installs to `%LOCALAPPDATA%\Programs\Cardo` with a best-effort Start Menu shortcut, and launches as `Cardo.exe`. Windows file ops use `robocopy /MT:16 /R:5 /W:5` (exit codes 0–7 = success) with a same-volume `fs.rename` fast path that degrades to robocopy on any failure (EXDEV cross-volume, EPERM locked files); the macOS flow is byte-for-byte unchanged. npm/pnpm/cardo ship as `.cmd` shims on Windows: the CLI and the desktop run them with `shell: true` (cmd.exe resolves via PATHEXT) and quote whitespace-bearing args
- `cardo setup --source <dir>`: build from a local workspace checkout instead of downloading a release — the Windows CI verification path
- Windows dsh CLI resolution: `dshCliPath()` resolves the bundled CLI through the `.pnpm` store on Windows (robocopy materializes pnpm junctions, so the junction path cannot resolve dsh's own dependencies)
- Windows install verification (`scripts/verify-windows-install/verify.ps1`): replays the REAL CLI install on windows-latest — install → build → `--win --dir` packaging → embedded source → install + Start Menu shortcut → `Cardo.exe` boot smoke to a reachable readiness URL
- PR CI workflow (`.github/workflows/ci.yml`): parallel lint / typecheck / tests jobs, callable from the release workflow
- Release gate: `release.yml` publishes only after the full matrix passes (CI + clean-container installer replay + windows-latest install verification, all via `needs`)
- CLI platform-seam PBTs: `win-unpacked` discovery, install destinations, builder args, launch targets, and Start Menu shortcut script quoting (`packages/cardo-cli/test/pbt.test.mts`)

### Changed

- Docs restructured to per-package module docs (cardo-cli / cardo-desktop / cardo-provider / cardo-skills / cardo-systemprompt / cardo-updater / vendor-plugins); cross-platform facts updated across the tree
- `AGENTS.md` documents the cross-platform installer and the gated release flow

## [0.6.2] — 2026-08-17

### Fixed

- `@cardo/cardo-provider` silently dropped reasoning (chain-of-thought) content for most real OpenAI-compatible wire shapes. Chat Completions only read `delta.reasoning_content`, losing `delta.reasoning` (OpenRouter-style aggregators) and the terminal-chunk `message.reasoning_content` / `message.reasoning` full-text replay (DashScope compatible mode); buffered gateways that replay `message.content` / `message.tool_calls` with empty deltas lost text and tool calls too. The Responses API translator only read `response.reasoning_text.delta`, losing `reasoning_summary_text.delta/.done`, complete `reasoning` output items, `content_part` reasoning parts, and the authoritative `response.output` array on `response.completed` / `response.incomplete`. Both translators now consume every shape with per-item dedup (no loss, no duplication), locked by per-shape regressions plus seeded randomized properties (`test/reasoning-preservation.test.mjs`)
- The agent loop never replayed previous turns' reasoning on the wire over the Responses protocol: `serialize-response.ts` now emits a `reasoning` input item (`content` + `summary`) before assistant messages, so OpenAI (requires `summary`) and DeepSeek (merges `content`) both keep conversation state
- `@cardo/cardo-provider` bumps 0.1.0 → 0.1.1: the desktop's `workspacePluginsStale()` guard compares the workspace plugin's source vs installed `version`, so existing profiles re-provision the fixed `lib/` on their next launch

## [0.6.1] — 2026-08-17

### Fixed

- Desktop app would not open after upgrading to v0.6.0: the root `build` script (`cardo setup` runs it on every install) did not run the `@cardo/cardo-provider` esbuild step, so the source archive shipped without `packages/cardo-provider/lib/index.js`. The app then copied a broken provider package into the dsh profile and boot died with `ERR_MODULE_NOT_FOUND` (window never appears, app auto-quits after the 60s readiness timeout). Root `build` now emits the provider bundle (`pnpm --filter @cardo/cardo-provider build`).
- The container harness (`scripts/verify-cli-container`) missed this class of regression: it only asserted install/build/dsh-resolution. It now has a provider-bundle dead gate, a pristine build context (`.dockerignore` excludes local `packages/cardo-provider/lib` build artifacts), and a Docker PBT suite (`pbt/provisioning-pbt.test.mjs`) locking provisioning properties (workspace/vendored built-in entry files, `hasAllBuiltins`, staleness detection) plus a real `dsh --profile web` boot to a reachable readiness URL.

## [0.6.0] — 2026-08-17

### Added

- In-house dual-protocol LLM provider plugin `@cardo/cardo-provider` (`packages/cardo-provider/`): OpenAI chat completions **and** Responses API over any OpenAI-compatible gateway (protocol per-model overridable via `api: 'chat-completions' | 'responses'`), with models.dev context-window / output-token / reasoning-effort auto-detection and a Web settings page (gateway + per-model management, models.dev fetch, proxy support). Ships as a **workspace built-in**: `ensureBuiltinPlugins` gained `BUILTIN_WORKSPACE_PLUGINS` (`workspacePluginsStale()` guard), copying the built package into the profile like a vendored plugin — the host bundle is self-contained (runtime deps inlined, only `@deepseek-ai/*` peers external), so no pnpm install is needed
- Built-in npm plugins extended to 10 (adds `dsh-hotkeys`, `dsh-tool-git`, `dsh-browser-playwright`, `dsh-computer-use`); vendored built-ins extended to 5 (adds `dsh-shortcuts`, `dsh-git-graph` — see `vendor/dsh-plugins/VENDOR.md` pin ledger)
- `AGENTS.md` / `README.md` updated to the dsh/cardo architecture (cardo-provider, workspace built-in provisioning, per-package test commands); root `eslint.config.mjs` ignores `**/lib/` alongside `**/dist/` (cardo-provider's build output)

## [0.5.4] — 2026-08-17

### Fixed

- The built-in whale skin now actually loads. The vendored `deep-whale-day-night-theme` distribution patched the `ui-skin-maid-atelier` roster row that only `@deepseek-ai/dsh-client-ui-theme-plugins` provides (absent in the pinned rc.6 family), so the patch was silently skipped and the plugin never mounted — it also depended on the missing `themeCatalog` service and shipped without the `preview/` assets its host reads at import. The built-in now vendors the standalone `dsh-deep-whale#maid-atelier` distribution (same package name `@dsh-external/dsh-client-ui-skin-maid-atelier`, self-inserting patch, no-op host, art embedded as data URIs, preview assets included). `ensureBuiltinPlugins` gained a version-drift guard (`vendoredPluginsStale`): a vendored copy is re-provisioned when its installed `version` no longer matches the vendored source, so profiles that already carry the old bundle row heal on their next launch. Locked by new VENDOR/STALE property-based invariants in `builtin-pbt.test.mjs`
- Built-in skill provisioning now ships every company skill: `SKILL_NAMES` still listed the retired `agentic-debugging` and omitted `cardo-pbt-debugging` and `cardo-planmode`, so provisioning reported a phantom missing-skill failure every run and never copied two of the seven bundled skills (locked by the existing provisioning tests)

### Changed

- Docs: `AGENTS.md` documents the vendored-plugin staleness guard; `vendor/dsh-plugins/VENDOR.md` updates the pin ledger (`dsh-deep-whale`, commit `873f5c6…`) with the retirement rationale

## [0.5.3] — 2026-08-17

### Added

- Desktop built-in provisioning + PBT (`packages/cardo-desktop/src/builtin.ts`): at startup the profile the run uses gets the 6 npm plugins via `dsh plugin add`, the vendored plugins copied under their package names, and the bundled skills via `DSH_BUNDLED_SKILL_DIR`; dsh CLI resolution and readiness fixes
- CLI source-archive install flow: `cardo setup` downloads the release's auto-generated source tarball → `pnpm install --frozen-lockfile` → build → electron-builder package → install to `~/Applications`; no-TTY pnpm install fix; install-logic PBT
- Docker container harness (`scripts/verify-cli-container`) replaying the `cardo setup` flow in a clean container

### Changed

- Desktop packaging: source-embed — the profile module is manifest constants only; `release.yml` publishes the CLI only (the release source archive is the desktop artifact); root tolerates a missing `.git` for husky

## [0.5.2] — 2026-08-16

### Fixed

- Release artifacts are named with the tag version (`Cardo-<tag>-arm64-mac.zip`), matching the name the updater resolves — `cardo update` works again

## [0.5.1] — 2026-08-16

### Fixed

- CLI release-asset selection is platform-aware (arm64 vs x64) — restores `cardo update` after the publish-package rename

## [0.5.0] — 2026-08-16

### Changed

- Desktop rebuilt on the DeepSeek Harness (dsh) runtime: the Electron shell boots a self-contained bundled `@deepseek-ai/dsh` runtime (`prepare-runtime.mjs` → `resources/dsh-runtime`); the vendored pi-gui desktop and `packages/runtime` extension registry are removed — the pi-gui-era titlebar-strip / silent plan-mode toggle / extension-dock reset UI never shipped, superseded by the dsh shell
- Startup update check extracted into `@cardo/cardo-updater` and wired into the desktop shell
- Plan/debug session modes dropped as a pi extension; the planmode pipeline moved to a bundled skill (cardo-planmode), and agentic-debugging replaced by cardo-pbt-debugging
- Added the cardo dsh profile spec and vendored community dsh plugins (`vendor/dsh-plugins`: dsh-subagent-monitor, dsh-thinking-effort, a day/night whale skin), provisioned into the profile at startup
- CLI renamed to `@uniterra-solutions/cardo`; `release.yml` publishes the CLI via npm trusted publishing (OIDC); the release source archive is the desktop artifact

## [0.4.1] — 2026-08-15

### Fixed

- Desktop transcript delivery no longer republishes the full transcript per driver event (the renderer fell irrecoverably behind on long tasks — agent finishes while the UI still replays). Snapshot + delta delivery: the main process ships a full snapshot on session switch/first publish, then only changed items over the new `pi-gui:transcript-delta` channel; the renderer applies ops locally keeping object identity of untouched rows so the timeline memo comparator short-circuits (sameDisplayItemContent replaces the per-row JSON.stringify). Covered by integrated PBT invariants (convergence under arbitrary coalescing, no-loss/no-dup content, id/kind stability, per-delta liveness, delivery decisions)

## [0.4.0] — 2026-08-15

### Added

- Jovaltus plan mode — `plan`/`execute_plan` are now gated tools of a per-session mode (toggle with `/planmode`, shift+P in the TUI — the TUI keeps shift+tab for `app.thinking.cycle` — or shift+tab / the mode button in the desktop composer). Mode state persists via `pi.appendEntry` and is restored on session start (also via the new `--plan-mode` flag); while off, a direct call is blocked by a `tool_call` gate with an actionable reason
- New plan pipeline: `plan` runs prd → design inside the tool call (asking the user to clarify requirements first when the host has a UI), then parks in `plan_waiting` with a handoff instructing the main agent to write failing PBTs (business logic as invariants — the implementation spec) and `execution-plan.json`; `agent_settled` validates the JSON and marks the plan done
- `execute_plan <plan_id>` replaces `execute`: resolves a completed plan session (id or run dir) and dispatches its subagents — batches serial, agents within a batch parallel — each child getting the role prompt with its task_prompt and the auto-injected PRD/design context. It is plan-mode-exclusive and does not chain into simplify/review; the result carries `execution_mode`, `steps` and the generated mermaid
- Desktop plan-mode UI (vendored pi-gui, `// Cardo:` marked): mode button + shift+tab in the composer, an execute panel above the input (spinner → green light → 3s auto-fade; click opens a right-side graph popup with batch groups, per-agent states and active-batch highlight) rendered natively from the structured `jovaltus-execute` widget protocol — the graph is derived from the same JSON the plan was parsed from, never from mermaid or free text
- Execution-plan model + pure derivations (`parseExecutionPlan`, `deriveExecutionSteps`, `planToMermaid`, the progress machine) with property-based coverage in `plan-*.test.mts` (total parser, mermaid output contract + hostile-prompt escaping, strict batch-gated progress, widget protocol incl. no-`|` collisions, integrated `execute_plan` streaming)

### Changed

- Docs: `AGENTS.md` and `docs/` document the plan-mode pipeline, `execute_plan`, the mode layer and the desktop UI; new `docs/modules/plan.md` + `docs/modules/plan-mode.md`

## [0.3.3] — 2026-08-15

### Added

- Desktop composer: single-row layout with flat inline controls — attach button, textarea, environment/model/thinking selectors and send all on one line inside the surface; environment as a native select with chevron; the new-thread surface follows the same row. Covered by the `composer-layout` e2e spec (geometry, 1px surface border, global scrollbar CSS contract via computed styles) and the composer controls specs

### Fixed

- Desktop streaming delivery: on long tasks the frontend no longer falls irrecoverably behind the backend (the agent finished while the UI kept showing "running" and slowly replayed the work). The driver emits one event per text delta; each event previously shipped a full state + transcript push (several full clones per event) and re-rendered the entire timeline, so delivery cost was O(events²). Window pushes are now coalesced via the new `electron/stream-publish.ts` (at most one per 80ms — leading edge for isolated updates like selection changes and run completion, trailing edge always carrying the latest state) and `conversation-timeline.tsx` memoizes timeline rows by content fingerprint so each snapshot re-renders only the changed rows. The contract is locked by the new `streaming-sync` PBT suite (content accounting, item-identity stability, payload monotonicity, liveness)

### Changed

- Docs: `AGENTS.md`, `docs/architecture.md`, `docs/conventions.md` and `docs/testing.md` document the streaming sync contract (coalesced pushes + memoized rows) and the `streaming-sync.test.mts` PBT lane

## [0.3.2] — 2026-08-15

### Added

- `cardo update` now stops all running cardo desktop app instances before updating: it sends an AppleScript `quit` (letting the app flush its before-quit persistence), polls for up to 10 seconds, then SIGKILLs stragglers. Skipped with `--dry-run`. The process operations are injected (`packages/cli/src/stop-app.ts`) and covered by a new CLI unit suite (`pnpm --filter @uniterra-solutions/cardo test`)
- Desktop startup update check (replaces the vendored pi-gui checker): on launch the app probes the `@uniterra-solutions/cardo` npm `latest` dist-tag and the `Uniterra-Solutions/cardo` GitHub release, and prompts with **Update Now / Later / Skip This Version** when either is newer. Later re-prompts on the next launch; Skip persists the version (no more prompts until a newer one appears). Update Now spawns `cardo update` and quits the app. Manual **Check for Updates…** in the app menu uses the same flow
- The update check only runs outside dev and is disabled entirely with `PI_APP_DISABLE_CARDO_UPDATE_CHECK=1`; endpoints, delay and update command are overridable via `CARDO_UPDATE_API_BASE` / `CARDO_UPDATE_NPM_URL` / `CARDO_UPDATE_DELAY_MS` / `CARDO_UPDATE_COMMAND` (used by the new e2e lane `test:cardo:core:update-flow`)
- Desktop timeline: streaming reasoning renders as a fixed 120px bottom-pinned window — no box surface, 11px mono in `--muted-soft`, and each streamed chunk pins the scroll to the newest content while the model is thinking
- Desktop styling: global 7px thin scrollbars with a transparent track and a `--muted-alpha` warm thumb (sharp 2px corners, Firefox `scrollbar-width: thin` pair), plus a composer footer refactor — attach button far left, status hint and all selectors centered (environment as a native select with chevron, model/thinking badges with caret)

### Changed

- Docs: `AGENTS.md` and `docs/testing.md` document the new CLI test lane and the update-flow e2e lane

### Fixed

- Desktop from-source runs (dev server / `electron .` / preview) now use the `pi-dev` user-data dir instead of sharing the packaged app's `pi` dir, so an orphaned dev electron can no longer hold the single-instance lock or clobber packaged-app state

## [0.3.1] — 2026-08-14

### Added

- Desktop keyboard shortcuts reworked: Cmd+N creates a new thread under the currently selected workspace (previously opened a new window), Cmd+Shift+N opens a new window, and Cmd+Alt+J toggles the files panel. The File menu binds "New Thread" to Cmd+N and "New Window" to Cmd+Shift+N (explicit macOS accelerators, matching Electron's reported form)
- Desktop e2e specs runnable from the cardo workspace: `@playwright/test` is now a desktop devDependency (the vendored root's copy is never installed by the cardo workspace), exposed via the cardo scripts `test:cardo:core:multi-window` and `test:cardo:core:mentions-diff`

### Changed

- Docs: `AGENTS.md` and `docs/testing.md` document the cardo e2e lanes, including the `PI_OFFLINE=1` launch env (specs seed a fake provider key; pi's model-availability refresh would otherwise wait on real network calls — real-auth specs opt out)

### Fixed

- Desktop e2e launch hang in restricted environments: pi's model-availability refresh never resolved, so the test launch env now forces offline mode

## [0.3.0] — 2026-08-14

### Added

- Desktop timeline: streaming reasoning display — `thinking_delta` agent events become a new `assistantThinkingDelta` driver event; the app-store accumulates them into a live thinking block and collapses it to a clickable "Thought for Ns" row (persisted sessions render collapsed, no fabricated duration)
- Desktop timeline: tool-batch collapsing — the consecutive tool calls of one request group into a single "Used N tools" row that auto-expands while calls run and collapses when settled; lone tool calls stay plain rows

### Fixed

- Desktop timeline flicker when tool results and streaming agent output coexisted: `pruneExpandState` returned a fresh `Set` on every transcript change (i.e. every streamed character), defeating React's setState bail-out and re-rendering the timeline three times per character. The pruner now returns the identical reference when nothing is pruned; the invariant is locked by the PBT lane

## [0.2.1] — 2026-08-14

### Added

- `@cardo/general` extension: app-wide working rules (no emoji, concise replies, no over-engineering, minimal code, verify external APIs before use, tests for each piece of business logic, reply in the user's language) appended to the system prompt of every agent turn
- `General` registered as a built-in extension in `@cardo/runtime` (first in the factory chain, before Jovaltus)
- `CHANGELOG.md` — this file

### Changed

- Release workflow hardened for npm trusted publishing: require npm >= 11.5.1 (Node 22's bundled npm 10.x cannot exchange the GitHub OIDC token — `ENEEDAUTH`) and install npm 11 in CI

## [0.2.0] — 2026-08-14

### Added

- `@cardo/skills` built-in skill registry (vendored company-standard skills: 5 Jovaltus pipeline skills + Caelterra `create-skill`)
- Desktop provisions built-in skills into `<agentDir>/skills/` at startup (`provisionBuiltinSkills`, idempotent — existing skills are never clobbered)

### Changed

- Release workflow no longer runs the vendored `verify:packaged-runtime-deps` step (pinned to pi-coding-agent 0.80.6; cardo runs 0.84.x)

## [0.1.0] — 2026-08-14

### Added

- pnpm monorepo scaffold: strict TypeScript, ESLint `strictTypeChecked` (max-warnings 0), Prettier, husky pre-commit
- `@cardo/jovaltus`: Jovaltus pipeline (plan/execute/simplify/review + list_sessions/resume_session, 6 tools) as a pi-agent extension, with SQLite session store (`~/.pi/agent/jovaltus.sqlite`) for cross-session resume
- `@cardo/runtime`: built-in extension registry for the desktop shell
- `@cardo/cli` (`cardo`): one-command macOS app setup/update installer — unsigned release zips over HTTPS (no Gatekeeper quarantine, no Apple signing)
- Vendored pi-gui desktop app (git subtree) with the `extensionFactories` integration seam; `pi-sdk-driver` ported to pi 0.84.1 (`ModelRuntime`)
- Property-based testing lanes (fast-check + node:test) for the extension ↔ pi-backend contract and the pi-gui contract layer
- Warm Paper Sharp design system and project documentation tree (`docs/`)
