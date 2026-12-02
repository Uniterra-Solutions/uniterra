# scripts — the generators and the gates

<!-- study:begin -->
## Scope

`scripts/` holds the five commands that turn this repository's declarations into a usable Harness
home, and the three gates that refuse a tree the declarations no longer describe. A caller is a
developer terminal (`node scripts/<file>.mjs`, or the shell's own call at `bin/uniterra:62`), and what
it gets is one of: two generated profile manifests (`profiles/<name>/package.json`) from
`manifests/bundled.json`; a Harness home seeded, synced, linked and installed
(`<home>/profiles/<name>/`); a built `vendor/dsh-harness` and a regenerated profile pair; or a
pass/fail exit code from a tree scan. Every command is a Node ESM file that resolves the repository
root from its own URL, never from the working directory, so a run is independent of where the
repository sits. `build-bundled.mjs` is the only writer of a profile; `install-uniterra.mjs` is the
only first-start writer of a home and delegates every installed-list rewrite back to the generator;
`build-vendored-dsh.mjs` is the only entry into the vendored tree's own install and build lifecycle.
The three `check-*.mjs` write nothing, import nothing under test, and decide one verdict per run.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile generator / sync | `node scripts/build-bundled.mjs [--sync --home DIR]` | `scripts/build-bundled.mjs:720` |
| Home installer | `node scripts/install-uniterra.mjs [--home DIR]` (`$DSH_HOME`, else `~/.uniterra`) | `scripts/install-uniterra.mjs:871` |
| Vendored build | `node scripts/build-vendored-dsh.mjs [--no-install] [--host-only]` | `scripts/build-vendored-dsh.mjs:27` |
| Shell-shape gate | `node scripts/check-shell-handover.mjs` | `scripts/check-shell-handover.mjs:988` |
| Vendor-audit gate | `node scripts/check-vendor-audit.mjs` | `scripts/check-vendor-audit.mjs:1292` |
| Bench-monopoly gate | `node scripts/check-bench-monopoly.mjs` | `scripts/check-bench-monopoly.mjs:1706` |

Six invocations, five executables: the first row's two modes share one argv parser and one entry.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | generator: default regeneration, no `--sync` | both `profiles/<name>/package.json` are rendered from the manifest plan: ordered `dsh.profile.bundles`, `dependencies` for third-party members only (`spec ?? version`), `uniterra.bundled` and `uniterra.ownVersions`; only a file whose text changed is written, through a per-run temp and a rename that keeps the old mode; exit 0 | `const sync = flags.has('--sync');` with no `--home` (default: no flag) (`scripts/build-bundled.mjs:729`) | `scripts/build-bundled.mjs:729` | `node scripts/build-bundled.mjs` | the split is `plan.dependencies` (`scripts/build-bundled.mjs:529`) against `plan.notDependencies` (`scripts/build-bundled.mjs:531`); `ownVersions` at `scripts/build-bundled.mjs:521`; temp and mode at `scripts/build-bundled.mjs:565-583` |
| `B02` | generator: `--sync`, nothing to write | an absent installed profile or one whose next text equals the file on disk is left untouched; prints `installed <path>: absent, nothing to update` or `unchanged (<n> bundled, <m> user-installed kept)`; exit 0 | `if (install.absent)` / `if (!install.changed)` (`scripts/build-bundled.mjs:793`, `scripts/build-bundled.mjs:797`) | `scripts/build-bundled.mjs:797` | `node scripts/build-bundled.mjs --sync --home ~/.uniterra` run twice | absent arm at `scripts/build-bundled.mjs:599-601`; `changed` computed at `scripts/build-bundled.mjs:657` |
| `B03` | generator: usage refusal | stderr names the rejected option, pairing, positional or missing home, exits 1; no manifest is read and no file is written | `if (flag !== '--sync' && flag !== '--home')` | `scripts/build-bundled.mjs:725` | `node scripts/build-bundled.mjs --sync-only` | pairing `scripts/build-bundled.mjs:730`, positional `scripts/build-bundled.mjs:733`, missing home `scripts/build-bundled.mjs:741` |
| `B04` | generator: manifest shape refusal | stderr names the manifest and the field, exits 1; the previous profile files stay in place | `if (parsed.schemaVersion !== schemaVersion)` | `scripts/build-bundled.mjs:287` | a manifest with `"schemaVersion": 3` | missing file `scripts/build-bundled.mjs:275`, invalid JSON `scripts/build-bundled.mjs:281`, non-object `scripts/build-bundled.mjs:284`, empty `profiles` `scripts/build-bundled.mjs:296`, duplicate profile name `scripts/build-bundled.mjs:301`, empty `members` `scripts/build-bundled.mjs:308` |
| `B05` | generator: member field refusal | exits 1 naming the member and the unknown or missing field; a package name with surrounding whitespace is refused here too | `if (!memberFields.includes(field))` | `scripts/build-bundled.mjs:326` | a member carrying `"url"` instead of `"source"` | accepted fields `scripts/build-bundled.mjs:112`; missing required field `scripts/build-bundled.mjs:334`; whitespace in `bundle` `scripts/build-bundled.mjs:340` |
| `B06` | generator: unknown origin | exits 1: `"origin" must be "own", "third-party" or "installation"` | `origin === 'own'` and `origin === 'third-party' \|\| origin === 'installation'`, `else` (`scripts/build-bundled.mjs:346`, `scripts/build-bundled.mjs:356`, `scripts/build-bundled.mjs:368`) | `scripts/build-bundled.mjs:368` | `"origin": "forge"` | message at `scripts/build-bundled.mjs:370` |
| `B07` | generator: own member not built yet | prints `not built yet: "<id>" (<bundle>) — this tree carries no package named <bundle> …`; the bundle stays in the profile list, no `ownVersions` entry is written, exit 0 | `if (carried === undefined)` | `scripts/build-bundled.mjs:223` | an own member whose `packages/<bundle>/` has not landed | `ownState = 'not-built'` at `scripts/build-bundled.mjs:224`; reported at `scripts/build-bundled.mjs:765-771`; omission from `ownVersions` at `scripts/build-bundled.mjs:521` |
| `B08` | generator: own version disagreement | exits 1 naming the member, the manifest's version and the package's; no profile is touched | `if (member.version !== carried.version)` | `scripts/build-bundled.mjs:243` | `"version": "0.0.0-workspace"` while `packages/uniterra/package.json` declares `0.19.1` | sentinel with the package on disk `scripts/build-bundled.mjs:237`; package declaring no `version` `scripts/build-bundled.mjs:234` |
| `B09` | generator: unpinned version | exits 1 with `"version" must be one pinned version`; a range, tag, protocol or the `0.0.0-workspace` sentinel never reaches a profile | `if (!pinnedVersion.test(version))` | `scripts/build-bundled.mjs:363` | `"version": "^1.85.1"` on `dshmarket` | shape regex `scripts/build-bundled.mjs:98`; the sentinel is refused first for non-own origins `scripts/build-bundled.mjs:357`; own arm `scripts/build-bundled.mjs:350` |
| `B10` | generator: source rule | exits 1 unless a third-party member carries an `https://` source; a `source` on an own or installation member is refused rather than ignored | `if (!/^https:\/\/\S+$/.test(source))` | `scripts/build-bundled.mjs:376` | `"source": "github.com/dsh-market/dsh-market"` | source on a non-third-party member `scripts/build-bundled.mjs:379`; required before the URL test `scripts/build-bundled.mjs:375` |
| `B11` | generator: spec rule | exits 1 unless `spec` is `github:<owner>/<repo>#<40-hex>` and the member is third-party; when it is present it becomes the dependency value instead of the bare version | `if (!pinnedGitSpec.test(spec))` | `scripts/build-bundled.mjs:394` | `"spec": "github:Uniterra-Solutions/pdd-software-development#main"` | shape regex `scripts/build-bundled.mjs:106`; spec on a non-third-party member `scripts/build-bundled.mjs:387`; `spec ?? version` at `scripts/build-bundled.mjs:548` |
| `B12` | generator: duplicate identity | exits 1 naming both members | `if (seenOrders.has(entry.order))` | `scripts/build-bundled.mjs:432` | two members with `"order": 60` | non-integer order `scripts/build-bundled.mjs:402`, duplicate id `scripts/build-bundled.mjs:423`, duplicate bundle `scripts/build-bundled.mjs:426` |
| `B13` | generator: profile composition | exits 1 when a declared profile has no member, does not list the base layer, does not put it first, does not list the startup check, or puts it anywhere but second | `if (ordered[1].id !== startup.id)` | `scripts/build-bundled.mjs:491` | `desktop` listing `dshmarket` before `startup-check` | empty profile `scripts/build-bundled.mjs:473`, base missing `scripts/build-bundled.mjs:476`, base not first `scripts/build-bundled.mjs:479`, startup missing `scripts/build-bundled.mjs:485`; base identity `scripts/build-bundled.mjs:449` and carrier `scripts/build-bundled.mjs:457`; startup resolution `scripts/build-bundled.mjs:465` |
| `B14` | generator: `--sync` change | bundles the manifest no longer carries leave `dsh.profile.bundles` and `dependencies`; their package directories are deleted before the manifest is written; bundles the user installed stay; a stale own or installation dependency entry is pruned; prints `added […]`, `removed […]`, `pruned […]` and `N user-installed kept` | `const dropped = removeDroppedPackages(dirname(install.path), install.removed);` | `scripts/build-bundled.mjs:807` | delete the `desktop-pet` member from the manifest, then `--sync` a home that has it | `removed`/`keptUser`/`pruned` `scripts/build-bundled.mjs:625-631`; delete before write `scripts/build-bundled.mjs:804-808`; a failed removal leaves the manifest as it was `scripts/build-bundled.mjs:707-714`; a name escaping `node_modules` is refused `scripts/build-bundled.mjs:677` |
| `B15` | installer: usage refusal | stderr names the rejected option, exits 1; nothing under the home is read or written | `if (argument !== '--home')` | `scripts/install-uniterra.mjs:875` | `node scripts/install-uniterra.mjs --sync` | missing value `scripts/install-uniterra.mjs:879`, repeated flag `scripts/install-uniterra.mjs:883` |
| `B16` | installer: which home | the home is `--home`, else a non-blank `$DSH_HOME` (what `bin/uniterra` exports), else `~/.uniterra` — this product's own home, never the `~/.dsh` an independently installed dsh owns; a leading `~` expands and the result is absolute; prints `home: <abs>` | `const selected = fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : join(homedir(), homeDirName);` | `scripts/install-uniterra.mjs:393` | `DSH_HOME=/tmp/h node scripts/install-uniterra.mjs` | explicit arm `scripts/install-uniterra.mjs:391`; `~` expansion `scripts/install-uniterra.mjs:377-381`; default name `scripts/install-uniterra.mjs:167` |
| `B17` | installer: path shape | exits 1 before the first write when the home or a profile path exists as a non-directory | `if (existsSync(home) && !statSync(home).isDirectory())` | `scripts/install-uniterra.mjs:642` | `--home` pointing at a regular file | profile path `scripts/install-uniterra.mjs:647`; both checked before any plan runs `scripts/install-uniterra.mjs:652-667` |
| `B18` | installer: create a missing profile | writes the generated `profiles/<name>/package.json` verbatim and, where absent, `cordis.patch.yml` (an empty patch array) and `pnpm-workspace.yaml` (hoisted linker); prints `profiles/<name>: created … (N bundles), seeded …` | `writeFileSync(plan.manifest, plan.source.text);` under `if (plan.installed)` false (`scripts/install-uniterra.mjs:681`) | `scripts/install-uniterra.mjs:687` | a home with no `profiles/uniterra/` | seeding `scripts/install-uniterra.mjs:436-452`; templates `scripts/install-uniterra.mjs:141`, `scripts/install-uniterra.mjs:156`; generated source read `scripts/install-uniterra.mjs:322-339` |
| `B19` | installer: sync delegation | shells `node scripts/build-bundled.mjs --sync --home <home>`; a non-zero exit aborts and removes what this run created; prints a line for each profile whose list the sync rewrote | `const sync = spawnSync(process.execPath, [generatorPath, '--sync', '--home', home], { stdio: 'inherit' });` | `scripts/install-uniterra.mjs:704` | an installed profile whose `dsh.profile.bundles` differs from the manifest | failure `scripts/install-uniterra.mjs:705-714`; rewritten profiles `scripts/install-uniterra.mjs:715-718`; the generator owns every rewrite `scripts/install-uniterra.mjs:21-24` |
| `B20` | installer: link conflict | exits 1 before the first write, listing every occupied path and why it is not that bundle; nothing is created | `if (conflicts.length > 0)` | `scripts/install-uniterra.mjs:672` | `node_modules/@uniterra-solutions/uniterra` is a regular file | conflict arms at `scripts/install-uniterra.mjs:600`, `scripts/install-uniterra.mjs:607`, `scripts/install-uniterra.mjs:619` |
| `B21` | installer: create or replace an own link | `node_modules/<bundle>` becomes a symlink to the absolute `packages/<bundle>`; a stale link is unlinked first; the target is verified through `realpath` and a mismatch aborts; prints `linked […]` or `relinked […]` | `symlinkSync(link.packageDir, link.path);` | `scripts/install-uniterra.mjs:791` | a fresh home whose own bundles are not linked | replace unlink `scripts/install-uniterra.mjs:785`; absolute-target reason `scripts/install-uniterra.mjs:788-790`; verification `scripts/install-uniterra.mjs:797-800` |
| `B22` | installer: already resolvable | a path that already resolves to the repository package prints `already linked […]`; a path holding the same-name package from elsewhere prints `resolvable elsewhere […]`; neither is written | `if (packageDir !== undefined && realpathSync(target) === realpathSync(packageDir))` | `scripts/install-uniterra.mjs:609` | rerun over a home the installer already linked | present-other `scripts/install-uniterra.mjs:612`, `scripts/install-uniterra.mjs:616`; printed `scripts/install-uniterra.mjs:828-829` |
| `B23` | installer: dangling link or absent package | a dangling link under `packages/` is unlinked (`removed a dangling link […]`); an own bundle this tree does not carry is reported as `own bundles this tree does not carry yet (skipped, not faked)`; neither fails the run | `if (!existsSync(target))` | `scripts/install-uniterra.mjs:598` | rename `packages/uniterra` away and rerun | remove-dangling `scripts/install-uniterra.mjs:603`; skip `scripts/install-uniterra.mjs:593`; summary `scripts/install-uniterra.mjs:838-843`; exit still 0 `scripts/install-uniterra.mjs:868` |
| `B24` | installer: no repair of an installed profile | on a profile that was already installed, a missing declared bundle runs no install; prints `already installed; N declared bundle(s) missing; not repaired, the startup check will refuse (missing: …)` and the run still exits 0 | `if (plan.installed)` | `scripts/install-uniterra.mjs:742` | delete `node_modules/dshmarket` from an installed profile and rerun | only `firstInstalls` are installed `scripts/install-uniterra.mjs:726`; summary `scripts/install-uniterra.mjs:858-863`; the rule (`REQ-F-F4-1`) `scripts/install-uniterra.mjs:43-48` |
| `B25` | installer: the host's install command | a created profile with missing declared bundles runs `pnpm install` in the profile directory for `desktop`, and `dsh plugin --profile <name> install` with `DSH_HOME` set for the others; prints the command, then `first install put N declared bundle(s) on disk; every declared bundle resolves` | `const reserved = launcherReservedProfiles.has(plan.name);` | `scripts/install-uniterra.mjs:549` | a fresh home with both profiles created | command choice `scripts/install-uniterra.mjs:550-552`; spawns `scripts/install-uniterra.mjs:558-563`; created profile with nothing missing `scripts/install-uniterra.mjs:754-758` |
| `B26` | installer: no launcher on PATH | `[install] profile-install-failed: …`, exit 1, no rollback; no declared bundle is installed | `if (launcher === undefined)` | `scripts/install-uniterra.mjs:730` | `dsh` not on `PATH` and a created profile missing its bundles | probe `scripts/install-uniterra.mjs:524-534`; message `scripts/install-uniterra.mjs:731-736` |
| `B27` | installer: first install failed | `[install] profile-install-failed: …`, exit 1, the seeded profile is kept (no rollback), and the command that finishes the install is printed | `if (result.error !== undefined)` | `scripts/install-uniterra.mjs:564` | pnpm exits 1 during the first install | non-zero exit `scripts/install-uniterra.mjs:570`; bundles still missing `scripts/install-uniterra.mjs:762-767`; no-rollback rationale `scripts/install-uniterra.mjs:185-201` |
| `B28` | installer: rollback | a failure removes this run's links, then files, then directories, newest first, and prints `rolled back N link(s), N file(s) and N director(ies)`; a directory holding content this run did not create is kept | `for (const path of [...created.links].reverse())` | `scripts/install-uniterra.mjs:212` | a failure while creating the second profile after the first was written | files `scripts/install-uniterra.mjs:220`, directories `scripts/install-uniterra.mjs:228`, `ENOTEMPTY` kept `scripts/install-uniterra.mjs:235`; called from `abort` `scripts/install-uniterra.mjs:173` |
| `B29` | vendored build: no flags | runs `pnpm install --frozen-lockfile` then `pnpm run build` in `vendor/dsh-harness`, requires `apps/cli/lib/bin.js`, prints `vendored CLI ready` and the CLI's `--version` output when the probe answers, then regenerates the profiles; exit 0 | absence of `--no-install` and `--host-only` (`scripts/build-vendored-dsh.mjs:70`, `scripts/build-vendored-dsh.mjs:74`) | `scripts/build-vendored-dsh.mjs:74` | `node scripts/build-vendored-dsh.mjs` | this row is the `else` arm of the `--host-only` guard at `scripts/build-vendored-dsh.mjs:74`; the `--no-install` gate is `scripts/build-vendored-dsh.mjs:70`; steps `scripts/build-vendored-dsh.mjs:57-68`, `scripts/build-vendored-dsh.mjs:80-84`, `scripts/build-vendored-dsh.mjs:99-105` |
| `B30` | vendored build: `--no-install` | the install step is skipped and the chosen build runs against the current `node_modules`; a missing install then surfaces as a build failure | `if (!args.has('--no-install'))` (false) | `scripts/build-vendored-dsh.mjs:70` | `node scripts/build-vendored-dsh.mjs --no-install` | default install arm `scripts/build-vendored-dsh.mjs:71` |
| `B31` | vendored build: `--host-only` | runs `pnpm run build:lib:host` instead of `pnpm run build`, so no artifacts and no aggregate checks; the CLI check and the profile regeneration still run | `if (args.has('--host-only'))` | `scripts/build-vendored-dsh.mjs:74` | `node scripts/build-vendored-dsh.mjs --host-only` | full build `scripts/build-vendored-dsh.mjs:77` |
| `B32` | vendored build: preflight refusal | `vendor/dsh-harness not found …` or `requires Node >= 24.9.0 …`, exit 1 before any pnpm call | `if (!existsSync(join(vendoredRoot, 'package.json')))` | `scripts/build-vendored-dsh.mjs:43` | running under Node 22 while `.nvmrc` says `24.21.0` | Node comparison `scripts/build-vendored-dsh.mjs:34-41`, message `scripts/build-vendored-dsh.mjs:47-55`, minimum `scripts/build-vendored-dsh.mjs:22` |
| `B33` | vendored build: delegated step failure | the failing pnpm step prints its own output through inherited stdio, then `[vendor-dsh] <description> failed (exit N)`, exit 1; no later step runs | `if (result.status !== 0)` | `scripts/build-vendored-dsh.mjs:64` | `pnpm install --frozen-lockfile` against a modified lockfile | `CI=1` set for every step `scripts/build-vendored-dsh.mjs:61`; description printed first `scripts/build-vendored-dsh.mjs:58` |
| `B34` | vendored build: no CLI after the build | exits 1 naming `vendor/dsh-harness/apps/cli/lib/bin.js`; a CLI that exists but fails `--version` only prints `cli --version did not run; inspect the build output above.` | `if (!existsSync(cliEntry))` | `scripts/build-vendored-dsh.mjs:80` | `--host-only` in a tree whose CLI has never been built | entry `scripts/build-vendored-dsh.mjs:26`; probe `scripts/build-vendored-dsh.mjs:86-94` |
| `B35` | vendored build: profile regeneration | after a successful build runs `node scripts/build-bundled.mjs`; a non-zero exit prints `node scripts/build-bundled.mjs failed (exit N)` and fails the run | `if (bundled.status !== 0)` | `scripts/build-vendored-dsh.mjs:104` | a deleted `manifests/bundled.json` | invocation `scripts/build-vendored-dsh.mjs:99-103` |
| `B36` | shell gate: declared executable | exits 1 naming `package.json:<line>` unless `bin.uniterra` is exactly `bin/uniterra`; the shell is not read | `if (declared !== declaredBin)` | `scripts/check-shell-handover.mjs:281` | `"uniterra": "bin/other"` | constants `scripts/check-shell-handover.mjs:54-59`; line lookup `scripts/check-shell-handover.mjs:252-260`; missing shell `scripts/check-shell-handover.mjs:908-909` |
| `B37` | shell gate: one sync, before every handover | exits 1 for no `node …/install-uniterra.mjs`, for a second one, or for a handover reachable before the first sync; every violation is printed with its line | `if (installers.length === 0)` | `scripts/check-shell-handover.mjs:929` | moving the `node … install-uniterra.mjs` line below the `exec dsh` | second sync `scripts/check-shell-handover.mjs:932-934`; order `scripts/check-shell-handover.mjs:796-814`; branches counted once `scripts/check-shell-handover.mjs:777-791` |
| `B38` | shell gate: handover shape and count | exits 1 when the handover is not `exec` of `dsh` (`handover-not-exec`, `handover-not-launcher`) or when one execution path hands over more than once (`handover-count`); mutually exclusive arms count once | `if (argv[0].value === 'exec')` | `scripts/check-shell-handover.mjs:659` | `dsh --profile uniterra` written without `exec` | launcher test `scripts/check-shell-handover.mjs:208-210`; not-launcher `scripts/check-shell-handover.mjs:667-672`; not-exec `scripts/check-shell-handover.mjs:676-683`; count `scripts/check-shell-handover.mjs:938-949` |
| `B39` | shell gate: profile target | exits 1 when `--profile` is missing, empty, or names no directory under `profiles/`; a variable assigned a bare literal is resolved first | `if (operand === undefined \|\| !isProfileName(operand.value))` | `scripts/check-shell-handover.mjs:561` | `--profile uniterraa` | `=` form `scripts/check-shell-handover.mjs:572-581`; variable pattern `scripts/check-shell-handover.mjs:86`; assignments `scripts/check-shell-handover.mjs:221-230`; profile set `scripts/check-shell-handover.mjs:243-250` |
| `B40` | shell gate: an application launch or a third command | exits 1 for `node` other than `…/install-uniterra.mjs` (`application-launch`), any program in `applicationStarters` (`npx`, `npm`, `pnpm`, `sh`, `electron`, …), or any other working command (`third-command`); plumbing (`set`, `[`, `readlink`, `cd`, `pwd`, `echo`, `exit`, …) is tolerated and counted | `if (applicationStarters.has(programName))` | `scripts/check-shell-handover.mjs:721` | `pnpm dev` before the handover | node `scripts/check-shell-handover.mjs:708-719`; plumbing set `scripts/check-shell-handover.mjs:63-69`; third command `scripts/check-shell-handover.mjs:738-742`; comments and heredoc bodies `scripts/check-shell-handover.mjs:824-903` |
| `B41` | shell gate: pass | prints the read file, each sync and handover line with its number, the tolerated plumbing count, and `ok … one bundled sync (line N), one handover per run (1 of 3 mutually exclusive arms), no application launch`; exit 0 | `if (violations.length > 0) {` (does not fire) | `scripts/check-shell-handover.mjs:951` | the current `bin/uniterra` | the pass row is the fall-through of the `violations.length > 0` guard; output `scripts/check-shell-handover.mjs:960-985`; verified run: home on line 39, sync on line 62, 3 handover arms, 1 per run |
| `B42` | vendor audit: pass | prints `vendor-audit: PASS` with the ledger, pin, archive, SHA-256 and each read's evidence; exit 0 | `'vendor-audit: PASS',` (the absence is relative to `ruleViolation` at `scripts/check-vendor-audit.mjs:141`) | `scripts/check-vendor-audit.mjs:1268` | the current tree | the verdict line is the boundary the absence is relative to; any `AuditFailure` (rule `scripts/check-vendor-audit.mjs:141`, instrument `scripts/check-vendor-audit.mjs:150`) is caught at `scripts/check-vendor-audit.mjs:1295-1298`; report lines `scripts/check-vendor-audit.mjs:1267-1285`; verified run: 2 exceptions, 13 symlinks, 10 executables, 30 + 391 `AGENTS.md`, 3 table rows |
| `B43` | vendor audit: the audit cannot be performed | `vendor-audit: FAIL (<reason>)`, detail lines, exit 2 — a skipped audit is never reported as a pass | `throw instrumentFailure('upstream-unavailable', [` | `scripts/check-vendor-audit.mjs:540` | no network and no verified archive cached | tool `scripts/check-vendor-audit.mjs:168`; ledger `scripts/check-vendor-audit.mjs:229`; unrecognized audit output `scripts/check-vendor-audit.mjs:917`; exit code `scripts/check-vendor-audit.mjs:1298` |
| `B44` | vendor audit: read 0, install/build state present | fails by name with up to ten sample files when `node_modules/` or `.dsh-build/` exists anywhere under `vendor/dsh-harness` | `if (found.length > 0)` | `scripts/check-vendor-audit.mjs:752` | `pnpm install` run inside `vendor/dsh-harness` | excluded names taken from the ledger `scripts/check-vendor-audit.mjs:748-750`; sampling `scripts/check-vendor-audit.mjs:721-734` |
| `B45` | vendor audit: read 1, an unrecorded or missing difference | fails with the itemized path when the dry run reports a difference outside the ledger's two recorded entries, or when a recorded entry is no longer reported | `if (unrecorded.length > 0)` | `scripts/check-vendor-audit.mjs:956` | a hand-edited file under `vendor/dsh-harness/packages/…/src/` | missing recorded entry `scripts/check-vendor-audit.mjs:964`; the recorded invocation is executed, not paraphrased `scripts/check-vendor-audit.mjs:289-356`; non-dry-run refusal `scripts/check-vendor-audit.mjs:327` |
| `B46` | vendor audit: read 1b/1c, the `package.json` exception | fails unless the byte difference is exactly one line, that line is `postinstall`, and the JSON difference is only the `scripts.postinstall` leaf carrying the ledger's two values | `if (differing.length !== 1)` | `scripts/check-vendor-audit.mjs:1062` | reformatting `vendor/dsh-harness/package.json` | JSON level `scripts/check-vendor-audit.mjs:1131-1139`; duplicate `postinstall` line `scripts/check-vendor-audit.mjs:1096`; recorded values `scripts/check-vendor-audit.mjs:467-481` |
| `B47` | vendor audit: read 2, an upstream-owned `AGENTS.md` changed | fails when any of the archive's 30 upstream-owned `AGENTS.md` differs between the import commit and `HEAD`, or between `HEAD` and the working tree | `if (committedLines.length > 0)` | `scripts/check-vendor-audit.mjs:1227` | editing `vendor/dsh-harness/AGENTS.md` | working tree `scripts/check-vendor-audit.mjs:1238`; import-commit resolution `scripts/check-vendor-audit.mjs:1164-1183`; archive count `scripts/check-vendor-audit.mjs:1205` |
| `B48` | vendor audit: read 3/4, symlink or executable-bit drift | fails naming the path when a symlink target or an executable bit differs from the archive | `if (differences.length > 0)` | `scripts/check-vendor-audit.mjs:799` | retargeting a symlink the archive carries | modes `scripts/check-vendor-audit.mjs:816-839`; tree walk `scripts/check-vendor-audit.mjs:658-675` |
| `B49` | vendor audit: read 5/6, the study class or the divergence table | fails when the tree adds an `AGENTS.md` outside the archive's 30 and the five recorded globs, when the upstream-absent count is not 391, or when the divergence table is not 3 rows whose paths and study globs are the measured ones | `if (unmeasured.length > 0)` | `scripts/check-vendor-audit.mjs:871` | adding `vendor/dsh-harness/scripts/AGENTS.md` | count `scripts/check-vendor-audit.mjs:878`; table rows `scripts/check-vendor-audit.mjs:422`, paths `scripts/check-vendor-audit.mjs:436`, globs `scripts/check-vendor-audit.mjs:451` |
| `B50` | bench gate: pass | prints the bench entry's exports, each harness with its line count and `takeSample` call count, each permitted destination with its resolution, `violations: 0`, `RESULT: PASS`; exit 0 | `violations.length === 0` | `scripts/check-bench-monopoly.mjs:1701` | the current tree | output `scripts/check-bench-monopoly.mjs:1669-1702`; verified run: 7 harnesses read, 0 violations |
| `B51` | bench gate: the application is started or stopped | a violation at the importing or loading line (`child_process` in any form, `getBuiltinModule`/`createRequire` of it) and at every `spawn`/`exec`/`fork`/`kill` call or `SIGTERM`/`SIGKILL` literal | `if (/^(?:node:)?child_process$/.test(binding.specifier))` | `scripts/check-bench-monopoly.mjs:1463` | `import { spawn } from 'node:child_process'` in a harness | loaders `scripts/check-bench-monopoly.mjs:1263-1310`; process calls `scripts/check-bench-monopoly.mjs:1546-1556`; signals `scripts/check-bench-monopoly.mjs:1553` |
| `B52` | bench gate: a scratch directory of its own | a violation at every `mkdtemp*`, `createScratch`, `makeScratchDir` or `makeTemporaryRoot` call, whatever its argument | `for (const entry of expandedNames(SCRATCH_CALLS, aliases))` | `scripts/check-bench-monopoly.mjs:1520` | `mkdtempSync(join(tmpdir(), 'x-'))` in a harness | names `scripts/check-bench-monopoly.mjs:80-87`; alias expansion `scripts/check-bench-monopoly.mjs:601-610` |
| `B53` | bench gate: a destination that resolves outside the two permitted roots | a `mkdir`/`writeFile*`/`rm*` whose first argument resolves under `testing/generated/**` (writes only) or to `machine.root`/`machine.home` is printed as a check; a relative path, `$TMPDIR`, `~`, `$ENV`, an unresolved expression, or a delete under `testing/generated` is a violation naming the expression and its resolution | `if (head.sym === 'scratch')` | `scripts/check-bench-monopoly.mjs:1356` | `writeFileSync('../fixture.json', …)` in a harness | resolution `scripts/check-bench-monopoly.mjs:1070-1182`; deny arms `scripts/check-bench-monopoly.mjs:1359-1378`; call sites `scripts/check-bench-monopoly.mjs:1526-1598` |
| `B54` | bench gate: the sampling contract | a violation when the harness imports a bench-internal module other than `testing/bench/index.mjs` and `lib/bundled-manifest.mjs`, does not import `takeSample` from the entry, or imports it and never calls it | `if (namedSampling.length === 0 && namespaces.length === 0)` | `scripts/check-bench-monopoly.mjs:1513` | a harness importing `../bench/lib/machine.mjs` | forbidden import `scripts/check-bench-monopoly.mjs:1466`; entry export check `scripts/check-bench-monopoly.mjs:1618`; imported but uncalled `scripts/check-bench-monopoly.mjs:1515` |
| `B55` | bench gate: a missing flow identity | a violation for each of `F1`–`F7` with no harness read, and for each `F*.md` whose `F*.harness.*` is missing | `if (records.some(record => harness.test(record.file.split('/').pop()))) continue;` | `scripts/check-bench-monopoly.mjs:1660` | deleting `testing/flows/F7.harness.mjs` | spec side `scripts/check-bench-monopoly.mjs:1648-1656`; the seven identities `scripts/check-bench-monopoly.mjs:77`; message `scripts/check-bench-monopoly.mjs:1664` |
| `B56` | shell gate: the home the product owns | exits 1 when the shell declares no `DSH_HOME` (`home-isolation`, reported at line 0), when the declaration is not `${DSH_HOME:-<dir>}`, when its default names `~/.dsh`, when it is never exported, or when the export follows the bundled sync; each refusal names the declaration it read | absence of `homeDeclarations[0]` in `judgeHome` (`scripts/check-shell-handover.mjs:103`) | `scripts/check-shell-handover.mjs:103` | the four controls run against `bin/uniterra`: no declaration, `~/.dsh`, a plain assignment, an export after the sync | declarations recorded at `scripts/check-shell-handover.mjs:228` and `:731`; declared default pattern `:95`; judged from `main` at `:949`; `dsh` resolves `$DSH_HOME` first (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:135`), which is why the shell must supply one |

Conditionals read but not rowed are listed in **Not inventoried** at the end, each with its reason.

## Selection paths

The generator and the three gates are single-pass command flows, so each has one graph. The installer
and the vendored build are *phase pipelines*: a run performs several phases in order, and each phase
has its own selection, so their graphs branch from one entry node with an edge per phase rather than
pretending one predicate decides the whole run. The three gates collect **every** violation rather
than stopping at the first, so their graphs fan out from the entry at each rule and carry the pass row
off the final "no violation" predicate; a "fires" edge is one rule's refusal, and several can fire in
one run.

```mermaid
flowchart TD
  E1(["node scripts/build-bundled.mjs [--sync --home DIR]"])
  P11{"flag is --sync or --home, paired, one DIR?<br/>scripts/build-bundled.mjs:725"}
  P12{"schemaVersion 2, profiles and members non-empty?<br/>scripts/build-bundled.mjs:287"}
  P13{"every member field known, required fields present?<br/>scripts/build-bundled.mjs:326"}
  P14{"origin is own, third-party or installation?<br/>scripts/build-bundled.mjs:368"}
  P15{"origin == 'own'?<br/>scripts/build-bundled.mjs:346"}
  P16{"packages/bundle/package.json exists?<br/>scripts/build-bundled.mjs:223"}
  P17{"manifest version == package version?<br/>scripts/build-bundled.mjs:243"}
  P18{"one pinned x.y.z version?<br/>scripts/build-bundled.mjs:363"}
  P19{"source is an https URL?<br/>scripts/build-bundled.mjs:376"}
  P20{"spec, when present, is a github 40-hex pin?<br/>scripts/build-bundled.mjs:394"}
  P21{"no duplicate id, bundle or load order?<br/>scripts/build-bundled.mjs:432"}
  P22{"each profile non-empty, base first, startup second?<br/>scripts/build-bundled.mjs:491"}
  P23{"--sync and --home given?<br/>scripts/build-bundled.mjs:729"}
  P24{"rendered text differs from profiles/name/package.json?<br/>scripts/build-bundled.mjs:778"}
  P25{"rendered text differs from the installed manifest?<br/>scripts/build-bundled.mjs:797"}
  B01["B01 regenerate both profiles; write only what changed"]
  B02["B02 sync: absent or unchanged, nothing written"]
  B03["B03 usage refusal, exit 1"]
  B04["B04 manifest shape refusal, exit 1"]
  B05["B05 member field refusal, exit 1"]
  B06["B06 unknown origin refusal, exit 1"]
  B07["B07 own member not built yet: reported, no version"]
  B08["B08 own version disagreement, exit 1"]
  B09["B09 unpinned or ranged version, exit 1"]
  B10["B10 source rule refusal, exit 1"]
  B11["B11 spec rule refusal, exit 1"]
  B12["B12 duplicate id, bundle or order, exit 1"]
  B13["B13 profile composition refusal, exit 1"]
  B14["B14 sync: prune dropped bundles, then rewrite"]
  E1 --> P11
  P11 -- "no" --> B03
  P11 -- "yes" --> P12
  P12 -- "no" --> B04
  P12 -- "yes" --> P13
  P13 -- "no" --> B05
  P13 -- "yes" --> P14
  P14 -- "no" --> B06
  P14 -- "yes" --> P15
  P15 -- "yes" --> P16
  P15 -- "no" --> P18
  P16 -- "no" --> B07
  P16 -- "yes" --> P17
  P17 -- "no" --> B08
  P17 -- "yes" --> P21
  P18 -- "no" --> B09
  P18 -- "yes" --> P19
  P19 -- "no" --> B10
  P19 -- "yes" --> P20
  P20 -- "no" --> B11
  P20 -- "yes" --> P21
  P21 -- "no" --> B12
  P21 -- "yes" --> P22
  P22 -- "no" --> B13
  P22 -- "yes" --> P23
  P23 -- "no: regenerate profiles/" --> P24
  P24 -- "yes: write" --> B01
  P24 -- "no: unchanged" --> B01
  P23 -- "yes" --> P25
  P25 -- "yes: prune, then write" --> B14
  P25 -- "no: absent or unchanged" --> B02
```

```mermaid
flowchart TD
  E2(["node scripts/install-uniterra.mjs [--home DIR]"])
  P21{"phase 1: arg is --home with one DIR?<br/>scripts/install-uniterra.mjs:875"}
  P22{"phase 1: --home, else DSH_HOME, else ~/.uniterra<br/>scripts/install-uniterra.mjs:393"}
  P23{"phase 1: home and profile paths are directories?<br/>scripts/install-uniterra.mjs:642"}
  P24{"phase 1: any own-bundle path owned by a non-package?<br/>scripts/install-uniterra.mjs:672"}
  P25{"phase 2: profile manifest absent?<br/>scripts/install-uniterra.mjs:681"}
  P26{"phase 2: --sync exit 0?<br/>scripts/install-uniterra.mjs:704"}
  P27{"phase 3: created by this run?<br/>scripts/install-uniterra.mjs:742"}
  P28{"phase 3: declared bundle missing on an installed profile?<br/>scripts/install-uniterra.mjs:742"}
  P29{"phase 3: declared bundle missing on the created profile?<br/>scripts/install-uniterra.mjs:754"}
  P30{"phase 3: dsh launcher answers -V?<br/>scripts/install-uniterra.mjs:730"}
  P31{"phase 3: launcher-reserved desktop profile?<br/>scripts/install-uniterra.mjs:549"}
  P32{"phase 3: host install exit 0 and every declared bundle resolves?<br/>scripts/install-uniterra.mjs:564"}
  P33{"phase 4: path under node_modules exists?<br/>scripts/install-uniterra.mjs:590"}
  P34{"phase 4: this tree carries the package?<br/>scripts/install-uniterra.mjs:592"}
  P35{"phase 4: node is a symlink?<br/>scripts/install-uniterra.mjs:596"}
  P36{"phase 4: link target resolves?<br/>scripts/install-uniterra.mjs:598"}
  P37{"phase 4: directory declares this bundle?<br/>scripts/install-uniterra.mjs:614"}
  P38{"phase 4: target declares this bundle and resolves to packages/bundle?<br/>scripts/install-uniterra.mjs:606"}
  P39{"phase 5: a step failed after this run created paths?<br/>scripts/install-uniterra.mjs:173"}
  B15["B15 usage refusal, exit 1"]
  B16["B16 chosen home: --home, DSH_HOME, ~/.uniterra"]
  B17["B17 home or profile path is not a directory, exit 1"]
  B18["B18 created from profiles/name/package.json, two files seeded"]
  B19["B19 installed lists rewritten by build-bundled --sync"]
  B20["B20 link path owned by a non-package, exit 1"]
  B21["B21 create or replace the symlink, realpath verified"]
  B22["B22 already linked or resolvable elsewhere, untouched"]
  B23["B23 dangling link removed; absent package skipped"]
  B24["B24 installed profile: missing bundle not repaired, exit 0"]
  B25["B25 first install: pnpm install or dsh plugin install"]
  B26["B26 no launcher on PATH: profile-install-failed, exit 1"]
  B27["B27 first install failed: profile kept, exit 1"]
  B28["B28 rollback of what this run created"]
  E2 -- "phase 1: argv and home" --> P21
  P21 -- "no" --> B15
  P21 -- "yes" --> P23
  E2 -- "phase 1: which home" --> P22
  P22 -- "--home" --> B16
  P22 -- "DSH_HOME, else ~/.uniterra" --> B16
  P23 -- "no" --> B17
  P23 -- "yes" --> P24
  P24 -- "yes" --> B20
  P24 -- "no: phase 2" --> P25
  P25 -- "yes: created and seeded" --> B18
  P25 -- "no: left to the generator" --> P26
  P26 -- "non-zero: rolled back" --> B19
  P26 -- "zero" --> B19
  E2 -- "phase 3: dependencies" --> P27
  P27 -- "no" --> P28
  P28 -- "missing" --> B24
  P28 -- "none missing" --> B24
  P27 -- "yes" --> P29
  P29 -- "none missing: no install run" --> B25
  P29 -- "missing" --> P30
  P30 -- "no" --> B26
  P30 -- "yes" --> P31
  P31 -- "yes: pnpm install in the profile" --> B25
  P31 -- "no: dsh plugin install" --> B25
  E2 -- "phase 3: the install exits" --> P32
  P32 -- "no: no rollback" --> B27
  E2 -- "phase 4: own-bundle links" --> P33
  P33 -- "no" --> P34
  P34 -- "yes: create or replace" --> B21
  P34 -- "no: skipped, not faked" --> B23
  P33 -- "yes" --> P35
  P35 -- "no" --> P37
  P37 -- "yes: present or present-other" --> B22
  P37 -- "no" --> B20
  P35 -- "yes" --> P36
  P36 -- "no: dangling" --> B23
  P36 -- "yes" --> P38
  P38 -- "yes: present" --> B22
  P38 -- "no: present-other" --> B22
  E2 -- "phase 5: failure" --> P39
  P39 -- "yes" --> B28
```

```mermaid
flowchart TD
  E3(["node scripts/build-vendored-dsh.mjs [--no-install] [--host-only]"])
  P41{"vendored tree present, Node >= 24.9.0?<br/>scripts/build-vendored-dsh.mjs:43"}
  P42{"--no-install?<br/>scripts/build-vendored-dsh.mjs:70"}
  P43{"--host-only?<br/>scripts/build-vendored-dsh.mjs:74"}
  P44{"--host-only?<br/>scripts/build-vendored-dsh.mjs:74"}
  P45{"a pnpm step exits non-zero?<br/>scripts/build-vendored-dsh.mjs:64"}
  P46{"apps/cli/lib/bin.js exists after the build?<br/>scripts/build-vendored-dsh.mjs:80"}
  P47{"cli --version exits 0?<br/>scripts/build-vendored-dsh.mjs:90"}
  P48{"build-bundled exit 0?<br/>scripts/build-vendored-dsh.mjs:104"}
  B29["B29 no flags: install, full build, profiles regenerated"]
  B30["B30 --no-install: build only, current node_modules"]
  B31["B31 --host-only: host libraries only"]
  B32["B32 preflight refusal, exit 1"]
  B33["B33 delegated pnpm step failed, exit 1"]
  B34["B34 no CLI entry; a failed --version only warns"]
  B35["B35 profile regeneration failed, exit 1"]
  E3 -- "preflight" --> P41
  P41 -- "no" --> B32
  E3 -- "install step" --> P42
  P42 -- "no" --> P43
  P43 -- "no" --> B29
  P43 -- "yes" --> B31
  P42 -- "yes" --> P44
  P44 -- "no" --> B30
  P44 -- "yes" --> B31
  E3 -- "every delegated step" --> P45
  P45 -- "yes" --> B33
  E3 -- "after the build" --> P46
  P46 -- "no" --> B34
  P46 -- "yes" --> P47
  P47 -- "no: warning only" --> B34
  E3 -- "profile regeneration" --> P48
  P48 -- "no" --> B35
```

```mermaid
flowchart TD
  E4(["node scripts/check-shell-handover.mjs"])
  P51{"bin.uniterra == bin/uniterra?<br/>scripts/check-shell-handover.mjs:281"}
  P52{"exactly one sync, before every handover?<br/>scripts/check-shell-handover.mjs:929"}
  P53{"exec dsh, once per execution path?<br/>scripts/check-shell-handover.mjs:659"}
  P54{"--profile names a profiles/ directory?<br/>scripts/check-shell-handover.mjs:561"}
  P55{"only the installer and plumbing run?<br/>scripts/check-shell-handover.mjs:721"}
  P56{"no violation recorded?<br/>scripts/check-shell-handover.mjs:951"}
  P57{"one exported DSH_HOME, not ~/.dsh, before the sync?<br/>scripts/check-shell-handover.mjs:103"}
  B36["B36 declared executable refusal, exit 1"]
  B37["B37 zero, second or late bundled sync, exit 1"]
  B38["B38 handover not exec dsh, or more than once, exit 1"]
  B39["B39 profile target refusal, exit 1"]
  B40["B40 application launch or third command, exit 1"]
  B41["B41 pass: one sync and one handover per run, exit 0"]
  B56["B56 home-isolation refusal, exit 1"]
  E4 -- "rule 1" --> P51
  E4 -- "rule 2" --> P52
  E4 -- "rule 3" --> P53
  E4 -- "rule 4" --> P54
  E4 -- "rule 5" --> P55
  P51 -- "fires" --> B36
  P52 -- "fires" --> B37
  P53 -- "fires" --> B38
  P54 -- "fires" --> B39
  P55 -- "fires" --> B40
  E4 -- "all rules" --> P56
  E4 -- "rule 6" --> P57
  P57 -- "fires" --> B56
  P56 -- "yes" --> B41
```

```mermaid
flowchart TD
  E5(["node scripts/check-vendor-audit.mjs"])
  P61{"instrument usable: tools, ledger, archive?<br/>scripts/check-vendor-audit.mjs:540"}
  P62{"read 0: no node_modules or .dsh-build?<br/>scripts/check-vendor-audit.mjs:752"}
  P63{"read 1: exactly the recorded differences?<br/>scripts/check-vendor-audit.mjs:956"}
  P64{"read 1b/1c: only scripts.postinstall differs?<br/>scripts/check-vendor-audit.mjs:1062"}
  P65{"read 2: upstream AGENTS.md untouched?<br/>scripts/check-vendor-audit.mjs:1227"}
  P66{"read 3/4: symlink targets and exec bits equal?<br/>scripts/check-vendor-audit.mjs:799"}
  P67{"read 5/6: 30 + 391 files and 3 table rows?<br/>scripts/check-vendor-audit.mjs:871"}
  P68{"every read passed?<br/>scripts/check-vendor-audit.mjs:1268"}
  B42["B42 pass: vendor-audit: PASS, exit 0"]
  B43["B43 instrument failure, exit 2"]
  B44["B44 install or build state present, exit 1"]
  B45["B45 unrecorded or missing difference, exit 1"]
  B46["B46 package.json beyond the one postinstall line, exit 1"]
  B47["B47 upstream AGENTS.md changed, exit 1"]
  B48["B48 symlink target or exec bit drift, exit 1"]
  B49["B49 study class or divergence table mismatch, exit 1"]
  E5 -- "instrument" --> P61
  E5 -- "read 0" --> P62
  E5 -- "read 1" --> P63
  E5 -- "read 1b, 1c" --> P64
  E5 -- "read 2" --> P65
  E5 -- "read 3, 4" --> P66
  E5 -- "read 5, 6" --> P67
  P61 -- "no" --> B43
  P62 -- "fires" --> B44
  P63 -- "fires" --> B45
  P64 -- "fires" --> B46
  P65 -- "fires" --> B47
  P66 -- "fires" --> B48
  P67 -- "fires" --> B49
  E5 -- "all reads" --> P68
  P68 -- "yes" --> B42
```

```mermaid
flowchart TD
  E6(["node scripts/check-bench-monopoly.mjs"])
  P71{"bench entry exports takeSample?<br/>scripts/check-bench-monopoly.mjs:1618"}
  P72{"harness imports or loads child_process?<br/>scripts/check-bench-monopoly.mjs:1463"}
  P73{"harness creates its own scratch directory?<br/>scripts/check-bench-monopoly.mjs:1520"}
  P74{"every destination resolves to testing/generated or the bench scratch root?<br/>scripts/check-bench-monopoly.mjs:1356"}
  P75{"only bench entry imported, and takeSample called?<br/>scripts/check-bench-monopoly.mjs:1513"}
  P76{"F1-F7 each read, every spec has a harness?<br/>scripts/check-bench-monopoly.mjs:1660"}
  P77{"no violation recorded?<br/>scripts/check-bench-monopoly.mjs:1701"}
  B50["B50 pass: RESULT PASS, exit 0"]
  B51["B51 starts or stops the application, violation"]
  B52["B52 scratch directory of its own, violation"]
  B53["B53 destination outside the permitted roots, violation"]
  B54["B54 sampling does not go through the bench, violation"]
  B55["B55 a flow identity is missing, violation"]
  E6 -- "bench entry" --> P71
  E6 -- "process rule" --> P72
  E6 -- "scratch rule" --> P73
  E6 -- "destination rule" --> P74
  E6 -- "sampling rule" --> P75
  E6 -- "identity rule" --> P76
  P71 -- "no" --> B54
  P72 -- "fires" --> B51
  P73 -- "fires" --> B52
  P74 -- "fires" --> B53
  P75 -- "fires" --> B54
  P76 -- "fires" --> B55
  E6 -- "all harnesses" --> P77
  P77 -- "yes" --> B50
```

## Invariants and traps

- Every command resolves the repository from its own location, never the working directory —
  `scripts/build-bundled.mjs:81`, `scripts/install-uniterra.mjs:94`,
  `scripts/build-vendored-dsh.mjs:24`, `scripts/check-shell-handover.mjs:55`,
  `scripts/check-vendor-audit.mjs:83`, `scripts/check-bench-monopoly.mjs:57-58`. A `cd` before a run
  changes nothing, which is why the checks can be wired into a CI step from anywhere.
- `manifests/bundled.json` is the only member list. The generator reads it as the authority
  (`scripts/build-bundled.mjs:82`), and the installer reads it instead of carrying a second list
  (`scripts/install-uniterra.mjs:97`, `scripts/install-uniterra.mjs:259-314`). A member added to a
  profile by hand disappears on the next `--sync`.
- A profile manifest is generated output, never a source. The generator writes it whole from the plan
  (`scripts/build-bundled.mjs:545-562`) and the header says so
  (`scripts/build-bundled.mjs:2-9`); the installer's "create" copy is the generated file itself
  (`scripts/install-uniterra.mjs:322-339`), so hand-editing a profile's `dsh.profile.bundles` is
  undone by the next start.
- The dependency table is exactly the third-party members, because `dependencies` is the only list
  pnpm installs from (`scripts/build-bundled.mjs:22-27`): an own bundle is linked into the profile by
  the installer (`scripts/install-uniterra.mjs:49-55`) and an installation member is resolved from
  the installation. Deleting the third-party entries to "clean up" the table makes a first start
  miss every third-party member.
- `0.0.0-workspace` is a state, never a version (`scripts/build-bundled.mjs:95`). It is legal only
  while `packages/<bundle>/` does not exist, is reported instead of written
  (`scripts/build-bundled.mjs:765-771`), and is refused the moment the package lands
  (`scripts/build-bundled.mjs:237-242`).
- A member published nowhere carries `spec`, a `github:<owner>/<repo>#<40-hex>` pin, and the
  generated dependency entry is that spec rather than the bare version
  (`scripts/build-bundled.mjs:386-400`, `scripts/build-bundled.mjs:548`) — the current manifest uses
  it for both skill sets (`manifests/bundled.json:106`, `manifests/bundled.json:116`). A tag or
  branch pin is refused because the startup check compares the installed package against `version`.
- Every write is all-or-nothing: a per-run temporary in the target directory plus a rename, with the
  replaced file's mode preserved (`scripts/build-bundled.mjs:565-583`). Concurrent `--sync` runs
  against one home never share a temporary (`scripts/build-bundled.mjs:62`, `:571`).
- On `--sync`, the package directory is deleted before the manifest records the drop
  (`scripts/build-bundled.mjs:804-808`): a failed removal leaves the manifest untouched so the next
  run recomputes the same drop, instead of recording it and orphaning a directory no later run can
  identify as ours (`scripts/build-bundled.mjs:686-696`).
- `uniterra.bundled` in the profile manifest is what the generator owns; the sync computes
  `removed` against that record, not against the previous selection, so a user-installed bundle is
  never deleted (`scripts/build-bundled.mjs:625-626`). `app-boot` does not read the field
  (`scripts/build-bundled.mjs:56`), so it is safe to write.
- The installer installs dependencies **only on the run that creates the profile**
  (`scripts/install-uniterra.mjs:39-48`, `scripts/install-uniterra.mjs:726`). An existing profile
  with a declared bundle missing runs no install and still exits 0
  (`scripts/install-uniterra.mjs:740-752`), because repairing it would undo a removal and let a start
  the startup check must refuse succeed (`REQ-F-F4-1`).
- `desktop` is a launcher-reserved profile (`scripts/install-uniterra.mjs:112-121`): every
  `dsh plugin --profile desktop …` is refused before pnpm starts (`vendor/dsh-harness/apps/cli/src/args.ts:84`,
  `vendor/dsh-harness/apps/cli/src/args.ts:199`), so the installer runs `pnpm install` in that profile
  directory instead (`scripts/install-uniterra.mjs:550-563`).
- Rollback removes only what this run created, newest first, and keeps a directory whose content it
  did not create (`scripts/install-uniterra.mjs:208-246`). A first install the registry could not
  complete is the one failure that does **not** roll back
  (`scripts/install-uniterra.mjs:185-201`).
- The vendored tree builds only through its own lifecycle, with `CI=1` and a frozen lockfile
  (`scripts/build-vendored-dsh.mjs:57-72`), and never touches the parent repository's Git config; the
  ledger's no-op `postinstall` is what keeps `pnpm install` from reconfiguring this worktree
  (`vendor/dsh-harness/VENDOR.md:52-54`).
- The shell gate also judges the home the shell hands over (`home-isolation`, `scripts/check-shell-handover.mjs:103`): exactly one `DSH_HOME=${DSH_HOME:-<dir>}` declaration, exported before the sync, whose default is not `~/.dsh`. `dsh` resolves `$DSH_HOME` first (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:135`), so a shell that supplies none installs into and boots from the home an independently installed dsh owns; the gate decides that, not a review.
- The shell gate reads the executable the manifest declares, not a path it chose itself
  (`scripts/check-shell-handover.mjs:262-294`), tokenizes the script instead of counting lines
  (`scripts/check-shell-handover.mjs:387-522`), and enforces order as well as count
  (`scripts/check-shell-handover.mjs:793-822`) — a sync moved after the handover is never reached and
  the count alone would not notice (`scripts/check-shell-handover.mjs:793-795`).
- The vendor audit refuses to pass when it cannot fetch the pinned archive
  (`scripts/check-vendor-audit.mjs:51-56`, `scripts/check-vendor-audit.mjs:521-548`): exit 2 is an
  unusable instrument, exit 1 is a rule violation (`scripts/check-vendor-audit.mjs:59-60`). It checks
  the `package.json` exception at two strengths, bytes and JSON
  (`scripts/check-vendor-audit.mjs:1034-1041`), because a reformat passes the JSON comparison and
  fails the byte one.
- The bench gate never imports or executes the tree it checks; it reads the bench entry's exported
  names from source (`scripts/check-bench-monopoly.mjs:57-71`, `:462-498`). A destination is judged by
  where it resolves, not by what the call is called (`scripts/check-bench-monopoly.mjs:1348-1379`),
  and `testing/generated/**` may be written but not deleted
  (`scripts/check-bench-monopoly.mjs:1370-1375`).
- None of the five commands writes outside its own target: the generator writes `profiles/` and the
  named home, the installer writes the resolved home, the vendored build writes `vendor/dsh-harness`,
  and the three checks write nothing — not enforced by a shared guard, but true of every write site
  read for this study.

## Verify

```sh
for f in scripts/*.mjs; do node --check "$f"; done

# the three gates; all read-only
node scripts/check-shell-handover.mjs
node scripts/check-bench-monopoly.mjs
node scripts/check-vendor-audit.mjs   # first run fetches the pinned archive (~43 MB) into $TMPDIR
```

`build-bundled.mjs` rewrites `profiles/` only when the manifest or a package version changed, so it is
safe to run on a clean tree; `install-uniterra.mjs` and `build-vendored-dsh.mjs` do write (a home and
the vendored tree), so they are not part of a read-only check. Verified for this study: all six
`node --check` clean; `check-shell-handover` exit 0 (sync on `bin/uniterra:62`, one handover per run
over three arms); `check-bench-monopoly` exit 0 (7 harnesses, 0 violations); `check-vendor-audit`
exit 0 (2 recorded exceptions, 13 symlinks, 10 executable files, 30 upstream + 391 study
`AGENTS.md`, 3 divergence-table rows).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` All six files are executables
at one level; the helpers they import are Node built-ins, and every other tree they touch
(`profiles/`, `packages/`, `testing/`, `manifests/`, `bin/`, `vendor/dsh-harness/`) is another study
unit's root.

## Not inventoried

Read, but deliberately not rowed, with the reason:

- **The shell tokenizer and its block model** — `scripts/check-shell-handover.mjs:387` (`tokenize`),
  `:596` (`classify`), `:824` (`stripComment`), `:871` (`logicalLines`), and the block model at `:180`
  (`openBlock`) and `:194` (`closeBlock`). It decides how the gate reads a line, not what the gate
  refuses; every outcome it can produce surfaces through `B36`–`B40`/`B56`. The unbalanced-block violations
  (`:196`, `:201`, `:920`) can only fire on a shell the handover rules already refuse.
- **The generator's helper validators** — `scripts/build-bundled.mjs:132-165` (`isPlainObject`,
  `requireString`, `requireBundleList`), `:173-201` (`treePackages`), `:674-684` (`packagePathIn`).
  Each only names the failure that `B04`, `B05`, `B07` or `B14` already carries; `packagePathIn`'s
  refusal is folded into `B14` rather than given its own row.
- **The installer's plan readers** — `scripts/install-uniterra.mjs:347-374` (`ownPackageDirs`,
  `packageNameAt`), `:474-487` (`declaredDependencyNames`), `:588-620` (`planLink`). `planLink`'s
  seven actions are rowed as four outcomes (`B20`–`B23`); the other readers only feed those rows.
- **The installer's duplicate summary** — `scripts/install-uniterra.mjs:845-863`. It re-prints the
  third-party-missing sentence `B24` already prints per profile; the `nothing changed` line
  (`:865-867`) is a count of zero actions, not a decision.
- **The vendored build's Node comparison** — `scripts/build-vendored-dsh.mjs:34-41`, and the
  `--version` probe's stdout/stderr split (`:86-94`). Folded into `B32` and `B34`; neither has an
  outcome the row does not describe.
- **The audit's ledger readers** — `scripts/check-vendor-audit.mjs:220-356`, `:364-501`. Every
  refusal they raise is the same exit-2 instrument verdict (`B43`); the individual reasons
  (`ledger-unreadable`, `ledger-pin-inconsistent`, `ledger-audit-not-dry-run`,
  `ledger-audit-target`) are printed detail, not separate caller decisions. Read 1b's duplicate-key
  guard (`:1096`) is folded into `B46`; read 2's import-commit search (`:1164-1183`) and the
  archive-count guard (`:1205`) into `B47`.
- **The audit's tree walkers** — `scripts/check-vendor-audit.mjs:658-675` (`walkTree`), `:982-999`
  (`deepDifferences`), `:1070-1101`. They are the comparison mechanism behind `B45`, `B46` and `B48`.
- **The bench gate's static analyser** — `scripts/check-bench-monopoly.mjs:141-498` (`maskSource`,
  call sites, imports, export readers), `:1070-1253` (expression and parameter evaluation),
  `:1601-1618` (argv and bench-entry preconditions). The analyser is how a destination is resolved
  (`B53`) and how a `takeSample` call is counted (`B54`); its internal heuristics have no
  caller-observable outcome of their own. The bench-entry precondition (`:1618`, `:1610`) only fires
  when the check is run against a tree that already fails `B54`.
- **The per-file JSDoc rationales** — the 40–70-line headers of
  `scripts/build-bundled.mjs`, `scripts/install-uniterra.mjs`, `scripts/check-shell-handover.mjs`,
  `scripts/check-vendor-audit.mjs` and `scripts/check-bench-monopoly.mjs`. They state intent
  (`REQ-A-C-1`, `REQ-A-C-2`, `REQ-A-C-3`, `REQ-F-F4-1`, `D013`, `D017`, `D018`, `D020`, `D024`) that
  the cited predicates enforce; a claim with no enforcing line is recorded in **Invariants** as
  `not enforced` rather than rowed.
- **The trees the commands operate on** — `manifests/bundled.json` (its current 13-member shape),
  `profiles/`, `packages/`, `testing/`, `bin/` and `vendor/dsh-harness/`. They are the inputs and
  outputs here; their own behaviour belongs to their own study files, and `bin/AGENTS.md` already
  records the shell's side of `B37`–`B40`.

## Provenance

- generated: `4f5db206b6ba766d495dc7346827de1858bd9cf3` @ `2026-12-02`
- re-check: at the home-isolation change (2026-12-02) — `B16` reworded, `B56` added, every `scripts/check-shell-handover.mjs:` and `scripts/install-uniterra.mjs:` citation re-mapped by hunk, and the four negative controls recorded under `B56`.
- by: `pdd-study` round `1`
<!-- study:end -->
