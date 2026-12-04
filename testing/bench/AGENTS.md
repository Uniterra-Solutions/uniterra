# testing/bench — the shared sampling bench

<!-- study:begin -->
## Scope

`testing/bench/` is the one instrument the seven flow models sample through: `takeSample` composes a
machine from a single flat description, boots the real launcher against it — up to three times, with
an optional move and an optional user action in between — reads back what each boot left (the
profile's declaration, the startup check's record, the plugin manager's answer file, the desktop
build's record and artifacts, the announcement on stderr), and discards the machine, returning one
result object; when it cannot take the sample it throws a `BenchFault` with a stable code instead of
returning a plausible record, and it decides no business rule on the way. The directory is a member
by convention, not by manifest: it carries no `package.json`, `pnpm-workspace.yaml:4` admits only
`packages/*` to the workspace, and what makes `index.mjs` a sampling entry point is
`scripts/check-bench-monopoly.mjs`: that check names `testing/bench/index.mjs` as *the* bench entry
(`scripts/check-bench-monopoly.mjs:60`), requires every harness to call the `takeSample` the entry
exports (`scripts/check-bench-monopoly.mjs:71`), and forbids a harness to import any other
bench-internal module than `lib/bundled-manifest.mjs` (`scripts/check-bench-monopoly.mjs:25`,
`scripts/check-bench-monopoly.mjs:573`) — which is why `testing/flows/F1.harness.mjs:37` through
`F7.harness.mjs` reach the instrument only here. `lib/` holds the fourteen modules the pipeline runs
through (`sample.mjs` for the description, `machine.mjs`/`placement.mjs`/`profile-manifest.mjs`/
`bundled-manifest.mjs`/`answers.mjs` for the machine, `checkout.mjs` for the checkout,
`desktop-app.mjs` for the published/installed application and its two stand-in commands,
`environment.mjs` for a pre-existing environment record, `boot.mjs`/`fault.mjs`/`scratch.mjs` for
the start, `observe.mjs`/`dialog.mjs` for the read-back), `samples/` holds the committed
descriptions the README's sample table names, and `README.md` is the long-form contract, including
the fifteen fault codes this file cites by site. The sample grammar grew the `application`, `icon`
and `environment` fields with the packaged-application change (2026-12-04), and the boot can stage
the repository's vendored launcher inside the machine (`launcher: 'vendored'`), so a machine's own
checkout is the one `locateRepository` finds.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported sampler | `await takeSample(sample, { launcher?, keep?, limits? })` → one result object, or `throws BenchFault` | `testing/bench/index.mjs:122` |
| CLI runner | `node testing/bench/run.mjs <sample.json> [--keep]` → one JSON result, exit 0; on a `BenchFault` a `benchFault` object on stderr, exit 1 | `testing/bench/run.mjs:34` |

The entry's whole public surface is those two plus the `limits` constant (`testing/bench/index.mjs:90`,
which the harnesses import) and the `BenchFault` class re-exported at `testing/bench/index.mjs:74`.
`readSampleFile` (`testing/bench/index.mjs:245`) exists for the runner — a flow passes an object, not
a path — and its two failure arms are the `sample-unreadable` row `B28`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | launch through the launcher (default) | `dsh --profile <name> --patch <overlay> <args>` is spawned with `DSH_HOME` at the scratch home; the boot then follows `B06`–`B10` | `const launch = sample.launch ?? 'profile';` (`testing/bench/lib/sample.mjs:446`) | `testing/bench/lib/sample.mjs:446` | any committed sample, e.g. `first-start-complete-set` | the default; the spawn is `testing/bench/lib/boot.mjs:298` |
| `B02` | launch through the terminal entry | `bin/uniterra <args>` is spawned with the `dsh` shim first on `PATH` **and** named as `UNITERRA_DSH`, because the shell prefers the delivery's own vendored CLI to a name on `PATH`; the installer it runs is part of the boot, so its failure is a `failed` result, not a fault | `if (launch === 'shell') {` (`testing/bench/lib/boot.mjs:243`) | `testing/bench/lib/boot.mjs:243` | `{ "id": "shell", "launch": "shell" }` | no committed sample does this; only the `uniterra` profile is legal (`B28`); the explicit name is `testing/bench/lib/boot.mjs:286` |
| `B03` | the machine carries a checkout | `checkout` is non-null and `desktopBuild` is read after every boot; without one both are `null` | `if (plan.checkout !== null) {` (`testing/bench/index.mjs:212`) | `testing/bench/index.mjs:212` | `desktop-verb-already-built` | placed before the installer runs (`testing/bench/index.mjs:212-215`), at the scratch root under its real path (`testing/bench/lib/checkout.mjs:218`) |
| `B04` | the advance stage | a second boot, `phase: "B"`, whose `after` names the move; `sets` gains a second entry only when `advance.set` is given | `if (plan.advance !== null) {` (`testing/bench/index.mjs:219`) | `testing/bench/index.mjs:219` | `conflicting-user-plugin-kept` (`advance.install`) | set then install then boot (`testing/bench/lib/machine.mjs:161-166`); the three `after` labels are `testing/bench/index.mjs:222-226` |
| `B05` | the user-action stage | a third boot, `phase: "C"`, after the action; `action` is non-null | `if (plan.userAction !== null) {` (`testing/bench/index.mjs:230`) | `testing/bench/index.mjs:230` | `conflicting-user-plugin-kept` | the action's effect is only visible in boot C |
| `B06` | the compose pre-flight is skipped | a machine the launcher cannot compose is still booted: the boot's own `failed`/`exited` is the result, never `overlay-rejected` | `if (plain.status === 0) {` (`testing/bench/lib/boot.mjs:252`) | `testing/bench/lib/boot.mjs:252` | `{ "set": { "files": { "dsh-pet": ["cordis.patch.yml"] } } }` | the overlay check runs only on a machine that composes |
| `B07` | the overlay is rejected | `BenchFault overlay-rejected` with the launcher's exit code and output; no result | `if (patched.status !== 0) {` (`testing/bench/lib/boot.mjs:254`) | `testing/bench/lib/boot.mjs:254` | a launcher whose `--patch` rejects `bench-readiness-observer` | only when the plain compose succeeded, so the overlay is the difference |
| `B08` | boot started | `outcome: "started"`, `ready: true`, `readyAfterMs` set | `ready ? 'started' : code === 0 ? 'exited' : 'failed'` (`testing/bench/lib/boot.mjs:396`) | `testing/bench/lib/boot.mjs:396` | `first-start-complete-set` | `ready` is the marker, with a zero-exit second chance (`testing/bench/lib/boot.mjs:337`) |
| `B09` | boot exited | `outcome: "exited"` and `failure: null`: the launcher ended the start with code 0 before the tree mounted | `ready ? 'started' : code === 0 ? 'exited' : 'failed'` (`testing/bench/lib/boot.mjs:396`) | `testing/bench/lib/boot.mjs:396` | `desktop-verb-already-built` | the `desktop` verb launches and returns the launch's code |
| `B10` | boot failed | `outcome: "failed"`, `failure.message` is the application's own last diagnostic, `failure.lines` the diagnostics | `ready ? 'started' : code === 0 ? 'exited' : 'failed'` (`testing/bench/lib/boot.mjs:396`) | `testing/bench/lib/boot.mjs:396` | `bundled-member-absent`, `desktop-verb-without-checkout` | the message is chosen at `testing/bench/lib/boot.mjs:399-401`; `dsh: skipping profile bundle` lines are filtered out |
| `B11` | the started application is ended | `terminatedBy` is `itself`, `bench-sigterm` or `bench-sigkill`; `graceMs` 750, then `SIGTERM`, then `SIGKILL` after `killMs` 5000 | `if (ended === 'still-running') {` (`testing/bench/lib/boot.mjs:356`) | `testing/bench/lib/boot.mjs:356` | a started boot in `first-start-complete-set` (`bench-sigterm`) | only a started boot reaches this (`testing/bench/lib/boot.mjs:350`); an exit during the grace period reports `itself` |
| `B12` | boot not observable | `BenchFault boot-not-observable` with stdout, stderr, exit code and signal | `exhausted ? 'budget-exhausted' : 'boot-not-observable',` (`testing/bench/lib/boot.mjs:373`) | `testing/bench/lib/boot.mjs:373` | a launcher that mounts but never calls `appReady` | the sibling arm is `B13`; `const exhausted = observeUntil === deadline;` (`testing/bench/lib/boot.mjs:371`) |
| `B13` | budget exhausted | `BenchFault budget-exhausted`; nothing is retried | `if (remaining <= 1000) {` (`testing/bench/index.mjs:168`) | `testing/bench/index.mjs:168` | `takeSample({ "id": "x" }, { "limits": { "sampleBudgetMs": 1 } })` | five checks carry the code: `testing/bench/index.mjs:168`, `testing/bench/lib/boot.mjs:190`, `testing/bench/lib/boot.mjs:203`, `testing/bench/lib/boot.mjs:268`, `testing/bench/lib/boot.mjs:371` |
| `B14` | launcher unavailable | `BenchFault launcher-unavailable` with the spawn error, or the name the terminal entry could not resolve | `if (first === 'error' \|\| (first === 'exit' && exit?.error !== undefined)) {` (`testing/bench/lib/boot.mjs:340`) | `testing/bench/lib/boot.mjs:340` | `UNITERRA_BENCH_DSH=/nonexistent/dsh node testing/bench/run.mjs samples/first-start-complete-set.json` | the `shell` arm is `testing/bench/lib/boot.mjs:153` |
| `B15` | bundled manifest unusable | `BenchFault manifest-unusable` before any scratch machine exists | `if (!existsSync(bundledManifestPath)) {` (`testing/bench/lib/bundled-manifest.mjs:59`) | `testing/bench/lib/bundled-manifest.mjs:59` | `manifests/bundled.json` renamed | one read per process (`testing/bench/lib/bundled-manifest.mjs:58`); shape refusals at `testing/bench/lib/bundled-manifest.mjs:66`, `testing/bench/lib/bundled-manifest.mjs:70`, `testing/bench/lib/bundled-manifest.mjs:73`, `testing/bench/lib/bundled-manifest.mjs:76`, `testing/bench/lib/bundled-manifest.mjs:79`, `testing/bench/lib/bundled-manifest.mjs:90`, `testing/bench/lib/bundled-manifest.mjs:93` |
| `B16` | the installation member is carried | nothing is placed; `placedFrom: "installation"` | `if (entry.source === 'installation') {` (`testing/bench/lib/placement.mjs:131`) | `testing/bench/lib/placement.mjs:131` | `@deepseek-ai/dsh-base` in `first-start-complete-set` | `source` is decided at `testing/bench/lib/sample.mjs:151-155`; `B23` refuses any change to it |
| `B17` | the judge is linked from this tree | a symlink to `packages/uniterra-startup-check`; `placedFrom: "tree-link"`, version read from the tree | `if (entry.linked) {` (`testing/bench/lib/placement.mjs:144`) | `testing/bench/lib/placement.mjs:144` | `uniterra-startup-check` in `first-start-complete-set` | `linked: member.id === startupCheck` (`testing/bench/lib/sample.mjs:188`); a copy would move the manifest search into the machine |
| `B18` | an own member is copied from this tree | a copy under the profile's `node_modules`; `placedFrom: "tree"` | `if (entry.source === 'tree') {` (`testing/bench/lib/placement.mjs:178`) | `testing/bench/lib/placement.mjs:178` | `@uniterra-solutions/uniterra` in `first-start-complete-set` | the copy is what `set.files` removes from, so the repository is untouched |
| `B19` | a third-party member is stood in for | a stand-in `package.json` and an empty `cordis.patch.yml`; `placedFrom: "synthetic"`, contributes no plugin rows | `(ownPackageDir(member.bundle) === undefined ? 'synthetic' : 'tree')` (`testing/bench/lib/sample.mjs:154`) | `testing/bench/lib/sample.mjs:154` | `dshmarket` in `first-start-complete-set` | written at `testing/bench/lib/placement.mjs:186-189`; a `third-party` origin is always `synthetic` (`testing/bench/lib/sample.mjs:155`) |
| `B20` | a member is absent | its package path is removed; `placedFrom: "absent"`, `present: false`; its dependency and selection stay as the installer wrote them | `if (!entry.present) {` (`testing/bench/lib/placement.mjs:117`) | `testing/bench/lib/placement.mjs:117` | `bundled-member-absent` (`ds-bot`) | `note` is `removed from the profile` or `was not on the machine` (`testing/bench/lib/placement.mjs:128`) |
| `B21` | installed but not selected | the member is on disk and in `dependencies`, absent from `dsh.profile.bundles` | `composed: !set.notComposed.includes(member.bundle),` (`testing/bench/lib/sample.mjs:187`) | `testing/bench/lib/sample.mjs:187` | `{ "set": { "notComposed": ["ds-bot"] } }` | the selection is written at `testing/bench/lib/machine.mjs:131-135` |
| `B22` | an unnamed user plugin is uninstalled | its package path and `dependencies.<name>` are removed; the step says `uninstalled <name>` or `forgot <name>` | `if (named.has(name)) continue;` (`testing/bench/lib/machine.mjs:114`) | `testing/bench/lib/machine.mjs:114` | `{"set":{"user":[{"name":"acme-notes","version":"1.2.0"}]},"advance":{"set":{}}}` | `update-replaces-the-set` keeps `acme-notes` by naming it in the second state |
| `B23` | impossible placement: the installation or the judge | `BenchFault impossible-placement` naming the member; refused before anything is written | `if (set.absent.includes(member.bundle)) {` (`testing/bench/lib/sample.mjs:158`) | `testing/bench/lib/sample.mjs:158` | `bench-fault-impossible-machine` | other arms: installation version `testing/bench/lib/sample.mjs:165`, installation files/declares `testing/bench/lib/sample.mjs:292`, judge changed `testing/bench/lib/placement.mjs:152`, judge versioned `testing/bench/lib/placement.mjs:159`, judge not from the tree `testing/bench/lib/placement.mjs:149` |
| `B24` | impossible placement: a removed file is not there | `BenchFault impossible-placement` naming the file and the package | `if (!existsSync(target)) {` (`testing/bench/lib/placement.mjs:207`) | `testing/bench/lib/placement.mjs:207` | `{"set":{"files":{"@uniterra-solutions/uniterra":["src/no-such-file.js"]}}}` | removals run after placement, so the file must be in the placed package |
| `B25` | a placed package is unreadable | `BenchFault placement-unreadable`: the placed package has no readable `package.json` | `'the placed package at ' + dir + ' has no readable package.json'` (`testing/bench/lib/placement.mjs:92`) | `testing/bench/lib/placement.mjs:92` | `{"set":{"files":{"@uniterra-solutions/uniterra":["package.json"]}}}` | the final read is `testing/bench/lib/placement.mjs:216`, after the removals |
| `B26` | the machine is not prepared | `BenchFault machine-not-prepared` with the command, exit code, signal and output tail | `if (result.status !== 0) {` (`testing/bench/lib/machine.mjs:79`) | `testing/bench/lib/machine.mjs:79` | a run where `scripts/install-uniterra.mjs --home <scratch>` exits non-zero | the spawn error is `testing/bench/lib/machine.mjs:76`; an unwritable checkout uses the same code (`testing/bench/lib/checkout.mjs:228`) |
| `B27` | the profile manifest is absent or unusable | `BenchFault profile-manifest-absent` or `profile-manifest-unreadable` | `if (!existsSync(path)) {` (`testing/bench/lib/profile-manifest.mjs:73`) | `testing/bench/lib/profile-manifest.mjs:73` | a machine whose profile the installer did not seed | arms at `testing/bench/lib/profile-manifest.mjs:82`, `testing/bench/lib/profile-manifest.mjs:86`, `testing/bench/lib/profile-manifest.mjs:109`, `testing/bench/lib/profile-manifest.mjs:132`, `testing/bench/lib/profile-manifest.mjs:159`; the arm a sample can reach is a `keep` of a disablement with no `disabledAt` (`testing/bench/lib/machine.mjs:397`, same code) |
| `B28` | the description is not one the contract can express | `BenchFault sample-unreadable`, the message naming the field and the accepted list | `if (!['id', 'note', 'profile', 'args', 'launch', 'set', 'advance', 'userAction', 'checkout'].includes(field)) {` (`testing/bench/lib/sample.mjs:429`) | `testing/bench/lib/sample.mjs:429` | `{ "id": "x", "set": { "absent": ["no-such-bundle"] } }` | arms: `testing/bench/lib/sample.mjs:429`, no id `testing/bench/lib/sample.mjs:436`, undeclared profile `testing/bench/lib/sample.mjs:440`, launch `testing/bench/lib/sample.mjs:447`, `shell` with another profile `testing/bench/lib/sample.mjs:450`, advance to nowhere `testing/bench/lib/sample.mjs:472`, a change to an absent member `testing/bench/lib/sample.mjs:285`, a name in the wrong channel `testing/bench/lib/sample.mjs:269` and `testing/bench/lib/sample.mjs:302`, checkout shape `testing/bench/lib/sample.mjs:351` and `testing/bench/lib/sample.mjs:385`, the file read `testing/bench/index.mjs:249` and `testing/bench/index.mjs:254` |
| `B29` | not a user operation | `BenchFault not-a-user-operation`: a bundled member cannot be the subject of a user action (the archived PRD §3 `refuse:無入口`; `D003` in `docs/history/decisions.md`) | `if (bundled) {` (`testing/bench/lib/sample.mjs:492`) | `testing/bench/lib/sample.mjs:492` | `{"userAction":{"bundle":"dsh-pet","do":"remove"}}` | the predicate is `manifest.members.some(...)` at `testing/bench/lib/sample.mjs:491` |
| `B30` | the profile the boot left | `installed` carries `bundles`, `dependencies` and `ownVersions` — or `ownVersions: null` when the profile has none — read after this boot | `if (ownVersions === undefined) return null;` (`testing/bench/lib/profile-manifest.mjs:158`) | `testing/bench/lib/profile-manifest.mjs:158` | `first-start-complete-set` (`ownVersions` present); a home the generator wrote none for (`null`) | the read is `testing/bench/index.mjs:201`; a missing map is reported `null`, never filled in |
| `B31` | no manager record | `manager.kind: "absent"` with a `why`; never an empty list | `if (record === undefined) {` (`testing/bench/lib/observe.mjs:65`) | `testing/bench/lib/observe.mjs:65` | `judge-absent` (the check is gone, so nothing judged) | a record without a `plugins` list is also `absent` (`testing/bench/lib/observe.mjs:77`); with a record the two classes are its rows filtered by `source` (`testing/bench/lib/observe.mjs:94` and `testing/bench/lib/observe.mjs:95`), owned by `uniterra-startup-check` |
| `B32` | the manager's answer file | `answers.kind` is `absent`, `unreadable` (with `why`), or `ok` with `{ name, disabledAt }` entries | `if (error?.code === 'ENOENT') return { kind: 'absent', file, entries: [] };` (`testing/bench/lib/answers.mjs:87`) | `testing/bench/lib/answers.mjs:87` | `conflicting-user-plugin-kept`: `absent` after boot A, `ok` after boot C | unreadable arms `testing/bench/lib/answers.mjs:88`, `testing/bench/lib/answers.mjs:94`, `testing/bench/lib/answers.mjs:97`, `testing/bench/lib/answers.mjs:99`, `testing/bench/lib/answers.mjs:107`; the bench writes the file only for `keep` (`B36`) |
| `B33` | the build record and the artifacts | `desktopBuild.record.kind` is `absent`, `unreadable` (with `why`) or `object` with each field as found; each artifact's presence is reported | `if (error?.code === 'ENOENT') return { checkout: checkout.root, buildEntry: checkout.buildEntry, record: absent, artifacts };` (`testing/bench/lib/checkout.mjs:295`) | `testing/bench/lib/checkout.mjs:295` | `desktop-verb-already-built` (object, both artifacts) | arms `testing/bench/lib/checkout.mjs:296`, `testing/bench/lib/checkout.mjs:302`, `testing/bench/lib/checkout.mjs:305`; `null` when the sample placed no checkout (`testing/bench/index.mjs:206`) |
| `B34` | the announcement | `dialog.owed` is true only when this boot disabled a plugin for the first time; `named`, `stillDisabled`, `reEnabled` and `evidence` are the check's own lines | `for (const [kind, pattern] of [['newly', newlyDisabledLine], ['still', stillDisabledLine], ['re-added', reEnabledLine]]) {` (`testing/bench/lib/dialog.mjs:74`) | `testing/bench/lib/dialog.mjs:74` | `conflicting-user-plugin-kept`: `named` after boot A, `stillDisabled` after B and C | `popup.observable` is false with the reason (`testing/bench/lib/dialog.mjs:86`); `notNamedBecause` when the record is absent (`testing/bench/lib/dialog.mjs:94`) |
| `B35` | keep: nothing to answer | `action.answer.kind: "nothing-to-answer"`, `reason: "not-disabled"`, `writes: []`; nothing written | `if (disablement === undefined) {` (`testing/bench/lib/machine.mjs:385`) | `testing/bench/lib/machine.mjs:385` | `{"userAction":{"bundle":"acme-notes","do":"keep"}}` on `first-start-complete-set` | the product's own manager refuses that keep the same way |
| `B36` | keep: the answer is recorded | `action.answer.kind` is `written` (or `unchanged` when the same answer is already on file) and carries the `disabledAt` it answers; `writes: []` | `if (typeof disablement.disabledAt !== 'string' \|\| disablement.disabledAt === '') {` is false (`testing/bench/lib/machine.mjs:397`) | `testing/bench/lib/machine.mjs:397` | `conflicting-user-plugin-kept` | the write is `testing/bench/lib/machine.mjs:405`; `unchanged` at `testing/bench/lib/answers.mjs:136`; a missing stamp is `B27` |
| `B37` | which code wrote the answer | `action.answer.via` is `manager` (the product's `writeAnswer`), or `bench` when that module cannot be imported | `if (manager === undefined) {` (`testing/bench/lib/answers.mjs:177`) | `testing/bench/lib/answers.mjs:177` | `conflicting-user-plugin-kept` (`via: "manager"`) | the bench arm is unreachable while `packages/uniterra-plugin-manager/src/decisions.js` exports `writeAnswer` (`packages/uniterra-plugin-manager/src/decisions.js:118`) |
| `B38` | remove: nothing on the machine | `action.writes: []`, `answer.kind: "nothing-to-remove"`, `reason: "not-installed"` | `if (!packageOnMachine && !dependencyOnMachine) {` (`testing/bench/lib/machine.mjs:321`) | `testing/bench/lib/machine.mjs:321` | `{"userAction":{"bundle":"acme-notes","do":"remove"}}` on `first-start-complete-set` | reported instead of fabricating a removal |
| `B39` | remove refused or failed by the manager | `action.answer.kind` is `refused` or `failed` with the manager's reason; `writes` is what the host service wrote (none on a refusal) | `if (outcome.status !== 'ok') {` (`testing/bench/lib/machine.mjs:345`) | `testing/bench/lib/machine.mjs:345` | a plugin the manager's `decide` will not remove | the verdict is the manager's, not the bench's |
| `B40` | remove completed by the manager | `action.via: "manager"`, `writes` names the package path, `dependencies.<bundle>` and `dsh.profile.bundles`, `answer: null` | `if (outcome.status !== 'ok') {` is false (`testing/bench/lib/machine.mjs:345`) | `testing/bench/lib/machine.mjs:345` | `conflicting-user-plugin-removed` | the writes are the host `removeBundle`'s (`testing/bench/lib/machine.mjs:262-266`) |
| `B41` | remove by the bench fallback | `action.via: "bench"`; the bench performs the same three writes and the step names the reason | `if (!manager.wired) {` (`testing/bench/lib/machine.mjs:335`) | `testing/bench/lib/machine.mjs:335` | a build of the manager without `apply` or `decide` | unreachable while `packages/uniterra-plugin-manager/src/index.js:75` exports `apply` and `packages/uniterra-plugin-manager/src/index.js:181` provides `decide` |
| `B42` | the answer cannot be recorded | `BenchFault answer-unwritable` with the file and the manager's detail | `if (outcome.kind === 'failed') {` (`testing/bench/lib/answers.mjs:193`) | `testing/bench/lib/answers.mjs:193` | the manager's `writeAnswer` returns `failed` | other arms `testing/bench/lib/answers.mjs:130`, `testing/bench/lib/answers.mjs:145`, `testing/bench/lib/answers.mjs:188` |
| `B43` | the machine is discarded or kept | `machine.discarded` is `true` when removed, `false` when kept; the result says which, and the directory follows | `if (keep) return false;` (`testing/bench/lib/scratch.mjs:40`) | `testing/bench/lib/scratch.mjs:40` | `node testing/bench/run.mjs testing/bench/samples/first-start-complete-set.json --keep` | called in `finally` (`testing/bench/index.mjs:235-237`), so a fault after the machine exists still discards it |
| `B44` | the scratch guard refuses a path it does not own | `BenchFault scratch-outside-temporary-directory` or `home-outside-scratch`; nothing is deleted | `!root.startsWith(temporaryRoot)` or `!basename(root).startsWith(scratchPrefix)` (`testing/bench/lib/scratch.mjs:42`) | `testing/bench/lib/scratch.mjs:42` | no description can reach it | `unreachable`: the root is made by `createScratch` under `tmpdir()` (`testing/bench/lib/scratch.mjs:32`) and the home is checked against it (`testing/bench/index.mjs:130`) |
| `B45` | the runner refuses the call | the usage line on stderr, exit 1, no result | `if (paths.length !== 1) {` (`testing/bench/run.mjs:37`) | `testing/bench/run.mjs:37` | `node testing/bench/run.mjs` | `--keep` is stripped before the count (`testing/bench/run.mjs:36`) |
| `B46` | the runner prints the fault | `{ file, launcher, benchFault: { code, message, detail } }` on stderr, exit 1, nothing on stdout | `if (error instanceof BenchFault) {` (`testing/bench/run.mjs:48`) | `testing/bench/run.mjs:48` | `node testing/bench/run.mjs testing/bench/samples/bench-fault-impossible-machine.json` | any other error is rethrown (`testing/bench/run.mjs:61`); the code is one of `B07`, `B12`–`B15`, `B23`–`B29`, `B42`, `B44` |
| `B47` | the runner prints the result | one JSON object on stdout (header `file`/`launcher` plus the result), exit 0, whatever the boot outcome | `process.stdout.write(JSON.stringify({ ...header(options), ...result }, undefined, 2) + '\n');` (`testing/bench/run.mjs:46`) | `testing/bench/run.mjs:46` | a sample that starts, fails or exits | the exit status never encodes the application's outcome (`testing/bench/run.mjs:8-15`) |

## Selection paths

Two `flowchart TD` blocks, one per entry point. Branch nodes that carry an outgoing edge mean the
branch was taken and the sample continued; the back edges into `P9` are the next boot, not a second
evaluation of `advance`/`userAction` (each plan field selects its stage once, at
`testing/bench/index.mjs:219` and `testing/bench/index.mjs:230`). Every fault raised after
`createScratch` still discards the machine (`testing/bench/index.mjs:235-237`); the graph sends it to
its terminal and this sentence carries the teardown.

```mermaid
flowchart TD
  E1(["takeSample(sample, options)"])
  P1{"description the contract can express?<br/>testing/bench/lib/sample.mjs:429"}
  P2{"bundled manifest readable?<br/>testing/bench/lib/bundled-manifest.mjs:59"}
  P3{"checkout described?<br/>testing/bench/index.mjs:212"}
  P4{"installer makes the home?<br/>testing/bench/lib/machine.mjs:79"}
  P5{"profile manifest usable?<br/>testing/bench/lib/profile-manifest.mjs:73"}
  P6{"which source places this member?<br/>testing/bench/lib/sample.mjs:151"}
  P7{"advance described?<br/>testing/bench/index.mjs:219"}
  P8{"user action described?<br/>testing/bench/index.mjs:230"}
  P9{"launch mode?<br/>testing/bench/lib/sample.mjs:446"}
  P10{"plain compose exits 0?<br/>testing/bench/lib/boot.mjs:252"}
  P11{"patched compose exits 0?<br/>testing/bench/lib/boot.mjs:254"}
  P12{"observable within the window?<br/>testing/bench/lib/boot.mjs:373"}
  P13{"tree reached ready?<br/>testing/bench/lib/boot.mjs:396"}
  P14{"exit code 0?<br/>testing/bench/lib/boot.mjs:396"}
  P15{"profile carries ownVersions?<br/>testing/bench/lib/profile-manifest.mjs:158"}
  P16{"startupCheck record present?<br/>testing/bench/lib/observe.mjs:65"}
  P17{"answer file absent or unreadable?<br/>testing/bench/lib/answers.mjs:87"}
  P18{"build record absent or unusable?<br/>testing/bench/lib/checkout.mjs:295"}
  P19{"a plugin named this boot?<br/>testing/bench/lib/dialog.mjs:74"}
  P20{"keep or remove?<br/>testing/bench/lib/machine.mjs:314"}
  P21{"the boot disabled that plugin?<br/>testing/bench/lib/machine.mjs:385"}
  P22{"package or dependency on the machine?<br/>testing/bench/lib/machine.mjs:321"}
  P23{"manager module importable?<br/>testing/bench/lib/machine.mjs:335"}
  P24{"manager decide ok?<br/>testing/bench/lib/machine.mjs:345"}
  P25{"keep requested?<br/>testing/bench/lib/scratch.mjs:40"}
  P26{"the path is a bench scratch dir?<br/>testing/bench/lib/scratch.mjs:42"}
  B28["B28 the description is refused"]
  B29["B29 not a user operation"]
  B15["B15 the manifest is unusable"]
  B03["B03 the machine carries a checkout"]
  B26["B26 the installer failed"]
  B27["B27 the profile manifest is absent or unusable"]
  B16["B16 installation member carried"]
  B17["B17 judge linked from the tree"]
  B18["B18 own member copied"]
  B19["B19 third-party stand-in"]
  B20["B20 member absent"]
  B21["B21 installed but not selected"]
  B22["B22 unnamed user plugin uninstalled"]
  B23["B23 impossible placement"]
  B24["B24 removed file not in the package"]
  B25["B25 placed package unreadable"]
  B01["B01 launch profile"]
  B02["B02 launch shell"]
  B06["B06 compose pre-flight skipped"]
  B07["B07 overlay rejected"]
  B12["B12 boot not observable"]
  B13["B13 budget exhausted"]
  B14["B14 launcher unavailable"]
  B08["B08 boot started"]
  B09["B09 boot exited"]
  B10["B10 boot failed"]
  B11["B11 teardown: itself, sigterm, sigkill"]
  B30["B30 the profile the boot left"]
  B31["B31 no manager record"]
  B32["B32 the answer file kind"]
  B33["B33 the build record kind"]
  B34["B34 the announcement"]
  B04["B04 advance stage: boot B"]
  B05["B05 user action stage: boot C"]
  B35["B35 keep: nothing to answer"]
  B36["B36 keep: the answer recorded"]
  B37["B37 which code wrote the answer"]
  B38["B38 remove: nothing to remove"]
  B39["B39 remove refused or failed"]
  B40["B40 remove completed by the manager"]
  B41["B41 remove by the bench fallback"]
  B42["B42 the answer cannot be recorded"]
  B43["B43 the machine discards or is kept"]
  B44["B44 the scratch guard refuses"]

  E1 -- "called" --> P1
  P1 -- "no, unknown field or shape" --> B28
  P1 -- "no, a bundled member as the action" --> B29
  P1 -- "yes" --> P2
  P2 -- "no" --> B15
  P2 -- "yes" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  B03 -- "a checkout is placed" --> P4
  P4 -- "no" --> B26
  P4 -- "yes" --> P5
  P5 -- "no" --> B27
  P5 -- "yes" --> P6
  P6 -- "installation" --> B16
  P6 -- "the judge" --> B17
  P6 -- "this tree" --> B18
  P6 -- "neither installation nor tree" --> B19
  P6 -- "absent" --> B20
  P6 -- "notComposed" --> B21
  P6 -- "a user plugin the state does not name" --> B22
  P6 -- "installation or judge changed" --> B23
  P6 -- "removed file not in the package" --> B24
  P6 -- "package.json gone" --> B25
  B16 -- "placed" --> P9
  B17 -- "placed" --> P9
  B18 -- "placed" --> P9
  B19 -- "placed" --> P9
  B20 -- "placed" --> P9
  B21 -- "placed" --> P9
  B22 -- "placed" --> P9
  P9 -- "profile" --> B01
  P9 -- "shell" --> B02
  P9 -- "shell, no launcher on PATH" --> B14
  B01 -- "spawned" --> P10
  B02 -- "spawned" --> P12
  P10 -- "no" --> B06
  P10 -- "yes" --> P11
  P11 -- "no" --> B07
  P11 -- "yes" --> P12
  B06 -- "booted anyway" --> P12
  P12 -- "no, the window ran out" --> B12
  P12 -- "no, the sample budget ran out" --> B13
  P12 -- "it could not be spawned" --> B14
  P12 -- "yes" --> P13
  P13 -- "yes" --> B08
  P13 -- "no" --> P14
  P14 -- "yes" --> B09
  P14 -- "no" --> B10
  B08 -- "the tree mounted" --> B11
  B11 -- "ended" --> P15
  B09 -- "already ended" --> P15
  B10 -- "already ended" --> P15
  P15 -- "no, ownVersions is null" --> B30
  P15 -- "yes" --> P16
  P16 -- "absent" --> B31
  P16 -- "present" --> P17
  P17 -- "absent or unreadable" --> B32
  P17 -- "ok" --> P18
  P18 -- "absent or unusable" --> B33
  P18 -- "object" --> P19
  P19 -- "a plugin named" --> B34
  P19 -- "nothing named" --> P7
  B34 -- "read" --> P7
  P7 -- "a set or the install phase" --> B04
  B04 -- "boot B, then the same reads" --> P9
  P7 -- "no advance" --> P8
  P8 -- "an action" --> B05
  B05 -- "boot C" --> P20
  P8 -- "no action" --> P25
  P20 -- "keep" --> P21
  P20 -- "remove" --> P22
  P21 -- "no disablement" --> B35
  P21 -- "a stamped disablement" --> B36
  B36 -- "the answer is recorded" --> B37
  B36 -- "the write fails" --> B42
  P22 -- "nothing on the machine" --> B38
  P22 -- "on the machine" --> P23
  P23 -- "no" --> B41
  P23 -- "yes" --> P24
  P24 -- "not ok" --> B39
  P24 -- "ok" --> B40
  B35 -- "action done" --> P25
  B37 -- "action done" --> P25
  B38 -- "action done" --> P25
  B39 -- "action done" --> P25
  B40 -- "action done" --> P25
  B41 -- "action done" --> P25
  P25 -- "yes" --> B43
  P25 -- "no" --> P26
  P26 -- "yes" --> B43
  P26 -- "no" --> B44
```

```mermaid
flowchart TD
  E2(["node testing/bench/run.mjs sample.json --keep"])
  P27{"exactly one sample path?<br/>testing/bench/run.mjs:37"}
  P28{"a BenchFault reaches the catch?<br/>testing/bench/run.mjs:48"}
  B45["B45 usage on stderr, exit 1"]
  B46["B46 benchFault on stderr, exit 1"]
  B47["B47 the result on stdout, exit 0"]

  E2 -- "called" --> P27
  P27 -- "no" --> B45
  P27 -- "yes" --> P28
  P28 -- "yes" --> B46
  P28 -- "no" --> B47
```

The description is read before the sampler runs (`testing/bench/run.mjs:44` →
`testing/bench/index.mjs:245`); both of that reader's failure arms are the `sample-unreadable` code
`B28`, so the runner graph starts at the catch and the refusal itself is drawn in the `takeSample`
graph.

## Invariants and traps

- **The machine's home is the scratch home, always.** The installer and every spawn receive
  `DSH_HOME` from the machine (`testing/bench/lib/machine.mjs:67`, `testing/bench/lib/boot.mjs:278`),
  and the one home the sampler is about to use is checked to lie inside the scratch root
  (`testing/bench/index.mjs:130`) — enforced for that home, not for every spawn.
- **The bench never writes a plugin's disabled state.** `uniterra.startupCheck` is read
  (`testing/bench/lib/observe.mjs:63`) and never written: the only profile writers are
  `writeDependencies`/`selectBundles`/`writeProfileManifest`
  (`testing/bench/lib/profile-manifest.mjs:97-145`). The guarantee is the absence of a writer, not a
  guard — a new writer would not fail any check in this directory.
- **One scratch machine per sample, discarded in `finally`.** `createScratch` makes the directory
  under `tmpdir()` (`testing/bench/lib/scratch.mjs:32`) and `discard` refuses any path that is not
  one of its own (`testing/bench/lib/scratch.mjs:42`); the call is in the `finally`
  (`testing/bench/index.mjs:235-237`), so a fault after the machine exists still removes it —
  `--keep` is the only way to keep it.
- **One read of `manifests/bundled.json` per process** (`testing/bench/lib/bundled-manifest.mjs:36`,
  `testing/bench/lib/bundled-manifest.mjs:58`). A long-lived process that rewrites the manifest keeps
  the first read, so `declared` in every later result is stale; each harness is a fresh process,
  which is what hides this today.
- **The judge is linked, never copied** (`testing/bench/lib/placement.mjs:144-176`), so the manifest
  search above its module directory stays in this tree; a `set.files`, `set.declares` or `set.version`
  naming it is refused as an impossible placement (`testing/bench/lib/placement.mjs:152`,
  `testing/bench/lib/placement.mjs:159`).
- **A member absent removes only its package path.** Its `dependencies` entry and its selection stay
  as the installer wrote them (`testing/bench/lib/placement.mjs:117-130`), so an absent member is a
  machine that selects a package it does not have — the state `bundled-member-absent` samples.
- **`ready` has a zero-exit second chance.** The marker is checked again when the launcher exits
  (`testing/bench/lib/boot.mjs:337`), so a tree that mounts and ends immediately is `started`, not
  `exited`.
- **The observation window is `min(windowMs, remaining budget)`** (`testing/bench/index.mjs:182`,
  `testing/bench/lib/boot.mjs:267`); when the two coincide the fault is `budget-exhausted`, not
  `boot-not-observable` (`testing/bench/lib/boot.mjs:371`). A build entry that outlives the boot
  window therefore ends as `boot-not-observable`, never as a result.
- **The checkout root is the real path of the scratch root** (`testing/bench/lib/checkout.mjs:218`).
  A record that names the unresolved spelling (`/var` versus `/private/var` on macOS) belongs to
  "another checkout" and the verb builds again.
- **The checkout is placed before the home is installed** (`testing/bench/index.mjs:212-215`), so a
  pre-placed build record is already on the machine when the installer runs.
- **A `keep` writes no plugin state**: it returns `writes: []` and only the manager's answer file
  changes (`testing/bench/lib/machine.mjs:411-422`).
- **The runner's exit status never encodes the application's outcome**; a `failed` boot is exit 0
  with `boots[].outcome: "failed"` (`testing/bench/run.mjs:8-15`, `testing/bench/run.mjs:46`).
- **Trap: removing `package.json` from a placed package is a fault, not a machine.** The removed-file
  loop runs before the package is read back (`testing/bench/lib/placement.mjs:205-216`), so that
  description ends `placement-unreadable` (`B25`).
- **Trap: `advance.set` replaces the first state entirely**, so a user plugin the second state does
  not name is uninstalled (`B22`) — the reason `update-replaces-the-set` names `acme-notes` twice.
- **Trap: `set.absent` on the installation member is refused at normalization**
  (`testing/bench/lib/sample.mjs:158`); `samples/bench-fault-impossible-machine.json` demonstrates it
  with `@deepseek-ai/dsh-base`.

## Verify

```
node --check testing/bench/index.mjs && node --check testing/bench/run.mjs
node --check testing/bench/lib/sample.mjs && node --check testing/bench/lib/boot.mjs
node scripts/check-bench-monopoly.mjs
node testing/bench/run.mjs testing/bench/samples/bench-fault-impossible-machine.json   # a fault: benchFault on stderr, exit 1
node testing/bench/run.mjs testing/bench/samples/first-start-complete-set.json         # boots the real launcher, minutes
node testing/flows/F1.harness.mjs                                                      # the full F1 model, minutes per machine class
```

`scripts/check-bench-monopoly.mjs` imports nothing and builds no machine, so it is the cheapest
check that exercises this unit's contract. The fault sample is the second cheapest: it is refused
during normalization (`testing/bench/index.mjs:123-124`), before a scratch machine exists.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `lib/` holds modules that are
imported by the entry and by nothing else a flow may reach (`scripts/check-bench-monopoly.mjs:573`),
and `samples/` holds data files consumed through `run.mjs`.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- by: `pdd-study` round `1`
- re-check: at the packaged-application change (2026-12-04, uncommitted at writing) the sample
  grammar gained `application`, `icon` and `environment`, `desktop-app.mjs` and `environment.mjs`
  joined `lib/`, and `boot.mjs` gained `stageVendoredLauncher`. The branch table's `path:line`
  citations below were **not** re-mapped for that change; re-resolve them against the file before
  trusting a line number. The scope paragraph above is the current module inventory.
- re-check: at the archive of the three plans (2026-12-02, committed in `9bd074d5`): the `PRD` citation repointed to `docs/history/decisions.md` (`D003`); the two new environment fixtures use only grammar the inventory already covers, so no row moved, and every site re-resolved.
- re-check: at the launcher-ownership change (2026-12-03) `B02` was re-read: the shell launch still puts the shim
  first on `PATH` and now also names it as `UNITERRA_DSH`, because `bin/lib/paths.mjs` prefers the tree's own
  vendored CLI (`testing/bench/lib/boot.mjs:286`). The boot.mjs citations in this file were re-mapped for the
  seven lines that edit added.
- re-check: at the staged-delivery change (2026-12-04, uncommitted at writing) the sample grammar gained
  `delivery` (`repository` | `staged`), `boot.mjs` gained `stageDeliveryCli` and a `shellEntry` option, and
  `index.mjs` stages the delivery before the first boot. The scope paragraph above names the current module
  inventory; the branch table's `path:line` citations were not re-mapped for this change either, so re-resolve
  them against the file before trusting a line number.
<!-- study:end -->

