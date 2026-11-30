# @deepseek-ai/dsh-pwsh-local

<!-- study:begin -->
## Scope

The PowerShell Service Provider for the `ctx.shell` capability seam. A caller gets one fresh, non-interactive `pwsh -Command` process per command, spawned through `ctx.subprocess` with this executor's configured budgets; it confines nothing (compose `@deepseek-ai/dsh-pwsh-sandbox` for that). It owns only the PowerShell-shaped parts: executable resolution (`pwshPath` → well-known Windows installs → PATH → Windows PowerShell 5.1), UTF-8 output pinning, the model-friendly terminal environment, request defaulting and capping, deadline fusion with timeout/abort classification, and the merged stdout+stderr read a background caller sees. Managed-range mechanics — bounded spill-backed output, credential scrub, kill escalation, quiescence, disposal — belong to `ctx.subprocess`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `PwshLocalExecutor` (default export) | `- id: pwsh` / `name: '@deepseek-ai/dsh-pwsh-local'` in `cordis.yml`; registers `ctx.shell` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:123` |
| Shell seam `resolve(request)` | `ctx.shell.resolve({ command, timeoutMs, workdir, stdoutMaxBytes, onExpiry, stdin, env, dshEnv, signal })` → `ShellExecSpec` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:163` |
| Shell seam `execute(spec)` | `(await ctx.shell.execute(spec)).result()` (foreground); `{ onExpiry: 'none' }` for background | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:231` |
| Handle continuation `result()` / `readOutput()` / `kill()` / `done` | on the `ShellExecution` returned by `execute` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:346` |
| Subclass hook `executeArgv(spec, argvOrPrepare, onStarted)` | a confining subclass supplies an async argv builder; consumed by `@deepseek-ai/dsh-pwsh-sandbox` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:245` |
| Exported `resolvePwshPath` / `candidatePwshPaths` | `import { resolvePwshPath, candidatePwshPaths } from '@deepseek-ai/dsh-pwsh-local'` | `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:67` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | explicit `pwshPath` | every command spawns the configured executable verbatim; no filesystem probing | `if (configured !== undefined && configured.length > 0) return configured` | `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:72` | `config: { pwshPath: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' }` | an empty string counts as unset and falls through to `B02`/`B03` |
| `B02` | first existing Windows candidate | spawns the first candidate `lstat` sees as file or symlink: PowerShell 7 install, then PATH entries, then Windows PowerShell 5.1 | `if (candidateExists(candidate)) return candidate` | `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:75` | win32 host with `C:\Program Files\PowerShell\7\pwsh.exe` present → that path | `candidateExists` accepts a symlink (Store alias) and rejects a directory at `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:49`; PATH entries are quote-stripped at `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:30` |
| `B03` | bare `pwsh` | returns the literal `pwsh`, leaving PATH resolution to the spawn; the subprocess failure then surfaces through `B13` | `return 'pwsh'` | `vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:78` | macOS/Linux host, or a win32 host with no candidate present | default of `resolvePwshPath`; also the value when `pwshPath` is `''` |
| `B04` | unusable stored budget | `resolve()` throws `pwsh-local: <field> must be a positive finite number` (or the `graceMs` bound message) before any spawn | `!Number.isFinite(value) \|\| value <= 0` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:95` | live config set to `timeoutMs: 0` → the next `ctx.shell.resolve()` throws | `graceMs` is additionally bounded at `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:113` (`> MAX_TIMER_DELAY_MS`); the check runs per call at `index.ts:164`, so a bad stored value fails the next command, not the profile write |
| `B05` | timeout defaulted then capped | `spec.timeoutMs = min(request.timeoutMs ?? config.timeoutMs, config.maxTimeoutMs)`; a zero/negative override makes `resolve()` throw | `return Math.min(requested ?? def, max)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:54` | `maxTimeoutMs: 600000` + request `timeoutMs: 900000` → `600000` | delegated to `dsh-timeout`; local call site `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:165`; the invalid-override throw is `vendor/dsh-harness/packages/util/timeout/src/index.ts:51` |
| `B06` | workdir default | spawn cwd = request `workdir`, else `config.cwd`, else `process.cwd()` | `request.workdir ?? this.config.cwd.get() ?? process.cwd()` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:175` | no `cwd` config and no request `workdir` → the harness process cwd | a nonexistent workdir is not rejected here; it becomes a spawn failure on `B13` |
| `B07` | stdout cap default | stdout collect cap = request `stdoutMaxBytes`, else `config.maxOutputBytes`; stderr is always `config.maxOutputBytes` | `request.stdoutMaxBytes ?? this.config.maxOutputBytes.get()` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:171` | `maxOutputBytes: 64000` + `stdoutMaxBytes: 1000000` → stdout 1 MB, stderr 64 KB | the stderr cap is not raisable per call (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:212`); output past a cap is lossy and spills |
| `B08` | deadline armed | one fused deadline (timeout + caller signal) with code `BASH_TIMEOUT`; `result()` sets `timedOut` only for that reason and `aborted` for any other abort | `spec.onExpiry === 'kill'` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:257` | `resolve({ command: 'Start-Sleep 10', timeoutMs: 100 })` → `{ timedOut: true, aborted: false }` | default policy: `onExpiry` defaults to `'kill'` at `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:177` |
| `B09` | no deadline | spawn signal is the caller's signal only; `result()` never reports `timedOut` | `timedOut: false, aborted: spec.signal?.aborted === true` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:270` | background start `ctx.shell.execute({ ...spec, onExpiry: 'none' })` | background handles are stopped by `kill()` (which returns `false` once settled, `index.ts:409`) or by `spec.signal` |
| `B10` | subclass-prepared argv | the async argv builder runs under the deadline signal before the spawn; the base `execute()` path passes a ready array | `typeof argvOrPrepare === 'function'` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:275` | `dsh-pwsh-sandbox` passes `async (signal) => {...prepare.argv}` (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:106`) | the array form is the default taken by `execute()` at `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:232`; a twice-thrown aborted signal is relayed as `aborted` |
| `B11` | preparation timed out | `execute()` resolves a handle with no process behind it: `status: 'killed'`, `exitCode: null`, empty output, `timedOut: true` | `preparationTimedOut` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:315` | confinement preparation hangs until the foreground deadline → handle publishes with empty readers | set only on the timer arm at `index.ts:291`; the same catch rethrows when the failure is not this executor's timeout (`index.ts:287`), so caller cancellation rejects `execute()` and publishes no handle |
| `B12` | own-termination rejection | a provider rejection after `kill()`/signal abort settles the handle as `killed`, with no provider-failure note and no `result()` rejection | `if (running !== undefined && (proc.status === 'killed' \|\| spawnSignal?.aborted === true)) {` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:368` | `kill()` a running handle, then the provider rejects → `status === 'killed'`, `done` resolves | distinguishes cancellation from `B13`; classification stays with the deadline wiring |
| `B13` | provider failure | handle settles `killed`; `readOutput()` serves `subprocess failed before reporting an outcome: …` once on stderr; `result()` rejects with the provider's original error | `if (providerFailure !== undefined) throw providerFailure.error` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:418` | subprocess provider rejects without an outcome (or `spawn` throws synchronously) → `await result()` rejects | note created at `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:382`, served exactly once via `consumeProviderFailure` (`index.ts:330`), so `done` never rejects |
| `B14` | settled status | `status` becomes `killed` when the spawn signal aborted or the outcome carried a signal, otherwise `completed` | `spawnSignal?.aborted === true \|\| outcome.signal !== null` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:354` | `pwsh -Command 'exit 0'` → `completed`; a command that signals itself on POSIX → `killed` | an already-stamped status is preserved (`index.ts:353`); Windows reports forced termination as exit 1 without a signal (README) |
| `B15` | background read merge | `readOutput()` returns only newly produced bytes: stdout, then a `[stderr]` section, with one newline separator when needed; `lossy` is either stream, plus `stdoutSpillPath`/`stderrSpillPath` when spilled | `errText.length > 0` | `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:400` | command writes stdout with no trailing newline and stderr `boom` → `...\n[stderr]\nboom`; the next read returns `''` | offsets advance per read at `index.ts:389`; reads stay valid after exit |

## Selection paths

```mermaid
flowchart TD
  E1(["mount name: '@deepseek-ai/dsh-pwsh-local'"]) --> P1{"configured !== undefined && configured.length > 0<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:72"}
  P1 -- "yes" --> B01["B01 explicit pwshPath"]
  P1 -- "no" --> P2{"platform === 'win32'<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:73"}
  P2 -- "no" --> B03["B03 bare pwsh (default)"]
  P2 -- "yes" --> P3{"if (candidateExists(candidate)) return candidate<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/resolve.ts:75"}
  P3 -- "exists" --> B02["B02 first existing Windows candidate"]
  P3 -- "none exists" --> B03
  E2(["ctx.shell.resolve(request)"]) --> P4{"!Number.isFinite(value) || value <= 0<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:95"}
  P4 -- "unusable" --> B04["B04 resolve throws naming the field"]
  P4 -- "serviceable" --> P5{"return Math.min(requested ?? def, max)<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:54"}
  P5 -- "defaulted or capped" --> B05["B05 effective timeoutMs"]
  P5 -- "continues" --> P6{"request.workdir ?? this.config.cwd.get() ?? process.cwd()<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:175"}
  P6 -- "both unset" --> B06["B06 process.cwd() workdir"]
  P6 -- "continues" --> P7{"request.stdoutMaxBytes ?? this.config.maxOutputBytes.get()<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:171"}
  P7 -- "absent" --> B07["B07 maxOutputBytes cap"]
  P7 -- "continues" --> P8{"spec.onExpiry === 'kill'<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:257"}
  P8 -- "yes (default)" --> B08["B08 fused deadline, timedOut vs aborted"]
  P8 -- "no" --> B09["B09 no deadline armed"]
  P8 -- "then spawn attempt" --> P10{"typeof argvOrPrepare === 'function'<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:275"}
  P10 -- "yes" --> B10["B10 subclass-prepared argv"]
  P10 -- "yes, then" --> P11{"preparationTimedOut<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:315"}
  P10 -- "no" --> P12{"if (running !== undefined && (proc.status === 'killed' || spawnSignal?.aborted === true))<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:368"}
  P11 -- "timer expired" --> B11["B11 empty killed handle"]
  P12 -- "own termination" --> B12["B12 rejection stays killed"]
  P12 -- "fall-through" --> P13{"if (providerFailure !== undefined) throw providerFailure.error<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:418"}
  P13 -- "failure recorded" --> B13["B13 note on stderr, result() rejects"]
  P12 -- "settled" --> P14{"spawnSignal?.aborted === true || outcome.signal !== null<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:354"}
  P14 -- "either" --> B14["B14 status killed vs completed"]
  E3(["handle readOutput()"]) --> P15{"errText.length > 0<br/>vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:400"}
  P15 -- "any consuming read" --> B15["B15 merged delta with [stderr] section"]
```

## Invariants and traps

- The command is ONE argv element: `[pwsh, '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', ENCODING_PREAMBLE + command]` — no intermediate shell, so there is no quoting layer to escape and appending another argv element changes how PowerShell parses the command (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:194`). Every command carries the UTF-8 preamble (`index.ts:49`), which assumes the subprocess collector decodes bytes as UTF-8.
- Environment layering is fixed: terminal overrides first, then caller `env`, then trusted `dshEnv` last — `{ ...ENV_OVERRIDES, ...spec.env, ...spec.dshEnv }` (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:216`). Reordering lets a caller's `env` silently override the harness snapshot.
- `resolve()` re-validates every stored budget on each call (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:164`); the Config schema carries no positivity bound (`index.ts:126`), so a live-settings write of `timeoutMs: 0` is accepted and only fails at the next command.
- The `pwshPath` getter re-probes the filesystem only when the declared config value differs from the one it resolved (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:145`). A deleted or moved executable is not re-resolved until the config value changes.
- `resolve.ts` is deliberately dependency-free and must remain the ONE resolution definition: the repo coverage gate imports it to decide whether to skip real-pwsh files (`vendor/dsh-harness/vitest.config.ts:5`, `vendor/dsh-harness/vitest.config.ts:130`). A second resolution path there would exempt files whose suites actually run.
- `done` must never reject: spawn throws and provider rejections are contained into the settled-`killed` handle (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:306`), and the failure is carried by `result()` instead (`index.ts:418`). Only `result()` rejects for infrastructure failures.
- The background read is consuming: offsets advance at `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:389`, so a second `readOutput()` returns `''`; a caller that drops a delta cannot recover it.
- Reads stay valid after exit, but only because the subprocess service retains the collected readers — the executor keeps no copy of the output.
- The real-process suite self-skips when no usable `pwsh` resolves (`vendor/dsh-harness/packages/shell/pwsh-local/tests/executor.spec.ts:6`); the pure resolution and spawn-construction tests run everywhere — not enforced, so a green run on a host without PowerShell says nothing about actual execution.

## Verify

```sh
pnpm vitest run packages/shell/pwsh-local/tests/settings.spec.ts
pnpm vitest run packages/shell/pwsh-local/tests/executor.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/shell/pwsh-local`
<!-- study:end -->
