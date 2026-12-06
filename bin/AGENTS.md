# bin — the command line

<!-- study:begin -->
## Scope

`bin/` holds the product's terminal entry, `bin/uniterra`, and the five modules under `bin/lib/` it
delegates to. A caller gets the whole lifecycle from that one command: `install` registers the command,
completions and an optional launch agent and, with `--app`, publishes and installs the desktop
application; `start` / `gateway` / `stop` / `restart` / `status` / `logs` own the headless backend;
`desktop` and `tui` are the two frontends; `update` and `uninstall` move the home and the registration,
and both refuse while the installed application is running; `uninstall` also removes that application and
its record; `doctor` reads the installation; `space` reports and reclaims the product's disk footprint; `plugin`
forwards to the launcher. `help` and `version`
answer before the home is touched. The entry carries no lifecycle rule of its own: it resolves the
installation root, the home and the version, refuses the home an independently installed dsh owns, and
dispatches one function per command (`bin/uniterra:43`–`:46`, `:54`, `:474`). The lifecycle lives in
`bin/lib/gateway.mjs`, the registration in `bin/lib/register.mjs`, the shared readings in
`bin/lib/process.mjs`, the environment/home resolution in `bin/lib/paths.mjs`, the update steps in
`bin/lib/update.mjs`, and the old-process close an update runs first in `bin/lib/install.mjs`. The application facts
the install, update, uninstall and doctor commands need are imported from the `uniterra` bundle
(`bin/uniterra:38`–`:41`): the CLI removes and inspects that application, it never builds or packages one.
`scripts/check-cli-lifecycle.mjs` refuses a second launcher, an undispatched help command, a second
installer path, a gateway that is not on loopback, a registration that can overwrite a foreign file, a home
that is not the product's, an Electron shell without the external-gateway seam, and a product identity
that the brand, the packaged shell and the packaging path do not declare alike.

## Entry points

| Entry point                               | Invocation                                                                                                                                                          | Site                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| CLI, bare                                 | `uniterra` (no arguments)                                                                                                                                           | `bin/uniterra:490`                                                     |
| CLI, help and version                     | `uniterra --help`, `uniterra help <command>`, `uniterra version`                                                                                                    | `bin/uniterra:491`–`:514`                                              |
| CLI, lifecycle                            | `uniterra install\|update\|uninstall\|doctor\|start\|gateway\|stop\|restart\|status\|logs\|desktop\|tui\|plugin`                                                    | `bin/uniterra:509`–`:539`                                              |
| CLI, unknown word                         | any other first word                                                                                                                                                | `bin/uniterra:524`                                                     |
| `assertProductHome`                       | every command that uses the home                                                                                                                                    | `bin/uniterra:54`                                                      |
| Space overview and reclaim                | `uniterra space`, `--json`, `--refresh`, `--reclaim`, `--banner`, `--dismiss`                                                                                       | `bin/uniterra:637`–`:663`                                              |
| Space, read side                          | `spaceModelOf`, `spaceJsonOf`, `commandSpace`                                                                                                                       | `bin/lib/space.mjs:68`, `:120`, `:188`                                 |
| Space, write side (injected by the entry) | `measureFootprint`, `reclaimItems`                                                                                                                                  | `bin/lib/footprint-write.mjs:38`, `bin/lib/reclaim-space-write.mjs:30` |
| Gateway lifecycle                         | `startGateway`, `stopGateway`, `restartGateway`, `gatewayStatus`, `readGateway`                                                                                     | `bin/lib/gateway.mjs:151`, `:241`, `:282`, `:292`, `:98`               |
| Registration                              | `register`, `unregister`, `registerService`, `registrationOf`, `registrationConflict`                                                                               | `bin/lib/register.mjs:230`, `:330`, `:270`, `:352`, `:211`             |
| Home and environment                      | `homeOf`, `runtimeNodeOf`, `runtimeBinOf`, `launcherOf`, `childEnvironment`                                                                                         | `bin/lib/paths.mjs:39`, `:68`, `:78`, `:123`, `:141`                   |
| Process facts                             | `isAlive`, `commandOf`, `readTail`, `spawnDetached`                                                                                                                 | `bin/lib/process.mjs:28`, `:43`, `:147`, `:102`                        |
| Application facts                         | `appRecordPath`, `readAppRecord`, `removeAppRecord`, `installedAppPath`, `installedAppState`, `removeApplication`, `removeLegacyApplications`, `runningApplication` | `bin/uniterra:38`–`:41`                                                |
| Update steps                              | `updateProduct`                                                                                                                                                     | `bin/lib/update.mjs:36`                                                |
| Old-process close                         | `closeOldProcesses` / `deliveryChanged`; `applicationProcessIds` / `quitApplication`                                                                                | `bin/lib/install.mjs:59`, `:33`; `bin/lib/process.mjs:46`, `:66`       |

## Branches

| id    | branch                                       | behaviour (observable)                                                                                                                                                                                                                                                                                                                              | trigger (quoted)                                                                                   | site                       | example                                                                                                  | notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `B01` | bare command                                 | enters the TUI exactly as before: prepare the home, run `dsh --profile uniterra`                                                                                                                                                                                                                                                                    | `if (first === undefined) return commandTui([])`                                                   | `bin/uniterra:490`         | `uniterra`                                                                                               | no gateway is started; `B13`'s path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `B02` | help or version                              | prints the product's help or version and exits 0; no home is read or written, no process starts                                                                                                                                                                                                                                                     | `if (first === '-h' \|\| first === '--help')` and `if (first === '-v' \|\| first === '--version')` | `bin/uniterra:491`, `:463` | `uniterra --help` on a machine that never installed                                                      | the guard at `bin/uniterra:498` excludes `help` and `version` from `assertProductHome`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `B03` | the other installation's home                | stderr `home-isolation: this run would use ~/.dsh …`, exit 1; nothing is prepared, started or registered                                                                                                                                                                                                                                            | `if (resolve(candidate) === resolve(join(homedir(), '.dsh')))`                                     | `bin/uniterra:55`          | a shell that exported `DSH_HOME=~/.dsh`                                                                  | the product home is `~/.uniterra`, or an explicit scratch directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `B04` | unknown command                              | stderr `unknown-command: unknown command "strat"`, a nearest-command hint when one exists, exit 1; the launcher is never invoked                                                                                                                                                                                                                    | `throw new CliError('unknown-command'`                                                             | `bin/uniterra:524`         | `uniterra strat` → ``did you mean `start`?``                                                             | the suggestion threshold is `bin/lib/help.mjs:239`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `B05` | install                                      | prepares the home, then writes a launcher symlink this tree owns, bash and zsh completions and — with `--service` — a macOS launch agent; prints what it wrote, and without `--app` ends with the next-step line and exit 0                                                                                                                         | `function commandInstall(args) {`                                                                  | `bin/uniterra:148`         | `uniterra install --bin-dir /tmp/bin --data-dir /tmp/data`                                               | the install reads `registrationConflict` before `prepareHome` (`bin/uniterra:154`), so a path that already holds a foreign file is refused as `registration-conflict` before any profile is rewritten (`bin/lib/register.mjs:211`); a link an earlier delivery of this product wrote is taken over instead (`bin/lib/register.mjs:170`); the installer is `prepareHome` (`bin/lib/install/prepare.mjs:23`), which names the launcher this run resolved as `UNITERRA_DSH` — the tree's vendored CLI first, a `dsh` on `PATH` only when the tree has no build (`bin/lib/paths.mjs:123`; `bin/lib/install/prepare.mjs:29`–`:30`); `--app` takes `B29` |
| `B06` | start, gateway already running               | `already-running`, the existing origin and a hint, exit 1; no install runs and no second process starts                                                                                                                                                                                                                                             | `if (before.kind === 'running') {`                                                                 | `bin/uniterra:194`         | `uniterra start` twice                                                                                   | `startGateway` repeats the check under a start lock (`bin/lib/gateway.mjs:160`, `:71`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `B07` | start, detached                              | waits for the gateway to publish its record, then prints the origin, the authenticated URL and the stop hint; the child keeps running                                                                                                                                                                                                               | `const ready = await waitFor(() => {`                                                              | `bin/lib/gateway.mjs:202`  | `uniterra start` on a fresh home                                                                         | the wait budget is 300 s (`startGateway` default); a child that exits early is `gateway-exited`, a silent one `gateway-not-ready`, both with the log tail                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `B08` | start, foreground                            | runs the gateway in this terminal; the terminal owns its output and exit status                                                                                                                                                                                                                                                                     | `if (foreground) {`                                                                                | `bin/lib/gateway.mjs:191`  | `uniterra gateway`                                                                                       | the launchd agent runs this arm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `B09` | stop                                         | asks the record's process, sends SIGTERM, waits 12 s, then SIGKILL; reports `gateway stopped` or `stop-forced`; removes the record it owns                                                                                                                                                                                                          | `export async function stopGateway(options)`                                                       | `bin/lib/gateway.mjs:241`  | `uniterra stop`                                                                                          | a record whose process is gone or no longer answers the health route is cleared as stale; a record the CLI cannot ask is refused as `gateway-unverified`, never signalled                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `B10` | restart                                      | stops what is recorded, then starts one fresh gateway; prints the new origin                                                                                                                                                                                                                                                                        | `export async function restartGateway(options)`                                                    | `bin/lib/gateway.mjs:282`  | `uniterra restart`                                                                                       | the home is prepared once before the stop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `B11` | status                                       | prints running/pid/origin/version/since/url, or `stopped`; exit 0 running, 3 stopped, 1 unreadable; `--json` prints the same fields                                                                                                                                                                                                                 | `async function commandStatus(args)`                                                               | `bin/uniterra:246`         | `uniterra status`; `uniterra status --json`                                                              | the reading is `readGateway` (`bin/lib/gateway.mjs:98`): record + pid + health route, then the command line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `B12` | logs                                         | prints the last 80 lines (or `--lines N`), or follows with `tail -f`; an absent log is a sentence, not an error                                                                                                                                                                                                                                     | `const tail = readTail(path, lines)`                                                               | `bin/uniterra:277`         | `uniterra logs --follow`                                                                                 | the log is `<home>/gateway/gateway.log`; `logs` never starts a gateway                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `B13` | desktop                                      | attaches to a running gateway by passing its record; without one, prepares the home and opens the desktop application, which starts its own backend; `--start` starts a gateway first and always attaches                                                                                                                                           | `async function commandDesktop(args)`                                                              | `bin/uniterra:290`         | `uniterra desktop`; `uniterra desktop --start`                                                           | the record is `UNITERRA_GATEWAY_STATE` (`bin/uniterra:317`); the application is published and installed by the profile's verb on its first run; closing the window never stops a gateway                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `B14` | tui / plugin                                 | `tui` runs the terminal profile with the remaining words; `plugin` forwards the words to the launcher's own plugin command                                                                                                                                                                                                                          | `function commandTui(args)` and `function commandPlugin(args)`                                     | `bin/uniterra:323`, `:300` | `uniterra tui --resume abc`; `uniterra plugin --profile uniterra add x`                                  | both prepare the home first; neither is parsed by the product                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `B15` | update                                       | refuses while the application runs; if a gateway is running, stops it; runs the installer sync; restarts on the recorded host and port; when a publication is recorded, runs the profile's `install-app` verb to replace the application; prints one line per step                                                                                  | `export async function updateProduct({`                                                            | `bin/lib/update.mjs:36`    | `uniterra update`                                                                                        | the delivery tree is not replaced; the first publication belongs to the first desktop start, so update replaces only a recorded one (`bin/lib/update.mjs:77`); a sync failure is `update-failed`; a failed replacement is `app-update-failed` and names `install --app` (`:80`–`:86`); the gateway is restarted before the refresh, so a repackage cannot leave it down (`:66`); the app-running refusal is `B30`                                                                                                                                                                                                                     |
| `B32` | another delivery's processes                 | an install on a home whose recorded delivery differs (another version or another tree), or whose gateway runs another version, stops the running gateway and closes the installed application before the installer syncs; a same-delivery install closes nothing; the same step runs before `start`, `desktop`, `tui` and `plugin` prepare the home | `await closeOldProcessesForDelivery();`                                                            | `bin/uniterra:156`         | the 1.0.1 install over a running 1.0.0 gateway; `uniterra install` on a home installed from another tree | the rule is `deliveryChanged` (`bin/lib/install.mjs:33`), the stop/quit are `closeOldProcesses` (`:59`); the application search is by executable path (`bin/lib/process.mjs:46`), so a development launch is not closed; SIGTERM first, SIGKILL after the grace (`:66`); an unverified gateway is `gateway-unverified`, never signalled; a same-version repair must not interrupt a session (`B05`)                                                                                                                                                                                                                                   |
| `B16` | uninstall                                    | refuses while a gateway runs (`gateway-running`); removes the paths this tree owns, then the installed application and its record; `--purge` also removes the delivery trees the remote entry recorded in `<home>/source.json`, then the home, after refusing `/` and the user's home                                                               | `if (current.kind === 'running') {`                                                                | `bin/uniterra:367`         | `uniterra uninstall --purge`                                                                             | a foreign launcher or completion is left alone by `unregister` (`bin/lib/register.mjs:330`); after the registration `removeApplication` removes only a bundle carrying this product's identifier (`bin/uniterra:377`), the development bundles an earlier delivery staged are removed (`:347`) and the record is deleted (`:348`); the source record is read before the home is removed (`:354`), and the tree root falls back to `sourceRootOf()` when no record exists (`:360`); the app-running refusal is `B31`                                                                                                                   |
| `B17` | doctor                                       | prints one line per check — node, launcher, home, source, runtime, three profiles, command, completions, launch agent, desktop app, desktop record, gateway, docker — and exits 1 only when a required check fails                                                                                                                                  | `async function commandDoctor(args)`                                                               | `bin/uniterra:417`         | `uniterra doctor --bin-dir /tmp/bin --data-dir /tmp/data`                                                | every check is a read; `--bin-dir`/`--data-dir` check a non-default registration; the `source` row names the remote entry's version and tree, or says the product was not installed from the package; the two `desktop` rows are warnings, not requirements and the `desktop app` row names the product version beside the bundle's own version (`:422`–`:430`)                                                                                                                                                                                                                                                                       |
| `B18` | registration ownership                       | a path that is not this product's registration is refused rather than replaced; a link an earlier delivery of the product wrote is taken over                                                                                                                                                                                                       | `if (conflict !== undefined) throw new Error(conflict)`                                            | `bin/lib/register.mjs:236` | a real `uniterra` file in `~/.local/bin`; an upgrade over the previous version's link                    | `registrationConflict` is read before the home is prepared (`bin/uniterra:154`); an earlier delivery is recognized by the tree its target names (`deliveryTreeOf`, `bin/lib/register.mjs:170`) and replaced by `register`, while `pointsAt` (`:154`) and `ownsRegistration` (`:191`) keep a regular file or a link elsewhere foreign                                                                                                                                                                                                                                                                                                  |
| `B19` | gateway record reading                       | a record is running only when its pid is alive, its home matches, and either the health route answers for that pid/start time or the command line names `--profile gateway`                                                                                                                                                                         | `const answered = await probeGateway(state);`                                                      | `bin/lib/gateway.mjs:105`  | a reused pid after a crash                                                                               | the health route is the gateway's own (`packages/uniterra-gateway/src/index.js`); the command-line fallback is for a host whose health route is unreachable                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `B20` | gateway launch                               | writes `launch.json` beside the record, spawns `dsh --profile gateway --no-open --host … --port …`, and waits for the gateway itself to write `state.json`                                                                                                                                                                                          | `const args = [`                                                                                   | `bin/lib/gateway.mjs:184`  | a fresh start at port 0                                                                                  | the CLI never writes `state.json`; `acquireStartLock` keeps two starts from both deciding the home is idle (`bin/lib/gateway.mjs:71`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `B28` | launcher resolution                          | an explicit `UNITERRA_DSH` wins; otherwise the vendored CLI this delivery built runs on the home's provisioned node (or this process's node before the first provision); a `dsh` on `PATH` is the last arm, for a tree that carries no build                                                                                                        | `if (typeof explicit === 'string' && explicit !== '')`                                             | `bin/lib/paths.mjs:124`    | `uniterra start` on a machine whose global npm install also carries `@uniterra-solutions/uniterra`       | a `dsh` from `PATH` resolves a profile's bundles from _its_ install directory first, so a stale copy beside that installation shadows the delivery (2026-12-03: a global 0.21.0 shadowed a fresh 0.23.0); the flow suite that used to live under `testing/` named its shim explicitly (it was removed on 2026-12-06); `prepareHome` passes the same resolution to the installer (`bin/lib/install/prepare.mjs:30`)                                                                                                                                                                                                                           |
| `B29` | install with `--app`                         | after the registration, stdout `uniterra: publishing the desktop application (the first run takes a few minutes)`, then the profile's `install-app` verb runs and the command exits with its code; no window opens                                                                                                                                  | `return statusOf(runLauncher(['--profile', 'uniterra', 'install-app']));`                          | `bin/uniterra:179`         | `uniterra install --app`                                                                                 | the flag is read at `bin/uniterra:153`; without it the command prints the next-step line and returns 0 (`:146`–`:149`); the CLI owns neither a build nor an icon, so the work stays in the profile (`packages/uniterra/src/desktop.js:389`)                                                                                                                                                                                                                                                                                                                                                                                           |
| `B30` | update while the desktop application runs    | stderr `app-running: the desktop application is running; quit it before updating`, the quit hint, exit 1; no gateway is stopped and the home is not synced                                                                                                                                                                                          | `if (runningApplication(installedAppPath())) {`                                                    | `bin/lib/update.mjs:43`    | `uniterra update` with the product's window open                                                         | the check is the first step of `updateProduct`, before the gateway is read (`:46`); the message and hint are `:44`–`:45`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `B31` | uninstall while the desktop application runs | stderr `app-running: the desktop application is running; quit it before uninstalling`, the quit hint, exit 1; nothing is unregistered and no file is removed                                                                                                                                                                                        | `if (runningApplication(destination)) {`                                                           | `bin/uniterra:358`         | `uniterra uninstall` with the product's window open                                                      | the destination is `installedAppPath()` (`bin/uniterra:357`); the check precedes the gateway read and `unregister` (`:326`), and `removeApplication` is not reached (`:345`)                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Selection paths

The entry: the home guard, then one command.

```mermaid
flowchart TD
  E1(["uniterra [command]"])
  P1{"first word present?<br/>bin/uniterra:490"}
  P2{"-h/--help or -v/--version?<br/>bin/uniterra:491"}
  P3{"home is ~/.dsh?<br/>bin/uniterra:55"}
  P4{"known command?<br/>bin/uniterra:502"}
  B01["B01 bare: enter the TUI"]
  B02["B02 help/version: print, exit 0"]
  B03["B03 home-isolation refusal"]
  B04["B04 unknown-command refusal with a suggestion"]
  P5{"start: already running, or foreground?<br/>bin/uniterra:194 / bin/lib/gateway.mjs:191"}
  P6{"install --app?<br/>bin/uniterra:172"}
  P7{"update: desktop application running?<br/>bin/lib/update.mjs:43"}
  P8{"uninstall: desktop application running?<br/>bin/uniterra:358"}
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
  B29["B29 install --app: publish and install, no window"]
  B30["B30 update refused: the application is running"]
  B31["B31 uninstall refused: the application is running"]
  B32["B32 another delivery: stop the gateway and close the application first"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "help/version" --> B02
  P2 -- "other" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "no" --> B04
  P4 -- "install" --> P6
  P6 -- "no" --> B05
  P6 -- "yes" --> B29
  P4 -- "install: another delivery" --> B32
  B32 -- "stopped and closed, continue" --> P6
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
  P4 -- "update" --> P7
  P7 -- "yes" --> B30
  P7 -- "no" --> B15
  P4 -- "uninstall" --> P8
  P8 -- "yes" --> B31
  P8 -- "no" --> B16
  P4 -- "doctor" --> B17
```

The gateway reading decides every lifecycle command that depends on "is it running?".

```mermaid
flowchart TD
  E2(["readGateway(home)<br/>bin/lib/gateway.mjs:98"])
  P11{"record absent?<br/>bin/lib/gateway.mjs:100"}
  P12{"record readable?<br/>bin/lib/gateway.mjs:101"}
  P13{"state.home === home?<br/>bin/lib/gateway.mjs:103"}
  P14{"pid alive?<br/>bin/lib/gateway.mjs:104"}
  P15{"health route answers for this pid/start?<br/>bin/lib/gateway.mjs:105"}
  P16{"command line names --profile gateway?<br/>bin/lib/gateway.mjs:110"}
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
  P22{"the record is absent, readable, answered for, or the command line readable?<br/>bin/lib/gateway.mjs:98"}
  P23{"a launch was asked for?<br/>bin/lib/gateway.mjs:151"}
  B18["B18 registration refuses a foreign file; a previous delivery's link is taken over"]
  B19["B19 running / stopped / unreadable / unverified"]
  B20["B20 write launch.json, spawn the gateway profile, wait for its record"]
  B28["B28 launcher resolution: explicit UNITERRA_DSH, the tree's built CLI, then dsh on PATH"]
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
  (`bin/lib/gateway.mjs:244`). A reused pid is the failure this prevents.
- **The start lock is taken before the launch and released in `finally`.** Two `start` commands cannot both
  pass the "idle" check; a stale lock is replaced (`bin/lib/gateway.mjs:71`).
- **The CLI never writes the home for `help`, `version`, `status`, `logs` or `doctor`.** `help`/`version`
  return before the guard; `status`/`logs`/`doctor` read only. Only the commands that need a profile call
  `prepareHome` (`bin/lib/install/prepare.mjs:23`).
- **`~/.dsh` is refused even when explicitly set.** The home is the product's; an explicit other home is
  allowed for tests, but the one an independently installed dsh owns is not (`bin/uniterra:55`).
- **Install owns its own registration, not only its own tree.** A link to an earlier delivery's launcher is
  the registration an upgrade replaces; a regular file, or a link that names no delivery of this product,
  is a `registration-conflict`. The install reads the refusal before `prepareHome`, so a foreign command
  refuses the run before any profile is rewritten. Completions and the launch agent are written beside,
  never over, another installation's (`bin/lib/register.mjs:211`, `:236`; `bin/uniterra:154`).
- **The CLI removes only the application it owns.** `uninstall` calls `removeApplication`, which refuses a
  bundle whose identifier is not `com.uniterra.desktop` (`packages/uniterra/src/install-app.js:95`,
  `:150`–`:164`); only then is the record deleted (`bin/uniterra:380`). A bundle someone else installed at
  `~/Applications/uniterra.app` is reported, never replaced or removed.
- **The CLI never builds or packages the desktop itself.** `install --app` ends by running the profile's
  `install-app` verb (`bin/uniterra:179`), and `update` reaches the same verb when a publication is
  recorded (`bin/lib/update.mjs:79`); the CLI itself only reads, replaces-by-delegation or removes the
  installed copy. The first publication belongs to the first desktop start; `update` replaces a recorded
  one. The build, the packaging and the icon are the `uniterra` bundle's, so the CLI cannot become a
  second implementation of them (`bin/uniterra:38`–`:41`).
- **The desktop's gateway is not stopped by the desktop.** `uniterra desktop` attaches when a gateway is
  already running (or when `--start` asked for one), passes its record, and waits for the process; it never
  calls `stopGateway` after the window closes (`bin/uniterra:290`). `DesktopRemoteHost.stop` is a no-op in
  the vendored seam, and the packaged application ensures its own backend (`EnsuredGatewayHost`). Without a
  gateway the application starts one.
- **The foreground and detached arms share one launch.** Both write `launch.json` and select
  `--profile gateway`; only the process ownership differs (`bin/lib/gateway.mjs:151`). A second launch
  path would split the state contract.

## Verify

```sh
node --check bin/uniterra
/opt/homebrew/bin/node --test bin/lib/help.test.mjs bin/lib/lifecycle.test.mjs bin/lib/update.test.mjs packages/uniterra-gateway/src/state.test.mjs
node scripts/check-cli-lifecycle.mjs
DSH_HOME=/tmp/uniterra-scratch ./bin/uniterra --help
DSH_HOME=/tmp/uniterra-scratch ./bin/uniterra status; echo $?   # 3 when stopped
```

The lifecycle was exercised on 2026-12-03 against a scratch home: install (both registration paths),
start (detached, health route, state record), second start (`already-running`), stop (`gateway stopped`),
status (0 running / 3 stopped), update, uninstall (refused while running, removed while stopped), and the
desktop verb's external-gateway arm (Electron reached; the renderer cannot start in this agent's sandbox).
The F5 harness passed all eight cells on 2026-12-03, both on the host with the installed `dsh` and in the
Docker image that ran it, which is the check that the shell word mapping survived the CLI. The flow suite
and that image were removed on 2026-12-06; the unit tests are `pnpm test:unit`. The `--app` and application-removal arms are new on 2026-12-04 and were exercised on the development
machine: `uniterra install --app` published and installed `~/Applications/uniterra.app` (record written,
LaunchServices registered), a second `uniterra desktop` reused the publication and the copy and opened it
through a PATH `open` shim, and `uniterra uninstall` refused with `gateway-running` because the gateway was
running. The removal itself was exercised on a copy of the installed bundle: our bundle removed, an absent
path a no-op, another identifier refused as `foreign-application`. The two `app-running` refusals were read,
not exercised, because no window was opened in this session. On 2026-12-04, after the verification repair,
`uniterra update` was exercised on the development machine with the application closed: it restarted the
gateway, ran the profile's `install-app` verb (the recorded publication was current, so it used the
installed copy), and printed `the desktop application was replaced from this delivery`; with the window
open it refused `app-running` before reading the gateway. The unit test `bin/lib/update.test.mjs` pins the
order and the replacement decision, including a failed refresh.

## Nested package roots

None — `bin/` holds the entry and five modules; `bin/lib/` has no manifest and no entry of its own.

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
- re-check: at the verification repair (2026-12-04, uncommitted at writing) the update steps moved from
  `commandUpdate` into `bin/lib/update.mjs`, and update now runs the profile's `install-app` verb when a
  publication is recorded. `B15` was rewritten, `B30`'s site moved into the module, an update entry point
  was added, and the four-module counts became five. The `bin/uniterra` imports and the replaced command
  were re-opened; the two rows name the module's lines.
- re-check: at the packaged-application change (2026-12-04, uncommitted at writing) `bin/uniterra` gained
  `install --app`, the `app-running` refusals in `update` and `uninstall`, removal of the installed
  application and its record, and the two `doctor` rows. `B29`–`B31` are new (24 rows now); `B05`, `B13`,
  `B15`, `B16` and `B17` were rewritten, and every `bin/uniterra:` citation was re-mapped from the diff's
  hunks (the imports shifted the file by +37 lines from `bin/uniterra:119` on). The gateway and registration
  files are untouched by this change, but their citations were re-opened: several `bin/lib/gateway.mjs:`
  sites the earlier rounds recorded did not name the symbol they claimed (`readGateway`, `startGateway`,
  `stopGateway`, `restartGateway`, `gatewayStatus`, and the record graph's predicates), so they were
  corrected to the lines that do. `B04`'s `bin/lib/help.mjs` site was likewise reclaimed from a doctor-text
  line to the suggestion threshold (`:237`).

- re-check: at the owner-usability change (2026-12-05) `commandDoctor`'s `desktop app` row names the product
  version beside the application bundle's version; no branch row moved (`B17`'s note names the new wording)
  and the `bin/uniterra` citations are unchanged because the edit is one line long.
- re-check: at the update-close change (2026-12-05, uncommitted at writing) `bin/uniterra` gained
  `closeOldProcessesForDelivery` and calls it from `install`, `start`, `desktop`, `tui` and `plugin`;
  `bin/lib/install.mjs` (`deliveryChanged`, `closeOldProcesses`) and `bin/lib/process.mjs`'s
  `applicationProcessIds`/`quitApplication` entered; `bin/lib/paths.mjs` gained `deliveryOf`. `B32` is new
  (25 rows). Every `bin/uniterra:` citation was re-mapped mechanically from the diff's hunks
  (+1 import, +24 helper, +1 install call, +3 start, +1 desktop, +1 tui, +1 plugin), and the single citation
  to it in `packages/uniterra/AGENTS.md` moved with them; the dispatch graph gained the `B32` node.
<!-- study:end -->
