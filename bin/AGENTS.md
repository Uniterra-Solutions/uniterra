# bin — the command line

<!-- study:begin -->
## Scope

`bin/` holds the product's terminal entry, `bin/uniterra`, and the four modules under `bin/lib/` it
delegates to. A caller gets the whole lifecycle from that one command: `install` registers the command,
completions and an optional launch agent; `start` / `gateway` / `stop` / `restart` / `status` / `logs`
own the headless backend; `desktop` and `tui` are the two frontends; `update` and `uninstall` move the
home and the registration; `doctor` reads the installation; `plugin` forwards to the launcher. `help` and
`version` answer before the home is touched. The entry carries no lifecycle rule of its own: it resolves
the installation root, the home and the version, refuses the home an independently installed dsh owns, and
dispatches one function per command (`bin/uniterra:38`–`:41`, `:49`, `:426`). The lifecycle lives in
`bin/lib/gateway.mjs`, the registration in `bin/lib/register.mjs`, the shared readings in
`bin/lib/process.mjs`, and the environment/home resolution in `bin/lib/paths.mjs`.
`scripts/check-cli-lifecycle.mjs` refuses a second launcher, an undispatched help command, a second
installer path, a gateway that is not on loopback, a registration that can overwrite a foreign file, a home
that is not the product's, and an Electron shell without the external-gateway seam.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI, bare | `uniterra` (no arguments) | `bin/uniterra:432` |
| CLI, help and version | `uniterra --help`, `uniterra help <command>`, `uniterra version` | `bin/uniterra:433`–`:438` |
| CLI, lifecycle | `uniterra install\|update\|uninstall\|doctor\|start\|gateway\|stop\|restart\|status\|logs\|desktop\|tui\|plugin` | `bin/uniterra:451`–`:463` |
| CLI, unknown word | any other first word | `bin/uniterra:466` |
| `assertProductHome` | every command that uses the home | `bin/uniterra:49` |
| Gateway lifecycle | `startGateway`, `stopGateway`, `restartGateway`, `gatewayStatus`, `readGateway` | `bin/lib/gateway.mjs:148`, `:231`, `:272`, `:282`, `:95` |
| Registration | `register`, `unregister`, `registerService`, `registrationOf`, `registrationConflict` | `bin/lib/register.mjs:230`, `:330`, `:270`, `:352`, `:211` |
| Home and environment | `homeOf`, `runtimeNodeOf`, `runtimeBinOf`, `launcherOf`, `childEnvironment` | `bin/lib/paths.mjs:39`, `:68`, `:78`, `:123`, `:141` |
| Process facts | `isAlive`, `commandOf`, `readTail`, `spawnDetached` | `bin/lib/process.mjs:28`, `:43`, `:147`, `:102` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bare command | enters the TUI exactly as before: prepare the home, run `dsh --profile uniterra` | `if (first === undefined) return commandTui([])` | `bin/uniterra:432` | `uniterra` | no gateway is started; `B13`'s path |
| `B02` | help or version | prints the product's help or version and exits 0; no home is read or written, no process starts | `if (first === '-h' \|\| first === '--help')` and `if (first === '-v' \|\| first === '--version')` | `bin/uniterra:433`, `:437` | `uniterra --help` on a machine that never installed | the guard at `bin/uniterra:441` excludes `help` and `version` from `assertProductHome` |
| `B03` | the other installation's home | stderr `home-isolation: this run would use ~/.dsh …`, exit 1; nothing is prepared, started or registered | `if (resolve(candidate) === resolve(join(homedir(), '.dsh')))` | `bin/uniterra:50` | a shell that exported `DSH_HOME=~/.dsh` | the product home is `~/.uniterra`, or an explicit scratch directory |
| `B04` | unknown command | stderr `unknown-command: unknown command "strat"`, a nearest-command hint when one exists, exit 1; the launcher is never invoked | `throw new CliError('unknown-command', …)` | `bin/uniterra:466` | `uniterra strat` → ``did you mean `start`?`` | the suggestion threshold is `bin/lib/help.mjs:178` |
| `B05` | install | prepares the home, then writes a launcher symlink this tree owns, bash and zsh completions and — with `--service` — a macOS launch agent; prints what it wrote | `function commandInstall(args) {` | `bin/uniterra:118` | `uniterra install --bin-dir /tmp/bin --data-dir /tmp/data` | the install reads `registrationConflict` before `prepareHome` (`bin/uniterra:123`), so a path that already holds a foreign file is refused as `registration-conflict` before any profile is rewritten (`bin/lib/register.mjs:211`); a link an earlier delivery of this product wrote is taken over instead (`bin/lib/register.mjs:170`); the installer is `prepareHome` (`bin/lib/gateway.mjs:121`), which names the launcher this run resolved as `UNITERRA_DSH` — the tree's vendored CLI first, a `dsh` on `PATH` only when the tree has no build (`bin/lib/paths.mjs:123`; `bin/lib/gateway.mjs:127`–`:128`) |
| `B06` | start, gateway already running | `already-running`, the existing origin and a hint, exit 1; no install runs and no second process starts | `if (before.kind === 'running') {` | `bin/uniterra:153` | `uniterra start` twice | `startGateway` repeats the check under a start lock (`bin/lib/gateway.mjs:95`, `:68`) |
| `B07` | start, detached | waits for the gateway to publish its record, then prints the origin, the authenticated URL and the stop hint; the child keeps running | `const ready = await waitFor(() => {` | `bin/lib/gateway.mjs:202` | `uniterra start` on a fresh home | the wait budget is 300 s (`startGateway` default); a child that exits early is `gateway-exited`, a silent one `gateway-not-ready`, both with the log tail |
| `B08` | start, foreground | runs the gateway in this terminal; the terminal owns its output and exit status | `if (foreground) {` | `bin/lib/gateway.mjs:191` | `uniterra gateway` | the launchd agent runs this arm |
| `B09` | stop | asks the record's process, sends SIGTERM, waits 12 s, then SIGKILL; reports `gateway stopped` or `stop-forced`; removes the record it owns | `export async function stopGateway(options)` | `bin/lib/gateway.mjs:241` | `uniterra stop` | a record whose process is gone or no longer answers the health route is cleared as stale; a record the CLI cannot ask is refused as `gateway-unverified`, never signalled |
| `B10` | restart | stops what is recorded, then starts one fresh gateway; prints the new origin | `export async function restartGateway(options)` | `bin/lib/gateway.mjs:282` | `uniterra restart` | the home is prepared once before the stop |
| `B11` | status | prints running/pid/origin/version/since/url, or `stopped`; exit 0 running, 3 stopped, 1 unreadable; `--json` prints the same fields | `async function commandStatus(args)` | `bin/uniterra:205` | `uniterra status`; `uniterra status --json` | the reading is `readGateway` (`bin/lib/gateway.mjs:95`): record + pid + health route, then the command line |
| `B12` | logs | prints the last 80 lines (or `--lines N`), or follows with `tail -f`; an absent log is a sentence, not an error | `const tail = readTail(path, lines)` | `bin/uniterra:236` | `uniterra logs --follow` | the log is `<home>/gateway/gateway.log`; `logs` never starts a gateway |
| `B13` | desktop | attaches to a running gateway by passing its record; without one, runs the desktop verb in its embedded mode; `--start` starts a gateway first and always attaches | `function commandDesktop(args)` | `bin/uniterra:249` | `uniterra desktop`; `uniterra desktop --start` | the record is `UNITERRA_GATEWAY_STATE` (`bin/uniterra:275`); closing the window never stops a gateway |
| `B14` | tui / plugin | `tui` runs the terminal profile with the remaining words; `plugin` forwards the words to the launcher's own plugin command | `function commandTui(args)` and `function commandPlugin(args)` | `bin/uniterra:281`, `:289` | `uniterra tui --resume abc`; `uniterra plugin --profile uniterra add x` | both prepare the home first; neither is parsed by the product |
| `B15` | update | if a gateway is running, stops it; runs the installer sync; restarts on the recorded host and port; prints one summary line | `const before = await readGateway(home);` | `bin/uniterra:299` | `uniterra update` | the delivery tree is not replaced; a sync failure is `update-failed`; a remote-entry install updates by running `npx @uniterra-solutions/uniterra` again, never through this command |
| `B16` | uninstall | refuses while a gateway runs (`gateway-running`); removes only the paths this tree owns; `--purge` also removes the delivery trees the remote entry recorded in `<home>/source.json`, then the home, after refusing `/` and the user's home | `if (current.kind === 'running') {` | `bin/uniterra:331` | `uniterra uninstall --purge` | a foreign launcher or completion is left alone by `unregister` (`bin/lib/register.mjs:330`); the record is read before the home is removed (`bin/uniterra:367`), and the tree root falls back to `sourceRootOf()` when no record exists |
| `B17` | doctor | prints one line per check — node, launcher, home, source, runtime, three profiles, command, completions, launch agent, gateway, docker — and exits 1 only when a required check fails | `async function commandDoctor(args)` | `bin/uniterra:375` | `uniterra doctor --bin-dir /tmp/bin --data-dir /tmp/data` | every check is a read; `--bin-dir`/`--data-dir` check a non-default registration; the `source` row names the remote entry's version and tree, or says the product was not installed from the package |
| `B18` | registration ownership | a path that is not this product's registration is refused rather than replaced; a link an earlier delivery of the product wrote is taken over | `if (conflict !== undefined) throw new Error(conflict)` | `bin/lib/register.mjs:236` | a real `uniterra` file in `~/.local/bin`; an upgrade over the previous version's link | `registrationConflict` is read before the home is prepared (`bin/uniterra:123`); an earlier delivery is recognized by the tree its target names (`deliveryTreeOf`, `bin/lib/register.mjs:170`) and replaced by `register`, while `pointsAt` (`:154`) and `ownsRegistration` (`:191`) keep a regular file or a link elsewhere foreign |
| `B19` | gateway record reading | a record is running only when its pid is alive, its home matches, and either the health route answers for that pid/start time or the command line names `--profile gateway` | `const answered = await probeGateway(state);` | `bin/lib/gateway.mjs:105` | a reused pid after a crash | the health route is the gateway's own (`packages/uniterra-gateway/src/index.js`); the command-line fallback is for a host whose health route is unreachable |
| `B20` | gateway launch | writes `launch.json` beside the record, spawns `dsh --profile gateway --no-open --host … --port …`, and waits for the gateway itself to write `state.json` | `const args = [` | `bin/lib/gateway.mjs:184` | a fresh start at port 0 | the CLI never writes `state.json`; `acquireStartLock` keeps two starts from both deciding the home is idle (`bin/lib/gateway.mjs:68`) |
| `B28` | launcher resolution | an explicit `UNITERRA_DSH` wins; otherwise the vendored CLI this delivery built runs on the home's provisioned node (or this process's node before the first provision); a `dsh` on `PATH` is the last arm, for a tree that carries no build | `if (typeof explicit === 'string' && explicit !== '')` | `bin/lib/paths.mjs:124` | `uniterra start` on a machine whose global npm install also carries `@uniterra-solutions/uniterra` | a `dsh` from `PATH` resolves a profile's bundles from *its* install directory first, so a stale copy beside that installation shadows the delivery (2026-12-03: a global 0.21.0 shadowed a fresh 0.23.0); the bench names its shim explicitly (`testing/bench/lib/boot.mjs:286`); `prepareHome` passes the same resolution to the installer (`bin/lib/gateway.mjs:128`) |

## Selection paths

The entry: the home guard, then one command.

```mermaid
flowchart TD
  E1(["uniterra [command]"])
  P1{"first word present?<br/>bin/uniterra:432"}
  P2{"-h/--help or -v/--version?<br/>bin/uniterra:433"}
  P3{"home is ~/.dsh?<br/>bin/uniterra:49"}
  P4{"known command?<br/>bin/uniterra:444"}
  B01["B01 bare: enter the TUI"]
  B02["B02 help/version: print, exit 0"]
  B03["B03 home-isolation refusal"]
  B04["B04 unknown-command refusal with a suggestion"]
  P5{"start: already running, or foreground?<br/>bin/lib/gateway.mjs:161"}
  B05["B05 install"]
  B06["B06 start: already running"]
  B07["B07 start: detached"]
  B08["B08 start: foreground"]
  B09["B09 stop"]
  B10["B10 restart"]
  B11["B11 status"]
  B12["B12 logs"]
  B13["B13 desktop"]
  B14["B14 tui/plugin"]
  B15["B15 update"]
  B16["B16 uninstall"]
  B17["B17 doctor"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "help/version" --> B02
  P2 -- "other" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "no" --> B04
  P4 -- "install" --> B05
  P4 -- "start" --> P5
  P5 -- "already running" --> B06
  P5 -- "detached" --> B07
  P5 -- "foreground" --> B08
  P4 -- "stop" --> B09
  P4 -- "restart" --> B10
  P4 -- "status" --> B11
  P4 -- "logs" --> B12
  P4 -- "desktop" --> B13
  P4 -- "tui/plugin" --> B14
  P4 -- "update" --> B15
  P4 -- "uninstall" --> B16
  P4 -- "doctor" --> B17
```

The gateway reading decides every lifecycle command that depends on "is it running?".

```mermaid
flowchart TD
  E2(["readGateway(home)<br/>bin/lib/gateway.mjs:95"])
  P11{"record absent?<br/>bin/lib/gateway.mjs:96"}
  P12{"record readable?<br/>bin/lib/gateway.mjs:97"}
  P13{"state.home === home?<br/>bin/lib/gateway.mjs:100"}
  P14{"pid alive?<br/>bin/lib/gateway.mjs:101"}
  P15{"health route answers for this pid/start?<br/>bin/lib/gateway.mjs:104"}
  P16{"command line names --profile gateway?<br/>bin/lib/gateway.mjs:111"}
  B21["stopped"]
  B22["unreadable"]
  B23["stopped, stale: another home"]
  B24["stopped, stale: process gone"]
  B25["running"]
  B26["running (fallback)"]
  B27["unverified: no answer and no readable command line"]
  E2 --> P11
  P11 -- "yes" --> B21
  P11 -- "no" --> P12
  P12 -- "no" --> B22
  P12 -- "yes" --> P13
  P13 -- "no" --> B23
  P13 -- "yes" --> P14
  P14 -- "no" --> B24
  P14 -- "yes" --> P15
  P15 -- "true" --> B25
  P15 -- "false" --> B24
  P15 -- "undefined" --> P16
  P16 -- "yes" --> B26
  P16 -- "no" --> B27
```

The helper layer: who owns the registration path, what the record means, and
how one launch is made.

```mermaid
flowchart TD
  E3(["a lifecycle helper is called"])
  P21{"the command path is this product's registration (this tree's or an earlier delivery's)?<br/>bin/lib/register.mjs:211"}
  P22{"the record is absent, readable, answered for, or the command line readable?<br/>bin/lib/gateway.mjs:95"}
  P23{"a launch was asked for?<br/>bin/lib/gateway.mjs:148"}
  B18["B18 registration refuses a foreign file; a previous delivery's link is taken over"]
  B19["B19 running / stopped / unreadable / unverified"]
  B20["B20 write launch.json, spawn the gateway profile, wait for its record"]
  E3 --> P21
  P21 -- "no" --> B18
  P21 -- "yes" --> P23
  E3 --> P22
  P22 -- "any" --> B19
  E3 --> P23
  P23 -- "yes" --> B20
  E3 --> P21L
  P21L{"explicit UNITERRA_DSH, else the tree's built CLI, else dsh on PATH?<br/>bin/lib/paths.mjs:123"}
  P21L -- "any" --> B28
```

## Invariants and traps

- **The gateway's record has one writer.** `packages/uniterra-gateway/src/index.js` imports `writeState`;
  `bin/lib/gateway.mjs` imports only `readState`/`removeStateOf`. A CLI that writes a record it did not
  observe makes a failed start look running (`scripts/check-cli-lifecycle.mjs`, `gateway-writer`).
- **A pid is never signalled on the record alone.** `stopGateway` asks the health route; a process that
  does not answer and whose command line cannot be read is `gateway-unverified`, not a guess
  (`bin/lib/gateway.mjs:102`, `:231`). A reused pid is the failure this prevents.
- **The start lock is taken before the launch and released in `finally`.** Two `start` commands cannot both
  pass the "idle" check; a stale lock is replaced (`bin/lib/gateway.mjs:68`).
- **The CLI never writes the home for `help`, `version`, `status`, `logs` or `doctor`.** `help`/`version`
  return before the guard; `status`/`logs`/`doctor` read only. Only the commands that need a profile call
  `prepareHome` (`bin/lib/gateway.mjs:118`).
- **`~/.dsh` is refused even when explicitly set.** The home is the product's; an explicit other home is
  allowed for tests, but the one an independently installed dsh owns is not (`bin/uniterra:49`).
- **Install owns its own registration, not only its own tree.** A link to an earlier delivery's launcher is
  the registration an upgrade replaces; a regular file, or a link that names no delivery of this product,
  is a `registration-conflict`. The install reads the refusal before `prepareHome`, so a foreign command
  refuses the run before any profile is rewritten. Completions and the launch agent are written beside,
  never over, another installation's (`bin/lib/register.mjs:211`, `:236`; `bin/uniterra:123`).
- **The desktop's gateway is not stopped by the desktop.** `uniterra desktop` attaches when a gateway is
  already running (or when `--start` asked for one), passes its record, and waits for the window; it never
  calls `stopGateway` after the window closes (`bin/uniterra:249`). `DesktopRemoteHost.stop` is a no-op in
  the vendored seam. Without a gateway the desktop keeps its embedded mode.
- **The foreground and detached arms share one launch.** Both write `launch.json` and select
  `--profile gateway`; only the process ownership differs (`bin/lib/gateway.mjs:148`). A second launch
  path would split the state contract.

## Verify

```sh
node --check bin/uniterra
/opt/homebrew/bin/node --test bin/lib/help.test.mjs bin/lib/lifecycle.test.mjs packages/uniterra-gateway/src/state.test.mjs
node scripts/check-cli-lifecycle.mjs
DSH_HOME=/tmp/uniterra-scratch ./bin/uniterra --help
DSH_HOME=/tmp/uniterra-scratch ./bin/uniterra status; echo $?   # 3 when stopped
```

The lifecycle was exercised on 2026-12-03 against a scratch home: install (both registration paths),
start (detached, health route, state record), second start (`already-running`), stop (`gateway stopped`),
status (0 running / 3 stopped), update, uninstall (refused while running, removed while stopped), and the
desktop verb's external-gateway arm (Electron reached; the renderer cannot start in this agent's sandbox).
The F5 harness passed all eight cells on 2026-12-03, both on the host with the installed `dsh` and in the
Docker image (`testing/docker/run.sh`, F5 only), which is the check that the shell word mapping survived
the CLI.

## Nested package roots

None — `bin/` holds the entry and four modules; `bin/lib/` has no manifest and no entry of its own.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`, refreshed 2026-12-03 for the
  gateway-split change; every `bin/uniterra:` and `bin/lib/*.mjs:` citation was read from the working tree,
  not re-mapped by hunk.
- unit: `bin/` — the CLI entry and its modules.
- by: the gateway-split change; the previous map (a POSIX shell with one sync and one handover) is replaced,
  not amended, because the boundary it described no longer exists.
- re-check: at the launcher-ownership change (2026-12-03) `B05`'s note and the home row were re-read; `B21`
  is new and numbered `B28` (the vendored CLI now precedes a `dsh` on `PATH`), and the `launcherOf` row in the helper graph was
  added. The installer call is one line moved (`bin/lib/gateway.mjs:121`).
- re-check: at the installation-takeover change (2026-12-03, 0.23.3) `B18` and `B05` were rewritten:
  `registrationConflict` now refuses a foreign command before the home is prepared, while a link an earlier
  delivery wrote is replaced instead of refused (the state a `npx` upgrade of a registered machine starts
  from). `register` no longer owns that predicate; `pointsAt` stays exact. Every `bin/uniterra:` and
  `bin/lib/register.mjs:` citation in this file was re-mapped from the change's hunks (`bin/uniterra` +2,
  `register.mjs` per symbol), and the three stale sites the remap exposed (`B04`, `B13`'s record path,
  `B16`'s record read) were re-opened and corrected rather than shifted.
<!-- study:end -->

