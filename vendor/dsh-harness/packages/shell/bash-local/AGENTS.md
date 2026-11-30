# bash-local

<!-- study:begin -->
## Scope

The default POSIX `ctx.shell` provider. A caller that mounts it gets command execution: each command spawns as a fresh non-login `bash -c` process through `ctx.subprocess`, with this executor supplying its own budgets (cwd, timeout, stdout/stderr byte caps, kill grace, environment) and projecting the settled outcome into `ShellRunResult` — including first-cause `timedOut`/`aborted` classification and spill-backed collected output. It confines nothing: commands run with the harness process's authority, and `sandboxPolicy` is carried through inert so `dsh-bash-sandbox` can stamp its own. Background callers additionally get a live handle (`readOutput`/`observed`/`kill`/`done`), whose process stays owned by the subprocess service, not by this executor's fiber.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (registers `ctx.shell`) | `await ctx.plugin(LocalBashExecutor, { timeoutMs: 120_000 })` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:97` |
| `resolve(request)` | `ctx.shell.resolve({ command: 'ls', workdir: '/tmp' })` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:120` |
| `execute(spec)` | `await ctx.shell.execute(spec)` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:187` |
| `executeArgv(spec, argvOrPrepare, onStarted)` (protected, subclass) | `await this.executeArgv(spec, async (signal) => argv)` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:201` |
| Handle read: `readOutput()` | `execution.readOutput().delta` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:342` |
| Handle stop: `kill()` | `execution.kill()` → `boolean` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:364` |
| Handle projection: `result()` | `await execution.result()` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:370` |
| `assertServiceableBashConfig(config)` | `assertServiceableBashConfig(this.config)` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:79` |
| `ENV_OVERRIDES` (exported constant) | `import { ENV_OVERRIDES } from '@deepseek-ai/dsh-bash-local'` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:27` |

`executeArgv`'s function arm and `onStarted` exist for the sandboxing subclasses: `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:99` passes a confining prepare step and stamps facts on the published handle.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | foreground deadline (default) | a timer arms at the clamped `timeoutMs`; at expiry the command is killed and `result()` can report `timedOut: true` | `spec.onExpiry === 'kill'` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:213` | `resolve({ command: 'sleep 10', timeoutMs: 1_000 })` | default: `onExpiry` is filled as `request.onExpiry ?? 'kill'` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:134`); the timeout is fused with `request.signal` at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:216` |
| `B02` | no deadline (background) | `timeoutMs` is only echoed into `result()`: no timer arms, so the command survives past `timeoutMs` until `kill()` or `request.signal` | `} else {` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:223` | `execute({ ...spec, onExpiry: 'none' })` running `sleep 30` with `timeoutMs: 100` | the else arm of `spec.onExpiry === 'kill'`; `onExpiry: 'none'` is the only other member of `ShellExpiryPolicy` (`vendor/dsh-harness/packages/shell/shell/src/types.ts:53`) |
| `B03` | timed out | `result().timedOut === true`, and only when this executor's own `BASH_TIMEOUT` was the first cause | `timeoutOf(d.signal, 'BASH_TIMEOUT') !== undefined` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:219` | `sleep 10`, `timeoutMs: 1_000`, no caller signal | cross: `@deepseek-ai/dsh-timeout` owns `TimeoutReason` and the `AbortSignal.any` first-cause rule (`vendor/dsh-harness/packages/util/timeout/src/index.ts:118`) |
| `B04` | aborted | `result().aborted === true` when the caller's signal won the race; mutually exclusive with `timedOut` | `d.signal.aborted && !timedOut` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:220` | `resolve({ command: 'sleep 10', signal, timeoutMs: 5_000 })`, then abort at 100 ms | cross: same fused deadline as `B03` |
| `B05` | argv preparation | a prepare step that outlives the deadline yields a settled `killed` handle with `exitCode: null`, empty output, no spawn and no `onStarted`; any other preparation error makes `execute()` reject after `disarm()` | `if (!classify().timedOut) {` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:243` | subclass prepare that awaits past `timeoutMs` under `onExpiry: 'kill'` | `preparationTimedOut` skips the spawn (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:258`) and `onStarted` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:387`) |
| `B06` | explicit argv (default) | the argv array is spawned verbatim; no preparation runs under the deadline | `if (typeof argvOrPrepare === 'function') {` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:231` | `execute()` hands `['bash', '-c', spec.command]` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:188`) | default for every non-subclass caller |
| `B07` | spawn failure | `result()` rejects with the provider's original error while `done` resolves: the handle settles `killed` and the note is the stderr stream | `if (providerFailure !== undefined) throw providerFailure.error` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:374` | `resolve({ command: 'pwd', workdir: '/nonexistent' })` (`vendor/dsh-harness/packages/shell/bash-local/tests/executor.spec.ts:149`) | the projection is memoized, so a caller that never calls `result()` never sees the rejection (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:371`) |
| `B08` | rejection after own termination | a rejection that follows this execution's kill/abort is the terminal outcome: no `subprocess failed before reporting an outcome` note, `result()` resolves | `running !== undefined && (proc.status === 'killed' \|\| spawnSignal?.aborted === true)` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:324` | `kill()` then the provider rejects; or `spec.signal` already aborted | without this arm a normal `kill()` would be reported as an infrastructure failure |
| `B09` | settled status | `status` becomes `killed` for any signal termination (including a command signaling itself) or an aborted spawn signal, `completed` otherwise; a settled status is never overwritten | `spawnSignal?.aborted === true \|\| outcome.signal !== null` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:310` | `sh -c 'kill -TERM $$'` settles `killed` | guarded by `proc.status === 'running'` at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:309` |
| `B10` | per-call stdout budget | a per-call `stdoutMaxBytes` raises the stdout capture cap (and its spill cap) while stderr keeps `maxOutputBytes`, so a large stderr truncates before stdout does | `request.stdoutMaxBytes ?? this.config.maxOutputBytes.get()` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:128` | `resolve({ command: 'cat big', stdoutMaxBytes: 1_000_000 })` with default `maxOutputBytes: 64_000` | stderr cap applied at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:165`; the value is validated at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:129` |
| `B11` | unusable budget | `resolve()` throws naming the field instead of returning a spec; a stored bad value fails the next command, not the settings write | `!Number.isFinite(value) \|\| value <= 0` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:67` | live config `timeoutMs: 0` → `bash-local: timeoutMs must be a positive finite number` (`vendor/dsh-harness/packages/shell/bash-local/tests/settings.spec.ts:19`) | `graceMs > MAX_TIMER_DELAY_MS` adds a second throw at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:85`; a per-call `timeoutMs` is validated by `clampTimeout` (`vendor/dsh-harness/packages/util/timeout/src/index.ts:51`); default: all five budgets valid → `resolve()` returns the spec |
| `B12` | workdir default (default) | the command's cwd is the request's `workdir`, else the configured `cwd`, else `process.cwd()`; there is no error path here | `request.workdir ?? this.config.cwd.get() ?? process.cwd()` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:132` | `resolve({ command: 'pwd' })` with no `cwd` config → `process.cwd()` | default path; a nonexistent result surfaces as `B07` at spawn |
| `B13` | environment layering | the child env is `NO_COLOR=1 TERM=dumb PAGER=cat GIT_PAGER=cat`, then the caller's `env`, then `dshEnv`; a later layer wins, so a caller can set `TERM` but never displace a managed `DSH_*` entry | `env: { ...ENV_OVERRIDES, ...spec.env, ...spec.dshEnv }` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:172` | hooks bridge passing `CLAUDE_PLUGIN_ROOT` in `env` | cross: the subprocess service scrubs ambient credentials after this map (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:169`) |
| `B14` | stderr section in a read | `readOutput().delta` appends a `[stderr]` section after stdout only when stderr produced bytes; the single separator newline is added only when stdout lacks a trailing one | `errText.length > 0` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:356` | `bash -c 'printf out; printf err >&2'` → `out\n[stderr]\nerr` | separator computed at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:349` and `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:354`, so stderr-only deltas do not start with a newline |
| `B15` | kill a settled handle | `kill()` returns `true` once (terminating the whole provider-managed range) then `false` forever; `status` is set to `killed` immediately | `if (proc.status !== 'running') return false` | `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:365` | `kill()` twice after starting `sleep 30` → `true`, `false` | cross: escalation to SIGKILL and the process tree are the subprocess service's, bounded here by `graceMs` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:167`) |

Excluded, because the caller cannot tell them apart: the `v8 ignore start` defensive throw for a dropped collect reader (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:181`, unreachable by the seam contract), the `catch` that stringifies an unprintable rejection (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:335`, it only fixes the wording of the note `B07` already delivers), and the empty `onProcessDone` base hook (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:401`, a subclass insertion point with no base behaviour).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.shell.resolve(request)"])
  V0{"!Number.isFinite(value) || value <= 0<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:67"}
  E1 --> V0
  V0 -- "yes (any of the five budgets)" --> B11["B11 unusable budget: resolve() throws"]
  V0 -- "no" --> P1{"request.stdoutMaxBytes ?? this.config.maxOutputBytes.get()<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:128"}
  P1 -- "override or config cap" --> B10["B10 per-call stdout budget"]
  P1 -- "then" --> P2{"request.workdir ?? this.config.cwd.get() ?? process.cwd()<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:132"}
  P2 --> B12["B12 workdir default (default path)"]
  P2 -- "then" --> P3{"request.onExpiry ?? 'kill'<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:134"}
  P3 --> B01["B01 foreground deadline (default)"]
```

```mermaid
flowchart TD
  E2(["ctx.shell.execute(spec) → executeArgv(spec, argvOrPrepare, onStarted)"])
  D1{"typeof argvOrPrepare === 'function'<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:231"}
  E2 --> D1
  D1 -- "no: execute() default" --> B06["B06 explicit argv spawned verbatim"]
  D1 -- "yes: subclass prepares" --> PREP{"if (!classify().timedOut)<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:243"}
  PREP -- "own timeout won" --> B05["B05 preparation expiry: killed, empty output, no spawn"]
  PREP -- "any other error" --> B05
  E2 -- "deadline wiring" --> D2{"spec.onExpiry === 'kill'<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:213"}
  PREP -- "prepared" --> D2
  D2 -- "no: 'none'" --> B02["B02 no deadline armed"]
  D2 -- "yes" --> D3{"timeoutOf(d.signal, 'BASH_TIMEOUT') !== undefined<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:219"}
  D3 -- "yes" --> B03["B03 result().timedOut"]
  D3 -- "no" --> D4{"d.signal.aborted && !timedOut<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:220"}
  D4 -- "yes" --> B04["B04 result().aborted"]
  D4 -- "no" --> D5{"spawnSignal?.aborted === true || outcome.signal !== null<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:310"}
  D5 -- "yes: any signal termination" --> B09["B09 status killed"]
  D5 -- "no" --> B09
  E2 -- "spawn" --> D6{"running !== undefined && (proc.status === 'killed' || spawnSignal?.aborted === true)<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:324"}
  D6 -- "yes" --> B08["B08 own-termination rejection is the outcome"]
  D6 -- "no" --> D7{"providerFailure !== undefined<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:374"}
  D7 -- "yes" --> B07["B07 result() rejects with the provider error"]
  D7 -- "no" --> N1["result() resolves with exitCode and output"]
  E2 -- "spawn env" --> D8{"env: { ...ENV_OVERRIDES, ...spec.env, ...spec.dshEnv }<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:172"}
  D8 --> B13["B13 environment layering precedence"]
  E2 -- "readOutput()" --> D9{"errText.length > 0<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:356"}
  D9 -- "yes" --> B14["B14 [stderr] section in the delta"]
  E2 -- "kill()" --> D10{"if (proc.status !== 'running') return false<br/>vendor/dsh-harness/packages/shell/bash-local/src/index.ts:365"}
  D10 -- "settled" --> B15["B15 kill() false, idempotent"]
  D10 -- "running" --> B15
```

## Invariants and traps

- `result()` is created once and memoized (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:371`); it reads both streams from offset 0 (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:57`), so it reports the whole collected stream regardless of how much `readOutput()` already consumed. Mixing the two and expecting the same bytes is the common mistake.
- The provider-failure note reaches exactly one consuming `readOutput()` call (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:287`) while `observed.stderr` serves it at the caller's own offset (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:291`). An observer watching both can see it twice.
- `onStarted` is not called when preparation expired (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:387`), so a subclass never attaches facts to a handle that never spawned — `bash-sandbox` depends on this to stamp `processFacts`.
- Every settlement arm disarms the fused deadline (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:315`, `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:327`, `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:340`), and the rethrow path does too (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:244`). A new early exit that skips it keeps a Node timer alive past teardown.
- `graceMs` must stay at or below `MAX_TIMER_DELAY_MS` (2_147_483_647) because one timer represents it (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:85`); values are re-checked on every `resolve()` rather than at settings-write time, so a bad stored profile surfaces on the next command.
- The spawned env is one explicit map and `dshEnv` is last (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:172`): a caller's `env` entry can never displace a managed `DSH_*` fact, and `ENV_OVERRIDES` only loses to a deliberate caller entry.
- `sandboxPolicy` is carried through verbatim and never inspected (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:145`); this executor never confines and never stamps `result().sandbox`. Compose `dsh-bash-sandbox` when commands need confinement — not enforced here.
- stdout and stderr caps are asymmetric on purpose: a foreground caller may raise stdout only (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:128`), stderr always uses `maxOutputBytes` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:165`).
- With `onExpiry: 'kill'`, a still-running background process belongs to the subprocess service: an executor-only reload leaves it running, while composition teardown kills and joins it. Nothing in this file enforces that ownership; it is the subprocess seam's.
- The config fields are `Volatile`: budgets are re-sampled on every `resolve()` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:130`), so a settings write changes the next command without remounting the executor (`vendor/dsh-harness/packages/shell/bash-local/tests/settings.spec.ts:16`).

## Verify

Run from `vendor/dsh-harness` (the package has no `scripts` block of its own):

```
pnpm vitest run packages/shell/bash-local/tests/executor.spec.ts packages/shell/bash-local/tests/settings.spec.ts
pnpm run typecheck
pnpm run test:coverage   # CI gate: per-file 100% on packages/*/*/src
```

## Nested package roots

None — this directory is a leaf; `src/index.ts` is the only source file and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/shell/bash-local`
<!-- study:end -->
