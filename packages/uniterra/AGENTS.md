# uniterra

<!-- study:begin -->
## Scope

The `desktop` verb of the `uniterra` profile. A caller hands it one inner word — `uniterra desktop` — and gets
back a start that either ends with the exit code of a launched desktop application, or ends non-zero with a
sentence saying why no window was opened. The plugin reads one argument: only the exact first inner word
`desktop` routes here; every other word, every flag, and an empty command line leave this bundle silent and
request no exit, so the rest of the profile still sees the same argument snapshot. Once routed, the verb answers
three questions in order — is there a checkout to build from, is this checkout already built, did this run's
build succeed — and only then launches. "Already built" is a conjunction: a completion record in the Harness
home that names this checkout, plus both artifacts the upstream launcher requires; a record alone and artifacts
alone are both a rebuild. Every build failure deletes the record before the refusal is printed, so the next run
builds again instead of launching a half-written application. The launch is the vendored tree's own
`start:desktop`, run through the launcher's package manager when one is supplied and through `pnpm` from `PATH`
otherwise; the verb waits for it and ends the start with its code.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI `desktop` — the bundle row the profile mounts | `uniterra desktop`, which execs `dsh --profile uniterra desktop`; the row is mounted only where a launcher supplies `cmdlineArgs` (`packages/uniterra/cordis.patch.yml:12`) | `packages/uniterra/src/index.js:44` |
| exported `runDesktopVerb({ profile })` | called by the row at `packages/uniterra/src/index.js:59`; the verb boundary the flow model exercises | `packages/uniterra/src/desktop.js:144` |
| exported `judgeBuildState({ recordPath, repository, artifacts })` | called at `packages/uniterra/src/desktop.js:152`; each of its five verdicts is printed verbatim as the first half of a sentence the caller reads | `packages/uniterra/src/build-state.js:148` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no command line | the row is not mounted, so `desktop` is not this bundle's word: nothing is built, launched, or refused | `disabled: !!js "!ctx.get('cmdlineArgs')"` | `packages/uniterra/cordis.patch.yml:12` | a host that mounts the bundle outside a profile launcher | `apply` repeats the guard (`packages/uniterra/src/index.js:46`), so a host that mounts the row itself still does nothing instead of throwing on `cmdline.get()` |
| `B02` | first inner word is not the verb | the plugin returns without writing, without an exit request, and without consuming anything: `plugin`, `--version`, and an empty command line all reach the rest of the profile unchanged | `if (inner[0] !== VERB) return` with `const VERB = 'desktop'` (`packages/uniterra/src/index.js:18`) | `packages/uniterra/src/index.js:48` | `uniterra plugin --profile uniterra add x` | default path of the row; only the exact word acts — the word is not trimmed or case-folded; cross: the launcher owns the `cmdlineArgs` snapshot this row reads (`bin/uniterra` hands the word over untouched) |
| `B03` | `desktop` followed by more words | one `uniterra: the desktop verb takes no arguments; ignoring ["--anything"]` line on stderr, then the verb runs exactly as if no word followed; the words are not forwarded | `if (inner.length > 1) {`, message `ignoring ${JSON.stringify(inner.slice(1))}` (`packages/uniterra/src/index.js:51`) | `packages/uniterra/src/index.js:50` | `uniterra desktop --anything` | the slice is only interpolated into the message; nothing reads it again |
| `B04` | `desktop` without the launcher's profile facts | stderr `the desktop verb needs the launcher's profile facts and this host supplies none, so there is nothing to build from or launch. No desktop window was opened.`, exit 1; no build and no launch | `if (profile === undefined) {` | `packages/uniterra/src/index.js:54` | an embedding host that supplies `cmdlineArgs` but no `profileContext` | `endStart(exit, 1)` at `packages/uniterra/src/index.js:56`; the sentence names no path because there is nothing to name; cross: the launcher owns `profileContext` — `home`, `installAnchor`, and the optional `packageManager` |
| `B05` | `desktop` with profile facts | `runDesktopVerb({ profile })` runs to completion and the start ends with the code it returned: `0` for a launched app that exited 0, the app's own code, or `1` | the three earlier guards turned every other arm away — `if (cmdline === undefined) return` (`packages/uniterra/src/index.js:46`), `if (inner[0] !== VERB) return` (`:48`) and `if (profile === undefined) {` (`:54`) — then `endStart(exit, runDesktopVerb({ profile }))` | `packages/uniterra/src/index.js:59` | `uniterra desktop` in the `uniterra` profile | `endStart` prefers the launcher's `appExit` request and falls back to `process.exitCode` (`packages/uniterra/src/index.js:26`–`:32`); the returned code is the verb's, not the row's; fall-through of B01–B04 |
| `B06` | no checkout to build from | stderr `no checkout carrying scripts/build-vendored-dsh.mjs was found above this bundle or the installation (<anchor>), so there is nothing to build the desktop from. No desktop window was opened.`, exit 1; no build and no launch | `if (repository === undefined) {`, where `locateRepository` returns `undefined` when neither ancestor walk finds both entries (`packages/uniterra/src/repository.js:78`) | `packages/uniterra/src/desktop.js:146` | F6 machine M9 `f6-no-checkout`: a home with the profile but no checkout above it | first question of the verb; `FAILED_EXIT_CODE = 1` (`packages/uniterra/src/desktop.js:28`); the sentence names the anchor so the refusal is diagnosable |
| `B07` | already built | stdout `<detail>; launching it without a build`, no `running <entry>` line, no build child; the launch follows and its code is the exit code | `if (state.built) {`, the arm left when `if (read.kind === 'absent')` (`packages/uniterra/src/build-state.js:150`), `if (read.kind === 'unreadable')` (`:151`), `if (read.record.repository !== repository) {` (`:152`) and `if (missing.length > 0) {` (`:156`) all fall through to `built: true` (`:159`) | `packages/uniterra/src/desktop.js:153` | F6 machine M1 `f6-already-built` boot B: the record boot A wrote plus both artifacts | the printed detail is `B21`'s sentence; delegates to `packages/uniterra/src/build-state.js` for the verdict; this row owns the skip; it is the fall-through of those four guards |
| `B08` | build could not start | the record is deleted, stderr `the desktop build could not start (<entry>): <message>. No desktop window was opened.`, exit 1; no launch | `if (outcome.error !== undefined) {` | `packages/uniterra/src/desktop.js:159` | `runOnTerminal(process.execPath, …)` where the spawn itself fails; F6 `U9` records that no bench sample reaches it | `dropBuildRecord(recordPath)` at `:160` discards its reason, so this sentence makes no claim about a later run; delegates to `packages/uniterra/src/process.js:31` for `error` |
| `B09` | build failed or was interrupted | the record is dropped, stderr `the desktop build failed (exit 1)` or `(signal SIGKILL)` plus `. No desktop window was opened, and the next run builds again.`, and the start ends with the build's 0–255 status, else `1` | `if (outcome.status !== 0) {`, whose code is `if (Number.isInteger(outcome.status) && outcome.status >= 0 && outcome.status < 256) return outcome.status` (`packages/uniterra/src/desktop.js:66`) else `return FAILED_EXIT_CODE` (`:67`) | `packages/uniterra/src/desktop.js:164` | F6 M6 `f6-build-fails` (`exit 1`) and M7 `f6-build-interrupted` (`signal SIGKILL`, exit 1) | `endedAs` words the ending (`:54`–`:57`); `exitCodeOf` returns the child's 0–255 status else `FAILED_EXIT_CODE` (`:66`, `:28`); the sentence tail is `afterFailedBuild` (`:115`–`:119`); a child killed by a signal reports no exit status, so it takes this arm too |
| `B10` | build exited 0 but produced no application | the record is dropped, stderr `the desktop build exited 0 but did not produce the desktop it should have; missing <paths>. No desktop window was opened, and the next run builds again.`, exit 1 | `if (missing.length > 0) {` over `repository.artifacts.filter(artifact => !existsSync(artifact))` | `packages/uniterra/src/desktop.js:169` | F6 M8 `f6-build-leaves-no-artifact`: the entry exits 0 and writes neither `apps/desktop/lib/main.js` nor `apps/desktop-host/lib/index.js` | zero exit is not completion; the required artifacts are `packages/uniterra/src/repository.js:30`–`:33` |
| `B11` | the completion record cannot be written | warning `the desktop build completed, but its completion could not be recorded at <path> (<reason>), so the next run builds again.` on stderr, and the launch proceeds anyway; the exit code is the launch's | `} catch (error) {` around `writeBuildRecord(recordPath, { repository: repository.root, entry: repository.buildEntry, completedAt: now })` | `packages/uniterra/src/desktop.js:175` | `<home>/uniterra` not writable; F6 `U12` records that no sample reaches it | a warning, not a refusal: the build succeeded, so the app is launched; the next run rebuilds because no record exists |
| `B12` | launch through `pnpm` from `PATH` | stdout names `pnpm run start:desktop`, and the child gets this process's environment unchanged | `if (supplied === undefined) return { command: 'pnpm', args: [], env: process.env }` where `supplied = profile.packageManager` | `packages/uniterra/src/desktop.js:130` | the `uniterra` profile launched by `bin/uniterra`, which supplies no `packageManager` | default of the launch command; the build ignores `packageManager` — the build entry resolves its own; cross: the launcher owns `profileContext.packageManager` |
| `B13` | launch through the launcher's package manager | stdout names the supplied command, and the child runs `[...supplied.args, 'run', 'start:desktop']` with `{ ...process.env, ...supplied.env }` | `return { command: supplied.command, args: [...supplied.args], env: { ...process.env, ...supplied.env } }` | `packages/uniterra/src/desktop.js:131` | a packaged application that supplies its bundled `pnpm` | the supplied `args` are a prefix; the verb appends `run` and `LAUNCH_SCRIPT = 'start:desktop'` (`packages/uniterra/src/repository.js:40`) |
| `B14` | the desktop application could not start | stderr `the desktop application could not start (<command>): <message>`, exit 1 | `if (outcome.error !== undefined) {` | `packages/uniterra/src/desktop.js:183` | `pnpm` absent from `PATH`; F6 `U10` records that no sample reaches it | the record is left in place — the build did succeed, so a later run launches without rebuilding |
| `B15` | the launched application ended non-zero | stderr `the desktop application ended with exit <n>` or `signal <sig>`, and the start ends with the app's 0–255 status, else `1` | `if (outcome.status !== 0)` and its message `the desktop application ended with ${endedAs(outcome)}` | `packages/uniterra/src/desktop.js:187` | the user quits the app with a failing code, or it is killed; F6 `U11` records that no sample reaches it | reported, not refused: the record stays, so the next run launches again without a build |
| `B16` | built and launched, exit 0 | the start ends 0; the only verb evidence is `launching the desktop application` plus whatever the app itself printed | the fall-through of `if (outcome.error !== undefined) {` (`packages/uniterra/src/desktop.js:183`) and `if (outcome.status !== 0)` (`:187`): `return exitCodeOf(outcome)` (`:188`) | `packages/uniterra/src/desktop.js:188` | F6 M1/M2 boot A: `outcome: "exited"`, `exitCode: 0` | default of the verb: the fall-through of every guard above, so the app started and exited 0; `spawnSync` waits, so the start cannot end before the app does (`packages/uniterra/src/process.js:31`) |
| `B17` | record absent | `no completed desktop build is recorded at <path>` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'absent'`, produced only by `error?.code === 'ENOENT'` (`packages/uniterra/src/build-state.js:91`) | `packages/uniterra/src/build-state.js:150` | F6 M2 `f6-builds-and-launches` boot A: no `<home>/uniterra/desktop-build.json` | default not-built verdict of a fresh home; the record path is `<home>/uniterra/desktop-build.json` (`:78`) |
| `B18` | record unreadable | `the desktop build record is unusable (<detail>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.kind === 'unreadable'`, produced by a read error other than `ENOENT` (`:92`), invalid JSON (`:98`), a non-object (`:101`) or `if (parsed.schemaVersion !== RECORD_SCHEMA_VERSION)` (`:102`), or a missing or blank `repository`/`entry`/`completedAt` (`:64`–`:70`, `:109`–`:111`) | `packages/uniterra/src/build-state.js:151` | F6 M3 `f6-unreadable-record` (a torn file); a future schema-2 record | `RECORD_SCHEMA_VERSION = 1` (`:21`); F6 `U13` names the un-sampled variants of the same arm; a torn write is never trusted because `writeBuildRecord` renames (`:134`) |
| `B19` | record belongs to another checkout | `the desktop build record at <path> belongs to <other>, not to this checkout (<root>)` becomes `<detail>; building it from this checkout first`, so a build runs | `read.record.repository !== repository` | `packages/uniterra/src/build-state.js:152` | F6 M4 `f6-foreign-record`: two checkouts sharing one Harness home | the record names its checkout (`:13`–`:14`, `:109`); `entry` and `completedAt` are recorded but never compared |
| `B20` | recorded build's artifacts are gone | `the desktop build recorded at <path> is no longer on disk; missing <paths>` becomes `<detail>; building it from this checkout first`, so a build runs | `if (missing.length > 0) {` over `artifacts.filter(path => !existsSync(path))` | `packages/uniterra/src/build-state.js:156` | F6 M5 `f6-recorded-build-gone`: the record is present, `apps/desktop/lib/main.js` deleted | the row that stops a stale record from launching a half-written application; a record alone is not "built" |
| `B21` | built | `the desktop build recorded at <path> is present` is the verdict, and the caller launches without building | the fall-through of `if (read.kind === 'absent')` (`:150`), `if (read.kind === 'unreadable')` (`:151`), `if (read.record.repository !== repository) {` (`:152`) and `if (missing.length > 0) {` (`:156`), ending at `built: true` (`:159`) | `packages/uniterra/src/build-state.js:159` | F6 M1 `f6-already-built`: the record from the previous run plus both artifacts | the verdict behind `B07`; a record plus artifacts, never a record alone; fall-through of the four not-built guards |

Excluded, because the caller cannot tell them apart: `say` and `describe` shape diagnostic text only
(`packages/uniterra/src/desktop.js:35`–`:47`); `endedAs` and `exitCodeOf` are folded into `B09`/`B15`'s
trigger notes (`:54`–`:57`, `:65`–`:68`); `buildEnvironment`'s `PATH` assembly decides which Node a child sees,
and its only observable is `B08`/`B09` (`:82`–`:87`); `locateRepository`'s ancestor walk is a two-start fallback,
not two outcomes, since a linked and a copied bundle resolve to the same root (`repository.js:75`–`:83`);
`readBuildRecord`'s validation steps all land on `B18` (`build-state.js:86`–`:117`); `writeBuildRecord`'s
temporary-file-and-rename is the atomicity invariant (`:129`–`:139`); `endStart`'s two arms deliver the same
code — only the delivery differs — and every launcher this bundle runs under supplies `appExit`
(`packages/uniterra/src/index.js:27`–`:31`, `:49`).

## Selection paths

The plugin row: the mount guard, then the one word.

```mermaid
flowchart TD
  E1(["uniterra desktop — the profile row mounts apply(ctx)<br/>packages/uniterra/src/index.js:44"])
  P01{"!ctx.get('cmdlineArgs')<br/>packages/uniterra/cordis.patch.yml:12"}
  P02{"inner[0] !== VERB<br/>packages/uniterra/src/index.js:48"}
  P03{"inner.length > 1<br/>packages/uniterra/src/index.js:50"}
  P04{"profile === undefined<br/>packages/uniterra/src/index.js:54"}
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

The verb: the build decision, the build, the record, then the launch. `B07`, `B11`, `B12`, and `B13` are
decisions whose outcome is a step that continues, so each is drawn with an outgoing edge into the step it
feeds; each one's terminal is one of `B14`–`B16`.

```mermaid
flowchart TD
  E2(["runDesktopVerb({ profile })<br/>packages/uniterra/src/desktop.js:144"])
  P11{"repository === undefined<br/>packages/uniterra/src/desktop.js:146"}
  P12{"state.built<br/>packages/uniterra/src/desktop.js:153"}
  P13{"outcome.error !== undefined<br/>packages/uniterra/src/desktop.js:159"}
  P14{"outcome.status !== 0<br/>packages/uniterra/src/desktop.js:164"}
  P15{"missing.length > 0<br/>packages/uniterra/src/desktop.js:169"}
  P16{"writeBuildRecord threw<br/>packages/uniterra/src/desktop.js:175"}
  P17{"supplied === undefined<br/>packages/uniterra/src/desktop.js:130"}
  P18{"outcome.error !== undefined<br/>packages/uniterra/src/desktop.js:183"}
  P19{"outcome.status !== 0<br/>packages/uniterra/src/desktop.js:187"}
  B06["B06 no checkout: refusal, exit 1"]
  B07["B07 already built: launch without a build"]
  B08["B08 build could not start: drop the record, exit 1"]
  B09["B09 build failed: drop the record, exit = the build's code"]
  B10["B10 zero exit without the artifacts: drop the record, exit 1"]
  B11["B11 record unwritable: warns, still launches"]
  B12["B12 launch with pnpm from PATH"]
  B13["B13 launch with the launcher's package manager"]
  B14["B14 launch could not start: exit 1"]
  B15["B15 the app ended non-zero: its code, reported"]
  B16["B16 the app exited 0: exit 0"]
  E2 --> P11
  P11 -- "yes" --> B06
  P11 -- "no" --> P12
  P12 -- "yes: record readable, names this checkout, both artifacts present" --> B07
  P12 -- "no: one of the four not-built verdicts, so a build runs" --> P13
  B07 -- "then the launch tail" --> P17
  P13 -- "yes" --> B08
  P13 -- "no" --> P14
  P14 -- "yes" --> B09
  P14 -- "no" --> P15
  P15 -- "yes" --> B10
  P15 -- "no" --> P16
  P16 -- "yes: the warning is printed" --> B11
  P16 -- "no" --> P17
  B11 -- "the launch still runs" --> P17
  P17 -- "yes" --> B12
  P17 -- "no" --> B13
  B12 -- "the launch child runs" --> P18
  B13 -- "the launch child runs" --> P18
  P18 -- "yes" --> B14
  P18 -- "no" --> P19
  P19 -- "yes" --> B15
  P19 -- "no" --> B16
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

## Invariants and traps

- **"Built" is a conjunction, and every missing conjunct is a rebuild.** Absent, unreadable, foreign, or
  artifacts-gone each return `built: false` with its own sentence (`packages/uniterra/src/build-state.js:148`–`:159`).
  Dropping the `existsSync` artifact check launches a half-written application; dropping the record check
  launches after an interrupted build (`:5`–`:10`).
- **The record is written only after the build returned zero and both artifacts exist, and it is deleted on
  every build failure.** The write is `packages/uniterra/src/desktop.js:168`–`:174`; the deletes are the
  direct `dropBuildRecord` at `:160` and `afterFailedBuild` at `:116`, reached from `:165` and `:170`. A new
  failure arm added without the delete leaves a record a later run can trust.
- **The record write is atomic and leaves no temporary file.** `${path}.${pid}.tmp` then `renameSync`
  (`packages/uniterra/src/build-state.js:131`–`:134`); the catch removes the temporary and rethrows
  (`:136`–`:137`). A reader sees the old record or the new one, never a partial one.
- **The record lives in the Harness home, not in the checkout** (`packages/uniterra/src/build-state.js:77`–`:79`),
  so the product writes nothing into the repository or the vendored tree, and two homes on one checkout each
  record their own build — the second rebuilds, which is idempotent.
- **The two child processes run in different directories.** The build runs with `cwd: repository.root`
  (`packages/uniterra/src/desktop.js:158`); the launch runs with `cwd: repository.vendoredRoot` (`:182`).
  Swapping them breaks both: the build entry is repository-root-relative, `start:desktop` is vendored-root-relative.
- **The build runs on the Node that runs the harness, first on `PATH`** (`packages/uniterra/src/desktop.js:84`,
  `:158`): the vendored tree refuses a Node older than 24.9, so a different Node picked up from `PATH` fails the build.
- **Both children own the terminal.** `spawnSync` with `stdio: 'inherit'`
  (`packages/uniterra/src/process.js:31`) captures nothing and waits; an async spawn would let the rest of the
  profile contribute while the application owns the terminal.
- **The verb never calls `process.exit()`.** It returns a code and the row delivers it through `endStart`, which
  uses the launcher's `appExit` request and only falls back to `process.exitCode`
  (`packages/uniterra/src/index.js:26`–`:32`, `:59`).
- **The launch is the vendored tree's own "already built" command, never a rebuild.**
  `<packageManager> run start:desktop` with `LAUNCH_SCRIPT = 'start:desktop'`
  (`packages/uniterra/src/desktop.js:182`, `packages/uniterra/src/repository.js:40`); the verb never
  starts Electron itself.
- **The checkout search starts at this package's own directory, then at the installation anchor**
  (`packages/uniterra/src/repository.js:75`), which is what lets a copied bundle still resolve the checkout
  it was installed from (`:5`–`:9`). Dropping the second start makes a copied bundle refuse with `B06`.
- **`completedAt` is the clock reading taken when the verb was entered, not when the build finished**
  (`packages/uniterra/src/desktop.js:144`, a default parameter evaluated at call time). A long build makes
  the record's timestamp earlier than the artifacts it describes; nothing compares the two.
- **Only the exact first inner word `desktop` acts, and extra words are dropped, not forwarded**
  (`packages/uniterra/src/index.js:18`, `:48`, `:50`–`:52`). `uniterra desktop --flag` runs the verb without
  the flag.
- **The diagnostic prefix is one string in three places** — `export const name = 'uniterra'`
  (`packages/uniterra/src/index.js:15`), a private `const name = 'uniterra'`
  (`packages/uniterra/src/desktop.js:25`), and the row id `uniterra`
  (`packages/uniterra/cordis.patch.yml:10`). Renaming one leaves the other diagnostics unattributable.
- **The row's `name` is the module the profile imports, never a label** (`packages/uniterra/cordis.patch.yml:11`):
  the loader resolves it from the profile directory, so it is the package name — `@uniterra-solutions/uniterra` —
  while the row `id` stays the short `uniterra`. Spelling both short makes the row fail to import
  (`Cannot find package 'uniterra' imported from …/profiles/<name>/`), and the boot then starts with one entry
  unactivated: the models that never assert the verb still pass, which is how it hides.
- **No file lock guards the record** (`packages/uniterra/README.md:111`–`:113`): two racing starts write the
  same bytes, and a start racing another checkout's build can replace the record with the other checkout's name.
  Not enforced.
- **macOS only** (README `:114`–`:115`, PRD `D9`): the verb makes no platform judgement and nothing here branches
  on one. Not enforced.

## Verify

```
node --check packages/uniterra/src/index.js packages/uniterra/src/desktop.js \
  packages/uniterra/src/build-state.js packages/uniterra/src/repository.js \
  packages/uniterra/src/process.js
node testing/flows/F6.harness.mjs   # 10 machines, 19 boots, ~90 s; writes testing/generated/F6.*.json (not committed)
```

`node --check` is the cheapest read-only pass and is what this study ran. The flow model is the command that
exercises the directory: it boots the `uniterra` profile with a stand-in build entry and a stand-in
`start:desktop`, and runs the real `runDesktopVerb` (`testing/flows/F6.md` §3.2). It writes under
`testing/generated/`, so it was not run during the study.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds five modules of one package
under one `main` (`packages/uniterra/package.json:7`), with no nested manifest and no entry of its own.

## Provenance

- generated: `4f5db206b6ba766d495dc7346827de1858bd9cf3` @ `2026-12-02`
- unit: `packages/uniterra` — the `desktop` verb row, mounted only by the `uniterra` profile
  (`manifests/bundled.json:40`, `profiles/uniterra/package.json:20`)
- by: `pdd-study` round `1`
- re-check: `git rev-parse HEAD` against `generated:`, then `git diff --name-only 4f5db206b6ba766d495dc7346827de1858bd9cf3 HEAD -- packages/uniterra`
<!-- study:end -->
