# subprocess-local

<!-- study:begin -->
## Scope

The local host provider for the subprocess capability seam: it turns one `SubprocessSpawnSpec` into an actually
running OS process, or a `SubprocessTerminalSpawnSpec` into a `node-pty` terminal, and gives every caller back a
handle whose `done` settles on exit, whose `collected`/`stdin`/`control` fields reflect the requested stdio
dispositions, whose `waitForExit()` covers the whole managed range (not just the direct child), and whose
`terminate()`/`terminateForHostExit()` really reaps it. It hosts Linux systemd-scope and Windows Job containment
where the host supports them and an explicitly weaker fallback where it does not; it has no config, so every
disposition, limit and grace value arrives on the request from the consuming seam.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `LocalSubprocessRuntime` service (package `.`) | `ctx.plugin(LocalSubprocessRuntime)` then `runtime.spawn(spec)` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:210` |
| terminal spawn | `runtime.spawnTerminal(spec)` with `argv`, `rows`, `cols`, `cwd`, `graceMs` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:303` |
| terminal environment query | `runtime.terminalEnvironment(signal?)` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:294` |
| executable resolution | `runtime.resolveExecutable(command, env?, signal?)` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:168` |
| `./runner` process entry | `node lib/runner.js -- <target argv…>` (spawned by this provider, not by callers) | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/bin.ts:18` |
| `./output` subpath | `new OutputCollector(maxBytes, label, spill?)` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/output.ts:129` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Linux scope containment | the target runs inside a user transient `.scope`; `waitForExit()` resolves only after the whole scope is gone | `decision.kind === 'scope'` (`src/linux-scope-selector.ts:69`), selected at `src/index.ts:256` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:259` | Linux with user systemd and `probeLinuxNative()` returning literal argv | cross: `linux-scope-selector.ts` owns the probe cache; `src/index.ts:225` invalidates it after `LinuxScopeNotStartedError` |
| `B02` | Windows Job containment | ordinary child is started by the private Job runner over IPC; termination goes through the job, not `taskkill` | `available` from `probeWindowsJob()` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:267` | Windows where the runner invocation and win32 bindings load | cross: `windows-job.ts` owns the probe and the runner protocol |
| `B03` | fallback containment (default) | detached PGID on POSIX / `taskkill /T /F` on Windows; one `warn` says descendants that escape are not guaranteed to die | `return 'fallback'` — the arm reached when no arm above matched | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:270` | `spawn()` on macOS | default for both ordinary and terminal spawns; warning latched once by `fallbackWarningIssued` (`src/index.ts:278`) |
| `B04` | terminal containment routing | with a scope decision the PTY is started through `systemd-run` (its `cwd`/`env` replace the request's); otherwise `node-pty` spawns the program directly, with `useConptyDll: true` on Windows | `containmentMode === 'linux-scope' ? this.linuxScopeDecision : undefined` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:327` | Linux terminal spawn with a confirmed user manager | the non-scope arm is the default; child sees the request `argv` unchanged (`src/index.ts:336`) |
| `B05` | collected output tail | `handle.collected.stdout`/`.stderr` exist and hold the last `maxBytes`; `finalize()` returns `text` + `truncated` | `mode !== 'pipe' && mode !== 'inherit'` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:284` | `stdio: { stdout: { maxBytes: 65536 } }` | no collector means no `collected` key at all (`src/spawn.ts:445`) |
| `B06` | spill file side effect | a 0600 file appears in the private spill dir at first overflow and the collected result advertises `spillPath`; past the whole-stream cap the file is deleted and no path is reported | `spill !== undefined && !this.spillDisabled && (overflows \|\| this.spillFd !== undefined)` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/output.ts:164` | `stdio: { stdout: { maxBytes: 4096, spill: { maxBytes: 10_000_000 } } }` over a 1 MiB stream | opens with `'wx'` (`src/output.ts:208`); failures degrade to tail-only and report once |
| `B07` | batch stdin | the request's `data` is written and the pipe closed before `spawn()` returns; `handle.stdin` is absent | `typeof stdinMode === 'object' && stdin !== null` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:392` | `stdio: { stdin: { data: 'y\n' } }` | the other arm (`stdin === 'pipe'`) exposes `handle.stdin` for streaming (`src/spawn.ts:440`) |
| `B08` | invalid grace rejected | `spawn()` throws before any process starts: `subprocess graceMs must be a positive finite number…` | `!Number.isFinite(spec.graceMs) \|\| spec.graceMs <= 0 \|\| spec.graceMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:165` | `graceMs: 0` | bound is `MAX_TIMER_DELAY_MS` from `dsh-timeout` |
| `B09` | pre-aborted request | throws an `Error` named `AbortError` with `aborted before spawn: <reason>`; nothing is launched | `spec.signal?.aborted` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:168` | passing a `controller.abort()`-ed signal | the `name` is the tool-registry's cancellation classification (`src/spawn.ts:177`) |
| `B10` | control channel | `handle.control` is the parent `Duplex` when the spec asked for it, absent otherwise; a caller-supplied control env var makes the spawn throw | `control === 'pipe' ? streams[SUBPROCESS_CONTROL_FD] as Duplex \| undefined : undefined` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/control-spawn.ts:18` | `stdio: { control: 'pipe' }` | reserved-name rejection at `src/control-spawn.ts:29`; channels are destroyed at dispose (`src/index.ts:154`) |
| `B11` | relative path rejected | `resolveExecutable()` throws instead of guessing a cwd; bare names are searched over PATH×PATHEXT, a miss raises `SubprocessExecutableNotFoundError` | `!absolute && (command.includes('/') \|\| (process.platform === 'win32' && command.includes('\\')))` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:177` | `resolveExecutable('./node')` | default path is the bare-name search at `src/index.ts:182`; empty command rejects first (`src/index.ts:173`) |
| `B12` | terminal signal mapping | on Windows `SIGINT` is delivered as a `\x03` write and returns the foreground pgid; `SIGTERM`/`SIGKILL` go through the inspector; `SIGTSTP`/`SIGHUP` throw | `if (signal === 'SIGINT')` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/terminal.ts:206` | `signalForeground('SIGINT')` on win32 | `SIGKILL` of the shell's own group is refused (`src/terminal.ts:202`); unsupported signals throw (`src/terminal.ts:214`) |
| `B13` | shell launch left unmodified (default) | the shell starts with the request's exact `argv`/`env`; no startup files are written and `inspectActivity()` never gets prompt-derived `idle`/`busy` | `spec.shellActivity !== true \|\| platform === 'win32' \|\| spec.argv.length !== 2 \|\| spec.argv[1] !== '-i'` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/shell-activity.ts:63` | `spawnTerminal({ argv: ['/bin/sh', '-l'] })` | the other arm relaunches `bash --rcfile …` (`src/shell-activity.ts:96`) or zsh via `ZDOTDIR` (`src/shell-activity.ts:126`), which is the only way to observe shell `idle` evidence |
| `B14` | runner without selector | process exits with code 127 and runs no target | `selection === undefined` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/bin.ts:20` | `node lib/runner.js -- echo hi` without `DSH_SUBPROCESS_RUNNER` | default path is `runSelectedSubprocessRunner` (`src/bin.ts:23`); the selector is consumed and deleted first (`src/runner-launch.ts:94`) |
| `B15` | terminal platform field | `terminalEnvironment()` returns `{ platform: 'windows' \| 'posix', defaultShell? }`, omitting an empty shell value | `process.platform === 'win32' ? 'windows' : 'posix'` | `vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:296` | POSIX host with `SHELL` unset → login shell from `userInfo()` | `posix` is the default arm; `ComSpec`/`SHELL` empty strings are dropped |

## Selection paths

```mermaid
flowchart TD
  E1(["spawn(spec) / spawnTerminal(spec)<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:210,303"])
  P1{"decision.kind === 'scope'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:259"}
  P2{"available<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:267"}
  P3{"return 'fallback'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:270"}
  P4{"containmentMode === 'linux-scope'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:327"}
  P5{"signal === 'SIGINT'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/terminal.ts:206"}
  P6{"spec.shellActivity !== true or platform === 'win32' or spec.argv.length !== 2 or spec.argv[1] !== '-i'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/shell-activity.ts:63"}
  B01["B01 linux-scope"]
  B02["B02 windows-job"]
  B03["B03 fallback (default)"]
  B04["B04 terminal scope routing"]
  B12["B12 terminal signal mapping"]
  B13["B13 shell launch unmodified (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 --> B03
  E1 --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B03
  E1 --> P5
  P5 -- "yes" --> B12
  E1 --> P6
  P6 -- "yes" --> B13
```

```mermaid
flowchart TD
  E3(["spawn(spec)<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:210"])
  P7{"typeof stdinMode === 'object' and stdin !== null<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:392"}
  P8{"mode !== 'pipe' and mode !== 'inherit'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:284"}
  P9{"spill !== undefined and !this.spillDisabled and (overflows or this.spillFd !== undefined)<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/output.ts:164"}
  P10{"!Number.isFinite(spec.graceMs) or spec.graceMs <= 0 or spec.graceMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:165"}
  P11{"spec.signal?.aborted<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn.ts:168"}
  P12{"control === 'pipe'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/control-spawn.ts:18"}
  E4(["resolveExecutable(command)<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:168"])
  P13{"!absolute and (command.includes('/') or (process.platform === 'win32' and command.includes('\\')))<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:177"}
  E5(["node lib/runner.js (./runner)<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/bin.ts:18"])
  P14{"selection === undefined<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/bin.ts:20"}
  E6(["terminalEnvironment()<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:294"])
  P15{"process.platform === 'win32' ? 'windows' : 'posix'<br/>vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:296"}
  B05["B05 collected output tail"]
  B06["B06 spill file side effect"]
  B07["B07 batch stdin"]
  B08["B08 invalid grace rejected"]
  B09["B09 pre-aborted request"]
  B10["B10 control channel"]
  B11["B11 relative path rejected"]
  B14["B14 runner without selector"]
  B15["B15 terminal platform field"]
  E3 --> P10
  P10 -- "yes" --> B08
  P10 -- "no" --> P11
  P11 -- "yes" --> B09
  P11 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B05
  P8 -- "yes" --> P9
  P9 -- "yes" --> B06
  E3 --> P12
  P12 -- "yes" --> B10
  E4 --> P13
  P13 -- "yes" --> B11
  E5 --> P14
  P14 -- "yes" --> B14
  E6 --> P15
  P15 -- "yes" --> B15
```

## Invariants and traps

- Direct-child settlement does not release ownership: the handle is deleted from the live set only after
  `waitForExit()` resolves, so a TERM-trapping survivor stays owned — `src/index.ts:237-239`.
- Disposal waits for the managed range as well as `done`, and keeps both sets authoritative while waiting so a
  shorter host-exit bound can still force-kill — `src/index.ts:145-148`; failures fall back to
  `terminateForHostExit()` — `src/index.ts:163`.
- `graceTimer` is deliberately not cleared when `done` settles: KILL escalation must still reach range survivors
  after the direct command exits — `src/spawn.ts:425-429`.
- `spec.graceMs` bounds both the TERM→KILL ladder (`src/spawn.ts:372`) and the post-exit pipe-drain window
  (`src/spawn.ts:422`); changing it changes the settle latency callers observe, not just teardown.
- Spill collection runs inside the stream's `'data'` listener, so a filesystem or reporter failure must be
  swallowed: the spill degrades to the in-memory tail and never throws — `src/output.ts:214-226`.
- A spill file is opened `'wx'` at mode `0600` with a random name so a shared tmp dir cannot be predicted or
  symlink-planted, and the path is published only after the open succeeds — `src/output.ts:204-210`.
- Terminal teardown signals only members whose start identity still matches the captured one, so a recycled pid
  never donates an unrelated tree — `src/terminal.ts:273-281`, `src/terminal.ts:248-255`.
- A Windows shell that never fires node-pty's exit event is reported as `{ exitCode: null, signal: null }` once
  teardown has verified absence — `src/terminal.ts:470-477`.
- Commands, arguments, cwd and environment values are rejected on a NUL byte with `ERR_INVALID_ARG_VALUE`
  before launch — `src/runner-launch.ts:291-293`.
- The control marker env var is provider-owned: a caller-supplied value makes the spawn throw rather than be
  silently overwritten — `src/control-spawn.ts:29-31`.
- The fallback warning is process-lifetime latched, so only the first weaker-containment spawn logs it —
  `src/index.ts:278`.

## Verify

```
node scripts/ensure-spawn-helper.mjs                              # restore node-pty helper exec bit (postinstall)
pnpm exec vitest run packages/subprocess/subprocess-local/tests/local.spec.ts
pnpm exec vitest run packages/subprocess/subprocess-local/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The `./runner` export (`src/bin.ts`,
`src/runner-launch.ts`, `src/spawn-runner.ts`, `src/runner-protocol.ts`) is a process entry owned here, not a
separate package.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subprocess/subprocess-local`
<!-- study:end -->
