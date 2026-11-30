# subprocess-ssh

<!-- study:begin -->
## Scope

Implements the `ctx.subprocess` capability seam over a remote POSIX SSH helper: one `SubprocessRuntime` subclass whose handles carry executable lookup, ordinary processes with independent stdin/stdout/stderr/control channels, bounded collected output with whole-stream offsets and optional spill paths, and PTY terminals whose native ownership stays on the remote host. Callers get the same `SubprocessHandle` / `SubprocessTerminalHandle` surface as the local provider, so the only thing they must read here is the timing: `done` and range quiescence are separate observations, cancellation of an observation does not stop the process, and any cleanup the helper cannot confirm releases the SSH connection rather than pretending success.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `SshSubprocessRuntime` (default export) | `ctx.plugin(SshSubprocessRuntime)` with `ssh` injected (`static inject = ['ssh']`) | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:229` |
| `resolveExecutable()` | `ctx.subprocess.resolveExecutable(command, env, signal)` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:255` |
| `terminalEnvironment()` | `ctx.subprocess.terminalEnvironment(signal)` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:266` |
| `spawn()` | `ctx.subprocess.spawn(spec)` → `SubprocessHandle` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:274` |
| `spawnTerminal()` | `ctx.subprocess.spawnTerminal(spec)` → `SubprocessTerminalHandle` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:284` |
| provider disposal | Cordis disposes the plugin fiber; the `ctx.effect` disposer runs | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:238` |
| `RemoteProcess` handle | result of `spawn()`: `stdin`, `stdout`, `stderr`, `control`, `collected`, `done`, `terminate()`, `waitForExit(signal)` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | executable lookup miss remapped | `resolveExecutable()` rejects with `SubprocessExecutableNotFoundError`, never a bare `RemoteOperationError`, so a missing binary is distinguishable from a transport failure | `error instanceof RemoteOperationError && error.code === 'SUBPROCESS_EXECUTABLE_NOT_FOUND'` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:259` | `resolveExecutable('absent')` on a host without that binary (`tests/shell-discovery.spec.ts:29`) | cross: `@deepseek-ai/dsh-ssh` produces the code; local site is the `catch` at `:258` |
| `B02` | lookup failure passed through | the original transport error rejects the caller unchanged (connection lost, helper timeout, invalid reply) | `throw error` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:262` | `resolveExecutable('node')` while the SSH connection is already closed | default for this entry |
| `B03` | terminal facts without a default shell | resolved facts carry only `platform`; `defaultShell` is absent, so a consumer must not assume any shell path from the provider | `value.defaultShell === undefined` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:270` | helper replies `{"platform":"posix"}` and no `defaultShell` | default for this entry; the outer object is `.strict()`, so unknown keys reject instead (`:267`) |
| `B04` | admission refused | `spawn()` throws synchronously and `spawnTerminal()` rejects; no handle, no remote process, no `process.*` request | `this.lifetime.signal.throwIfAborted()` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:275` | `spawn(spec)` after the provider was disposed (`tests/process-behavior.spec.ts:292`) | second gate `spec.signal?.throwIfAborted()` (`:276`), repeated at `:285` and `:287` for terminals; same failure, no row |
| `B05` | handle published before allocation | caller gets a live handle while `process.prepare` is still in flight: stdin and control writes are accepted, and `done` later resolves `{ exitCode, signal }` from the remote outcome | absence of an abort gate: neither `this.lifetime.signal.throwIfAborted()` nor `spec.signal?.throwIfAborted()` throws | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:277` | `spawn(spec)` on a healthy provider, then write to `handle.stdin` before `process.start` (`tests/process-behavior.spec.ts:175`) | default for this entry; outcome comes from `process.done` (`:93`, `:102`) |
| `B06` | piped stream exposed raw | `handle.stdout` / `handle.stderr` / `handle.stdin` is the raw stream on its own SSH channel, and `handle.collected` has no entry for that name, so `readFrom` is unavailable | `spec.stdio.stdout === 'pipe'` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:47` | `stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' }` (`tests/process-behavior.spec.ts:170`) | stdin uses the same ternary at `:46`; `control: 'pipe'` adds the `handle.control` duplex when `requestedControl === undefined` is false (`:50`) |
| `B07` | inherited to the host process | child bytes land on the provider process's own stdout/stderr without ending them (`{ end: false }`); `handle.stdout` is `undefined` and nothing is collectable | `mode === 'inherit'` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:54` | `stdio: { stdout: 'inherit', stderr: 'inherit' }` (`tests/process-behavior.spec.ts:128`) | diagnostics-only path; `spec.stdio.stdout === 'pipe'` is false, so no stream is exposed |
| `B08` | collected snapshot transport | `handle.collected.stdout.readFrom(offset)` returns `{ text, nextOffset, lossy, spillPath? }` with whole-stream offsets; the wire carries bounded snapshot frames instead of a byte pipe | `typeof mode === 'object'` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:127` | `readFrom(8)` → `{ text: 'ij', nextOffset: 10, lossy: false, spillPath: '/remote/spill' }` (`tests/process-behavior.spec.ts:206`) | cross: the tail buffer and `lossy` come from `OutputCollector` (`@deepseek-ai/dsh-subprocess-local/output`, `:7`); frame cap is `outputSnapshotFrameLimit(mode.maxBytes)` (`:128`) |
| `B09` | termination acknowledged | `process.terminate` is sent as long-running, then `quiescent = true` and the caller's abort listener is detached, so a later `waitForExit()` returns `true` | `this.id !== undefined` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:160` | `handle.terminate()` after `handle.done` resolved | repeated calls return immediately (`:158`); before any prepared id only the allocation controller aborts (`:159`) and the rejection surfaces on `done` |
| `B10` | termination unconfirmed | the whole SSH connection is released via `ssh.dispose()`, `termination` rejects, `waitForExit()` rejects with that error, and provider disposal later reports an `AggregateError` | `catch((error: unknown)` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:164` | helper drops the connection during `process.terminate` (`tests/process-behavior.spec.ts:262`) | cross: `SshConnection.dispose`; a connection that cannot confirm termination must release its helper lease (`:165`) |
| `B11` | exit already confirmed | `waitForExit()` resolves `true` without any helper request, and a cancelled signal is irrelevant | `this.quiescent` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:179` | second `waitForExit()` after exit was confirmed (`tests/process-behavior.spec.ts:187`-`188`) | also wins over an already-aborted signal (`tests/stream-wait-lifecycle.spec.ts:170`) |
| `B12` | observation cancelled, process untouched | `waitForExit(signal)` resolves `false` and the remote process keeps running; cancellation stops observation, not the process | `signal?.aborted` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:180` | `waitForExit(AbortSignal.abort())` on a live range (`tests/stream-wait-lifecycle.spec.ts:157`) | an abort after the call wins the race at `:185` and also yields `false`; genuine observation failures still reject, startup failures resolve `true` (`:190`-`195`) |
| `B13` | terminal handle published | resolves `{ pid, output, done, resize, write, inspectForeground, inspectActivity, signalForeground, terminate }` once prepare, stream connect and `process.start` have all succeeded | `catch (error)` at `:334` not reached | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:314` | `spawnTerminal({ argv: ['bash'], rows: 24, cols: 80, terminalType: 'dumb', graceMs: 100 })` | default for this entry; `inspectForeground()` maps a missing foreground to `undefined` (`:318`), and `done` may reject while `terminate()` still works (`tests/terminal-behavior.spec.ts:130`) |
| `B14` | terminal allocation cleanup unknown | throws `RemoteCleanupError` (an `AggregateError` of the allocation and cleanup failures) after `ssh.dispose()`, so the caller cannot tell whether the remote terminal still exists | `catch (cleanupError)` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:336` | stream connect fails and `process.terminate` also fails, so the rejection carries `{ errors: [connectFailure, terminateFailure] }` (`tests/terminal-behavior.spec.ts:182`) | when cleanup succeeds the original error is rethrown instead (`:340`); the abort path uses the same fallback (`:313`) |
| `B15` | disposal cannot confirm cleanup | the Cordis disposer rejects with `AggregateError('SSH process cleanup could not be confirmed')`; before that every live handle was terminated, awaited, and had its streams closed | `errors.length > 0` | `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:251` | reload the provider while a `process.terminate` RPC is failing (`tests/process-behavior.spec.ts:262`) | an unresolved terminal allocation reported as `RemoteCleanupError` is re-thrown as-is (`:246`-`247`); a clean teardown resolves |

Excluded, because the caller cannot tell them apart or they cannot fire: `this.quiescent || this.termination !== undefined` (`vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:158`), an idempotence guard on a `void` method; `closing ??=` (`:322`), coalescing of concurrent terminal `terminate()` calls into one promise; `socket.closed` (`:88`), `output.destroyed` (`:139`), `stream.readableEnded || stream.destroyed` (`:208`), teardown shortcuts whose only effect is when the same streams close; helper-protocol guards at `:61`, `:63` and `:99`, whose single observable — a rejected `done` — is a trap below rather than a selectable path; `requestedControl === undefined` (`:50`), recorded on `B06`.

Within a row or a trap, a bare `:NNN` shortens `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:NNN`; every full path in this file is project-root-relative.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.subprocess.resolveExecutable(command, env, signal)"])
  P1{"error instanceof RemoteOperationError && error.code === 'SUBPROCESS_EXECUTABLE_NOT_FOUND'<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:259"}
  B01["B01 executable lookup miss remapped"]
  B02["B02 lookup failure passed through (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02

  E2(["ctx.subprocess.terminalEnvironment(signal)"])
  P2{"value.defaultShell === undefined<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:270"}
  B03["B03 terminal facts without a default shell (default)"]
  X2["platform and defaultShell"]
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> X2

  E3(["ctx.subprocess.spawn(spec)"])
  P3{"this.lifetime.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:275"}
  P3b{"spec.signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:276"}
  B04["B04 admission refused"]
  B05["B05 handle published before allocation (default)"]
  E3 --> P3
  P3 -- "aborted" --> B04
  P3 -- "live" --> P3b
  P3b -- "aborted" --> B04
  P3b -- "live" --> B05

  E4(["spec.stdio.stdout / stderr / stdin, on the handle B05 returned"])
  P4{"spec.stdio.stdout === 'pipe'<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:47"}
  P5{"mode === 'inherit'<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:54"}
  P6{"typeof mode === 'object'<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:127"}
  B06["B06 piped stream exposed raw"]
  B07["B07 inherited to the host process"]
  B08["B08 collected snapshot transport"]
  E4 --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> P6
  P6 -- "yes" --> B08

  E5(["handle.terminate()"])
  P7{"this.id !== undefined<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:160"}
  X0["abort allocation controller; done rejects"]
  P8{"catch((error: unknown)<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:164"}
  B09["B09 termination acknowledged"]
  B10["B10 termination unconfirmed"]
  E5 --> P7
  P7 -- "no" --> X0
  P7 -- "yes" --> P8
  P8 -- "resolves" --> B09
  P8 -- "rejects" --> B10

  E6(["handle.waitForExit(signal)"])
  P9{"this.quiescent<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:179"}
  P10{"signal?.aborted<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:180"}
  B11["B11 exit already confirmed"]
  B12["B12 observation cancelled, process untouched"]
  X3["awaits process.wait or races the abort"]
  E6 --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> X3
```

```mermaid
flowchart TD
  E7(["ctx.subprocess.spawnTerminal(spec)"])
  P11{"this.lifetime.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:285"}
  X4["throws before allocation (same admission rule as B04)"]
  A1["process.prepare, connectStream, process.start"]
  B13["B13 terminal handle published (default)"]
  P12{"catch (cleanupError)<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:336"}
  B14["B14 terminal allocation cleanup unknown"]
  X5["original error rethrown"]
  E7 --> P11
  P11 -- "aborted" --> X4
  P11 -- "live" --> A1
  A1 -- "succeeds" --> B13
  A1 -- "throws" --> P12
  P12 -- "cleanup failed" --> B14
  P12 -- "cleanup confirmed" --> X5

  E8(["provider disposed (ctx.effect disposer)"])
  P13{"errors.length > 0<br/>vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:251"}
  B15["B15 disposal cannot confirm cleanup"]
  X6["teardown resolves cleanly"]
  E8 --> P13
  P13 -- "yes" --> B15
  P13 -- "no" --> X6
```

## Invariants and traps

- `done` settling does not mean the output is drained: `drainOutput()` waits for `end`/`close`/`error` on still-open pipes or for `spec.graceMs`, whichever comes first — enforced at `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:217`-`224`. An inherited descriptor held by a survivor cannot hold the outcome open.
- A rejected `done` tears the handle down: `terminate()` runs, every socket is destroyed, and each public stream is destroyed with the error, normalized when the rejection was not an `Error` — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:103`-`110`.
- Three independent states decide what a caller sees: `committed` (set only after `process.start` is acknowledged, `:148`), `quiescent` (set only by `process.terminate` acknowledgement or a `process.wait` result of `true`, `:162`, `:199`), and `termination` (the in-flight terminate request, `:161`). `done` resolving proves none of them.
- Helper protocol violations reject `done` instead of silently truncating: a final snapshot whose collection mode disagrees with the handle, a tail longer than `mode.maxBytes` or longer than its own total, or a rewound total — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:61`, `:63`, `:99`. Offsets are rebased by `snapshot.totalBytes - bytes.length` (`:67`), so an older frame arriving after `done` cannot move them.
- Ordinary `terminate()` is one-shot and never retried: the guard at `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:158` keeps the first rejection sticky. Terminal `terminate()` is retryable, because a failed attempt resets `closing` (`:327`) and leaves `handle.output` open (`tests/terminal-behavior.spec.ts:115`).
- Cancellation never stops the process. Only `terminate()`, a `spec.signal` abort before launch, or provider disposal terminates; `waitForExit(signal)` cancellation returns `false` — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:180`, `:183`. The observation request keeps its own signal (`:198`), so an abort can resolve the race before the helper answers.
- `env` mapping: `env: undefined` sends no environment, while a defined entry with `undefined` value becomes an explicit `null` tombstone appended to the remote base — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:15`, consumed at `:117` and `:296`. Both are caller-visible in the child's environment.
- A spill path is invisible until the process ends: `this.spills` is assigned only after `process.done` (`vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:95`) and `readFrom` adds `spillPath` only from it (`:75`).
- The provider removes a handle from `live` only after `done`, then `waitForExit()`, then `streamsClosed` all settle — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:279`-`280` — while disposal terminates whatever is still registered and awaits `waitForExit()` (`:242`-`244`). A handle whose `done` never settles stays registered, so a later disposal calls `terminate()` on it; the guard at `:158` keeps that a no-op.
- `inspectForeground()` returning `undefined` is a normal answer, not an error — `vendor/dsh-harness/packages/ssh/subprocess-ssh/src/index.ts:318`. Terminals that opt into `shellActivity` stay addressable after root exit until the caller terminates them (`README.md:32`); not enforced by this file.

## Verify

```
pnpm vitest run packages/ssh/subprocess-ssh/tests/shell-discovery.spec.ts
pnpm vitest run packages/ssh/subprocess-ssh/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` are not units, and the wire contract this file speaks (`process.prepare`, snapshot frames, `SUBPROCESS_EXECUTABLE_NOT_FOUND`) is owned by `vendor/dsh-harness/packages/ssh/ssh`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/ssh/subprocess-ssh`
<!-- study:end -->
