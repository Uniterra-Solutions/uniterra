# uniterra

<!-- study:begin -->
## Scope

The `desktop` verb of the `uniterra` profile. A caller hands it one inner word — `uniterra desktop` — and gets
back a start that either ends with the exit code of a launched desktop application, or ends non-zero with a
sentence saying why no window was opened. The plugin reads one argument: only the exact first inner word
`desktop` routes here; every other word, every flag, and an empty command line leave this bundle silent and
request no exit, so the rest of the profile still sees the same argument snapshot. Once routed, the verb takes
the environment before anything else: it reads the profile's `uniterraRuntime` service (`packages/uniterra/src/index.js:62`),
refuses as `environment-not-configured` when the host supplies none or the service's `ready` rejects, and only
then answers the questions in order — is there a checkout to build from, did the delivery already build it, is this checkout already built, did
this run's build succeed — and only then launches. A build path is guarded by `machine-tool-missing`: `git` and a
C compiler are the two things the product can neither ship nor provision, and a missing one is refused by name
before the build starts. The build child and the launch child run on the environment's node and variables; this
module assembles no environment and knows no version. "Already built" is a conjunction: a completion record in
the Harness home that names this checkout, plus both artifacts the upstream launcher requires; a record alone and
artifacts alone are both a rebuild. Every build failure deletes the record before the refusal is printed, so the
next run builds again instead of launching a half-written application. Immediately before that launch the verb asks the
profile's `uniterraAppIcon` service to stage the product's icon into the application it is about to open
(`packages/uniterra/src/desktop.js:253`–`:255`); the icon is cosmetic, so a refusal is one named line and the launch
runs exactly as it would have (`:115`–`:126`). The launch is the vendored tree's own
`start:desktop`, run through the environment's package manager; the verb waits for it and ends the start with its
code.

The package's other face is its `bin`, and it is the product's remote entry: `npx @uniterra-solutions/uniterra`
runs `bootstrap/main.js` on a machine that has no checkout at all. It reads one argument list in
`bootstrap/cli.js` — `install` (the default) plus six options, and every other word is forwarded untouched — then
fetches this version's source from its release tag archive, verifies it against the version the package carries,
provisions the `pnpm` the tree's `packageManager` names, runs the tree's one build entry, and ends by running the
tree's own `bin/uniterra install`. That last step is the only place a home is prepared or a command registered:
the entry delivers a checkout, the CLI owns the lifecycle. `--from` builds a checkout on this machine, `--archive`
extracts a caller's file, `--no-build` accepts an already-built tree, and `--no-register` stops after the build.
The source trees live under the user's data directory (`UNITERRA_SOURCE_DIR`, else
`$XDG_DATA_HOME/uniterra/source`), never in the Harness home, so `uninstall --purge` can remove them by the record
the entry leaves at `<home>/source.json`. The archive's browser build needs a commit stamp it would normally read
from Git, so a released package names `uniterra.source.commit` and this entry passes it as
`DSH_CLIENT_COMMIT_HASH`; a checkout without that field falls back to its own Git.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI `desktop` — the bundle row the profile mounts | `uniterra desktop`, which execs `dsh --profile uniterra desktop`; the row is mounted only where a launcher supplies `cmdlineArgs` (`packages/uniterra/cordis.patch.yml:12`) | `packages/uniterra/src/index.js:47` |
| exported `runDesktopVerb({ profile, runtime, icon })` | called by the row at `packages/uniterra/src/index.js:64` with the `uniterraRuntime` and `uniterraAppIcon` services; the verb boundary the flow model exercises | `packages/uniterra/src/desktop.js:199` |
| exported `judgeBuildState({ recordPath, repository, artifacts })` | called at `packages/uniterra/src/desktop.js:219`; each of its five verdicts is printed verbatim as the first half of a sentence the caller reads | `packages/uniterra/src/build-state.js:148` |
| exported `adoptDeliveryBuild({ repository, recordPath })` | called at `packages/uniterra/src/desktop.js:218` before the build record is judged; writes the home record when this tree carries the remote entry's completion record | `packages/uniterra/src/delivery.js:50` |
| CLI `uniterra` — the package's `bin`, run by `npx` | `npx @uniterra-solutions/uniterra [install \| command]`; the profile's row imports `src/index.js` and never runs this file | `packages/uniterra/bin/uniterra.js:13` |
| exported `main(argv)` | called by the bin at `packages/uniterra/bin/uniterra.js:13`; the remote entry's decision boundary | `packages/uniterra/bootstrap/main.js:50` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no command line | the row is not mounted, so `desktop` is not this bundle's word: nothing is built, launched, or refused | `disabled: !!js "!ctx.get('cmdlineArgs')"` | `packages/uniterra/cordis.patch.yml:12` | a host that mounts the bundle outside a profile launcher | `apply` repeats the guard (`packages/uniterra/src/index.js:49`), so a host that mounts the row itself still does nothing instead of throwing on `cmdline.get()` |
| `B02` | first inner word is not the verb | the plugin returns without writing, without an exit request, and without consuming anything: `plugin`, `--version`, and an empty command line all reach the rest of the profile unchanged | `if (inner[0] !== VERB) return` with `const VERB = 'desktop'` (`packages/uniterra/src/index.js:18`) | `packages/uniterra/src/index.js:51` | `uniterra plugin --profile uniterra add x` | default path of the row; only the exact word acts — the word is not trimmed or case-folded; cross: the launcher owns the `cmdlineArgs` snapshot this row reads (`bin/uniterra` hands the word over untouched) |
| `B03` | `desktop` followed by more words | one `uniterra: the desktop verb takes no arguments; ignoring ["--anything"]` line on stderr, then the verb runs exactly as if no word followed; the words are not forwarded | `if (inner.length > 1) {`, message `ignoring ${JSON.stringify(inner.slice(1))}` (`packages/uniterra/src/index.js:54`) | `packages/uniterra/src/index.js:53` | `uniterra desktop --anything` | the slice is only interpolated into the message; nothing reads it again |
| `B04` | `desktop` without the launcher's profile facts | stderr `the desktop verb needs the launcher's profile facts and this host supplies none, so there is nothing to build from or launch. No desktop window was opened.`, exit 1; no build and no launch | `if (profile === undefined) {` | `packages/uniterra/src/index.js:57` | an embedding host that supplies `cmdlineArgs` but no `profileContext` | `endStart(exit, 1)` at `packages/uniterra/src/index.js:59`; the sentence names no path because there is nothing to name; cross: the launcher owns `profileContext` — `home`, `installAnchor`, and the optional `packageManager` |
| `B05` | `desktop` with profile facts | `runDesktopVerb({ profile, runtime, icon })` runs to completion and the start ends with the code it returned: `0` for a launched app that exited 0, the app's own code, or `1` | the three earlier guards turned every other arm away — `if (cmdline === undefined) return` (`packages/uniterra/src/index.js:49`), `if (inner[0] !== VERB) return` (`:51`) and `if (profile === undefined) {` (`:57`) — then `endStart(exit, await runDesktopVerb({ profile, runtime, icon }))` | `packages/uniterra/src/index.js:64` | `uniterra desktop` in the `uniterra` profile | `endStart` prefers the launcher's `appExit` request and falls back to `process.exitCode` (`packages/uniterra/src/index.js:26`–`:32`); the returned code is the verb's, not the row's; fall-through of B01–B04 |
| `B06` | no checkout to build from | stderr `no checkout carrying scripts/build-vendored-dsh.mjs was found above this bundle or the installation (<anchor>), so there is nothing to build the desktop from. No desktop window was opened.`, exit 1; no build and no launch | `if (repository === undefined) {`, where `locateRepository` returns `undefined` when neither ancestor walk finds both entries (`packages/uniterra/src/repository.js:78`) | `packages/uniterra/src/desktop.js:201` | F6 machine M9 `f6-no-checkout`: a home with the profile but no checkout above it | first question of the verb; `FAILED_EXIT_CODE = 1` (`packages/uniterra/src/desktop.js:42`); the sentence names the anchor so the refusal is diagnosable |
| `B12` | the host supplies no environment service | stderr `environment-not-configured: this host supplies no environment to the desktop verb, so nothing was built or launched. Start the product once so its environment bundle can provision one (flow F1), then run the desktop verb again. No desktop window was opened.`, exit 1; no build and no launch | `if (runtime === undefined) {` | `packages/uniterra/src/desktop.js:206` | an embedding host that supplies `profileContext` but no `uniterraRuntime` | the service read is `ctx.get('uniterraRuntime')` (`packages/uniterra/src/index.js:62`); the refusal names the flow that makes one instead of falling back to this process's node |
| `B13` | the environment service exists but is not ready | stderr `environment-not-configured: the environment this product installs into its home is not ready (<detail>), so nothing was built or launched. Start the product again so its environment bundle can provision one (flow F1). No desktop window was opened.`, exit 1; no build and no launch | `await runtime.ready` | `packages/uniterra/src/desktop.js:211` | a provisioning that failed (`provision-failed`) or a broken environment (`environment-broken`), carried inside `describe(error)` | the catch is `packages/uniterra/src/desktop.js:212` and the sentence at `:213`; the underlying class is kept in the parentheses, so the environment bundle's step is still readable; nothing has been built at this point |
| `B07` | already built | stdout `<detail>; launching it without a build`, no `running <entry>` line, no build child; the launch follows and its code is the exit code | `if (state.built) {`, the arm left when `if (read.kind === 'absent')` (`packages/uniterra/src/build-state.js:150`), `if (read.kind === 'unreadable')` (`:151`), `if (read.record.repository !== repository) {` (`:152`) and `if (missing.length > 0) {` (`:156`) all fall through to `built: true` (`:159`) | `packages/uniterra/src/desktop.js:220` | F6 machine M1 `f6-already-built` boot B: the record boot A wrote plus both artifacts | the printed detail is `B21`'s sentence; delegates to `packages/uniterra/src/build-state.js` for the verdict; this row owns the skip; it is the fall-through of those four guards |
| `B08` | build could not start | the record is deleted, stderr `the desktop build could not start (<entry>): <message>. No desktop window was opened.`, exit 1; no launch | `if (outcome.error !== undefined) {` | `packages/uniterra/src/desktop.js:232` | `runOnTerminal(runtime.node, …)` where the spawn itself fails; F6 `U9` records that no bench sample reaches it | `dropBuildRecord(recordPath)` at `:233` discards its reason, so this sentence makes no claim about a later run; delegates to `packages/uniterra/src/process.js:31` for `error` |
| `B09` | build failed or was interrupted | the record is dropped, stderr `the desktop build failed (exit 1)` or `(signal SIGKILL)` plus `. No desktop window was opened, and the next run builds again.`, and the start ends with the build's 0–255 status, else `1` | `if (outcome.status !== 0) {`, whose code is `if (Number.isInteger(outcome.status) && outcome.status >= 0 && outcome.status < 256) return outcome.status` (`packages/uniterra/src/desktop.js:100`) else `return FAILED_EXIT_CODE` (`:101`) | `packages/uniterra/src/desktop.js:237` | F6 M6 `f6-build-fails` (`exit 1`) and M7 `f6-build-interrupted` (`signal SIGKILL`, exit 1) | `endedAs` words the ending (`:88`–`:91`); `exitCodeOf` returns the child's 0–255 status else `FAILED_EXIT_CODE` (`:100`, `:42`); the sentence tail is `afterFailedBuild` (`:172`–`:176`); a child killed by a signal reports no exit status, so it takes this arm too |
| `B10` | build exited 0 but produced no application | the record is dropped, stderr `the desktop build exited 0 but did not produce the desktop it should have; missing <paths>. No desktop window was opened, and the next run builds again.`, exit 1 | `if (missing.length > 0) {` over `repository.artifacts.filter(artifact => !existsSync(artifact))` (`packages/uniterra/src/desktop.js:241`) | `packages/uniterra/src/desktop.js:242` | F6 M8 `f6-build-leaves-no-artifact`: the entry exits 0 and writes neither `apps/desktop/lib/main.js` nor `apps/desktop-host/lib/index.js` | zero exit is not completion; the required artifacts are `packages/uniterra/src/repository.js:30`–`:33` |
| `B11` | the completion record cannot be written | warning `the desktop build completed, but its completion could not be recorded at <path> (<reason>), so the next run builds again.` on stderr, and the launch proceeds anyway; the exit code is the launch's | `} catch (error) {` around `writeBuildRecord(recordPath, { repository: repository.root, entry: repository.buildEntry, completedAt: now })` (`packages/uniterra/src/desktop.js:247`) | `packages/uniterra/src/desktop.js:248` | `<home>/uniterra` not writable; F6 `U12` records that no sample reaches it | a warning, not a refusal: the build succeeded, so the app is launched; the next run rebuilds because no record exists |
| `B22` | a machine-only tool is missing | stderr `machine-tool-missing: <tool> — <detail>. No build was started, so no desktop window was opened.`, exit 1; no build child and no launch | `if (absentTool !== undefined) {` | `packages/uniterra/src/desktop.js:226` | `cc` absent on a machine whose Xcode Command Line Tools were never installed; `git` absent on a stripped image | the probe is `missingMachineTool(environment)` (`packages/uniterra/src/desktop.js:225`), its list is `MACHINE_TOOLS` (`:51`–`:62`), and the probe runs with the build's own environment (`:140`); the product names the tool and stops, it does not install one (`docs/history/index.md:112`, open item §9 N4: pinning the machine-only tools is out of scope) |
| `B23` | the build runs on the environment | stdout `running <entry>`, then the build entry runs as `runtime.node` with `runtime.environment()` as its whole environment and `cwd: repository.root`; its output is inherited so the user watches it | `const outcome = runOnTerminal(runtime.node, [repository.buildEntry], { cwd: repository.root, env: environment })` | `packages/uniterra/src/desktop.js:231` | F6 M2 `f6-builds-and-launches` boot A | this row replaces the deleted `buildEnvironment` helper; the environment is read once at `packages/uniterra/src/desktop.js:224` and handed to both the probe and the build; a machine node first on `PATH` cannot reach the build |
| `B24` | the launch runs through the environment's package manager | stdout names `<command> run start:desktop`, then `runtime.packageManager` runs the launch with `runtime.environment(profile.packageManager?.env)`, in `cwd: repository.vendoredRoot`; a packaged application's own package-manager environment is the one caller addition, merged last | `const launcher = runtime.packageManager` | `packages/uniterra/src/desktop.js:257` | the `uniterra` profile launched by `bin/uniterra`: the service names the provisioned `pnpm`; a packaged desktop supplies its own | the launch child is started at `packages/uniterra/src/desktop.js:259`; this row replaces the deleted `launchCommand` helper; `profile.packageManager?.env` is the only launcher fact used for it |
| `B25` | the app icon is staged before the launch | stdout one `uniterra: app-icon: <detail>` line; the detail names the paths the staging patched or removed, or says the application already carries the icon, and then the launch runs — the icon is cosmetic and never changes the launch decision | `const result = await icon.stage({ repositoryRoot })` | `packages/uniterra/src/desktop.js:121` | a second `uniterra desktop` on a built checkout: `app-icon: the desktop application already carries this bundle's icon (template …)`, then the launch | the service is `packages/uniterra-app-icon`'s (`packages/uniterra-app-icon/AGENTS.md` `B14`–`B15`); the line is printed at `packages/uniterra/src/desktop.js:122`; the stage runs after the build record and before the launcher (`:253`–`:255`) |
| `B26` | the app icon could not be staged, or no bundle supplies it | stderr one `app-icon-unavailable: <sentence>; launching with the built-in icon` line, then the launch runs: a staging failure never turns into a launch failure | `app-icon-unavailable: ${describe(error)}; launching with the built-in icon` | `packages/uniterra/src/desktop.js:124` | a checkout carrying no vendored desktop, or a profile without the `uniterra-app-icon` row | the catch is `packages/uniterra/src/desktop.js:123`; the same line is printed when the service is absent (`:116`–`:119`, sentence `:117`); nothing returns or rethrows, so the launch at `:259` runs; the refusals themselves are `packages/uniterra-app-icon/AGENTS.md` `B04`–`B09`, `B16`, `B18` |
| `B45` | the delivery's build is adopted | before the build decision, a tree the remote entry downloaded carries `.uniterra-source.json` (written after the same build entry returned zero) and both launch artifacts, so that record is written as this home's completion record; the next judgement is `built`, and the archive is never asked for a Git stamp | `adoptDeliveryBuild({ repository, recordPath })` | `packages/uniterra/src/delivery.js:50` | the first `uniterra desktop` after `npx` delivered the tree (2026-12-04: the tree had no `.git`, so rebuilding it failed on `git rev-parse HEAD`) | the record is written by `bootstrap/main.js:113`; a checkout has none (`--from`), and `.git` makes a record ignored (`packages/uniterra/src/delivery.js:29`); adoption changes nothing when the home record already names this tree (`:54`); `judgeBuildState` then takes `B21` |
| `B14` | the desktop application could not start | stderr `the desktop application could not start (<command>): <message>`, exit 1 | `if (outcome.error !== undefined) {` | `packages/uniterra/src/desktop.js:260` | the environment's `pnpm` shim removed after the build; F6 `U10` records that no sample reaches it | the record is left in place — the build did succeed, so a later run launches without rebuilding |
| `B15` | the launched application ended non-zero | stderr `the desktop application ended with exit <n>` or `signal <sig>`, and the start ends with the app's 0–255 status, else `1` | `if (outcome.status !== 0)` and its message `the desktop application ended with ${endedAs(outcome)}` | `packages/uniterra/src/desktop.js:264` | the user quits the app with a failing code, or it is killed; F6 `U11` records that no sample reaches it | reported, not refused: the record stays, so the next run launches again without a build |
| `B16` | built and launched, exit 0 | the start ends 0; the only verb evidence is `launching the desktop application` plus whatever the app itself printed | the fall-through of `if (outcome.error !== undefined) {` (`packages/uniterra/src/desktop.js:260`) and `if (outcome.status !== 0)` (`:264`): `return exitCodeOf(outcome)` (`:265`) | `packages/uniterra/src/desktop.js:265` | F6 M1/M2 boot A: `outcome: "exited"`, `exitCode: 0` | default of the verb: the fall-through of every guard above, so the app started and exited 0; `spawnSync` waits, so the start cannot end before the app does (`packages/uniterra/src/process.js:31`) |
| `B17` | record absent | `no completed desktop build is recorded at <path>` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'absent'`, produced only by `error?.code === 'ENOENT'` (`packages/uniterra/src/build-state.js:91`) | `packages/uniterra/src/build-state.js:150` | F6 M2 `f6-builds-and-launches` boot A: no `<home>/uniterra/desktop-build.json` | default not-built verdict of a fresh home; the record path is `<home>/uniterra/desktop-build.json` (`:78`) |
| `B18` | record unreadable | `the desktop build record is unusable (<detail>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'unreadable'`, produced by a read error other than `ENOENT` (`:92`), invalid JSON (`:98`), a non-object (`:101`) or `if (parsed.schemaVersion !== RECORD_SCHEMA_VERSION)` (`:102`), or a missing or blank `repository`/`entry`/`completedAt` (`:64`–`:70`, `:109`–`:111`) | `packages/uniterra/src/build-state.js:151` | F6 M3 `f6-unreadable-record` (a torn file); a future schema-2 record | `RECORD_SCHEMA_VERSION = 1` (`:21`); F6 `U13` names the un-sampled variants of the same arm; a torn write is never trusted because `writeBuildRecord` renames (`:134`) |
| `B19` | record belongs to another checkout | `the desktop build record at <path> belongs to <other>, not to this checkout (<root>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.record.repository !== repository` | `packages/uniterra/src/build-state.js:152` | F6 M4 `f6-foreign-record`: two checkouts sharing one Harness home | the record names its checkout (`:13`–`:14`, `:109`); `entry` and `completedAt` are recorded but never compared |
| `B20` | recorded build's artifacts are gone | `the desktop build recorded at <path> is no longer on disk; missing <paths>` becomes `<detail>; building it from this checkout first`, so a build runs | `if (missing.length > 0) {` over `artifacts.filter(path => !existsSync(path))` (`packages/uniterra/src/build-state.js:155`) | `packages/uniterra/src/build-state.js:156` | F6 M5 `f6-recorded-build-gone`: the record is present, `apps/desktop/lib/main.js` deleted | the row that stops a stale record from launching a half-written application; a record alone is not "built" |
| `B21` | built | `the desktop build recorded at <path> is present` is the verdict, and the caller launches without building | the fall-through of `if (read.kind === 'absent')` (`:150`), `if (read.kind === 'unreadable')` (`:151`), `if (read.record.repository !== repository) {` (`:152`) and `if (missing.length > 0) {` (`:156`), ending at `built: true` (`:159`) | `packages/uniterra/src/build-state.js:159` | F6 M1 `f6-already-built`: the record from the previous run plus both artifacts | the verdict behind `B07`; a record plus artifacts, never a record alone; fall-through of the four not-built guards |
| `B27` | the entry runs with no word | installs this version: no product command is parsed and the version it fetches is the one the package carries | `if (first === undefined) return { kind: 'install', options: defaults() };` | `packages/uniterra/bootstrap/cli.js:68` | `npx @uniterra-solutions/uniterra` | default of the published `bin`; the tag and the tree are checked against each other (`bootstrap/source.js`) |
| `B28` | `help` or `version` | prints the usage or the package's version and exits 0, before any download, home or registration | `if (first === '-h' || first === '--help' || first === 'help') return { kind: 'help', options: defaults() };` | `packages/uniterra/bootstrap/cli.js:69` | `npx … --version` | the version is the package's, so it names the tag an install would fetch |
| `B29` | any other word | the whole argument list is forwarded to the installed CLI, flags intact, instead of being parsed here | `if (install === undefined) return { kind: 'run', options: defaults(), forwarded: argv };` | `packages/uniterra/bootstrap/cli.js:72` | `npx … start --port 6100` | `B44` runs the forwarded words after the install repaired the tree, so a repeated `npx` is not a second implementation |
| `B30` | a malformed installer option | usage refusal, exit 2, and the usage text on stderr; nothing is downloaded | `return { kind: 'error', options, message:` | `packages/uniterra/bootstrap/cli.js:102` | `npx … install --from` | the message names the option and the missing value; an unknown flag is the same arm one branch later (`unknown option`) |
| `B31` | Node below the floor | refuses by version and names `.nvmrc`, before any file is written | `if (!supports(process.versions.node, MINIMUM_NODE)) {` | `packages/uniterra/bootstrap/main.js:77` | Node 22 running the `npx` bin | `MINIMUM_NODE = '24.9.0'`, the vendored tree's own floor |
| `B32` | this version's tree is complete | reuses it: no download and no build; only the home and the registration are repaired | `if (verdict.reusable) {` | `packages/uniterra/bootstrap/main.js:154` | a second `npx …` of the same version | complete is the record plus the built vendored CLI (`bootstrap/source.js` `reusable`) |
| `B33` | `--from DIR` | builds the named checkout; no archive is fetched and no record is written into the working tree | `: localSource(options.from);` | `packages/uniterra/bootstrap/main.js:90` | a contributor's checkout | `localSource` verifies version and entries (`:234`) and refuses a mismatch |
| `B34` | `--archive FILE` | extracts the caller's archive instead of downloading one | `if (options.archive !== undefined) {` | `packages/uniterra/bootstrap/main.js:162` | an air-gapped install | the caller's file is left in place; only a downloaded archive is cached beside the trees |
| `B35` | a cached archive | extracts it without the network | `if (existsSync(cached)) return extractAndPlace(cached, sourceRoot, source, io);` | `packages/uniterra/bootstrap/main.js:168` | a retry after a failed build | the cache is `<sourceRoot>/uniterra-<version>.tar.gz` |
| `B36` | no tree and no archive | downloads the tag archive, hashing what it writes, then extracts and verifies it | `return await downloadAndExtract(url, cached, sourceRoot, source, io);` | `packages/uniterra/bootstrap/main.js:171` | a first install | the URL is `archiveUrlOf(VERSION)` (`packages/uniterra/bootstrap/source.js`) |
| `B37` | the download's digest differs from the declared one | refuses to build an archive that is not its release | `if (typeof declared === 'string' && declared !== '' && declared !== sha256) {` | `packages/uniterra/bootstrap/main.js:194` | a rewritten tag archive | the declaration is `uniterra.source.sha256`; no release names one yet, so the arm is unexercised |
| `B38` | the archive is not this version | refuses before moving it into place; the staging directory is removed either way | `if (!verified.ok) throw new Error(` | `packages/uniterra/bootstrap/main.js:219` | an archive of another tag | verification is `verifies()` in `packages/uniterra/bootstrap/source.js` (entries plus the declared version) |
| `B39` | no named commit and no Git metadata | refuses the build instead of stamping it with nothing | `if (commit === undefined && !existsSync(join(source, '.git'))) {` | `packages/uniterra/bootstrap/main.js:100` | a locally packed archive that names no commit | the release names `uniterra.source.commit`, passed as `DSH_CLIENT_COMMIT_HASH`; a checkout has its own `.git` |
| `B40` | the build failed | prints the exit code and registers nothing; the tree stays for the next attempt | `if (status !== 0) {` | `packages/uniterra/bootstrap/main.js:108` | a missing compiler for the Electron build | the completion record is written only after a zero build (`:113`) |
| `B41` | `--no-build` without a built backend | refuses, naming the missing `vendor/dsh-harness/apps/cli/lib/bin.js` | `} else if (!existsSync(join(source, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js'))) {` | `packages/uniterra/bootstrap/main.js:115` | a fresh archive with `--no-build` | the flag exists for a contributor's already-built checkout |
| `B42` | `--no-register` | stops after the build and says so: no home is prepared and no command registered | `if (!options.register) {` | `packages/uniterra/bootstrap/main.js:121` | a CI image that only needs the tree | the home record is written only after a registration (`:128`) |
| `B43` | registration | runs the tree's own `bin/uniterra install`, naming the vendored launcher and the provisioned pnpm | `const registered = register({ source, sourceRoot, home, pnpmBin: dirname(pnpm), options });` | `packages/uniterra/bootstrap/main.js:125` | any successful install | the lifecycle stays in `bin/uniterra`; `UNITERRA_DSH` is the launcher seam (`scripts/AGENTS.md` `B26`) |
| `B44` | a forwarded command | runs the installed CLI with the forwarded words and the same `DSH_HOME` | `if (decision.kind === 'run') return runInstalled(outcome.source, decision.forwarded, outcome.home);` | `packages/uniterra/bootstrap/main.js:66` | `npx … doctor` | the install ran first, so the command sees a prepared home |


Excluded, because the caller cannot tell them apart: `say` and `describe` shape diagnostic text only
(`packages/uniterra/src/desktop.js:69`–`:81`); `endedAs` and `exitCodeOf` are folded into `B09`/`B15`'s
trigger notes (`:88`–`:91`, `:99`–`:102`); `missingMachineTool`'s loop over `MACHINE_TOOLS` is `B22`'s
predicate, and the two tools it names are that row's data (`:138`–`:144`, `:51`–`:62`);
`locateRepository`'s ancestor walk is a two-start fallback,
not two outcomes, since a linked and a copied bundle resolve to the same root (`packages/uniterra/src/repository.js:75`–`:83`);
`readBuildRecord`'s validation steps all land on `B18` (`packages/uniterra/src/build-state.js:86`–`:117`); `writeBuildRecord`'s
temporary-file-and-rename is the atomicity invariant (`:129`–`:139`); `endStart`'s two arms deliver the same
code — only the delivery differs — and every launcher this bundle runs under supplies `appExit`
(`packages/uniterra/src/index.js:27`–`:31`, `:52`). The environment service itself — its record, its
provisioning, its scrubbing — is `packages/uniterra-runtime/AGENTS.md`'s map; this file rows only what the verb
does with it (`B12`, `B13`, `B23`, `B24`).

## Selection paths

The plugin row: the mount guard, then the one word.

```mermaid
flowchart TD
  E1(["uniterra desktop — the profile row mounts apply(ctx)<br/>packages/uniterra/src/index.js:47"])
  P01{"!ctx.get('cmdlineArgs')<br/>packages/uniterra/cordis.patch.yml:12"}
  P02{"inner[0] !== VERB<br/>packages/uniterra/src/index.js:51"}
  P03{"inner.length > 1<br/>packages/uniterra/src/index.js:54"}
  P04{"profile === undefined<br/>packages/uniterra/src/index.js:57"}
  B01["B01 no command line: the row is not mounted"]
  B02["B02 first word is not desktop: nothing happens"]
  B03["B03 desktop plus extra words: one warning, the words are dropped"]
  B04["B04 desktop without profile facts: refusal, exit 1"]
  B05["B05 desktop with profile facts: the verb runs, the start ends with its code"]
  E1 --> P01
  P01 -- "no cmdlineArgs" --> B01
  P01 -- "mounted" --> P02
  P02 -- "not desktop" --> B02
  P02 -- "desktop" --> P03
  P03 -- "extra words" --> B03
  P03 -- "no extra words" --> P04
  B03 -- "the verb still runs" --> P04
  P04 -- "no profile facts" --> B04
  P04 -- "profile facts" --> B05
```

The verb: the environment, the delivered build's adoption, the build decision, the build, the record, the icon, then the launch. `B07`, `B11`,
`B23` and `B24` are steps whose outcome continues, so each is drawn with an outgoing edge into the step it feeds;
the terminals are one of `B14`–`B16`. `B12` and `B13` are the environment refusal, taken before the build record
is even read. `B25`/`B26` are the icon stage on the way to `B24`: one line either way, and neither changes the
launch decision.

```mermaid
flowchart TD
  E2(["runDesktopVerb({ profile, runtime, icon })<br/>packages/uniterra/src/desktop.js:199"])
  P11{"repository === undefined<br/>packages/uniterra/src/desktop.js:201"}
  P12{"runtime === undefined<br/>packages/uniterra/src/desktop.js:206"}
  P13{"runtime.ready rejected<br/>packages/uniterra/src/desktop.js:211"}
  P14{"state.built<br/>packages/uniterra/src/desktop.js:220"}
  P45{"a delivered tree with its completion record and both artifacts?<br/>packages/uniterra/src/delivery.js:50"}
  P15{"absentTool !== undefined<br/>packages/uniterra/src/desktop.js:226"}
  P16{"outcome.error !== undefined<br/>packages/uniterra/src/desktop.js:232"}
  P17{"outcome.status !== 0<br/>packages/uniterra/src/desktop.js:237"}
  P18{"missing.length > 0<br/>packages/uniterra/src/desktop.js:242"}
  P19{"writeBuildRecord threw<br/>packages/uniterra/src/desktop.js:248"}
  P20{"outcome.error !== undefined<br/>packages/uniterra/src/desktop.js:260"}
  P21{"outcome.status !== 0<br/>packages/uniterra/src/desktop.js:264"}
  B06["B06 no checkout: refusal, exit 1"]
  B07["B07 already built: launch without a build"]
  B08["B08 build could not start: drop the record, exit 1"]
  B09["B09 build failed: drop the record, exit = the build's code"]
  B10["B10 zero exit without the artifacts: drop the record, exit 1"]
  B11["B11 record unwritable: warns, still launches"]
  B12["B12 no environment service: environment-not-configured, exit 1"]
  B13["B13 environment not ready: environment-not-configured, exit 1"]
  B14["B14 launch could not start: exit 1"]
  B15["B15 the app ended non-zero: its code, reported"]
  B16["B16 the app exited 0: exit 0"]
  B22["B22 machine tool missing: machine-tool-missing, exit 1"]
  B23["B23 the build runs on runtime.node with runtime.environment()"]
  B24["B24 the launch runs through runtime.packageManager"]
  P25{"the icon stage: service supplied and stage resolves?<br/>packages/uniterra/src/desktop.js:121"}
  B25["B25 app-icon staged: one stdout line, then the launcher"]
  B26["B26 app-icon-unavailable: one stderr line, the launch continues"]
  B45["B45 adopted: the delivery's build becomes the home record"]
  E2 --> P11
  P11 -- "yes" --> B06
  P11 -- "no" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P45
  P45 -- "yes" --> B45
  P45 -- "no" --> P14
  B45 --> P14
  P14 -- "yes" --> B07
  P14 -- "no: one of the four not-built verdicts, so a build runs" --> P15
  B07 -- "then the icon and the launch" --> P25
  P15 -- "yes" --> B22
  P15 -- "no" --> B23
  B23 --> P16
  P16 -- "yes" --> B08
  P16 -- "no" --> P17
  P17 -- "yes" --> B09
  P17 -- "no" --> P18
  P18 -- "yes" --> B10
  P18 -- "no" --> P19
  P19 -- "yes: the warning is printed" --> B11
  P19 -- "no" --> P25
  B11 -- "the launch still runs" --> P25
  P25 -- "yes" --> B25
  P25 -- "no, or no service" --> B26
  B25 --> B24
  B26 --> B24
  B24 --> P20
  P20 -- "yes" --> B14
  P20 -- "no" --> P21
  P21 -- "yes" --> B15
  P21 -- "no" --> B16
```

The build decision the verb delegates to: five verdicts, four of them a rebuild.

```mermaid
flowchart TD
  E3(["judgeBuildState({ recordPath, repository, artifacts })<br/>packages/uniterra/src/build-state.js:148"])
  P21{"read.kind === 'absent'<br/>packages/uniterra/src/build-state.js:150"}
  P22{"read.kind === 'unreadable'<br/>packages/uniterra/src/build-state.js:151"}
  P23{"read.record.repository !== repository<br/>packages/uniterra/src/build-state.js:152"}
  P24{"missing.length > 0<br/>packages/uniterra/src/build-state.js:156"}
  B17["B17 absent: nothing recorded at the record path"]
  B18["B18 unreadable: torn, foreign-format, or field-less record"]
  B19["B19 foreign: the record names another checkout"]
  B20["B20 stale: the recorded build's artifacts are gone"]
  B21["B21 built: the record names this checkout and the artifacts are present"]
  E3 --> P21
  P21 -- "yes" --> B17
  P21 -- "no" --> P22
  P22 -- "yes" --> B18
  P22 -- "no" --> P23
  P23 -- "yes" --> B19
  P23 -- "no" --> P24
  P24 -- "yes" --> B20
  P24 -- "no" --> B21
```

The remote entry: the argument surface decides whether this is an install or a forwarded command; the install
then picks its source, builds unless told not to, and ends in the tree's own CLI.

```mermaid
flowchart TD
  E4(["npx @uniterra-solutions/uniterra [install | command]<br/>packages/uniterra/bin/uniterra.js:13"])
  P41{"first === undefined<br/>packages/uniterra/bootstrap/cli.js:68"}
  P42{"first is help or version<br/>packages/uniterra/bootstrap/cli.js:69"}
  P43{"another word, so install === undefined<br/>packages/uniterra/bootstrap/cli.js:72"}
  P44{"supports(process.versions.node, MINIMUM_NODE)<br/>packages/uniterra/bootstrap/main.js:77"}
  P45{"verdict.reusable<br/>packages/uniterra/bootstrap/main.js:154"}
  P46{"--from DIR<br/>packages/uniterra/bootstrap/main.js:90"}
  P47{"--archive FILE<br/>packages/uniterra/bootstrap/main.js:162"}
  P48{"cached archive present<br/>packages/uniterra/bootstrap/main.js:168"}
  P49{"download digest equals the declared one<br/>packages/uniterra/bootstrap/main.js:194"}
  P50{"verifies(top, VERSION).ok<br/>packages/uniterra/bootstrap/main.js:219"}
  P51{"a commit is named or the tree has .git<br/>packages/uniterra/bootstrap/main.js:100"}
  P52{"build exit status<br/>packages/uniterra/bootstrap/main.js:108"}
  P53{"options.build<br/>packages/uniterra/bootstrap/main.js:98"}
  P54{"--no-build and no vendored CLI<br/>packages/uniterra/bootstrap/main.js:115"}
  P55{"--no-register<br/>packages/uniterra/bootstrap/main.js:121"}
  B27["B27 no word: install this version"]
  B28["B28 help or version: print and exit 0"]
  B29["B29 another word: forward the whole argument list"]
  B30["B30 malformed option: usage refusal, exit 2"]
  B31["B31 Node below the floor: refusal"]
  B32["B32 complete tree: reuse, no download or build"]
  B33["B33 --from: the named checkout"]
  B34["B34 --archive: the caller's archive"]
  B35["B35 cached archive: extract without the network"]
  B36["B36 download the tag archive"]
  B37["B37 digest differs: refusal"]
  B38["B38 not this version: refusal, staging removed"]
  B39["B39 no commit stamp: refusal before the build"]
  B40["B40 build failed: nothing registered"]
  B41["B41 --no-build without a backend: refusal"]
  B42["B42 --no-register: stop after the build"]
  B43["B43 registration runs the tree's own bin/uniterra install"]
  B44["B44 forwarded command: run the installed CLI"]
  E4 --> P41
  P41 -- "yes" --> B27
  P41 -- "no" --> P42
  P42 -- "yes" --> B28
  P42 -- "no" --> P43
  P43 -- "yes" --> B29
  P43 -- "no: an installer option" --> B30
  B27 --> P44
  B29 -- "install first" --> P44
  P44 -- "no" --> B31
  P44 -- "yes" --> P45
  P45 -- "yes" --> B32
  P45 -- "no" --> P46
  P46 -- "yes" --> B33
  P46 -- "no" --> P47
  P47 -- "yes" --> B34
  P47 -- "no" --> P48
  P48 -- "yes" --> B35
  P48 -- "no" --> B36
  B36 --> P49
  P49 -- "no" --> B37
  P49 -- "yes" --> P50
  P50 -- "no" --> B38
  P50 -- "yes" --> P51
  P51 -- "no" --> B39
  P51 -- "yes" --> P53
  B33 --> P51
  B34 --> P50
  B35 --> P50
  B32 --> P55
  P53 -- "yes" --> P52
  P52 -- "non-zero" --> B40
  P52 -- "zero" --> P55
  P53 -- "no" --> P54
  P54 -- "yes" --> B41
  P54 -- "no" --> P55
  P55 -- "yes" --> B42
  P55 -- "no" --> B43
  B43 --> B44
```

## Invariants and traps

- **"Built" is a conjunction, and every missing conjunct is a rebuild.** Absent, unreadable, foreign, or
  artifacts-gone each return `built: false` with its own sentence (`packages/uniterra/src/build-state.js:148`–`:159`).
  Dropping the `existsSync` artifact check launches a half-written application; dropping the record check
  launches after an interrupted build (`:5`–`:10`).
- **A delivered tree's build is adopted, not repeated.** The remote entry runs the same build entry and writes
  `.uniterra-source.json` only after it returned zero (`packages/uniterra/bootstrap/main.js:113`), so the verb
  writes that completion into the home record when the tree carries the record and both artifacts
  (`packages/uniterra/src/delivery.js:50`–`:70`) and `judgeBuildState` then reports `built`. A checkout has no
  record, and a `.git` makes one ignored (`:29`), so a contributor's tree still builds. Dropping the adoption
  makes every `npx` tree rebuild an archive that has no Git, which fails on `git rev-parse HEAD`.
- **The record is written only after the build returned zero and both artifacts exist, and it is deleted on
  every build failure.** The write is `packages/uniterra/src/desktop.js:241`–`:247`; the deletes are the
  direct `dropBuildRecord` at `:233` and `afterFailedBuild` at `:173`, reached from `:238` and `:243`. A new
  failure arm added without the delete leaves a record a later run can trust.
- **The record write is atomic and leaves no temporary file.** `${path}.${pid}.tmp` then `renameSync`
  (`packages/uniterra/src/build-state.js:131`–`:134`); the catch removes the temporary and rethrows
  (`:136`–`:137`). A reader sees the old record or the new one, never a partial one.
- **The record lives in the Harness home, not in the checkout** (`packages/uniterra/src/build-state.js:77`–`:79`),
  so the product writes nothing into the repository or the vendored tree, and two homes on one checkout each
  record their own build — a delivered tree's second home adopts the delivery's build (`B45`) instead of
  rebuilding, and a checkout's second home rebuilds, which is idempotent.
- **The two child processes run in different directories.** The build runs with `cwd: repository.root`
  (`packages/uniterra/src/desktop.js:231`); the launch runs with `cwd: repository.vendoredRoot` (`:259`).
  Swapping them breaks both: the build entry is repository-root-relative, `start:desktop` is vendored-root-relative.
- **The build and the launch run on the environment, never on this process.** The build is
  `runOnTerminal(runtime.node, …, { env: environment })` (`packages/uniterra/src/desktop.js:224`, `:231`); the
  launch is `runtime.packageManager` with `runtime.environment(profile.packageManager?.env)` (`:257`, `:259`).
  This module assembles no environment and names no version. `scripts/check-runtime-environment.mjs` refuses a
  `process.env`/`process.execPath` read outside the environment bundle (`ambient-environment`), so a fallback
  added here fails a gate, not a review.
- **The environment is taken before the build record is read.** `runtime.ready` is awaited at
  `packages/uniterra/src/desktop.js:212`, before `judgeBuildState` (`:219`): an environment that is absent or not
  ready therefore refuses without inspecting, deleting or writing a build record, and `B12`/`B13` cannot leave a
  state a later run trusts.
- **The app icon is staged on the launch tail, and the stage belongs to the profile's bundle.** The verb asks
  `uniterraAppIcon.stage({ repositoryRoot })` at `packages/uniterra/src/desktop.js:253`–`:255` and prints what
  came back (`:115`–`:126`); a throw, or a profile that supplies no service, is one `app-icon-unavailable` line
  and the launch at `:257`–`:259` runs. An edit that returns after the stage, or that stages before the checkout
  is resolved, makes a cosmetic step decide whether the window opens (`B25`, `B26`).
- **The two named refusals never start a child.** `B22` returns at `packages/uniterra/src/desktop.js:228`, before
  `runOnTerminal` at `:231`; `B12`/`B13` return at `:206`/`:212`, before `judgeBuildState`. A refusal printed
  after a child started would be indistinguishable from a build failure.
- **Both children own the terminal.** `spawnSync` with `stdio: 'inherit'`
  (`packages/uniterra/src/process.js:31`) captures nothing and waits; an async spawn would let the rest of the
  profile contribute while the application owns the terminal.
- **The verb never calls `process.exit()`.** It returns a code and the row delivers it through `endStart`, which
  uses the launcher's `appExit` request and only falls back to `process.exitCode`
  (`packages/uniterra/src/index.js:26`–`:32`, `:64`).
- **The launch is the vendored tree's own "already built" command, never a rebuild.**
  `<packageManager> run start:desktop` with `LAUNCH_SCRIPT = 'start:desktop'`
  (`packages/uniterra/src/desktop.js:259`, `packages/uniterra/src/repository.js:40`); the verb never
  starts Electron itself, and the package manager is the environment's, not one found on the machine's `PATH`.
- **The checkout search starts at this package's own directory, then at the installation anchor**
  (`packages/uniterra/src/repository.js:75`), which is what lets a copied bundle still resolve the checkout
  it was installed from (`:5`–`:9`). Dropping the second start makes a copied bundle refuse with `B06`.
- **`completedAt` is the clock reading taken when the verb was entered, not when the build finished**
  (`packages/uniterra/src/desktop.js:199`, a default parameter evaluated at call time). A long build makes
  the record's timestamp earlier than the artifacts it describes; nothing compares the two.
- **Only the exact first inner word `desktop` acts, and extra words are dropped, not forwarded**
  (`packages/uniterra/src/index.js:18`, `:51`, `:53`–`:54`). `uniterra desktop --flag` runs the verb without
  the flag.
- **The diagnostic prefix is one string in three places** — `export const name = 'uniterra'`
  (`packages/uniterra/src/index.js:15`), a private `const name = 'uniterra'`
  (`packages/uniterra/src/desktop.js:39`), and the row id `uniterra`
  (`packages/uniterra/cordis.patch.yml:10`). Renaming one leaves the other diagnostics unattributable.
- **The row's `name` is the module the profile imports, never a label** (`packages/uniterra/cordis.patch.yml:11`):
  the loader resolves it from the profile directory, so it is the package name — `@uniterra-solutions/uniterra` —
  while the row `id` stays the short `uniterra`. Spelling both short makes the row fail to import
  (`Cannot find package 'uniterra' imported from …/profiles/<name>/`), and the boot then starts with one entry
  unactivated: the models that never assert the verb still pass, which is how it hides.
- **No file lock guards the record** (`packages/uniterra/README.md:111`–`:113`): two racing starts write the
  same bytes, and a start racing another checkout's build can replace the record with the other checkout's name.
  Not enforced.
- **macOS only** (`packages/uniterra/README.md:114`–`:115`; `D009` at `docs/history/decisions.md:32`): the verb
  makes no platform judgement and nothing here branches on one. Not enforced.
- **The entry prepares nothing itself.** It ends by running the tree's own `bin/uniterra install`
  (`packages/uniterra/bootstrap/main.js:125`); the home, the registration and the completions stay that CLI's,
  and a second implementation here would be a second lifecycle owner.
- **A tree is verified before it is renamed into place, and a rejected tree is never reused.**
  `extractAndPlace` verifies the staging directory and removes it in `finally`
  (`packages/uniterra/bootstrap/main.js:211`–`:221`); a tree without the record is not `reusable`, so the next
  run fetches again instead of trusting a half-extracted archive.
- **The build is stamped, never guessed.** A released package names `uniterra.source.commit` and the entry passes
  it as `DSH_CLIENT_COMMIT_HASH`; a tree with neither that field nor a `.git` is refused before the build
  (`packages/uniterra/bootstrap/main.js:98`–`:104`). The vendored browser build otherwise reads
  `git rev-parse HEAD`, which an archive cannot answer.
- **The source trees are not the home.** They live under `UNITERRA_SOURCE_DIR` / the XDG data directory
  (`packages/uniterra/bootstrap/source.js` `sourceRootOf`), and the record that names them is
  `<home>/source.json` — which is why `uninstall --purge` removes both (`bin/AGENTS.md` `B21`).
- **The package manager is the tree's own.** `pnpm` is provisioned from the checkout's `packageManager` field into
  the source root and put first on `PATH` for the build and the install
  (`packages/uniterra/bootstrap/build.js`); a machine's pnpm never decides what gets built.
- **The entry forwards, it does not re-implement.** Any first word that is not `install` goes to the installed CLI
  with the same `DSH_HOME` (`packages/uniterra/bootstrap/main.js:66`), so `npx … start` and `uniterra start` are
  one command with two ways to reach it.

## Verify

```
node --check packages/uniterra/src/index.js packages/uniterra/src/desktop.js \
  packages/uniterra/src/build-state.js packages/uniterra/src/repository.js \
  packages/uniterra/src/process.js packages/uniterra/src/delivery.js
node --test packages/uniterra/bootstrap/*.test.mjs packages/uniterra/src/*.test.mjs   # the entry's pure readings, the delivery record
node testing/flows/F6.harness.mjs   # 12 machines, 22 boots, ~211 s; writes testing/generated/F6.*.json (not committed)
```

The entry's end-to-end pass is a pack and a local install, because it must work before the package is published:

```
npm pack --dry-run        # in packages/uniterra: bin/ and bootstrap/ present, the test file excluded
npm pack && npx -y -p ./uniterra-solutions-uniterra-<version>.tgz uniterra install \
  --from "$PWD/../.." --no-build --home /tmp/scratch-home --bin-dir /tmp/scratch-bin --data-dir /tmp/scratch-data
```
`--no-build` uses the checkout's built backend; dropping it exercises the download and the vendored build.

`node --check` is the cheapest read-only pass and is what this study ran. The flow model is the command that
exercises the directory: it boots the `uniterra` profile with a stand-in build entry and a stand-in
`start:desktop`, and runs the real `runDesktopVerb` (`testing/flows/F6.md` §3.2). It writes under
`testing/generated/`, so it was not run during the study.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds six modules of one package
under one `main` (`packages/uniterra/package.json:11`), with no nested manifest and no entry of its own.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- unit: `packages/uniterra` — the `desktop` verb row, mounted only by the `uniterra` profile
  (`manifests/bundled.json:56`, `profiles/uniterra/package.json:22`)
- by: `pdd-study` round `1`
- re-check: `git rev-parse HEAD` against `generated:`, then `git diff --name-only 9bd074d5b6281d66df23e4f9a46309372e469af3 HEAD -- packages/uniterra`
- re-check: at the isolated-dependency-environment change (2026-12-02, committed in `9bd074d5`) — `runDesktopVerb` gained the `runtime` option and `apply` awaits it; `B12`/`B13` row the two `environment-not-configured` arms, `B22` rows `machine-tool-missing`, `B23`/`B24` replace the deleted `buildEnvironment`/`launchCommand` rows; every `src/desktop.js:` and `src/index.js:` citation re-mapped from `git diff -U0`'s hunks (189 → 228 and 60 → 63 lines).
- re-check: at the app-icon change (2026-12-02, committed in `9bd074d5`) — `runDesktopVerb` gained the
  `icon` option, `apply` reads `ctx.get('uniterraAppIcon')` and passes it, and the verb stages the icon after
  the build record and before the launch; `B25`/`B26` added (26 rows now); every `src/desktop.js:` and
  `src/index.js:` citation re-mapped from the change's hunks (228 → 264 and 63 → 65 lines).
- re-check: at the archive of the three plans (2026-12-02, committed in `9bd074d5`) — the two `PRD` citations in `B22`
  and the macOS-only invariant were repointed to `docs/history/index.md:112` (`§9 N4`) and
  `docs/history/decisions.md:32` (`D009`); the bare `README :114`–`:115` was resolved to
  `packages/uniterra/README.md:114`–`:115`; and the citations the two uncommitted changes had shifted were
  re-mapped (`manifests/bundled.json:56`, `profiles/uniterra/package.json:22`, `packages/uniterra/package.json:11`,
  `packages/uniterra/src/desktop.js:199`); no row moved, every site re-resolved.
- re-check: at the remote-entry change (2026-12-03, uncommitted at writing) — the package gained `bin/` and
  `bootstrap/`, and the file gained the entry's Scope paragraph, two Entry points rows (`B27`–`B44`, 44 rows now)
  and one selection graph. The verb's rows `B01`–`B26` were copied verbatim: no file they cite changed. The new
  rows' sites were re-opened against `packages/uniterra/bootstrap/{cli,main,build,source}.js` at the lines they
  name, and the four mermaid blocks were rendered with `npx @mermaid-js/mermaid-cli@11.4.2` before this note.
- re-check: at the delivered-build adoption (2026-12-04, 0.23.4) — the package gained `src/delivery.js` and
  `src/delivery.test.mjs`; `runDesktopVerb` adopts the remote entry's completion record before judging the home
  record, so an `npx` tree's first desktop does not rebuild an archive that has no Git. `B45` added (45 rows
  now), one Entry points row, the verb graph's adoption step, and every `src/desktop.js:` citation re-mapped
  (+1 before the adoption call, +2 after). The `bootstrap/main.js:113` record now carries the release commit;
  its line is unchanged.
<!-- study:end -->
