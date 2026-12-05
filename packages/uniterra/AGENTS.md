# uniterra

<!-- study:begin -->
## Scope

The `uniterra` profile row routes two words. A caller hands it `uniterra desktop` and gets the product's
application published when it is not current, installed where macOS launches it from, and opened; or
`uniterra install-app` (`uniterra install --app`) and gets the same publication and installation but no
window. Only the exact first inner word acts; every other word, every flag, and an empty command line leave
this bundle silent and request no exit, so the rest of the profile still sees the same argument snapshot
(`packages/uniterra/src/index.js:65`–`:85`). The row declares the two services it cannot run
without — `export const inject = ['uniterraRuntime', 'uniterraAppIcon']`
(`packages/uniterra/src/index.js:30`) — so the launcher mounts it only once both exist; reading them
without that declaration raced the concurrent mount and refused a home whose environment was in fact
provisioned. The `ctx.get` guards and `B12` stay as defensive code, and the profile's startup check owns a
profile whose declared members did not load; a mounted service whose artwork cannot be produced is still
refused by name at publication. Once routed, the verb takes the environment before anything
else: it reads the profile's `uniterraRuntime` service (`packages/uniterra/src/index.js:81`), refuses as
`environment-not-configured` when the host supplies none or the service's `ready` rejects, and only then
finds the checkout and asks whether this checkout's application has already been published. If it has not,
it builds the vendored tree when the build record does not cover it, packages the application from that
tree under the product's own identity, verifies the packaged bundle's `Info.plist`, and writes the
publication record at `<home>/uniterra/desktop-app.json`; then it installs a copy at
`~/Applications/uniterra.app`, registers that copy with LaunchServices, and — for `desktop` only — opens it
(`packages/uniterra/src/desktop.js:281`–`:377`).

The build path is guarded by `machine-tool-missing`: `git` and a C compiler are the two things the product
can neither ship nor provision, and a missing one is refused by name before the build starts. The build and
the packaging run on the environment's node, package manager and variables; this module assembles no
environment, and the product version and identity it publishes are declared once in `brand.js`. "Already built" is a conjunction: a completion record in the Harness home
that names this checkout, plus both artifacts the upstream launcher requires; a record alone and artifacts
alone are both a rebuild. Every build failure deletes that record before the refusal is printed, so the
next run builds again instead of packaging a half-written application. "Already published" is a second
conjunction over the application record: this product's name and identifier, this checkout, the digest of
the shell that would be packaged, the application path, and the application still on disk
(`packages/uniterra/src/app-record.js:178`–`:199`). The two records answer different questions — whether the
vendored tree must be built, and whether its packaged application is current — and are never substituted
for each other.

The application's mark is no longer a cosmetic patch applied before a launch: `publishApplication` asks the
profile's `uniterraAppIcon` service for the artwork paths and brands the packaging environment with them
(`packages/uniterra/src/publish.js:90`–`:115`). A profile that supplies no service, whose `assets()` throws, or
whose service names a path that is not a readable file is refused as `app-icon-unavailable` before the
packaging run starts (`:91`–`:108`), because an application that cannot say whose it is must not be
installed. The packaging run is the vendored tree's own entry
(`apps/desktop/scripts/package-target.ts`), run through the environment's package manager; this module
reimplements none of it. A packaging run that returns zero is not yet "published": the bundle's own
`Info.plist` must name the product, its identifier, a version and an executable before the record is
written, and a bundle that kept another identity is refused instead of installed and opened.

The package's other face is its `bin`, and it is the product's remote entry: `npx @uniterra-solutions/uniterra`
runs `packages/uniterra/bootstrap/main.js` on a machine that has no checkout at all. It reads one argument list in
`packages/uniterra/bootstrap/cli.js` — `install` (the default) plus six options, and every other word is forwarded untouched — then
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
| CLI `desktop` — the bundle row the profile mounts | `uniterra desktop`, which execs `dsh --profile uniterra desktop`; the row is mounted only where a launcher supplies `cmdlineArgs` (`packages/uniterra/cordis.patch.yml:12`) | `packages/uniterra/src/index.js:65` |
| CLI `install-app` — the row's second word | `uniterra install --app` runs `dsh --profile uniterra install-app`; it publishes and installs without opening | `packages/uniterra/src/index.js:83`–`:84` |
| exported `runDesktopVerb({ profile, runtime, icon, open, home })` | called by the row at `packages/uniterra/src/index.js:85`; publication, installation and `open` | `packages/uniterra/src/desktop.js:361` |
| exported `runInstallAppVerb({ profile, runtime, icon, home })` | called by the row at `packages/uniterra/src/index.js:84`; the same install tail, no `open` | `packages/uniterra/src/desktop.js:389` |
| exported `publishedAppState({ home, repository })` / `publishApplication(...)` | called at `packages/uniterra/src/desktop.js:301` and `:308`; the record verdict and the packaging run | `packages/uniterra/src/publish.js:66`, `:90` |
| exported `judgePackagedBundle({ appPath, facts, executable })` | the refusals every packaged bundle passes before the record is written, including the app-side update feed | `packages/uniterra/src/publish.js:157` |
| exported `judgeAppState(...)` / `appRecordPath` / `readAppRecord` / `writeAppRecord` / `removeAppRecord` | the application record the verb and `bin/uniterra` read, write and delete | `packages/uniterra/src/app-record.js:178`, `:90`, `:99`, `:147`, `:164` |
| exported `installedAppState(...)` / `installApplication(...)` / `installedAppPath` / `removeApplication` / `runningApplication` | the installed copy: verdict, copy, location, removal and the running check `bin/uniterra` uses | `packages/uniterra/src/install-app.js:90`, `:116`, `:49`, `:150`, `:206` |
| exported `bundleFacts` / `bundleExecutablePath` / `shellDigest` / `hasUpdateFeed` | the `Info.plist` reader, the shell digest the publication record carries, and the app-side update-feed reader | `packages/uniterra/src/bundle.js:35`, `:70`, `:83`, `:104` |
| exported `judgeBuildState({ recordPath, repository, artifacts })` | called at `packages/uniterra/src/desktop.js:228`; each of its five verdicts is printed verbatim as the first half of a sentence the caller reads | `packages/uniterra/src/build-state.js:148` |
| exported `adoptDeliveryBuild({ repository, recordPath })` | called at `packages/uniterra/src/desktop.js:227` before the build record is judged; writes the home record when this tree carries the remote entry's completion record | `packages/uniterra/src/delivery.js:50` |
| CLI `uniterra` — the package's `bin`, run by `npx` | `npx @uniterra-solutions/uniterra [install \| command]`; the profile's row imports `src/index.js` and never runs this file | `packages/uniterra/bin/uniterra.js:13` |
| exported `main(argv)` | called by the bin at `packages/uniterra/bin/uniterra.js:13`; the remote entry's decision boundary | `packages/uniterra/bootstrap/main.js:50` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no command line | the row is not mounted, so neither `desktop` nor `install-app` is this bundle's word: nothing is built, published, installed or opened | `disabled: !!js "!ctx.get('cmdlineArgs')"` | `packages/uniterra/cordis.patch.yml:12` | a host that mounts the bundle outside a profile launcher | `apply` repeats the guard (`packages/uniterra/src/index.js:67`), so a host that mounts the row itself still does nothing instead of throwing on `cmdline.get()` |
| `B02` | first inner word is neither verb | the plugin returns without writing, without an exit request, and without consuming anything: `plugin`, `--version`, and an empty command line all reach the rest of the profile unchanged | `if (word !== VERB && word !== INSTALL_VERB) return` with `const VERB = 'desktop'` (`packages/uniterra/src/index.js:33`) and `const INSTALL_VERB = 'install-app'` (`:36`) | `packages/uniterra/src/index.js:70` | `uniterra plugin --profile uniterra add x` | default path of the row; only an exact word acts — it is not trimmed or case-folded; cross: the launcher owns the `cmdlineArgs` snapshot this row reads (`bin/uniterra` hands the word over untouched) |
| `B03` | either verb followed by more words | one `uniterra: the desktop verb takes no arguments; ignoring ["--anything"]` line on stderr (the word in the sentence is the one that routed), then the verb runs exactly as if no word followed; the words are not forwarded | `if (inner.length > 1) {`, message `ignoring ${JSON.stringify(inner.slice(1))}` (`packages/uniterra/src/index.js:72`) | `packages/uniterra/src/index.js:72` | `uniterra desktop --anything`; `uniterra install-app --anything` | the slice is only interpolated into the message; nothing reads it again, and `--start` is stripped by the CLI before the profile sees it |
| `B04` | a verb without the launcher's profile facts | stderr `the desktop verb needs the launcher's profile facts and this host supplies none, so there is nothing to build from or publish. No application was published.`, exit 1; no environment is read, nothing is built or published | `if (profile === undefined) {` | `packages/uniterra/src/index.js:76` | an embedding host that supplies `cmdlineArgs` but no `profileContext` | `endStart(exit, 1)` at `packages/uniterra/src/index.js:78`; the sentence names no path because there is nothing to name; the word `desktop` in the sentence is the routed word; cross: the launcher owns `profileContext` — `home`, `installAnchor`, and the optional `packageManager` |
| `B05` | `desktop` with profile facts | `runDesktopVerb({ profile, runtime, icon })` publishes and installs when needed, opens the installed application, and the start ends with the code it returned: 0 when the application was opened, 1 when any step refused | `await runDesktopVerb({ profile, runtime, icon })` | `packages/uniterra/src/index.js:85` | `uniterra desktop` in the `uniterra` profile | `endStart` prefers the launcher's `appExit` request and falls back to `process.exitCode` (`packages/uniterra/src/index.js:44`–`:50`); the returned code is the verb's, not the row's; fall-through of B01–B04 |
| `B46` | `install-app` with profile facts | `runInstallAppVerb({ profile, runtime, icon })` publishes and installs the application and prints `installed <path>; the application can be opened from the Dock, the Finder or Spotlight`; the start ends 0 and no window is opened | `await runInstallAppVerb({ profile, runtime, icon })` | `packages/uniterra/src/index.js:84` | `uniterra install --app`, which runs `dsh --profile uniterra install-app` (`bin/uniterra:178`) | the route is the same three guards as `B05` (`:67`, `:70`, `:76`) and the word check at `:83`; the verb is `packages/uniterra/src/desktop.js:389`; the only refusal codes are the ones the shared install path takes |
| `B06` | no checkout to build from | stderr `no checkout carrying scripts/build-vendored-dsh.mjs was found above this bundle or the installation (<anchor>), so there is nothing to build the desktop from. No application was published.`, exit 1; no build and no packaging | `if (repository === undefined) {`, where `locateRepository` returns `undefined` when neither ancestor walk finds both entries (`packages/uniterra/src/repository.js:141`) | `packages/uniterra/src/desktop.js:283` | F6 machine M9 `f6-no-checkout`: a home with the profile but no checkout above it | first question of `ensureApplication` (`packages/uniterra/src/desktop.js:281`–`:285`); `FAILED_EXIT_CODE = 1` (`:53`); the sentence names the anchor so the refusal is diagnosable |
| `B12` | the host supplies no environment service | stderr `environment-not-configured: this host supplies no environment to the desktop verb, so nothing was built or published. Start the product once so its environment bundle can provision one (flow F1), then run the desktop verb again. No application was published.`, exit 1; no build and no packaging | `if (runtime === undefined) {` | `packages/uniterra/src/desktop.js:288` | an embedding host that supplies `profileContext` but no `uniterraRuntime` | the service read is `ctx.get('uniterraRuntime')` (`packages/uniterra/src/index.js:81`); the row declares both services with `export const inject = [...]` (`:30`), so a real profile boot mounts it only after the runtime exists: this arm and its sentence are defensive and unreachable from a real boot, while `B13`'s `ready` rejection stays reachable; the refusal names the flow that makes one instead of falling back to this process's node |
| `B13` | the environment service exists but is not ready | stderr `environment-not-configured: the environment this product installs into its home is not ready (<detail>), so nothing was built or published. Start the product again so its environment bundle can provision one (flow F1). No application was published.`, exit 1; no build and no packaging | `await runtime.ready` | `packages/uniterra/src/desktop.js:293` | a provisioning that failed (`provision-failed`) or a broken environment (`environment-broken`), carried inside `describe(error)` | the catch is `packages/uniterra/src/desktop.js:294` and the sentence at `:295`; the underlying class is kept in the parentheses, so the environment bundle's step is still readable; nothing has been built or read at this point |
| `B07` | already published | stdout `<detail>; using it without packaging`, no packaging run and no build child; the verb goes straight to the installed-copy decision, then opens the application | `if (state.published) {` | `packages/uniterra/src/desktop.js:302` | a second `uniterra desktop` on a published checkout: the record names this checkout, the shell digest matches, and the packaged app is on disk | the detail is `packages/uniterra/src/app-record.js:198` (`the application recorded at <path> is present (<version>)`); the verdict is `publishedAppState` (`packages/uniterra/src/publish.js:66`) delegating to `judgeAppState`; the skip is what makes a later run an ordinary application launch |
| `B47` | the application record is absent | `<detail>; packaging it from this checkout first`, where the detail is `no published application is recorded at <path>`; the packaging path runs (build first if needed) | `if (read.kind === 'absent')` | `packages/uniterra/src/app-record.js:180` | a fresh home: no `<home>/uniterra/desktop-app.json` | produced only by `error?.code === 'ENOENT'` (`packages/uniterra/src/app-record.js:104`); the caller prints it at `packages/uniterra/src/desktop.js:305`; the build decision then takes `B51`/`B23` |
| `B48` | the application record is unreadable | `the application record is unusable (<detail>)` becomes `<detail>; packaging it from this checkout first`; the packaging path runs | `if (read.kind === 'unreadable')` | `packages/uniterra/src/app-record.js:181` | a torn file, a schema-2 record, or a record missing `identifier`/`shellDigest`/`appPath` | the unreadable arms are a read error other than `ENOENT` (`:105`), invalid JSON (`:111`), the schema check (`:115`), and the required-field checks (`:122`–`:130`); a torn write is never trusted because `writeAppRecord` renames (`:152`) |
| `B49` | the record describes another application | `the application record at <path> describes <other> (<id>), not <product> (<id>)`, or `belongs to <other checkout>`, or `was packaged from another build of this shell`, or `names <other app>` — each followed by `; packaging it from this checkout first` | `if (record.productName !== productName \|\| record.identifier !== identifier) {` | `packages/uniterra/src/app-record.js:183` | a second checkout sharing one home; a copied home beside a rebuilt shell; a renamed application | the other predicates are the checkout (`:186`), the shell digest (`:189`) and the application path (`:192`); the digest is the hash of the built launch entry (`packages/uniterra/src/bundle.js:83`–`:88`), so a shell change with the same version still repackages |
| `B50` | the recorded application is gone | `the application recorded at <path> is no longer on disk (<appPath>)` becomes `<detail>; packaging it from this checkout first`; the packaging path runs | `if (!existsSync(appPath)) {` | `packages/uniterra/src/app-record.js:195` | the packaged `.app` deleted under the vendored tree's build output | the row that stops a current record from launching a missing application; the record alone is not "published" |
| `B51` | the build is already recorded | stdout `<detail>; using it without a build`, then the packaging run; no build child | `if (state.built) {` | `packages/uniterra/src/desktop.js:229` | a published application whose packaging is stale but whose vendored build is current | the printed detail is `B21`'s sentence; the verdict is `judgeBuildState` at `:228`; this is the build-path counterpart of `B07`, not a launch of its own |
| `B45` | the delivery's build is adopted | before the build decision, a tree the remote entry downloaded carries `.uniterra-source.json` (written after the same build entry returned zero) and both launch artifacts, so that record is written as this home's completion record; the next judgement is `built`, and the archive is never asked for a Git stamp | `adoptDeliveryBuild({ repository, recordPath })` | `packages/uniterra/src/delivery.js:50` | the first `uniterra desktop` after `npx` delivered the tree (2026-12-04: the tree had no `.git`, so rebuilding it failed on `git rev-parse HEAD`) | reached only when `B07` did not skip packaging (`packages/uniterra/src/desktop.js:227`); the record is written by `packages/uniterra/bootstrap/main.js:113`; a checkout has none (`--from`), and `.git` makes a record ignored (`packages/uniterra/src/delivery.js:29`); adoption changes nothing when the home record already names this tree (`:55`); `judgeBuildState` then takes `B21`; the same record's `commit` is what the packaging run stamps (`B24`), because the archive has no Git for the packaging entry or its client rebuild to ask |
| `B22` | a machine-only tool is missing | stderr `machine-tool-missing: <tool> — <detail>. No build was started, so no application was published.`, exit 1; no build child and no packaging | `if (absentTool !== undefined) {` | `packages/uniterra/src/desktop.js:236` | `cc` absent on a machine whose Xcode Command Line Tools were never installed; `git` absent on a stripped image | the probe is `missingMachineTool(environment)` (`packages/uniterra/src/desktop.js:125`), its list is `MACHINE_TOOLS` (`:62`–`:73`), and the probe runs with the build's own environment (`:234`); the product names the tool and stops, it does not install one (`docs/history/index.md:121`, open item §9 N2–N4: pinning the machine-only tools is out of scope) |
| `B23` | the build runs on the environment | stdout `running <entry>`, then the build entry runs as `runtime.node` with `runtime.environment()` as its whole environment and `cwd: repository.root`; its output is inherited so the user watches it | `const outcome = runOnTerminal(runtime.node, [repository.buildEntry], { cwd: repository.root, env: environment })` | `packages/uniterra/src/desktop.js:241` | F6 M2 `f6-builds-and-launches` boot A | the environment is read once at `packages/uniterra/src/desktop.js:234` and handed to both the probe and the build; a machine node first on `PATH` cannot reach the build |
| `B08` | build could not start | the build record is deleted, stderr `the desktop build could not start (<entry>): <message>. No application was published.`, exit 1; no packaging | `if (outcome.error !== undefined) {` | `packages/uniterra/src/desktop.js:242` | `runOnTerminal(runtime.node, …)` where the spawn itself fails; F6 `U9` records that no bench sample reaches it | `dropBuildRecord(recordPath)` at `:213` discards its reason, so this sentence makes no claim about a later run; delegates to `packages/uniterra/src/process.js:31` for `error` |
| `B09` | build failed or was interrupted | the record is dropped, stderr `the desktop build failed (exit 1): <entry>. No application was published, and the next run builds again.` (or `signal SIGKILL`, and the honest tail when the record cannot be removed), and the start ends with the build's 0–255 status, else `1` | `if (outcome.status !== 0) {`, whose code is `if (Number.isInteger(outcome.status) && outcome.status >= 0 && outcome.status < 256) return outcome.status` (`packages/uniterra/src/desktop.js:111`) else `return FAILED_EXIT_CODE` (`:112`) | `packages/uniterra/src/desktop.js:247` | F6 M6 `f6-build-fails` (`exit 1`) and M7 `f6-build-interrupted` (`signal SIGKILL`, exit 1) | `endedAs` words the ending (`:99`–`:102`); `exitCodeOf` returns the child's 0–255 status else `FAILED_EXIT_CODE` (`:110`–`:113`, `:53`); the sentence tail is `afterFailedBuild` (`:189`–`:193`); a child killed by a signal reports no exit status, so it takes this arm too |
| `B10` | build exited 0 but produced no application | the record is dropped, stderr `the desktop build exited 0 but did not produce the desktop it should have; missing <paths>. No application was published, and the next run builds again.`, exit 1 | `if (missing.length > 0) {` over `repository.artifacts.filter(artifact => !existsSync(artifact))` (`packages/uniterra/src/desktop.js:251`) | `packages/uniterra/src/desktop.js:252` | F6 M8 `f6-build-leaves-no-artifact`: the entry exits 0 and writes neither `apps/desktop/lib/main.js` nor `apps/desktop-host/lib/index.js` | zero exit is not completion; the required artifacts are `packages/uniterra/src/repository.js:31`–`:34`, and the sentence tail is `packages/uniterra/src/desktop.js:253` |
| `B11` | the completion record cannot be written | warning `the desktop build completed, but its completion could not be recorded at <path> (<reason>), so the next run builds again.` on stderr, and the packaging proceeds anyway; the exit code is the later step's | `} catch (error) {` around `writeBuildRecord(recordPath, { repository: repository.root, entry: repository.buildEntry, completedAt: now })` (`packages/uniterra/src/desktop.js:257`) | `packages/uniterra/src/desktop.js:258` | `<home>/uniterra` not writable; F6 `U12` records that no sample reaches it | a warning, not a refusal: the build succeeded, so the application can still be packaged and installed; the next run rebuilds because no record exists |
| `B24` | the packaging run goes through the environment's package manager | stdout is the packaging entry's own; `runtime.packageManager` runs the vendored packaging script with `runtime.environment({ ...packagingEnvironment(assets), ...buildProvenance(repository) })`, in `cwd: repository.vendoredRoot`; the product adds the brand (identity, artwork, product version and browser title), the delivered tree's recorded commit when it has no Git, and the target | `const outcome = runOnTerminal(launcher.command, [` | `packages/uniterra/src/publish.js:111` | the `uniterra` profile launched by `bin/uniterra`: the service names the provisioned `pnpm`; F6's stand-in does not model this run | the arguments are `--filter @deepseek-ai/dsh-desktop exec tsx <packagingScript> <packagingTarget> --dir --unsigned` (`packages/uniterra/src/publish.js:112`–`:115`); `packagingScript`/`packagingTarget`/`packagingOutput` are `packages/uniterra/src/repository.js:41`, `:44`–`:46`, `:53`–`:55`; `packagedAppPath` is `:121` |
| `B52` | the profile supplies no usable artwork | stderr `app-icon-unavailable: <detail>. No application was installed.`, exit 1; the packaging run never starts. The detail is the missing-service sentence, the `assets()` error, or `the app-icon service names no readable <name> (<path>)` | `for (const [name, path] of [['macIcon', assets.macIcon], ['smallIcon', assets.smallIcon]]) {` | `packages/uniterra/src/publish.js:102` | a profile without the `uniterra-app-icon` row (defensive, because the row declares the service); a mounted service whose `assets()` throws; a mounted service naming a deleted `macIcon`/`smallIcon` file | the reachable arm is the readable-file validation at `packages/uniterra/src/publish.js:102`–`:108`, one `statSync`/`isFile` check per artwork path; the no-service arm at `:91`–`:93` is defensive because `export const inject` (`packages/uniterra/src/index.js:30`) makes the loader wait for both services; the `assets()` throw arm is `:94`–`:99`; the service is read at `packages/uniterra/src/index.js:82` and provided by `packages/uniterra-app-icon/src/index.js:22`; the artwork paths are `packages/uniterra-app-icon/src/assets.js:22`–`:26`; the brand variables are `packages/uniterra/src/brand.js:61`–`:74` |
| `B53` | the packaging run failed | stderr `package-failed: the packaging run could not start (<command>): <message>. No application was installed.`, or `package-failed: the packaging run ended with exit <n>. No application was installed.`, exit 1 | `if (outcome.status !== 0) {` | `packages/uniterra/src/publish.js:119` | a missing `tsx`, a missing Electron dependency, or a signal that ends the packaging entry | the start-failure arm is `packages/uniterra/src/publish.js:116`–`:118`; `endedAs` words the ending (`:35`–`:38`); no record is written and the previous record is left as it was |
| `B54` | the packaged bundle is not this product | stderr `package-failed: the packaged application carries <identifier>, not com.uniterra.desktop. No application was installed.`, or a detail naming the unreadable `Info.plist`, the wrong name, no version, or no executable; exit 1 | `if (facts.identifier !== PRODUCT_IDENTIFIER) {` | `packages/uniterra/src/publish.js:158` | a packaging run that silently kept the upstream identifier, or a bundle whose `Info.plist` cannot be read | the checks are `judgePackagedBundle` (`packages/uniterra/src/publish.js:157`–`:170`): the unreadable bundle is `:123`, the name `:161`–`:163`, the version `:164`, the executable `:165`–`:168` and the app-side update feed `:168`–`:170` (`B61`); the record write is the last step and its failure is the same refusal (`:129`–`:143`) |
| `B55` | something else is installed at the destination | stderr `foreign-application: the bundle at <destination> carries <identifier>, not com.uniterra.desktop. Nothing was replaced.`, or `foreign-application: <unreadable detail>. Nothing was replaced.`, exit 1; no copy, no record change | `if (read.facts.identifier !== PRODUCT_IDENTIFIER) {` | `packages/uniterra/src/install-app.js:95` | another vendor's `uniterra.app` in `~/Applications`; a tampered bundle with no readable `Info.plist` (`:94`) | the caller is `packages/uniterra/src/desktop.js:319`–`:321`; `removeApplication` uses the same identifier test for uninstall (`packages/uniterra/src/install-app.js:154`–`:161`); the row is why a foreign bundle is never replaced |
| `B56` | the installed copy is current | stdout `the application is installed at <destination>; using it`; no copy runs; the verb goes to the open or the install-app ending | `if (installed.installed) {` | `packages/uniterra/src/desktop.js:323` | a second `uniterra desktop` after a successful install | the verdict is `installedAppState` (`packages/uniterra/src/install-app.js:90`–`:102`); current means the destination exists, its identifier is this product's, and the record's `installedPath`/`installedFrom` name this destination and this publication (`:98`–`:101`); a copy from another publication falls through to `B58` |
| `B57` | there is no published application to install | stderr `app-missing: <detail>, so there is no application to install.`, exit 1; no copy and no open | `if (record === undefined) {` | `packages/uniterra/src/desktop.js:327` | a publication that reported success but left no readable record between the two reads | a guard, not the normal absent-record path (`B47` packages first, so a record exists here); the detail is `installedAppState`'s (`packages/uniterra/src/install-app.js:91`) |
| `B58` | the published application is installed | stdout `<detail>; installing it`, then `installed <destination>`, plus one line per development bundle kept or removed; the verb then opens (`desktop`) or prints the installed line (`install-app`) | `const installation = installApplication({` | `packages/uniterra/src/desktop.js:332` | a first install, or an install after a new publication (`installedFrom` no longer matches) | the copy is `ditto` into `<destination>.installing` then a rename (`packages/uniterra/src/install-app.js:116`–`:132`); the record is updated with `installedPath`/`installedFrom` (`:135`); LaunchServices is registered before the record update (`:133`); the legacy development bundle is removed after a successful install (`packages/uniterra/src/desktop.js:340`–`:342`) |
| `B59` | the installation failed | stderr `app-missing: the application could not be copied to <staging> (<detail>). No application was installed.`, or the move or the record update failed; exit 1 | `if (copy.error !== undefined \|\| copy.status !== 0) {` | `packages/uniterra/src/install-app.js:121` | `ditto` fails, or `~/Applications` is not writable | the move arm is `packages/uniterra/src/install-app.js:129`–`:131` and the record arm `:136`–`:138`; the caller is `packages/uniterra/src/desktop.js:335`–`:337`; a failure before the rename leaves the previous installation in place |
| `B14` | the installed application could not be opened | stderr `app-missing: the application at <path> could not be opened (<detail>)`, or `… could not be opened (open exit <n>)`; exit 1 | `if (launched.error !== undefined) {` | `packages/uniterra/src/desktop.js:369` | `open` missing or refusing the bundle; a LaunchServices failure | the non-zero arm is `packages/uniterra/src/desktop.js:373`–`:375` and uses `launched.detail`; the default `open` is `openApplication(path, runtime.environment())` (`:367`), and `openApplication` starts `open` with the environment service's variables after removing `ELECTRON_*`/`NODE_OPTIONS`/`NODE_PATH` (`:205`–`:207`); the installed record is left in place, so a later run opens without reinstalling |
| `B16` | the application was opened | stdout `opened <path>` and the start ends 0; the verb does not wait for the window and reports no application exit code | `say(stdout, \`opened ${application.installPath}\`)` | `packages/uniterra/src/desktop.js:377` | F6 M1/M2 boot A under the old verb; no sample reaches the packaged open because the model predates it | the fall-through of `packages/uniterra/src/desktop.js:369` and `:373`; `open` returns as soon as LaunchServices launches, so the start cannot report the window's later failure (`:167`–`:207`) |
| `B60` | `install-app` completed | stdout `installed <path>; the application can be opened from the Dock, the Finder or Spotlight` and the start ends 0; nothing is opened and no backend is started | `say(stdout, \`installed ${application.installPath}; the application can be opened from the Dock, the Finder or Spotlight\`)` | `packages/uniterra/src/desktop.js:392` | `uniterra install --app` | the tail of `runInstallAppVerb` (`packages/uniterra/src/desktop.js:389`–`:394`); every refusal before it is the shared install path's (`B06`–`B59`) |
| `B61` | the packaged bundle carries an app-side update feed | stderr `app-update-feed: the packaged application carries an app-side update feed (Contents/Resources/app-update.yml); this product's CLI owns updates. No application was installed.`, exit 1; no record written | `if (hasUpdateFeed(appPath)) {` | `packages/uniterra/src/publish.js:168` | a packaging run given a publish source (electron-builder wrote `app-update.yml`) | checked inside `judgePackagedBundle` (`packages/uniterra/src/publish.js:157`–`:170`), after the identity, name, version and executable checks and before the record write; the reader is `packages/uniterra/src/bundle.js:104`; the product's CLI owns updates (D7) |
| `B17` | record absent | `no completed desktop build is recorded at <path>` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'absent'`, produced only by `error?.code === 'ENOENT'` (`packages/uniterra/src/build-state.js:91`) | `packages/uniterra/src/build-state.js:150` | F6 M2 `f6-builds-and-launches` boot A: no `<home>/uniterra/desktop-build.json` | default not-built verdict of a fresh home; the record path is `<home>/uniterra/desktop-build.json` (`:78`) |
| `B18` | record unreadable | `the desktop build record is unusable (<detail>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'unreadable'`, produced by a read error other than `ENOENT` (`:92`), invalid JSON (`:98`), a non-object (`:101`) or `if (parsed.schemaVersion !== RECORD_SCHEMA_VERSION)` (`:102`), or a missing or blank `repository`/`entry`/`completedAt` (`:64`–`:70`, `:109`–`:111`) | `packages/uniterra/src/build-state.js:151` | F6 M3 `f6-unreadable-record` (a torn file); a future schema-2 record | `RECORD_SCHEMA_VERSION = 1` (`:21`); F6 `U13` names the un-sampled variants of the same arm; a torn write is never trusted because `writeBuildRecord` renames (`:134`) |
| `B19` | record belongs to another checkout | `the desktop build record at <path> belongs to <other>, not to this checkout (<root>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.record.repository !== repository` | `packages/uniterra/src/build-state.js:152` | F6 M4 `f6-foreign-record`: two checkouts sharing one Harness home | the record names its checkout (`:13`–`:14`, `:109`); `entry` and `completedAt` are recorded but never compared |
| `B20` | recorded build's artifacts are gone | `the desktop build recorded at <path> is no longer on disk; missing <paths>` becomes `<detail>; building it from this checkout first`, so a build runs | `if (missing.length > 0) {` over `artifacts.filter(path => !existsSync(path))` (`packages/uniterra/src/build-state.js:155`) | `packages/uniterra/src/build-state.js:156` | F6 M5 `f6-recorded-build-gone`: the record is present, `apps/desktop/lib/main.js` deleted | the row that stops a stale record from packaging a half-written application; a record alone is not "built" |
| `B21` | built | `the desktop build recorded at <path> is present` is the verdict, and the caller packages without building | the fall-through of `if (read.kind === 'absent')` (`:150`), `if (read.kind === 'unreadable')` (`:151`), `if (read.record.repository !== repository) {` (`:152`) and `if (missing.length > 0) {` (`:156`), ending at `built: true` (`:159`) | `packages/uniterra/src/build-state.js:159` | F6 M1 `f6-already-built`: the record from the previous run plus both artifacts | the verdict behind `B51`; a record plus artifacts, never a record alone; fall-through of the four not-built guards |
| `B27` | the entry runs with no word | installs this version: no product command is parsed and the version it fetches is the one the package carries | `if (first === undefined) return { kind: 'install', options: defaults() };` | `packages/uniterra/bootstrap/cli.js:68` | `npx @uniterra-solutions/uniterra` | default of the published `bin`; the tag and the tree are checked against each other (`packages/uniterra/bootstrap/source.js`) |
| `B28` | `help` or `version` | prints the usage or the package's version and exits 0, before any download, home or registration | `if (first === '-h' \|\| first === '--help' \|\| first === 'help') return { kind: 'help', options: defaults() };` | `packages/uniterra/bootstrap/cli.js:69` | `npx … --version` | the version is the package's, so it names the tag an install would fetch |
| `B29` | any other word | the whole argument list is forwarded to the installed CLI, flags intact, instead of being parsed here | `if (install === undefined) return { kind: 'run', options: defaults(), forwarded: argv };` | `packages/uniterra/bootstrap/cli.js:72` | `npx … start --port 6100` | `B44` runs the forwarded words after the install repaired the tree, so a repeated `npx` is not a second implementation |
| `B30` | a malformed installer option | usage refusal, exit 2, and the usage text on stderr; nothing is downloaded | `return { kind: 'error', options, message:` | `packages/uniterra/bootstrap/cli.js:102` | `npx … install --from` | the message names the option and the missing value; an unknown flag is the same arm one branch later (`unknown option`) |
| `B31` | Node below the floor | refuses by version and names `.nvmrc`, before any file is written | `if (!supports(process.versions.node, MINIMUM_NODE)) {` | `packages/uniterra/bootstrap/main.js:77` | Node 22 running the `npx` bin | `MINIMUM_NODE = '24.9.0'`, the vendored tree's own floor |
| `B32` | this version's tree is complete | reuses it: no download and no build; only the home and the registration are repaired | `if (verdict.reusable) {` | `packages/uniterra/bootstrap/main.js:154` | a second `npx …` of the same version | complete is the record plus the built vendored CLI (`packages/uniterra/bootstrap/source.js` `reusable`) |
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
(`packages/uniterra/src/desktop.js:80`–`:92`); `endedAs` and `exitCodeOf` are folded into `B09`/`B53`'s
trigger notes (`:99`–`:113`, `packages/uniterra/src/publish.js:35`–`:38`); `missingMachineTool`'s loop over
`MACHINE_TOOLS` is `B22`'s predicate, and the two tools it names are that row's data
(`packages/uniterra/src/desktop.js:125`–`:131`, `:62`–`:73`); `locateRepository`'s ancestor walk is a two-start fallback, not two outcomes, since a linked
and a copied bundle resolve to the same root (`packages/uniterra/src/repository.js:131`–`:141`);
`readBuildRecord`'s validation steps all land on `B18` (`packages/uniterra/src/build-state.js:86`–`:117`);
`writeBuildRecord`'s and `writeAppRecord`'s temporary-file-and-rename is the atomicity invariant
(`:129`–`:139`, `packages/uniterra/src/app-record.js:147`–`:157`); `readAppRecord`'s validation steps all
land on `B48` (`packages/uniterra/src/app-record.js:99`–`:136`); `installApplication`'s staging and rename
are `B59`'s atomicity (`packages/uniterra/src/install-app.js:116`–`:143`); `runningApplication`'s escaped
`pgrep` pattern is `bin/AGENTS.md`'s `B30`/`B31` data (`packages/uniterra/src/install-app.js:206`–`:210`);
`endStart`'s two arms deliver the same code — only the delivery differs — and every launcher this bundle
runs under supplies `appExit` (`packages/uniterra/src/index.js:44`–`:50`, `:83`). The identity constants in
`brand.js` and the `Info.plist` field mapping in `bundle.js` shape the packaging input and the verification
sentence, not a separate caller decision. The environment service itself — its record, its provisioning, its
scrubbing — is `packages/uniterra-runtime/AGENTS.md`'s map; this file rows only what the verb does with it
(`B12`, `B13`, `B23`, `B24`).

## Selection paths

The plugin row: the mount guard, then one of two words.

```mermaid
flowchart TD
  E1(["uniterra desktop | install-app — the profile row mounts apply(ctx)<br/>packages/uniterra/src/index.js:65"])
  P01{"!ctx.get('cmdlineArgs')<br/>packages/uniterra/cordis.patch.yml:12"}
  P02{"word !== VERB && word !== INSTALL_VERB<br/>packages/uniterra/src/index.js:70"}
  P03{"inner.length > 1<br/>packages/uniterra/src/index.js:72"}
  P04{"profile === undefined<br/>packages/uniterra/src/index.js:76"}
  P05{"the word is install-app?<br/>packages/uniterra/src/index.js:83"}
  B01["B01 no command line: the row is not mounted"]
  B02["B02 neither word: nothing happens"]
  B03["B03 extra words: one warning, the words are dropped"]
  B04["B04 no profile facts: refusal, exit 1"]
  B05["B05 desktop: publishes, installs and opens; the start ends with its code"]
  B46["B46 install-app: publishes and installs, opens nothing"]
  E1 --> P01
  P01 -- "no cmdlineArgs" --> B01
  P01 -- "mounted" --> P02
  P02 -- "neither word" --> B02
  P02 -- "a verb" --> P03
  P03 -- "extra words" --> B03
  P03 -- "no extra words" --> P04
  B03 -- "the verb still runs" --> P04
  P04 -- "no profile facts" --> B04
  P04 -- "profile facts" --> P05
  P05 -- "install-app" --> B46
  P05 -- "desktop" --> B05
```

The shared install path: the environment, the publication decision, the build gate, the packaging, the
record, the install, then either the open or the `install-app` ending. `B07`, `B47`–`B50` and `B51` are
decisions whose result continues, so each is drawn with an outgoing edge into the step it feeds; the
terminals are `B06`, `B08`–`B10`, `B12`–`B14`, `B22`, `B52`–`B55`, `B57`, `B59`, `B16` and `B60`.

```mermaid
flowchart TD
  E2(["runDesktopVerb / runInstallAppVerb → ensureApplication<br/>packages/uniterra/src/desktop.js:361 / :389 / :281"])
  P11{"repository === undefined<br/>packages/uniterra/src/desktop.js:283"}
  P12{"runtime === undefined<br/>packages/uniterra/src/desktop.js:288"}
  P13{"runtime.ready rejected<br/>packages/uniterra/src/desktop.js:293"}
  P14{"state.published<br/>packages/uniterra/src/desktop.js:302"}
  P15{"what the application record says<br/>packages/uniterra/src/app-record.js:178"}
  P16{"a delivered tree with its completion record and both artifacts?<br/>packages/uniterra/src/delivery.js:50"}
  P17{"state.built<br/>packages/uniterra/src/desktop.js:229"}
  P18{"absentTool !== undefined<br/>packages/uniterra/src/desktop.js:236"}
  P19{"build outcome.error !== undefined<br/>packages/uniterra/src/desktop.js:242"}
  P20{"build outcome.status !== 0<br/>packages/uniterra/src/desktop.js:247"}
  P21{"build artifacts missing<br/>packages/uniterra/src/desktop.js:252"}
  P22{"writeBuildRecord threw<br/>packages/uniterra/src/desktop.js:258"}
  P23{"the profile supplies artwork?<br/>packages/uniterra/src/publish.js:91"}
  P23b{"the artwork paths are readable files?<br/>packages/uniterra/src/publish.js:102"}
  P24{"the packaging run ended zero?<br/>packages/uniterra/src/publish.js:119"}
  P25{"the packaged bundle is this product?<br/>packages/uniterra/src/publish.js:158"}
  P25b{"the bundle carries no app-side update feed?<br/>packages/uniterra/src/publish.js:168"}
  P26{"the installed bundle is foreign?<br/>packages/uniterra/src/desktop.js:319"}
  P27{"the installed copy is current?<br/>packages/uniterra/src/desktop.js:323"}
  P28{"a published record exists?<br/>packages/uniterra/src/desktop.js:327"}
  P29{"installApplication ok?<br/>packages/uniterra/src/desktop.js:335"}
  P30{"install-app or desktop?<br/>packages/uniterra/src/index.js:83"}
  P31{"open ok?<br/>packages/uniterra/src/desktop.js:369 / :373"}
  B06["B06 no checkout: refusal, exit 1"]
  B07["B07 already published: no packaging or build"]
  B08["B08 build could not start: drop the record, exit 1"]
  B09["B09 build failed: drop the record, exit = the build's code"]
  B10["B10 zero exit without the artifacts: drop the record, exit 1"]
  B11["B11 build record unwritable: warns, packaging continues"]
  B12["B12 no environment service: environment-not-configured, exit 1"]
  B13["B13 environment not ready: environment-not-configured, exit 1"]
  B14["B14 open failed: app-missing, exit 1"]
  B16["B16 opened: exit 0"]
  B22["B22 machine tool missing: machine-tool-missing, exit 1"]
  B23["B23 the build runs on runtime.node with runtime.environment()"]
  B24["B24 the packaging run goes through runtime.packageManager"]
  B45["B45 adopted: the delivery's build becomes the home record"]
  B47["B47 record absent: package again"]
  B48["B48 record unreadable: package again"]
  B49["B49 record describes another application: package again"]
  B50["B50 recorded application gone: package again"]
  B51["B51 build recorded: skip the build, package"]
  B52["B52 no artwork: app-icon-unavailable, exit 1"]
  B53["B53 packaging failed: package-failed, exit 1"]
  B54["B54 bundle not this product: package-failed, exit 1"]
  B61["B61 app-side update feed: app-update-feed, exit 1"]
  B55["B55 foreign bundle at the destination: foreign-application, exit 1"]
  B56["B56 installed copy current: no copy"]
  B57["B57 no published record to install: app-missing, exit 1"]
  B58["B58 install the published application"]
  B59["B59 installation failed: app-missing, exit 1"]
  B60["B60 install-app completed: installed line, exit 0"]
  E2 --> P11
  P11 -- "yes" --> B06
  P11 -- "no" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B07
  P14 -- "no" --> P15
  P15 -- "absent" --> B47
  P15 -- "unreadable" --> B48
  P15 -- "another product, checkout, shell or path" --> B49
  P15 -- "the recorded app is gone" --> B50
  B47 -- "so package" --> P16
  B48 -- "so package" --> P16
  B49 -- "so package" --> P16
  B50 -- "so package" --> P16
  P16 -- "yes" --> B45
  P16 -- "no" --> P17
  B45 --> P17
  P17 -- "yes" --> B51
  P17 -- "no" --> P18
  P18 -- "yes" --> B22
  P18 -- "no" --> B23
  B23 --> P19
  P19 -- "yes" --> B08
  P19 -- "no" --> P20
  P20 -- "yes" --> B09
  P20 -- "no" --> P21
  P21 -- "yes" --> B10
  P21 -- "no" --> P22
  P22 -- "yes" --> B11
  P22 -- "no" --> P23
  B11 -- "the packaging still runs" --> P23
  B23 -- "build done" --> P19
  P23 -- "no" --> B52
  P23 -- "yes" --> P23b
  P23b -- "no" --> B52
  P23b -- "yes" --> B24
  B24 --> P24
  P24 -- "no" --> B53
  P24 -- "yes" --> P25
  P25 -- "no" --> B54
  P25 -- "yes" --> P25b
  P25b -- "no" --> B61
  P25b -- "yes" --> P26
  B51 -- "skip the build" --> P23
  B07 -- "then the installed copy" --> P26
  P26 -- "yes" --> B55
  P26 -- "no" --> P27
  P27 -- "yes" --> B56
  P27 -- "no" --> P28
  P28 -- "no" --> B57
  P28 -- "yes" --> B58
  B58 --> P29
  P29 -- "no" --> B59
  P29 -- "yes" --> P30
  B56 --> P30
  P30 -- "install-app" --> B60
  P30 -- "desktop" --> P31
  P31 -- "no" --> B14
  P31 -- "yes" --> B16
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
  Dropping the `existsSync` artifact check packages a half-written application; dropping the record check
  packages after an interrupted build (`:5`–`:10`).
- **"Published" is a second conjunction over a different record.** The application record must name this
  product and identifier (`packages/uniterra/src/app-record.js:183`), this checkout (`:186`), the digest of
  the shell that would be packaged (`packages/uniterra/src/app-record.js:189`; the digest is
  `packages/uniterra/src/bundle.js:83`–`:88`), and the application path
  (`packages/uniterra/src/app-record.js:192`), and that path must exist (`:195`). The installed copy is current only when its identifier is
  this product's and the record's `installedPath`/`installedFrom` name this destination and this publication
  (`packages/uniterra/src/install-app.js:95`–`:101`). Substituting one record for the other either skips a
  needed build or installs an application from an older shell.
- **A delivered tree's build is adopted, not repeated.** The remote entry runs the same build entry and writes
  `.uniterra-source.json` only after it returned zero (`packages/uniterra/bootstrap/main.js:113`), so the verb
  writes that completion into the home record when the tree carries the record and both artifacts
  (`packages/uniterra/src/delivery.js:50`–`:67`) and `judgeBuildState` then reports `built`. A checkout has no
  record, and a `.git` makes one ignored (`:29`), so a contributor's tree still builds. Dropping the adoption
  makes every `npx` tree rebuild an archive that has no Git, which fails on `git rev-parse HEAD`.
- **The build record is written only after the build returned zero and both artifacts exist, and it is
  deleted on every build failure.** The write is `packages/uniterra/src/desktop.js:256`–`:257`; the deletes
  are the direct `dropBuildRecord` at `:243` and `afterFailedBuild` at `:189`–`:193`, reached from `:248` and
  `:253`. A new failure arm added without the delete leaves a record a later run can trust.
- **Both records are written atomically and leave no temporary file.** Build record:
  `${path}.${pid}.tmp` then `renameSync` (`packages/uniterra/src/build-state.js:131`–`:134`), the catch
  removing the temporary (`:136`–`:137`). Application record: the same pattern
  (`packages/uniterra/src/app-record.js:149`–`:156`). A reader sees the old record or the new one, never a
  partial one.
- **The records live in the Harness home, not in the checkout** (`packages/uniterra/src/build-state.js:77`–`:79`,
  `packages/uniterra/src/app-record.js:90`–`:92`), so the product writes nothing into the repository or the
  vendored tree, and two homes on one checkout each record their own publication — a delivered tree's second
  home adopts the delivery's build (`B45`) instead of rebuilding, and a checkout's second home rebuilds,
  which is idempotent.
- **The two children run in different directories.** The build runs with `cwd: repository.root`
  (`packages/uniterra/src/desktop.js:241`); the packaging runs with `cwd: repository.vendoredRoot`
  (`packages/uniterra/src/publish.js:115`). Swapping them breaks both: the build entry is
  repository-root-relative, the packaging script is a package-relative path that `pnpm --filter … exec`
  resolves from the package.
- **The build and the packaging run on the environment, never on this process.** The build is
  `runOnTerminal(runtime.node, …, { env: environment })` (`packages/uniterra/src/desktop.js:234`, `:241`);
  the packaging is `runtime.packageManager` with
  `runtime.environment({ ...packagingEnvironment(assets), ...buildProvenance(repository) })`
  (`packages/uniterra/src/publish.js:110`–`:115`). This module adds no ambient variable; the identity,
  the product version and the delivered tree's recorded commit come from `brand.js` and the source record.
  `scripts/check-runtime-environment.mjs` refuses a `process.env`/`process.execPath` read outside the
  environment bundle (`ambient-environment`), so a fallback added here fails a gate, not a review.
- **The environment is taken before either record is read.** `runtime.ready` is awaited at
  `packages/uniterra/src/desktop.js:292`–`:297`, before `publishedAppState` (`:301`) and before
  `adoptDeliveryBuild`/`judgeBuildState` (`:227`–`:228`): an environment that is absent or not ready refuses
  without inspecting, deleting or writing either record, and `B12`/`B13` cannot leave a state a later run
  trusts.
- **The app icon is a publication input, not a cosmetic patch.** `publishApplication` asks
  `icon.assets()` for the artwork and merges `packagingEnvironment(assets)` into the packaging run
  (`packages/uniterra/src/publish.js:91`–`:115`, `packages/uniterra/src/brand.js:61`–`:74`); a profile that
  supplies no service, an `assets()` that throws, or a path that is not a readable file refuses as
  `app-icon-unavailable` before packaging (`B52`). An edit that demotes this to a warning installs an
  application that cannot say whose it is.
- **A bundle that is not this product's is never replaced, installed over, or removed.** `installApplication`
  is reached only after `installedAppState` says the destination is not foreign (`packages/uniterra/src/desktop.js:319`–`:332`),
  and `removeApplication` re-reads the identifier before deleting (`packages/uniterra/src/install-app.js:150`–`:164`).
  `bin/uniterra uninstall` relies on that refusal, so dropping it lets `uninstall` delete someone else's app.
- **The installed copy is staged beside its destination and renamed into it.** `ditto` copies into
  `<destination>.installing`, then the previous destination is removed and the staging renamed
  (`packages/uniterra/src/install-app.js:116`–`:132`); a failed copy removes the staging and leaves the
  previous installation in place. A direct copy would leave a partial bundle under the name the Finder
  opens.
- **The two named refusals never start a child.** `B22` returns at `packages/uniterra/src/desktop.js:236`–`:239`,
  before `runOnTerminal` at `:241`; `B12`/`B13` return at `:288`/`:295`, before `publishedAppState`.
  A refusal printed after a child started would be indistinguishable from a build or packaging failure.
- **The launched application inherits the environment service's variables, not this process's.** The verb
  passes `runtime.environment()` to `openApplication` (`packages/uniterra/src/desktop.js:367`), and the launch
  removes `ELECTRON_*`, `NODE_OPTIONS` and `NODE_PATH` before `open` runs (`:167`–`:207`). The launcher may
  itself run inside Electron; an inherited `ELECTRON_RUN_AS_NODE=1` turns the packaged binary into plain Node,
  reports success and opens nothing. `check-runtime-environment.mjs` refuses a `process.env` read here, so the
  environment cannot be rebuilt from the ambient process instead.
- **A bundle with an app-side update feed is never published.** `judgePackagedBundle` refuses
  `Contents/Resources/app-update.yml` (`packages/uniterra/src/publish.js:168`; the reader is
  `packages/uniterra/src/bundle.js:104`), so no packaging run can give the application an updater the product
  does not own. The record is written only after the refusal is absent (`packages/uniterra/src/publish.js:127`–`:143`).
- **The build and packaging children own the terminal; the application does not.** `runOnTerminal` is
  `spawnSync` with `stdio: 'inherit'` (`packages/uniterra/src/process.js:31`); `openApplication` starts
  `spawnSync('open', …)` that returns as soon as LaunchServices launches (`packages/uniterra/src/desktop.js:205`–`:207`),
  so the start ends before the window does.
- **The verb never calls `process.exit()`.** It returns a code and the row delivers it through `endStart`, which
  uses the launcher's `appExit` request and only falls back to `process.exitCode`
  (`packages/uniterra/src/index.js:44`–`:50`, `:83`–`:85`).
- **The launch is `open` of the installed copy, never a development command.** There is no `start:desktop`,
  no Electron spawn and no `launchScript` in the repository description any more (`packages/uniterra/src/repository.js:81`–`:113`);
  the verb opens the `.app` at `~/Applications/uniterra.app` (`packages/uniterra/src/desktop.js:205`–`:207`,
  `packages/uniterra/src/install-app.js:49`–`:51`), so the application also starts from the Dock, the Finder
  or Spotlight with no terminal.
- **The checkout search starts at this package's own directory, then at the installation anchor**
  (`packages/uniterra/src/repository.js:131`), which is what lets a copied bundle still resolve the checkout
  it was installed from (`:5`–`:10`). Dropping the second start makes a copied bundle refuse with `B06`.
- **`now` is the clock reading taken when the verb was entered, not when each step finished**
  (`packages/uniterra/src/desktop.js:362`, a default parameter evaluated at call time). The build record and
  the publication record both carry it. A long build makes the record's timestamp earlier than the artifacts
  it describes; nothing compares the two.
- **Only the exact first inner word `desktop` or `install-app` acts, and extra words are dropped, not forwarded**
  (`packages/uniterra/src/index.js:33`, `:36`, `:69`–`:73`). `uniterra desktop --flag` runs the verb without
  the flag.
- **The diagnostic prefix is one string in three places** — `export const name = 'uniterra'`
  (`packages/uniterra/src/index.js:16`), a private `const name = 'uniterra'`
  (`packages/uniterra/src/desktop.js:50`), and the row id `uniterra`
  (`packages/uniterra/cordis.patch.yml:10`). Renaming one leaves the other diagnostics unattributable.
- **The row's `name` is the module the profile imports, never a label** (`packages/uniterra/cordis.patch.yml:11`):
  the loader resolves it from the profile directory, so it is the package name — `@uniterra-solutions/uniterra` —
  while the row `id` stays the short `uniterra`. Spelling both short makes the row fail to import
  (`Cannot find package 'uniterra' imported from …/profiles/<name>/`), and the boot then starts with one entry
  unactivated: the models that never assert the verb still pass, which is how it hides.
- **No file lock guards either record** (`packages/uniterra/README.md:121`–`:123`): two racing starts write the
  same bytes, and a start racing another checkout's build can replace the record with the other checkout's name.
  Not enforced.
- **macOS only** (`packages/uniterra/README.md:124`–`:125`; `D009` at `docs/history/decisions.md:35`): the verb
  makes no platform judgement and nothing here branches on one; the packaging target selects
  `mac-arm64`/`mac-x64` only because the host architecture does (`packages/uniterra/src/repository.js:68`–`:70`).
  Not enforced.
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
  `<home>/source.json` — which is why `uninstall --purge` removes both (`bin/AGENTS.md` `B16`).
- **The package manager is the tree's own.** `pnpm` is provisioned from the checkout's `packageManager` field into
  the source root and put first on `PATH` for the build and the install
  (`packages/uniterra/bootstrap/build.js`); the packaging run also takes the environment's package manager, so a
  machine's pnpm never decides what gets built or packaged (`packages/uniterra/src/publish.js:110`).
- **The entry forwards, it does not re-implement.** Any first word that is not `install` goes to the installed CLI
  with the same `DSH_HOME` (`packages/uniterra/bootstrap/main.js:66`), so `npx … start` and `uniterra start` are
  one command with two ways to reach it.

## Verify

```
node --check packages/uniterra/src/index.js packages/uniterra/src/desktop.js \
  packages/uniterra/src/build-state.js packages/uniterra/src/repository.js \
  packages/uniterra/src/process.js packages/uniterra/src/delivery.js \
  packages/uniterra/src/app-record.js packages/uniterra/src/brand.js \
  packages/uniterra/src/bundle.js packages/uniterra/src/publish.js \
  packages/uniterra/src/install-app.js
node --test packages/uniterra/bootstrap/*.test.mjs packages/uniterra/src/*.test.mjs   # the entry's pure readings, the delivery record
node testing/flows/F6.harness.mjs   # 16 machines, 25 boots, ~460 s; writes testing/generated/F6.*.json (not committed)
```

The entry's end-to-end pass is a pack and a local install, because it must work before the package is published:

```
npm pack --dry-run        # in packages/uniterra: bin/ and bootstrap/ present, the test file excluded
npm pack && npx -y -p ./uniterra-solutions-uniterra-<version>.tgz uniterra install \
  --from "$PWD/../.." --no-build --home /tmp/scratch-home --bin-dir /tmp/scratch-bin --data-dir /tmp/scratch-data
```
`--no-build` uses the checkout's built backend; dropping it exercises the download and the vendored build.

`node --check` is the cheapest read-only pass and is what this study ran on every module. The F6 flow model
predates this change: it boots the `uniterra` profile with a stand-in build entry and a stand-in
`start:desktop`, while the verb now publishes through the vendored packaging entry and installs with `ditto`;
it was not run here and it does not exercise the packaged path. The end-to-end publication
(`pnpm --filter @deepseek-ai/dsh-desktop exec tsx apps/desktop/scripts/package-target.ts …`) and the install
(`ditto` into `~/Applications/uniterra.app`) were read, not executed in this sandbox.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds eleven modules of one package
under one `main` (`packages/uniterra/package.json:11`), with no nested manifest and no entry of its own.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- unit: `packages/uniterra` — the `desktop` verb row, mounted only by the `uniterra` profile
  (`manifests/bundled.json:92`, `profiles/uniterra/package.json:22`)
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
  `packages/uniterra/src/desktop.js:229`); no row moved, every site re-resolved.
- re-check: at the remote-entry change (2026-12-03, uncommitted at writing) — the package gained `bin/` and
  `bootstrap/`, and the file gained the entry's Scope paragraph, two Entry points rows (`B27`–`B44`, 44 rows now)
  and one selection graph. The verb's rows `B01`–`B26` were copied verbatim: no file they cite changed. The new
  rows' sites were re-opened against `packages/uniterra/bootstrap/{cli,main,build,source}.js` at the lines they
  name, and the four mermaid blocks were rendered with `npx @mermaid-js/mermaid-cli@11.4.2` before this note.
- re-check: at the delivered-build adoption (2026-12-04, 0.23.4) — the package gained `src/delivery.js` and
  `src/delivery.test.mjs`; `runDesktopVerb` adopts the remote entry's completion record before judging the home
  record, so an `npx` tree's first desktop does not rebuild an archive that has no Git. `B45` added (45 rows
  now), one Entry points row, the verb graph's adoption step, and every `src/desktop.js:` citation re-mapped
  (+1 before the adoption call, +2 after). The `packages/uniterra/bootstrap/main.js:113` record now carries the release commit;
  its line is unchanged.
- re-check: at the packaged-application change (2026-12-04, uncommitted at writing, 0.24.0) — `src/desktop.js`
  was rewritten around `ensureApplication` plus `runDesktopVerb`/`runInstallAppVerb`, `src/index.js` routes
  `desktop` and `install-app`, and the package gained `src/app-record.js`, `src/brand.js`, `src/bundle.js`,
  `src/publish.js` and `src/install-app.js`; `src/repository.js` traded `launchScript` for
  `packagingScript`/`packagingTarget`/`packagingOutput`/`packagedAppPath`. `B46`–`B60` are new, `B07`–`B16`
  and `B22`–`B24` were rewritten, and `B15` (the launched application ended non-zero), `B25` and `B26` (the
  icon stage) were removed because those behaviours no longer exist; 57 rows then. `B45`, `B47`–`B51` and
  `B55`–`B60` carry the new publication and installation path, while `B17`–`B21` and `B27`–`B44` keep their
  rows verbatim. Every `src/*.js:`, `cordis.patch.yml:`, `README.md:` and history citation was re-opened from
  the working tree; the four mermaid blocks (three rewritten, one unchanged) were rendered with
  `npx @mermaid-js/mermaid-cli@11.4.2`. The pre-existing stale citations `docs/history/index.md:112`,
  `docs/history/decisions.md:32` and `manifests/bundled.json:56` were corrected to `:121`, `:35` and `:92`.
- re-check: at the required-services change (2026-12-04, uncommitted at writing) `src/index.js` gained the
  13-line `export const inject = ['uniterraRuntime', 'uniterraAppIcon']` declaration and its JSDoc after
  `export const name`, so every `src/index.js:` citation after it moved by +13. `B01`–`B05`, `B12`,
  `B46` and both selection graphs were re-opened and re-mapped; `B12`'s note now marks its arm defensive
  and unreachable from a real boot because the declaration makes the loader wait for both services, and
  the Scope carries the declaration too. The plugin-row and install-path mermaid blocks were re-rendered
  with `npx @mermaid-js/mermaid-cli@11.4.2`; no row was added or removed (57 rows then).
- re-check: at the required-services/artwork-validation change (2026-12-04, uncommitted at writing)
  `src/index.js` moved `inject` to `:30` (its JSDoc is `:19`–`:29`), shifting every later citation by +1,
  and `src/publish.js` gained the readable-artwork validation (`:82`–`:88`), shifting the packaging and
  verification sites. Every `src/index.js:` and `src/publish.js:` citation was re-opened; `B52` was
  rewritten to name the reachable unreadable-artwork arm while keeping the no-service arm defensive, and
  the plugin-row and install-path mermaid blocks were re-rendered with `npx @mermaid-js/mermaid-cli@11.4.2`.
  No row was added or removed (57 rows).

- re-check: at the update-feed refusal (2026-12-04, uncommitted at writing) `judgePackagedBundle` gained the
  `hasUpdateFeed` check before the record write and `B61` is new, recorded after `B54`; the reader it cites
  is `packages/uniterra/src/bundle.js:104`. The two blocks naming the packaging verdict did not change, so
  no graph was re-rendered; the row set is 58 now.
- re-check: at the owner-usability change (2026-12-05) `brand.js` declares `PRODUCT_VERSION` from the
  package manifest and adds `DSH_DESKTOP_BRAND_PRODUCT_VERSION` plus `DSH_CLIENT_TITLE` to the packaging
  environment; `publishApplication`'s success line names the product version and the bundle version, and
  `brand.test.mjs` pins both. The `publish.js` line numbers are unchanged (the edit is on the same line) and
  the `brand.js` citations were re-mapped (+9 lines for the version declaration, so the packaging function
  is now `:61`–`:74`).
- re-check: at the packaging-provenance change (2026-12-05, uncommitted at writing) `repository.js` gained
  `recordedCommitOf` and the repository's `recordedCommit` (the tree's `.uniterra-source.json` commit, read
  only when the root carries no `.git`), and `publish.js` gained `buildProvenance`, which passes that commit
  to the packaging run as `DSH_DESKTOP_BUILD_COMMIT`/`DSH_DESKTOP_BUILD_DIRTY` and
  `DSH_CLIENT_COMMIT_HASH`. The vendored commit reader falls back to the recorded commit when Git cannot
  answer, so a tree delivered by `npx` can be packaged at all — 1.0.0 refused every `uniterra desktop` from its own
  delivery on `git rev-parse HEAD`, first in the packaging entry and then in the client rebuild. Every
  citation in this file to `publish.js` moved +20 after `endedAs` and every one to `repository.js` moved
  +24/+25/+26 after the record helper; `B24` and `B45` name the commit, and the two records the study
  describes are unchanged in number (58 rows).
<!-- study:end -->
