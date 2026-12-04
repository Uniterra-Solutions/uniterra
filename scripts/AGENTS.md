# scripts — the generators and the gates

<!-- study:begin -->
## Scope
`scripts/` holds the seven executables that turn this repository's declarations into a usable Harness
home and refuse a tree the declarations no longer describe: three commands and four gates. A caller is a
developer terminal (`node scripts/<file>.mjs`) and, for the installer, the CLI's `prepareHome`
(`bin/lib/gateway.mjs`), and what it gets is one of: two generated profile manifests
(`profiles/<name>/package.json`) from `manifests/bundled.json`; a Harness home seeded, synced, linked and
installed (`<home>/profiles/<name>/`), with an existing environment either honoured or refused as
`environment-broken`; a built `vendor/dsh-harness` and a regenerated profile pair; or a pass/fail exit
code from a tree scan. Every command is a Node ESM file that resolves the repository root from its own
URL, never from the working directory, so a run is independent of where the repository sits.
`build-bundled.mjs` is the only writer of a profile; `install-uniterra.mjs` is the only writer of a home's
profiles: it seeds a missing profile, reconciles an existing one with the manifest (an absent declared
bundle, a bundle installed at another version, an own link from another tree), and delegates every
installed-list rewrite back to the generator; it refuses a broken environment without provisioning or
repairing it; `build-vendored-dsh.mjs` is the only entry into the vendored tree's
own install and build lifecycle. The four `check-*.mjs` write nothing, import nothing under test, and
decide one verdict per run: the CLI's lifecycle (one entry, fifteen commands, one installer path, the
gateway profile, one record writer, one registration, the product home, the Electron seam, one brand),
the environment's single owner, the vendored tree's recorded divergences, and the bench's monopoly.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile generator / sync | `node scripts/build-bundled.mjs [--sync --home DIR]` | `scripts/build-bundled.mjs:720` |
| Home installer | `node scripts/install-uniterra.mjs [--home DIR]` (`$DSH_HOME`, else `~/.uniterra`); it judges an existing environment before it plans a write | `scripts/install-uniterra.mjs:1141` |
| Vendored build | `node scripts/build-vendored-dsh.mjs [--no-install] [--host-only]` | `scripts/build-vendored-dsh.mjs:27` |
| CLI-lifecycle gate | `node scripts/check-cli-lifecycle.mjs` | `scripts/check-cli-lifecycle.mjs:231` |
| Runtime-environment gate | `node scripts/check-runtime-environment.mjs` | `scripts/check-runtime-environment.mjs:686` |
| Vendor-audit gate | `node scripts/check-vendor-audit.mjs` | `scripts/check-vendor-audit.mjs:1302` |
| Bench-monopoly gate | `node scripts/check-bench-monopoly.mjs` | `scripts/check-bench-monopoly.mjs:1706` |

Seven entries, seven executables: the generator's two modes share one argv parser and one entry, and each gate is one run.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | generator: default regeneration, no `--sync` | both `profiles/<name>/package.json` are rendered from the manifest plan: ordered `dsh.profile.bundles`, `dependencies` for third-party members only (`spec ?? version`), `uniterra.bundled` and `uniterra.ownVersions`; only a file whose text changed is written, through a per-run temp and a rename that keeps the old mode; exit 0 | `const sync = flags.has('--sync');` with no `--home` (default: no flag) (`scripts/build-bundled.mjs:729`) | `scripts/build-bundled.mjs:729` | `node scripts/build-bundled.mjs` | the split is `plan.dependencies` (`scripts/build-bundled.mjs:529`) against `plan.notDependencies` (`scripts/build-bundled.mjs:531`); `ownVersions` at `scripts/build-bundled.mjs:521`; temp and mode at `scripts/build-bundled.mjs:565-583` |
| `B02` | generator: `--sync`, nothing to write | an absent installed profile or one whose next text equals the file on disk is left untouched; prints `installed <path>: absent, nothing to update` or `unchanged (<n> bundled, <m> user-installed kept)`; exit 0 | `if (install.absent)` / `if (!install.changed)` (`scripts/build-bundled.mjs:793`, `scripts/build-bundled.mjs:793`) | `scripts/build-bundled.mjs:793` | `node scripts/build-bundled.mjs --sync --home ~/.uniterra` run twice | absent arm at `scripts/build-bundled.mjs:793-795`; the unchanged arm at `:797-802`; `changed` computed at `scripts/build-bundled.mjs:657` |
| `B03` | generator: usage refusal | stderr names the rejected option, pairing, positional or missing home, exits 1; no manifest is read and no file is written | `if (flag !== '--sync' && flag !== '--home')` | `scripts/build-bundled.mjs:725` | `node scripts/build-bundled.mjs --sync-only` | pairing `scripts/build-bundled.mjs:730`, positional `scripts/build-bundled.mjs:733`, missing home `scripts/build-bundled.mjs:741` |
| `B04` | generator: manifest shape refusal | stderr names the manifest and the field, exits 1; the previous profile files stay in place | `if (parsed.schemaVersion !== schemaVersion)` | `scripts/build-bundled.mjs:287` | a manifest with `"schemaVersion": 3` | missing file `scripts/build-bundled.mjs:275`, invalid JSON `scripts/build-bundled.mjs:281`, non-object `scripts/build-bundled.mjs:284`, empty `profiles` `scripts/build-bundled.mjs:296`, duplicate profile name `scripts/build-bundled.mjs:301`, empty `members` `scripts/build-bundled.mjs:308` |
| `B05` | generator: member field refusal | exits 1 naming the member and the unknown or missing field; a package name with surrounding whitespace is refused here too | `if (!memberFields.includes(field))` | `scripts/build-bundled.mjs:326` | a member carrying `"url"` instead of `"source"` | accepted fields `scripts/build-bundled.mjs:112`; missing required field `scripts/build-bundled.mjs:334`; whitespace in `bundle` `scripts/build-bundled.mjs:340` |
| `B06` | generator: unknown origin | exits 1: `"origin" must be "own", "third-party" or "installation"` | `origin === 'own'` and `origin === 'third-party' \|\| origin === 'installation'`, `else` (`scripts/build-bundled.mjs:346`, `scripts/build-bundled.mjs:356`, `scripts/build-bundled.mjs:368`) | `scripts/build-bundled.mjs:346` | `"origin": "forge"` | message at `scripts/build-bundled.mjs:370` |
| `B07` | generator: own member not built yet | prints `not built yet: "<id>" (<bundle>) — this tree carries no package named <bundle> …`; the bundle stays in the profile list, no `ownVersions` entry is written, exit 0 | `if (carried === undefined)` | `scripts/build-bundled.mjs:223` | an own member whose `packages/<bundle>/` has not landed | `ownState = 'not-built'` at `scripts/build-bundled.mjs:224`; reported at `scripts/build-bundled.mjs:765-771`; omission from `ownVersions` at `scripts/build-bundled.mjs:521` |
| `B08` | generator: own version disagreement | exits 1 naming the member, the manifest's version and the package's; no profile is touched | `if (member.version !== carried.version)` | `scripts/build-bundled.mjs:243` | `"version": "0.0.0-workspace"` while `packages/uniterra/package.json` declares `0.24.0` | sentinel with the package on disk `scripts/build-bundled.mjs:237`; package declaring no `version` `scripts/build-bundled.mjs:234` |
| `B09` | generator: unpinned version | exits 1 with `"version" must be one pinned version`; a range, tag, protocol or the `0.0.0-workspace` sentinel never reaches a profile | `if (!pinnedVersion.test(version))` | `scripts/build-bundled.mjs:363` | `"version": "^1.85.1"` on `dshmarket` | shape regex `scripts/build-bundled.mjs:98`; the sentinel is refused first for non-own origins `scripts/build-bundled.mjs:357`; own arm `scripts/build-bundled.mjs:350` |
| `B10` | generator: source rule | exits 1 unless a third-party member carries an `https://` source; a `source` on an own or installation member is refused rather than ignored | `if (!/^https:\/\/\S+$/.test(source))` | `scripts/build-bundled.mjs:376` | `"source": "github.com/dsh-market/dsh-market"` | source on a non-third-party member `scripts/build-bundled.mjs:379`; required before the URL test `scripts/build-bundled.mjs:375` |
| `B11` | generator: spec rule | exits 1 unless `spec` is `github:<owner>/<repo>#<40-hex>` and the member is third-party; when it is present it becomes the dependency value instead of the bare version | `if (!pinnedGitSpec.test(spec))` | `scripts/build-bundled.mjs:394` | `"spec": "github:Uniterra-Solutions/pdd-software-development#main"` | shape regex `scripts/build-bundled.mjs:106`; spec on a non-third-party member `scripts/build-bundled.mjs:387`; `spec ?? version` at `scripts/build-bundled.mjs:548` |
| `B12` | generator: duplicate identity | exits 1 naming both members | `if (seenOrders.has(entry.order))` | `scripts/build-bundled.mjs:432` | two members with `"order": 60` | non-integer order `scripts/build-bundled.mjs:402`, duplicate id `scripts/build-bundled.mjs:423`, duplicate bundle `scripts/build-bundled.mjs:426` |
| `B13` | generator: profile composition | exits 1 when a declared profile has no member, does not list the base layer, does not put it first, does not list the startup check, or puts it anywhere but second | `if (ordered[1].id !== startup.id)` | `scripts/build-bundled.mjs:491` | `desktop` listing `dshmarket` before `startup-check` | empty profile `scripts/build-bundled.mjs:473`, base missing `scripts/build-bundled.mjs:476`, base not first `scripts/build-bundled.mjs:479`, startup missing `scripts/build-bundled.mjs:485`; base identity `scripts/build-bundled.mjs:449` and carrier `scripts/build-bundled.mjs:457`; startup resolution `scripts/build-bundled.mjs:465` |
| `B14` | generator: `--sync` change | bundles the manifest no longer carries leave `dsh.profile.bundles` and `dependencies`; their package directories are deleted before the manifest is written; bundles the user installed stay; a stale own or installation dependency entry is pruned; prints `added […]`, `removed […]`, `pruned […]` and `N user-installed kept` | `const dropped = removeDroppedPackages(dirname(install.path), install.removed);` | `scripts/build-bundled.mjs:807` | delete the `desktop-pet` member from the manifest, then `--sync` a home that has it | `removed`/`keptUser`/`pruned` `scripts/build-bundled.mjs:625-631`; delete before write `scripts/build-bundled.mjs:804-808`; a failed removal leaves the manifest as it was `scripts/build-bundled.mjs:707-714`; a name escaping `node_modules` is refused `scripts/build-bundled.mjs:677` |
| `B15` | installer: usage refusal | stderr names the rejected option, exits 1; nothing under the home is read or written | `if (argument !== '--home')` | `scripts/install-uniterra.mjs:1126` | `node scripts/install-uniterra.mjs --sync` | missing value `scripts/install-uniterra.mjs:1131`, repeated flag `scripts/install-uniterra.mjs:1134` |
| `B16` | installer: which home | the home is `--home`, else a non-blank `$DSH_HOME` (what `bin/uniterra` exports), else `~/.uniterra` — this product's own home, never the `~/.dsh` an independently installed dsh owns; a leading `~` expands and the result is absolute; prints `home: <abs>` | `const selected = fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : join(homedir(), homeDirName);` | `scripts/install-uniterra.mjs:434` | `DSH_HOME=/tmp/h node scripts/install-uniterra.mjs` | explicit arm `scripts/install-uniterra.mjs:432`; `~` expansion `scripts/install-uniterra.mjs:418–422`; default name `scripts/install-uniterra.mjs:188` |
| `B17` | installer: path shape | exits 1 before the first write when the home or a profile path exists as a non-directory | `if (existsSync(home) && !statSync(home).isDirectory())` | `scripts/install-uniterra.mjs:851` | `--home` pointing at a regular file | profile path `scripts/install-uniterra.mjs:856`; both checked before any plan runs `scripts/install-uniterra.mjs:851–859` |
| `B18` | installer: create a missing profile | writes the generated `profiles/<name>/package.json` verbatim and, where absent, `cordis.patch.yml` (an empty patch array) and `pnpm-workspace.yaml` (hoisted linker); prints `profiles/<name>: created … (N bundles), seeded …` | `writeFileSync(plan.manifest, plan.source.text);` under `if (plan.installed)` false (`scripts/install-uniterra.mjs:901`) | `scripts/install-uniterra.mjs:907` | a home with no `profiles/uniterra/` | seeding `scripts/install-uniterra.mjs:477–494`; templates `scripts/install-uniterra.mjs:162`, `scripts/install-uniterra.mjs:177`; generated source read `scripts/install-uniterra.mjs:363–380` |
| `B19` | installer: sync delegation | shells `node scripts/build-bundled.mjs --sync --home <home>`; a non-zero exit aborts and removes what this run created; prints a line for each profile whose list the sync rewrote | `const sync = spawnSync(process.execPath, [generatorPath, '--sync', '--home', home], { stdio: 'inherit' });` | `scripts/install-uniterra.mjs:924` | an installed profile whose `dsh.profile.bundles` differs from the manifest | failure `scripts/install-uniterra.mjs:925–934`; rewritten profiles `scripts/install-uniterra.mjs:935–938`; the generator owns every rewrite `scripts/install-uniterra.mjs:21–24` |
| `B20` | installer: link conflict | exits 1 before the first write, listing every occupied path and why it is not that bundle; nothing is created | `if (conflicts.length > 0)` | `scripts/install-uniterra.mjs:892` | `node_modules/@uniterra-solutions/uniterra` is a regular file | conflict arms at `scripts/install-uniterra.mjs:721`, `scripts/install-uniterra.mjs:728`, `scripts/install-uniterra.mjs:756` |
| `B21` | installer: create or replace an own link | `node_modules/<bundle>` becomes a symlink to the absolute `packages/<bundle>`; a stale link is unlinked first; the target is verified through `realpath` and a mismatch aborts; prints `linked […]` or `relinked […]` | `symlinkSync(link.packageDir, link.path);` | `scripts/install-uniterra.mjs:1041` | a fresh home whose own bundles are not linked | replace unlink `scripts/install-uniterra.mjs:1034`; absolute-target reason `scripts/install-uniterra.mjs:1038–1040`; verification `scripts/install-uniterra.mjs:1047–1050` |
| `B22` | installer: already resolvable, or relinked | a path that already resolves to this tree's package prints `already linked […]`; a path holding the same-name package from another tree — another checkout, an earlier delivery — is relinked to this tree, because that is the state that lets a stale tree shadow a fresh one (`relinked […]`); a package this tree does not carry is left alone as `resolvable elsewhere […]` | `if (packageDir !== undefined && realpathSync(target) === realpathSync(packageDir))` | `scripts/install-uniterra.mjs:730` | rerun over a home the installer already linked, or over one whose own bundles point at another checkout | the relink arm is `scripts/install-uniterra.mjs:736`–`:742` (a link) and `:751`–`:754` (a copied package); `present-other` survives only when `packageDir === undefined` (`:733`, `:748`); printed `scripts/install-uniterra.mjs:1077`–`:1079` |
| `B23` | installer: dangling link or absent package | a dangling link under `packages/` is unlinked (`removed a dangling link […]`); an own bundle this tree does not carry is reported as `own bundles this tree does not carry yet (skipped, not faked)`; neither fails the run | `if (!existsSync(target))` | `scripts/install-uniterra.mjs:719` | rename `packages/uniterra` away and rerun | remove-dangling `scripts/install-uniterra.mjs:1054–1061`; skip `scripts/install-uniterra.mjs:713–714`; summary `scripts/install-uniterra.mjs:1088–1093`; exit still 0 `scripts/install-uniterra.mjs:1119` |
| `B25` | installer: the host's install command | a profile that needs work — this run created it, or it already existed with a declared bundle missing or at another version — runs `pnpm install --config.confirmModulesPurge=false` in the profile directory when the launcher reserves the profile (`desktop`) or a declared bundle is missing (the forwarder refuses to load a profile it cannot resolve), with `--force` when a bundle is missing (pnpm does not re-create a package its own record says is installed); every other profile gets `<launcher> plugin --profile <name> install --config.confirmModulesPurge=false` with `DSH_HOME` set; prints the reasons and the command | `const reserved = launcherReservedProfiles.has(plan.name);` | `scripts/install-uniterra.mjs:638` | a fresh home with both profiles created, a home one version behind, and a home with a package deleted from `node_modules` | the direct choice is `:645`–`:653`; the purge answer `:670`–`:674`, because replacing the modules an earlier layout installed is the step pnpm would otherwise ask a terminal about (`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`); the forced invocation `:675`–`:680` |
| `B26` | installer: no launcher at all | `UNITERRA_DSH`, when set, is the launcher — a `.js`/`.mjs` path runs on this process's node (the vendored `lib/bin.js` is a script), any other path or name runs as it is (the bench's shim, a `dsh` on PATH); when it does not answer `-V`, `[install] profile-install-failed: …`, exit 1, no rollback, no declared bundle installed | `if (launcher === undefined)` | `scripts/install-uniterra.mjs:962` | `dsh` not on `PATH` and a profile that needs work | the invocation is `launcherInvocation` (`:122`–`:131`); probe `:611`–`:622`; message `:963`–`:967` |
| `B27` | installer: the host install failed, or left the bundles behind | `[install] profile-install-failed: …`, exit 1, the profile is kept (no rollback), and the same command is named as the one to run again — a re-run reconciles a profile that exists, so the same command is the way to finish it | `if (result.error !== undefined)` | `scripts/install-uniterra.mjs:685` | pnpm exits 1 during the install | non-zero exit `:691`; an install that exited 0 but left a bundle missing or at another version fails here too (`:983`–`:997`); no-rollback rationale `:223`–`:239` |
| `B28` | installer: rollback | a failure removes this run's links, then files, then directories, newest first, and prints `rolled back N link(s), N file(s) and N director(ies)`; a directory holding content this run did not create is kept | `for (const path of [...created.links].reverse())` | `scripts/install-uniterra.mjs:250` | a failure while creating the second profile after the first was written | files `scripts/install-uniterra.mjs:258–265`, directories `scripts/install-uniterra.mjs:266–277`, `ENOTEMPTY` kept `scripts/install-uniterra.mjs:273`; called from `abort` `scripts/install-uniterra.mjs:213` |
| `B29` | vendored build: no flags | runs `pnpm install --frozen-lockfile` then `pnpm run build` in `vendor/dsh-harness`, requires `apps/cli/lib/bin.js`, prints `vendored CLI ready` and the CLI's `--version` output when the probe answers, then regenerates the profiles; exit 0 | `} else {` — the arm no flag selects (`--no-install` absent at `scripts/build-vendored-dsh.mjs:70`, `--host-only` absent at `scripts/build-vendored-dsh.mjs:74`) | `scripts/build-vendored-dsh.mjs:76` | `node scripts/build-vendored-dsh.mjs` | the full build it runs is `scripts/build-vendored-dsh.mjs:77`; steps `scripts/build-vendored-dsh.mjs:57-68`, `scripts/build-vendored-dsh.mjs:80-84`, `scripts/build-vendored-dsh.mjs:99-105` |
| `B30` | vendored build: `--no-install` | the install step is skipped and the chosen build runs against the current `node_modules`; a missing install then surfaces as a build failure | `if (!args.has('--no-install'))` (false) | `scripts/build-vendored-dsh.mjs:70` | `node scripts/build-vendored-dsh.mjs --no-install` | default install arm `scripts/build-vendored-dsh.mjs:71` |
| `B31` | vendored build: `--host-only` | runs `pnpm run build:lib:host` instead of `pnpm run build`, so no artifacts and no aggregate checks; the CLI check and the profile regeneration still run | `if (args.has('--host-only'))` | `scripts/build-vendored-dsh.mjs:74` | `node scripts/build-vendored-dsh.mjs --host-only` | full build `scripts/build-vendored-dsh.mjs:77` |
| `B32` | vendored build: preflight refusal | `vendor/dsh-harness not found …` or `requires Node >= 24.9.0 …`, exit 1 before any pnpm call | `if (!existsSync(join(vendoredRoot, 'package.json')))` | `scripts/build-vendored-dsh.mjs:43` | running under Node 22 while `.nvmrc` says `24.21.0` | Node comparison `scripts/build-vendored-dsh.mjs:34-41`, message `scripts/build-vendored-dsh.mjs:47-55`, minimum `scripts/build-vendored-dsh.mjs:22` |
| `B33` | vendored build: delegated step failure | the failing pnpm step prints its own output through inherited stdio, then `[vendor-dsh] <description> failed (exit N)`, exit 1; no later step runs | `if (result.status !== 0)` | `scripts/build-vendored-dsh.mjs:64` | `pnpm install --frozen-lockfile` against a modified lockfile | `CI=1` set for every step `scripts/build-vendored-dsh.mjs:61`; description printed first `scripts/build-vendored-dsh.mjs:58` |
| `B34` | vendored build: no CLI after the build | exits 1 naming `vendor/dsh-harness/apps/cli/lib/bin.js`; a CLI that exists but fails `--version` only prints `cli --version did not run; inspect the build output above.` | `if (!existsSync(cliEntry))` | `scripts/build-vendored-dsh.mjs:80` | `--host-only` in a tree whose CLI has never been built | entry `scripts/build-vendored-dsh.mjs:26`; probe `scripts/build-vendored-dsh.mjs:86-94` |
| `B35` | vendored build: profile regeneration | after a successful build runs `node scripts/build-bundled.mjs`; a non-zero exit prints `node scripts/build-bundled.mjs failed (exit N)` and fails the run | `if (bundled.status !== 0)` | `scripts/build-vendored-dsh.mjs:104` | a deleted `manifests/bundled.json` | invocation `scripts/build-vendored-dsh.mjs:99-103` |
| `B42` | vendor audit: pass | prints `vendor-audit: PASS` with the ledger, pin, archive, SHA-256 and each read's evidence; exit 0 | `'vendor-audit: PASS',` (the absence is relative to `ruleViolation` at `scripts/check-vendor-audit.mjs:141`) | `scripts/check-vendor-audit.mjs:1317` | the current tree | the verdict line is the boundary the absence is relative to; any `AuditFailure` (rule `scripts/check-vendor-audit.mjs:141`, instrument `scripts/check-vendor-audit.mjs:150`) is caught at `scripts/check-vendor-audit.mjs:1341-1347`; report lines `scripts/check-vendor-audit.mjs:1316-1334`; verified run: 31 fenced exceptions, 13 symlinks, 10 executables, 30 + 391 `AGENTS.md`, 8 divergence-table rows, 19 changed-file digests |
| `B43` | vendor audit: the audit cannot be performed | `vendor-audit: FAIL (<reason>)`, detail lines, exit 2 — a skipped audit is never reported as a pass | `throw instrumentFailure('upstream-unavailable', [` | `scripts/check-vendor-audit.mjs:577` | no network and no verified archive cached | tool `scripts/check-vendor-audit.mjs:168`; ledger `scripts/check-vendor-audit.mjs:229`; unrecognized audit output `scripts/check-vendor-audit.mjs:954`; exit code `scripts/check-vendor-audit.mjs:1347` |
| `B44` | vendor audit: read 0, install/build state present | fails by name with up to ten sample files when `node_modules/` or `.dsh-build/` exists anywhere under `vendor/dsh-harness` | `if (found.length > 0)` | `scripts/check-vendor-audit.mjs:789` | `pnpm install` run inside `vendor/dsh-harness` | excluded names taken from the ledger `scripts/check-vendor-audit.mjs:748-750`; sampling `scripts/check-vendor-audit.mjs:721-734` |
| `B45` | vendor audit: read 1, an unrecorded or missing difference | fails with the itemized path when the dry run reports a difference outside the ledger's thirteen recorded entries, or when a recorded entry is no longer reported | `if (unrecorded.length > 0)` | `scripts/check-vendor-audit.mjs:993` | a hand-edited file under `vendor/dsh-harness/packages/…/src/` | missing recorded entry `scripts/check-vendor-audit.mjs:1001`; the recorded invocation is executed, not paraphrased `scripts/check-vendor-audit.mjs:289-356`; non-dry-run refusal `scripts/check-vendor-audit.mjs:327` |
| `B46` | vendor audit: read 1b/1c, the `package.json` exception | fails unless the byte difference is exactly one line, that line is `postinstall`, and the JSON difference is only the `scripts.postinstall` leaf carrying the ledger's two values | `if (differing.length !== 1)` | `scripts/check-vendor-audit.mjs:1099` | reformatting `vendor/dsh-harness/package.json` | JSON level `scripts/check-vendor-audit.mjs:1175-1200`; duplicate `postinstall` line `scripts/check-vendor-audit.mjs:1132-1136`; recorded values `scripts/check-vendor-audit.mjs:498-515` |
| `B47` | vendor audit: read 2, an upstream-owned `AGENTS.md` changed | fails when any of the archive's 30 upstream-owned `AGENTS.md` differs between the import commit and `HEAD`, or between `HEAD` and the working tree | `if (committedLines.length > 0)` | `scripts/check-vendor-audit.mjs:1276` | editing `vendor/dsh-harness/AGENTS.md` | working tree `scripts/check-vendor-audit.mjs:1282-1292`; import-commit resolution `scripts/check-vendor-audit.mjs:1213-1232`; archive count `scripts/check-vendor-audit.mjs:1254-1259` |
| `B48` | vendor audit: read 3/4, symlink or executable-bit drift | fails naming the path when a symlink target or an executable bit differs from the archive | `if (differences.length > 0)` | `scripts/check-vendor-audit.mjs:836` | retargeting a symlink the archive carries | modes `scripts/check-vendor-audit.mjs:853-875`; tree walk `scripts/check-vendor-audit.mjs:695-732` |
| `B49` | vendor audit: read 5/6, the study class or the divergence table | fails when the tree adds an `AGENTS.md` outside the archive's 30 and the five recorded globs, when the upstream-absent count is not 391, or when the divergence table is not 8 rows whose paths and study globs are the measured ones | `if (unmeasured.length > 0)` | `scripts/check-vendor-audit.mjs:908` | adding `vendor/dsh-harness/scripts/AGENTS.md` | count `scripts/check-vendor-audit.mjs:915-920`; table rows `scripts/check-vendor-audit.mjs:422`, paths `scripts/check-vendor-audit.mjs:436`, globs `scripts/check-vendor-audit.mjs:451` |
| `B50` | bench gate: pass | prints the bench entry's exports, each harness with its line count and `takeSample` call count, each permitted destination with its resolution, `violations: 0`, `RESULT: PASS`; exit 0 | `violations.length === 0` | `scripts/check-bench-monopoly.mjs:1701` | the current tree | output `scripts/check-bench-monopoly.mjs:1669-1702`; verified run: 7 harnesses read, 0 violations |
| `B51` | bench gate: the application is started or stopped | a violation at the importing or loading line (`child_process` in any form, `getBuiltinModule`/`createRequire` of it) and at every `spawn`/`exec`/`fork`/`kill` call or `SIGTERM`/`SIGKILL` literal | `if (/^(?:node:)?child_process$/.test(binding.specifier))` | `scripts/check-bench-monopoly.mjs:1463` | `import { spawn } from 'node:child_process'` in a harness | loaders `scripts/check-bench-monopoly.mjs:1263-1310`; process calls `scripts/check-bench-monopoly.mjs:1546-1556`; signals `scripts/check-bench-monopoly.mjs:1553` |
| `B52` | bench gate: a scratch directory of its own | a violation at every `mkdtemp*`, `createScratch`, `makeScratchDir` or `makeTemporaryRoot` call, whatever its argument | `for (const entry of expandedNames(SCRATCH_CALLS, aliases))` | `scripts/check-bench-monopoly.mjs:1520` | `mkdtempSync(join(tmpdir(), 'x-'))` in a harness | names `scripts/check-bench-monopoly.mjs:80-87`; alias expansion `scripts/check-bench-monopoly.mjs:601-610` |
| `B53` | bench gate: a destination that resolves outside the two permitted roots | a `mkdir`/`writeFile*`/`rm*` whose first argument resolves under `testing/generated/**` (writes only) or to `machine.root`/`machine.home` is printed as a check; a relative path, `$TMPDIR`, `~`, `$ENV`, an unresolved expression, or a delete under `testing/generated` is a violation naming the expression and its resolution | `if (head.sym === 'scratch')` | `scripts/check-bench-monopoly.mjs:1355` | `writeFileSync('../fixture.json', …)` in a harness | resolution `scripts/check-bench-monopoly.mjs:1070-1182`; deny arms `scripts/check-bench-monopoly.mjs:1359-1378`; call sites `scripts/check-bench-monopoly.mjs:1526-1598` |
| `B54` | bench gate: the sampling contract | a violation when the harness imports a bench-internal module other than `testing/bench/index.mjs` and `lib/bundled-manifest.mjs`, does not import `takeSample` from the entry, or imports it and never calls it | `if (namedSampling.length === 0 && namespaces.length === 0)` | `scripts/check-bench-monopoly.mjs:1513` | a harness importing `../bench/lib/machine.mjs` | forbidden import `scripts/check-bench-monopoly.mjs:1466`; entry export check `scripts/check-bench-monopoly.mjs:1618`; imported but uncalled `scripts/check-bench-monopoly.mjs:1515` |
| `B55` | bench gate: a missing flow identity | a violation for each of `F1`–`F7` with no harness read, and for each `F*.md` whose `F*.harness.*` is missing | `if (records.some(record => harness.test(record.file.split('/').pop()))) continue;` | `scripts/check-bench-monopoly.mjs:1660` | deleting `testing/flows/F7.harness.mjs` | spec side `scripts/check-bench-monopoly.mjs:1648-1656`; the seven identities `scripts/check-bench-monopoly.mjs:77`; message `scripts/check-bench-monopoly.mjs:1664` |
| `B57` | installer: a broken environment in the home | stderr `[install] environment-broken: <detail> — the environment has to be provisioned again, and this step does not repair it in place`, exit 1; no profile is seeded, synced or linked, and nothing is downloaded | `if (environmentRefusal !== undefined) {` | `scripts/install-uniterra.mjs:865` | `/bin/uniterra` on a home whose `runtime/node/24.21.0/bin/node` was deleted: the installer refuses before it plans a write | the judge is `judgeEnvironment(home)` (`scripts/install-uniterra.mjs:864`), invoked after the path-shape checks and before the plans (`:861`–`:870`); it reads and spawns only — no fetch, no unpack, no record write — because the install step refuses but never provisions (`REQ-A-J-2`); the record's path pieces are `runtimeDirName`, `environmentRecordFilename` and `environmentBinDirName` (`:191`, `:194`, `:202`); an absent record is not this row and the run continues |
| `B59` | runtime-environment gate: an ambient read outside the environment bundle | `ambient-environment`: one violation per `process.env`/`process.execPath` read in `packages/*/src` and `packages/*/client` that is not under `packages/uniterra-runtime/src/`, naming the file, line and expression; comments and string literals are masked first, so a message that names `process.env` is prose | `if (isRuntimeSource(read.path)) continue` | `scripts/check-runtime-environment.mjs:479` | adding `env: process.env` to a bundle's child start | the reads are collected at `scripts/check-runtime-environment.mjs:466`–`:479`; on this tree the only two are in `packages/uniterra-runtime/src/environment.js` (the gate prints them); the pattern is `:77`, `maskSource` `:260`, `maskComments` `:204` |
| `B60` | runtime-environment gate: the service seam exists on both sides | `runtime-provide` when no code line in the environment bundle contains `ctx.provide('uniterraRuntime'`, or when there is a second one; `runtime-consume` when `packages/uniterra/src/index.js` has no code line with `ctx.get('uniterraRuntime')` — a tree where the seam exists on one side only is refused, so deleting the consumer cannot satisfy the first rule | `if (providers.length === 0) {` | `scripts/check-runtime-environment.mjs:507` | deleting `ctx.get('uniterraRuntime')` from the desktop verb while keeping the provider | the consumer check is `scripts/check-runtime-environment.mjs:519`, the second-provider check `:516`, the missing consumer module `:498`; the needles are `:65`–`:66`, matched with comments masked (`:204`) so the JSDoc naming the service is not the code |
| `B61` | runtime-environment gate: a second copy of the environment's layout | `layout-cli` when `bin/lib/paths.mjs` builds `<home>/runtime/bin/node` other than exactly once, when `runtimeNodeOf` does not guard the candidate with `existsSync`, or when `runtimeBinOf`/`childEnvironment` do not derive from that one resolution; `layout-install` when the install step does not declare each of `runtime`, `record.json` and `bin` exactly once, or does not build the record path and the entry path from the home once each; the `'bin'` inside the node distribution's own root is exempt | `if (constructions.length !== 1) {` | `scripts/check-runtime-environment.mjs:548` | a second `join(home, 'runtime', 'bin', 'node')` in `bin/lib/paths.mjs`, or a second `runtimeDirName` declaration in the installer | the CLI rules are `scripts/check-runtime-environment.mjs:548`–`:566`, the guard at `:559`, the derivation at `:562`–`:565`; the installer declarations are `:586`–`:588` with the once-only checks `:601`–`:605`, the two built paths `:623`–`:632`, and the exemption at `:577`–`:580` |
| `B62` | runtime-environment gate: pass | prints the files read, the two ambient reads, the provider and consumer lines, the CLI's `env-node` resolution, the installer's declared literals and derived paths, then `ok — the environment is owned once: …`; exit 0 | `if (violations.length > 0) {` (does not fire) | `scripts/check-runtime-environment.mjs:644` | the current tree: 32 bundle files, 2 ambient reads, one provider, one consumer, one CLI layout, one install layout | the pass row is the fall-through of the `violations.length > 0` guard at `:645`; output `scripts/check-runtime-environment.mjs:656`–`:680`; an unreadable input is an instrument failure before any rule runs (`:82`) |
| `B63` | cli-lifecycle gate: pass | prints the files it read and `ok — one CLI entry, 15 commands, one installer path, the gateway profile on loopback, one state writer, one owned registration, the product home, the external-gateway seam, one brand`; exit 0 | `if (violations.length > 0) {` (does not fire) | `scripts/check-cli-lifecycle.mjs:223` | the current tree | the pass row is the fall-through of the guard at `:223`; the read list is `:231` |
| `B64` | cli-lifecycle gate: an input file is missing | `missing`: one violation at line 0 for every file a rule is required to read and cannot, naming the file; exit 1 | `if (required) violations.push({` | `scripts/check-cli-lifecycle.mjs:73` | deleting `bin/lib/register.mjs` | `read` is the only accessor the rules use (`:71`–`:77`); the vendor seam and the brand are the two optional reads (`:183`, `:196`, `:203`) |
| `B65` | cli-lifecycle gate: the entry's shape | `entry-shebang`, `entry-executable`, `entry-delegation`, `home-guard`, `unknown-command` or `second-launcher`, at the named line; exit 1 | `if (!source.startsWith('#!/usr/bin/env node\n')) {` | `scripts/check-cli-lifecycle.mjs:100` | removing `assertProductHome` from `bin/uniterra`, or writing `exec dsh` in it | executable bit `:105`; delegation `:109`; guard `:110`; unknown command `:111`; the second launcher `:112` |
| `B66` | cli-lifecycle gate: a command is missing from help or dispatch | `command-help` for each of the fifteen verbs absent from `bin/lib/help.mjs`, and `command-dispatch` for each verb other than `help`/`version` with no `case '<verb>':` in the entry; exit 1 | ``require(helpSource, `'${command}'`, helpPath, 'command-help', ...)`` | `scripts/check-cli-lifecycle.mjs:120` | dropping `logs` from the help table | the verb list is `:59`–`:63`; `help`/`version` are exempt from dispatch at `:121` because they answer before the guard |
| `B67` | cli-lifecycle gate: the installer has one caller | `installer-owner` when `bin/lib/gateway.mjs` no longer names `install-uniterra.mjs`, when the entry no longer calls `prepareHome`, or when any command spells the installer path itself; exit 1 | `require(source, 'install-uniterra.mjs', gatewayPath, 'installer-owner',` | `scripts/check-cli-lifecycle.mjs:130` | calling `scripts/install-uniterra.mjs` from the `install` command instead of `prepareHome` | `prepareHome` call `:131`; the forbid `:132` |
| `B68` | cli-lifecycle gate: the gateway surface | `gateway-profile`/`gateway-member` when the manifest does not declare the profile or the member, `gateway-profile` when the generated profile omits the bundle, `gateway-launch` when `start` loses `--profile gateway`, `--no-open` or `--host`, `gateway-probe` when `probeGateway`/`isGatewayCommand` disappears, `gateway-state` when `statePathOf` disappears; exit 1 | `if (member === undefined \|\| member.bundle !== 'uniterra-gateway') {` | `scripts/check-cli-lifecycle.mjs:141` | dropping the `gateway` profile from the manifest, or launching `start` without `--no-open` | profile list `:137`; generated profile `:145`; launch flags `:149`–`:151`; probe `:152`–`:153`; shared state path `:154` |
| `B69` | cli-lifecycle gate: the record has one writer | `gateway-state` when the state module no longer names `state.json` or `writeState`; `gateway-writer` when the bundle no longer publishes the record or no longer removes only its own on disposal; exit 1 | `require(writer, 'state.json', statePath, 'gateway-state',` | `scripts/check-cli-lifecycle.mjs:158` | having the CLI write `state.json` instead of reading it | `writeState` `:159`; plugin publishes `:161`; disposal `:162` |
| `B70` | cli-lifecycle gate: the desktop attaches instead of spawning | `desktop-attach` when the entry stops exporting `UNITERRA_GATEWAY_STATE`; `desktop-seam` when `apps/desktop/src/main.ts` no longer names `DesktopRemoteHost`, stops reading the record, or loses the CLI-less gateway owner; exit 1 | `require(entry, 'UNITERRA_GATEWAY_STATE', entryPath, 'desktop-attach',` | `scripts/check-cli-lifecycle.mjs:165` | launching the shell without the record while claiming it attaches, or without a backend owner for a packaged launch | seam reads `:185`–`:187`, optional because the vendored tree may be absent (`:183`) |
| `B71` | cli-lifecycle gate: the registration is owned | `registration-owner` when `register.mjs` loses `pointsAt`; `registration-conflict` when it stops refusing a foreign file; exit 1 | `require(source, 'pointsAt', registerPath, 'registration-owner', 'registration does not check who owns the path');` | `scripts/check-cli-lifecycle.mjs:171` | replacing a user's existing `uniterra` with ours | refusal `:172`; the message is `refusing to replace` |
| `B72` | cli-lifecycle gate: the product home | `home-default` when `bin/lib/paths.mjs` no longer defaults to `.uniterra`; `home-guard` when the entry no longer names the `.dsh` home it refuses; exit 1 | `require(source, "'.uniterra'", pathsPath, 'home-default', 'the CLI no longer defaults to the product home');` | `scripts/check-cli-lifecycle.mjs:178` | defaulting the home to `~/.dsh` | the refused name at `:179`; the guard call is `:110` |
| `B73` | installer: an existing profile behind the manifest is reconciled | an installed profile whose declared bundles are missing or installed at another version runs the host install and is read back afterwards; prints `reconcile finished; every declared bundle resolves at the pinned version`, exit 0 | `runProfileInstall(plan, work, home);` | `scripts/install-uniterra.mjs:982` | the 2026-12-03 home: `pdd-software-development` at 1.18.2 while the manifest pins 3.1.0 | the two readings are `missingBundles` (`:545`) and `staleBundles` (`:585`); the installed version is `installedVersionAt` (`:562`); the home is read once more after the whole run (`:1100`) |
| `B74` | installer: a profile already at the pinned versions | prints `… already installed; declared dependencies present at the pinned versions, no install run` (or `created; …` for the profile this run seeded) and runs no install; exit 0 | `if (!needsWork(plan)) {` | `scripts/install-uniterra.mjs:975` | a second `uniterra update` over a reconciled home | `needsWork` is `:957`; the readings are taken after the sync (`:951`–`:952`) |
| `B75` | cli-lifecycle gate: the product's identity is declared once and the shell carries it | `brand-identity` when `packages/uniterra/src/brand.js` no longer declares the product name, the identifier or the home directory, or when `apps/desktop/src/main.ts` names another product or keeps the upstream application name (`app.setName`); `product-home` when the shell does not default `DSH_HOME` to the product home; `packaged-devtools` when a packaged shell still offers developer tools; exit 1 | `require(brand, "export const PRODUCT_NAME = 'uniterra'", brandPath, 'brand-identity',` | `scripts/check-cli-lifecycle.mjs:193` | editing the shell's `PRODUCT_NAME` back to `DeepSeek Harness`, or removing `DSH_HOME`'s default | the identifier and home declarations are `:194`–`:195`; the shell's four literals are `:198`–`:201`; a brand file that cannot be read is the ordinary `missing` row `B64` |
| `B76` | cli-lifecycle gate: the packaging path reads every variable the product declares | `brand-packaging` when the product's `brand.js` names no `DSH_DESKTOP_BRAND_*` variable, or when any variable it names is absent from the vendored `desktop-brand.mjs`; exit 1 | `if (names.length === 0) {` | `scripts/check-cli-lifecycle.mjs:206` | adding `DSH_DESKTOP_BRAND_TAGLINE` to `brand.js` without teaching `desktop-brand.mjs` to read it | the variables are collected at `:205`; each is required in the packaging module at `:209`–`:210`; a missing `desktop-brand.mjs` skips the rule (`:203`–`:204`) |

Conditionals read but not rowed are listed in **Not inventoried** at the end, each with its reason.

## Selection paths

The generator and the four gates are single-pass command flows, so each has one graph. The installer
and the vendored build are *phase pipelines*: a run performs several phases in order, and each phase
has its own selection, so their graphs branch from one entry node with an edge per phase rather than
pretending one predicate decides the whole run. The four gates collect **every** violation rather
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
  P21{"phase 1: arg is --home with one DIR?<br/>scripts/install-uniterra.mjs:1126"}
  P22{"phase 1: --home, else DSH_HOME, else ~/.uniterra<br/>scripts/install-uniterra.mjs:434"}
  P23{"phase 1: home and profile paths are directories?<br/>scripts/install-uniterra.mjs:851"}
  P40{"phase 1: the home's environment record still answers?<br/>scripts/install-uniterra.mjs:865"}
  P24{"phase 1: any own-bundle path owned by a non-package?<br/>scripts/install-uniterra.mjs:892"}
  P25{"phase 2: profile manifest absent?<br/>scripts/install-uniterra.mjs:901"}
  P26{"phase 2: --sync exit 0?<br/>scripts/install-uniterra.mjs:924"}
  P27{"phase 3: needs work (missing or stale)?<br/>scripts/install-uniterra.mjs:957"}
  P28{"phase 3: created by this run?<br/>scripts/install-uniterra.mjs:974"}
  P29{"phase 3: declared bundle missing on the created profile?<br/>scripts/install-uniterra.mjs:951"}
  P30{"phase 3: dsh launcher answers -V?<br/>scripts/install-uniterra.mjs:961"}
  P31{"phase 3: launcher-reserved desktop profile?<br/>scripts/install-uniterra.mjs:638"}
  P32{"phase 3: host install exit 0 and every declared bundle resolves?<br/>scripts/install-uniterra.mjs:983"}
  P33{"phase 4: path under node_modules exists?<br/>scripts/install-uniterra.mjs:711"}
  P34{"phase 4: this tree carries the package?<br/>scripts/install-uniterra.mjs:713"}
  P35{"phase 4: node is a symlink?<br/>scripts/install-uniterra.mjs:717"}
  P36{"phase 4: link target resolves?<br/>scripts/install-uniterra.mjs:719"}
  P37{"phase 4: directory declares this bundle?<br/>scripts/install-uniterra.mjs:744"}
  P38{"phase 4: target declares this bundle and resolves to packages/bundle?<br/>scripts/install-uniterra.mjs:730"}
  P39{"phase 5: a step failed after this run created paths?<br/>scripts/install-uniterra.mjs:213"}
  B15["B15 usage refusal, exit 1"]
  B16["B16 chosen home: --home, DSH_HOME, ~/.uniterra"]
  B17["B17 home or profile path is not a directory, exit 1"]
  B18["B18 created from profiles/name/package.json, two files seeded"]
  B19["B19 installed lists rewritten by build-bundled --sync"]
  B20["B20 link path owned by a non-package, exit 1"]
  B21["B21 create or replace the symlink, realpath verified"]
  B22["B22 already linked or resolvable elsewhere, untouched"]
  B23["B23 dangling link removed; absent package skipped"]
  B73["B73 existing profile reconciled with the manifest"]
  B74["B74 profile already at the pinned versions: no install run"]
  B25["B25 first install: pnpm install or dsh plugin install"]
  B26["B26 no launcher on PATH: profile-install-failed, exit 1"]
  B27["B27 first install failed: profile kept, exit 1"]
  B28["B28 rollback of what this run created"]
  B57["B57 environment-broken: the install step refuses, nothing repaired"]
  E2 -- "phase 1: argv and home" --> P21
  P21 -- "no" --> B15
  P21 -- "yes" --> P23
  E2 -- "phase 1: which home" --> P22
  P22 -- "--home" --> B16
  P22 -- "DSH_HOME, else ~/.uniterra" --> B16
  P23 -- "no" --> B17
  P23 -- "yes" --> P40
  P40 -- "no: environment-broken" --> B57
  P40 -- "yes, or no record" --> P24
  P24 -- "yes" --> B20
  P24 -- "no: phase 2" --> P25
  P25 -- "yes: created and seeded" --> B18
  P25 -- "no: left to the generator" --> P26
  P26 -- "non-zero: rolled back" --> B19
  P26 -- "zero" --> B19
  E2 -- "phase 3: dependencies" --> P27
  P27 -- "no" --> B74
  P28 -- "no: an existing profile" --> B73
  P27 -- "yes" --> P28
  P28 -- "yes" --> P29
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
  E4(["node scripts/check-cli-lifecycle.mjs"])
  P51{"entry: Node shebang, executable, bin/lib, home guard, no second launcher?<br/>scripts/check-cli-lifecycle.mjs:100"}
  P52{"every listed verb has help and a case, help/version exempt?<br/>scripts/check-cli-lifecycle.mjs:120"}
  P53{"only prepareHome runs the installer?<br/>scripts/check-cli-lifecycle.mjs:130"}
  P54{"manifest declares the gateway profile and member; profile mounts it?<br/>scripts/check-cli-lifecycle.mjs:141"}
  P55{"start launches the gateway profile on loopback, probes, shares the state path?<br/>scripts/check-cli-lifecycle.mjs:149"}
  P56{"state module and bundle are one writer?<br/>scripts/check-cli-lifecycle.mjs:158"}
  P57{"entry hands the shell the record?<br/>scripts/check-cli-lifecycle.mjs:165"}
  P58{"registration refuses a foreign file?<br/>scripts/check-cli-lifecycle.mjs:171"}
  P59{"product home default and the refused .dsh?<br/>scripts/check-cli-lifecycle.mjs:178"}
  P60{"every required input readable?<br/>scripts/check-cli-lifecycle.mjs:73"}
  P61{"desktop seam reads the record?<br/>scripts/check-cli-lifecycle.mjs:185"}
  P62{"no violation recorded?<br/>scripts/check-cli-lifecycle.mjs:223"}
  B63["B63 pass: 15 commands and the eight surfaces, exit 0"]
  B64["B64 missing input, exit 1"]
  B65["B65 entry shape refusal, exit 1"]
  B66["B66 help or dispatch refusal, exit 1"]
  B67["B67 installer owner refusal, exit 1"]
  B68["B68 gateway surface refusal, exit 1"]
  B69["B69 record writer refusal, exit 1"]
  B70["B70 desktop seam refusal, exit 1"]
  B71["B71 registration refusal, exit 1"]
  B72["B72 product-home refusal, exit 1"]
  P63{"brand declared once and the shell carries it?<br/>scripts/check-cli-lifecycle.mjs:193"}
  P64{"the packaging path reads every declared variable?<br/>scripts/check-cli-lifecycle.mjs:206"}
  B75["B75 brand or packaged-devtools refusal, exit 1"]
  B76["B76 brand-packaging refusal, exit 1"]
  E4 -- "any rule's input" --> P60
  P60 -- "no" --> B64
  E4 -- "rule 1: entry" --> P51
  E4 -- "rule 2: commands" --> P52
  E4 -- "rule 3: installer" --> P53
  E4 -- "rule 4: gateway declaration" --> P54
  E4 -- "rule 5: gateway launch" --> P55
  E4 -- "rule 6: record writer" --> P56
  E4 -- "rule 7: desktop record" --> P57
  E4 -- "rule 8: registration" --> P58
  E4 -- "rule 9: home" --> P59
  E4 -- "rule 10: seam" --> P61
  E4 -- "rule 11: brand" --> P63
  E4 -- "rule 12: packaging brand" --> P64
  P51 -- "fires" --> B65
  P52 -- "fires" --> B66
  P53 -- "fires" --> B67
  P54 -- "fires" --> B68
  P55 -- "fires" --> B68
  P56 -- "fires" --> B69
  P57 -- "fires" --> B70
  P61 -- "fires" --> B70
  P58 -- "fires" --> B71
  P59 -- "fires" --> B72
  P63 -- "fires" --> B75
  P64 -- "fires" --> B76
  E4 -- "all rules" --> P62
  P62 -- "yes" --> B63
```

```mermaid
flowchart TD
  E5(["node scripts/check-vendor-audit.mjs"])
  P61{"instrument usable: tools, ledger, archive?<br/>scripts/check-vendor-audit.mjs:577"}
  P62{"read 0: no node_modules or .dsh-build?<br/>scripts/check-vendor-audit.mjs:789"}
  P63{"read 1: exactly the recorded differences?<br/>scripts/check-vendor-audit.mjs:993"}
  P64{"read 1b/1c: only scripts.postinstall differs?<br/>scripts/check-vendor-audit.mjs:1099"}
  P65{"read 2: upstream AGENTS.md untouched?<br/>scripts/check-vendor-audit.mjs:1276"}
  P66{"read 3/4: symlink targets and exec bits equal?<br/>scripts/check-vendor-audit.mjs:836"}
  P67{"read 5/6: 30 + 391 files and 8 table rows?<br/>scripts/check-vendor-audit.mjs:908"}
  P68{"every read passed?<br/>scripts/check-vendor-audit.mjs:1316"}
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
  P74{"every destination resolves to testing/generated or the bench scratch root?<br/>scripts/check-bench-monopoly.mjs:1355"}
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

The runtime-environment gate: one rule per owner, then the pass. The rules are independent — each
collects its own violations and several can fire in one run — so the graph fans out from the entry and
folds into the final "no violation" predicate.

```mermaid
flowchart TD
  E7(["node scripts/check-runtime-environment.mjs"])
  P81{"a bundle reads process.env/execPath outside packages/uniterra-runtime/src/?<br/>scripts/check-runtime-environment.mjs:479"}
  P82{"the provider and the consumer seam both exist?<br/>scripts/check-runtime-environment.mjs:508"}
  P83{"bin/lib/paths.mjs resolves runtime/bin/node once, guarded and derived?<br/>scripts/check-runtime-environment.mjs:548"}
  P84{"the install step names each layout literal once and derives both paths?<br/>scripts/check-runtime-environment.mjs:586"}
  P85{"no violation recorded?<br/>scripts/check-runtime-environment.mjs:645"}
  B59["B59 ambient-environment: a read outside the environment bundle"]
  B60["B60 runtime-*: the seam exists on one side only"]
  B61["B61 layout-*: a second copy of the layout"]
  B62["B62 pass: the environment is owned once, exit 0"]
  E7 -- "rule 1: the ambient environment" --> P81
  E7 -- "rule 2: the service seam" --> P82
  E7 -- "rule 3: the CLI layout" --> P83
  E7 -- "rule 4: the install layout" --> P84
  P81 -- "fires" --> B59
  P82 -- "fires" --> B60
  P83 -- "fires" --> B61
  P84 -- "fires" --> B61
  E7 -- "all rules" --> P85
  P85 -- "yes" --> B62
```

## Invariants and traps

- Every command resolves the repository from its own location, never the working directory —
  `scripts/build-bundled.mjs:81`, `scripts/install-uniterra.mjs:93`,
  `scripts/build-vendored-dsh.mjs:24`, `scripts/check-cli-lifecycle.mjs:44`,
  `scripts/check-vendor-audit.mjs:83`, `scripts/check-bench-monopoly.mjs:57-58`. A `cd` before a run
  changes nothing, which is why the checks can be wired into a CI step from anywhere.
- `manifests/bundled.json` is the only member list. The generator reads it as the authority
  (`scripts/build-bundled.mjs:82`), and the installer reads it instead of carrying a second list
  (`scripts/install-uniterra.mjs:96`, `scripts/install-uniterra.mjs:297–355`). A member added to a
  profile by hand disappears on the next `--sync`.
- A profile manifest is generated output, never a source. The generator writes it whole from the plan
  (`scripts/build-bundled.mjs:545-562`) and the header says so
  (`scripts/build-bundled.mjs:2-9`); the installer's "create" copy is the generated file itself
  (`scripts/install-uniterra.mjs:363–380`), so hand-editing a profile's `dsh.profile.bundles` is
  undone by the next start.
- The dependency table is exactly the third-party members, because `dependencies` is the only list
  pnpm installs from (`scripts/build-bundled.mjs:22-27`): an own bundle is linked into the profile by
  the installer (`scripts/install-uniterra.mjs:47–53`) and an installation member is resolved from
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
- The installer makes the home match the manifest, whether this run created the profile or found it: a
  declared bundle that is absent, or installed at another version than the one the manifest pins, runs the
  host install and is verified after it (`scripts/install-uniterra.mjs:940`–`:1003`, `:1100`). The startup
  check still owns the refusal; the install exists so that a home the user already has is not the reason for
  that refusal (`REQ-F-F4-1` governed the old rule, which this change replaces).
- `desktop` is a launcher-reserved profile (`scripts/install-uniterra.mjs:133–142`): every
  `dsh plugin --profile desktop …` is refused before pnpm starts (`vendor/dsh-harness/apps/cli/src/args.ts:84`,
  `vendor/dsh-harness/apps/cli/src/args.ts:199`), so the installer runs `pnpm install` in that profile
  directory instead (`scripts/install-uniterra.mjs:637–698`).
- Rollback removes only what this run created, newest first, and keeps a directory whose content it
  did not create (`scripts/install-uniterra.mjs:246–284`). A first install the registry could not
  complete is the one failure that does **not** roll back
  (`scripts/install-uniterra.mjs:223–239`).
- The vendored tree builds only through its own lifecycle, with `CI=1` and a frozen lockfile
  (`scripts/build-vendored-dsh.mjs:57-72`), and never touches the parent repository's Git config; the
  ledger's no-op `postinstall` is what keeps `pnpm install` from reconfiguring this worktree
  (`vendor/dsh-harness/VENDOR.md:52-54`).
- The lifecycle gate reads the CLI, not a description of it: `bin/uniterra` must start with the Node
  shebang, be executable, delegate to `bin/lib/`, call `assertProductHome` and refuse an unknown command
  by name (`scripts/check-cli-lifecycle.mjs:100`–`:112`); every one of the fifteen verbs must appear in
  `bin/lib/help.mjs` and, except `help`/`version`, have a `case` in the entry (`:115`–`:123`); and only
  `prepareHome` may run `scripts/install-uniterra.mjs` (`:130`–`:132`). The home and the record are the
  same judgement from the other side: `bin/lib/paths.mjs` must default to `.uniterra`, the entry must
  name the `.dsh` it refuses (`:178`–`:179`), and the state module and the bundle must be the only
  writer (`:158`–`:162`). The identity is the same judgement a third time: `packages/uniterra/src/brand.js`
  declares the name, identifier and home once (`:193`–`:195`), the shell must carry those literals
  (`:198`–`:201`), and every packaging variable the declaration sets must be read by
  `apps/desktop/scripts/desktop-brand.mjs` (`:205`–`:210`).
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
- The install step judges an existing environment and owns no part of it: `judgeEnvironment`
  (`scripts/install-uniterra.mjs:772`) reads `runtime/record.json`, checks that the pieces it names exist
  and answer, and refuses a broken one before the first write; it does not download, unpack or write a
  record, because a repair here would make `environment-broken` unreachable (`REQ-A-J-2`). The layout it
  names once (`runtime`, `record.json`, `bin`) is the CLI's and the bundle's own, which is what
  `check-runtime-environment.mjs`'s `layout-install` rule holds to one copy; the CLI's copy of the same
  layout is `layout-cli`, judged from `bin/lib/paths.mjs`.
- The environment's owner is one bundle and one CLI module, and one gate says so:
  `check-runtime-environment.mjs` refuses any `process.env`/`process.execPath` read outside
  `packages/uniterra-runtime/src/` (`ambient-environment`), a service seam present on one side only
  (`runtime-*`), and a second copy of the layout (`layout-cli` in `bin/lib/paths.mjs`,
  `layout-install` in the installer). A child started with the ambient environment is refused by a gate,
  not caught in review.
- None of the seven commands writes outside its own target: the generator writes `profiles/` and the
  named home, the installer writes the resolved home, the vendored build writes `vendor/dsh-harness`,
  and the four checks write nothing — not enforced by a shared guard, but true of every write site
  read for this study.

## Verify

```sh
for f in scripts/*.mjs; do node --check "$f"; done

# the four gates; all read-only
node scripts/check-cli-lifecycle.mjs
node scripts/check-runtime-environment.mjs
node scripts/check-bench-monopoly.mjs
node scripts/check-vendor-audit.mjs   # first run fetches the pinned archive (~43 MB) into $TMPDIR
```

`build-bundled.mjs` rewrites `profiles/` only when the manifest or a package version changed, so it is
safe to run on a clean tree; `install-uniterra.mjs` and `build-vendored-dsh.mjs` do write (a home and
the vendored tree), so they are not part of a read-only check. Verified for this study: all seven
`node --check` clean; `check-cli-lifecycle` exit 0 (15 commands, one installer path, the gateway profile
on loopback, one record writer, one owned registration, the product home, the external-gateway seam, one
brand);
`check-runtime-environment` exit 0 (32 bundle files, 2 ambient reads, one provider, one consumer, one CLI
layout, one install layout); `check-bench-monopoly` exit 0 (7 harnesses, 0 violations). `check-vendor-audit`
passes on a checkout that has not been installed or built (`B42`: 31 fenced exceptions, 13 symlinks, 10
executables, 30 + 391 `AGENTS.md`, 8 divergence-table rows, 19 changed-file digests); on a built working tree it
refuses before read 1, which is its own contract rather than a rule failure.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` All seven files are executables
at one level; the helpers they import are Node built-ins, and every other tree they touch
(`profiles/`, `packages/`, `testing/`, `manifests/`, `bin/`, `vendor/dsh-harness/`) is another study
unit's root.

## Not inventoried

Read, but deliberately not rowed, with the reason:

- **The lifecycle gate's rule helpers** — `scripts/check-cli-lifecycle.mjs:67`–`:95` (`rel`, `read`,
  `lineOf`, `require`, `forbid`) and the verb list at `:59`–`:63`. Each helper only records the violation
  a row already names; the list is data the rows read, not a decision of its own.
- **The generator's helper validators** — `scripts/build-bundled.mjs:132-165` (`isPlainObject`,
  `requireString`, `requireBundleList`), `:173-201` (`treePackages`), `:674-684` (`packagePathIn`).
  Each only names the failure that `B04`, `B05`, `B07` or `B14` already carries; `packagePathIn`'s
  refusal is folded into `B14` rather than given its own row.
- **The installer's plan readers** — `scripts/install-uniterra.mjs:388–415` (`ownPackageDirs`,
  `packageNameAt`), `:515–528` (`declaredDependencyNames`), `:709–757` (`planLink`). `planLink`'s
  seven actions are rowed as four outcomes (`B20`–`B23`); the other readers only feed those rows.
- **The installer's duplicate summary** — `scripts/install-uniterra.mjs:963–997`. It re-prints the
  launcher refusal `B26` already prints per profile; the `nothing changed` line
  (`:1116–1118`) is a count of zero actions, not a decision.
- **The vendored build's Node comparison** — `scripts/build-vendored-dsh.mjs:34-41`, and the
  `--version` probe's stdout/stderr split (`:86-94`). Folded into `B32` and `B34`; neither has an
  outcome the row does not describe.
- **The audit's ledger readers** — `scripts/check-vendor-audit.mjs:226–235`, `:408–501`. Every
  refusal they raise is the same exit-2 instrument verdict (`B43`); the individual reasons
  (`ledger-unreadable`, `ledger-pin-inconsistent`, `ledger-audit-not-dry-run`,
  `ledger-audit-target`) are printed detail, not separate caller decisions. Read 1b's duplicate-key
  guard (`:1132–1136`) is folded into `B46`; read 2's import-commit search (`:1213–1232`) and the
  archive-count guard (`:1254–1259`) into `B47`.
- **The audit's tree walkers** — `scripts/check-vendor-audit.mjs:695-732` (`walkTree`), `:1019-1050`
  (`deepDifferences`), `:1111-1138` (the byte-level `postinstall` compare). They are the comparison mechanism behind `B45`, `B46` and `B48`.
- **The bench gate's static analyser** — `scripts/check-bench-monopoly.mjs:219-498` (`maskSource`,
  call sites, imports, export readers), `:1070-1253` (expression and parameter evaluation),
  `:1609-1618` (argv and bench-entry preconditions). The analyser is how a destination is resolved
  (`B53`) and how a `takeSample` call is counted (`B54`); its internal heuristics have no
  caller-observable outcome of their own. The bench-entry precondition (`:1618`, `:1610`) only fires
  when the check is run against a tree that already fails `B54`.
- **The new gate's maskers** — `scripts/check-runtime-environment.mjs:204` (`maskComments`) and `:260`
  (`maskSource`) and the tokenizer-like scanning around them (`:104`–`:374`). They decide what counts as a
  code line; every outcome they can produce surfaces through `B59`–`B61`. `maskComments` keeps string
  literals because the seam's needle is a call argument, and `maskSource` blanks them because an ambient
  read is code.
- **The per-file JSDoc rationales** — the 40–70-line headers of
  `scripts/build-bundled.mjs`, `scripts/install-uniterra.mjs`, `scripts/check-cli-lifecycle.mjs`,
  `scripts/check-runtime-environment.mjs`, `scripts/check-vendor-audit.mjs` and
  `scripts/check-bench-monopoly.mjs`. They state intent
  (`REQ-A-C-1`, `REQ-A-C-2`, `REQ-A-C-3`, `REQ-F-F4-1`, `D013`, `D017`, `D018`, `D020`, `D024`) that
  the cited predicates enforce; a claim with no enforcing line is recorded in **Invariants** as
  `not enforced` rather than rowed.
- **The trees the commands operate on** — `manifests/bundled.json` (its current 13-member shape),
  `profiles/`, `packages/`, `testing/`, `bin/` and `vendor/dsh-harness/`. They are the inputs and
  outputs here; their own behaviour belongs to their own study files, and `bin/AGENTS.md` already
  records the CLI's side of `B63`–`B72`.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- re-check: at the home-isolation change (2026-12-02) — `B16` reworded, `B56` added, every `scripts/check-shell-handover.mjs:` and `scripts/install-uniterra.mjs:` citation re-mapped by hunk, and the four negative controls recorded under `B56`.
- re-check: at the isolated-dependency-environment change (2026-12-02, committed in `9bd074d5`) — `B57`–`B62` added; every `scripts/install-uniterra.mjs:` and `scripts/check-shell-handover.mjs:` citation re-mapped from `git diff -U0`'s hunks (893 → 994 and 988 → 1,109 lines); the new gate (`scripts/check-runtime-environment.mjs`, 713 lines) entered the scope, the entry-point table, the graphs and the verify block; the pass row's verified run updated to the current shell.
- re-check: at the gateway-split change (2026-12-03) — the POSIX shell and its gate were deleted; `B36`–`B41`,
  `B56` and `B58` were retired by removal, `scripts/check-cli-lifecycle.mjs` entered as `B63`–`B72`, and
  `B59`–`B62` were rewritten against the gate's new `layout-cli` rule (the runtime gate went from 713 to 686
  lines). `bin/AGENTS.md` was replaced and `packages/uniterra-gateway/AGENTS.md` written in the same change;
  the root table's row counts follow this file.
- by: `pdd-study` round `1`
- re-check: at the launcher-ownership and home-reconciliation change (2026-12-03, uncommitted at writing)
  `B24` retired with the rule it described (an installed profile was never repaired); `B22` gained the relink
  arm, `B25` the purge answer, `B26` the direct-executable arm, and `B27` the post-install verification;
  `B73`/`B74` are new. Every citation to `scripts/install-uniterra.mjs`, `bin/lib/gateway.mjs` and
  `testing/bench/lib/boot.mjs` in the ten product files was re-mapped mechanically; the gates are green and
  the bench flows were not re-run.
- re-check: at the missing-bundle repair (2026-12-03, 0.23.2) `B25` gained the direct/forced arms: the
  launcher's `plugin install` forwarder refuses a profile whose declared bundle does not resolve, and
  `pnpm install` over a hoisted tree answers up to date for a package that is gone, so a missing bundle
  is repaired with `pnpm install --force` in the profile directory. The installer test covers it.
- re-check: at the repair of the owner's criterion (2026-12-05) the vendored shell gained
  `src/product-home.ts`, `src/product-version.ts`, `src/gateway-ensure.ts`, the brand pair and four test
  files, and the ledger's fenced block grew to 31 entries with 19 changed-file digests (eight divergence
  rows unchanged). `scripts/check-vendor-audit.mjs`'s two count constants moved on the same lines, so its
  line count and every citation stay; `B42`'s verified run and the Verify paragraph now name 31 and 19.
  `check-cli-lifecycle.mjs` gained no rule this round: `brand.js`'s new version constant is not one of the
  compared literals, so `B75`/`B76` and their citations are unchanged.
- re-check: at the product-identity change (2026-12-04, uncommitted at writing) `scripts/check-cli-lifecycle.mjs`
  gained the `brand` rule, a twelfth rule in the graph: `B75` (`brand-identity`, `product-home`,
  `packaged-devtools`) and `B76` (`brand-packaging`) are new, `B63`'s pass line and read list gained the
  product brand, `B70` gained the `EnsuredGatewayHost` require, and every `check-cli-lifecycle.mjs:`
  citation moved with the file (94→100, 114→120, 124→130, 135→141, 152→158, 159→165, 165→171, 172→178,
  191→223, 199→231, and the helpers 67→73 with `:65`–`:71`→`:71`–`:77`). `scripts/check-vendor-audit.mjs`
  now records 13 fenced exceptions, 8 divergence-table rows and 7 changed-file digests, so `B42`'s
  verified run, `B45`'s entry count, `B49`'s table-row count and the Verify paragraph were updated; the
  file's line count did not move, so its citations stayed. Re-opening the installer rows found the
  study one revision behind that file (the environment judge, the reconcile step and the link planner
  had been restructured): every `install-uniterra.mjs:` citation was re-mapped from the quoted
  predicates as they now stand (1111→1126, 947→865/962, 987→907, 1024→924, 965→963, 1085→1100, and the
  rest), and the installer graph's phase nodes were re-mapped with them. The runtime gate now reads 32
  bundle files rather than 26, so `B62`'s verified example and the Verify paragraph say 32. The file now
  holds 67 rows
  (`B75`/`B76` added); the two mermaid blocks whose nodes moved (`E2` installer and `E4` lifecycle) were
  re-rendered.
<!-- study:end -->
