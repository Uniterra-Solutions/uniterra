# @deepseek-ai/dsh-pwsh-sandbox

<!-- study:begin -->
## Scope

This package is the sandbox-consuming PowerShell executor: mounted in place of the local pwsh executor, it registers `ctx.shell` and wraps every `pwsh -Command` argv through `ctx.sandbox.confine` before the inherited subprocess path spawns it. Callers get one run plus sandbox facts — the mode actually used, whether the runner enforced it completely, and whether the backend denied a file operation — and they get them on both the foreground `result()` and the background handle. It grants nothing itself: the tool layer owns approval and denial rendering, `ctx.sandbox` owns the runner, and `ctx.sandboxPolicy` owns mode and workspace root. The guarantee is fail-closed — a confined mode that no runner can enforce rejects with `SANDBOX_UNAVAILABLE` rather than running unconfined, and only `danger-full-access` skips the provider. It is the pwsh twin of `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts` (mirrored call for call) and its `Config` is `PwshLocalExecutor`'s config verbatim; the workdir/timeout/argv defaults belong to `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:163`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Package default export — plugin registers as `ctx.shell` | `ctx.plugin(SandboxPwshExecutor, config)` with `ctx.sandbox` and `ctx.sandboxPolicy` mounted (`static inject`) | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:52` |
| `sandboxMode` getter — capability advertisement | `ctx.shell.sandboxMode` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:83` |
| `resolve(request)` — stamps the complete per-call policy onto the spec | `const spec = ctx.shell.resolve({ command, sandboxPolicy? })` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:92` |
| `execute(spec)` — foreground surfaced through the handle's `result()` | `const result = await (await ctx.shell.execute(spec)).result()` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:96` |
| Background handle — facts stamped before `done` settles | `const proc = await ctx.shell.execute(spec); await proc.done; proc.sandbox` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:165` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default-mode advertisement | `ctx.shell.sandboxMode` reports the deployment default; the tool layer advertises that mode in its schema and nothing executes | `this.mode = ctx.sandboxPolicy.defaultMode` + config `mode` default `'read-only'` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:138`) | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:79` | `sandbox-policy` mounted with `{ mode: 'workspace-write' }` → `executor.sandboxMode === 'workspace-write'` | mode/config; the deployment default is read once in the constructor and is not the per-call truth (B02) |
| `B02` | per-call policy wins | the wrap and the `sandbox` facts use the mode and root the request carried, not the deployment default | `request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:93` | tool call `resolve({ command: 'Get-ChildItem C:\\', sandboxPolicy: { mode: 'read-only', workspaceRoot: 'C:\\ws' } })` | cross: `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:543` passes the session-resolved policy |
| `B03` | deployment-policy fallback | with no policy on the request the run uses `ctx.sandboxPolicy.resolve()` — the session's mode and cwd, else the deployment default | `this.ctx.sandboxPolicy.resolve()` — the `??` right side, taken when `request.sandboxPolicy` is absent | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:93` | `ctx.shell.resolve({ command: 'Get-Location' })` with default config → mode `read-only` | default of `resolve`; the fallback's own precedence (`request.mode` → session `sandbox/mode` → `defaultMode`) is owned at `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:215` |
| `B04` | full-access bypass | the provider is never consulted, the command keeps the harness process's authority, and `result.sandbox` is exactly `{ mode, denied: false }` with no `enforcement` | `if (mode === 'danger-full-access')` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:99` | policy `{ mode: 'danger-full-access', workspaceRoot: '/ws' }` → zero `confine` calls, `sandbox: { mode: 'danger-full-access', denied: false }` | the only mode that skips `ctx.sandbox`; the background handle then records no facts, so `proc.sandbox` stays undefined (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:167`) |
| `B05` | preparation-timeout settlement | `result()` resolves `timedOut: true` with `sandbox: { mode, denied: false }` and no `enforcement`; nothing spawns | `if (confined === undefined) return { ...result, sandbox: { mode, denied: false } }` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:123` | one foreground deadline of 10 ms expires while `ctx.sandbox.confine` is still pending (`vendor/dsh-harness/packages/shell/pwsh-sandbox/tests/foreground-timeout.spec.ts:76`) | `onStarted` is skipped for a timed-out preparation (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:431`), so no facts exist; a preparation *rejection* instead propagates out of `execute()` (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:289`) |
| `B06` | foreground fails closed on runner failure | `result()` rejects with `SANDBOX_UNAVAILABLE`, its message ending in `Runner failure: {fatal stderr line}`; no exit status reaches the caller | `if (runnerFailure !== undefined)` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:128` | runner script prints `fake-runner: profile refused` and exits 127 | runner failure outranks denial because the command never ran (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:125`); the match itself is `classifyRunnerFailure` (B13–B15) |
| `B07` | foreground settled facts | `result.sandbox = { mode, denied, enforcement }`; `denied: true` only when a non-zero exit's stderr matches the backend's dialect | `classifyDenial(result, denialSignatures)` — the returned value of the no-fatal-evidence arm | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:131` | `echo wrapped` under `read-only` → `{ mode: 'read-only', denied: false, enforcement: 'full' }`; a denied write to a 0555 dir → `denied: true` | default of `execute` for every confined mode that is not B04/B05/B06; `matchesSignature` requires a non-zero exit (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:116`) |
| `B08` | upstream abort wins | the rejection is the caller's abort reason even when the rejected launch would also be attributable to the runner | `if (spec.signal?.aborted === true) spec.signal.throwIfAborted()` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:134` | `AbortController.abort('caller-cancel')` before the call plus a bogus runner argv → rejects `caller-cancel`, not `SANDBOX_UNAVAILABLE` | state machine: checked before runner attribution (B09); a pre-aborted signal never reaches confinement (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:285`) |
| `B09` | attributed spawn failure fails closed | `result()` rejects with `SANDBOX_UNAVAILABLE`, not the raw spawn error | `if (confined !== undefined && isRunnerSpawnFailure(error, confined.argv[0], spec.workdir))` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:135` | synchronous `{ code: 'ENOENT', syscall: 'spawn node', path: 'node' }` with provider argv[0] `node` | attribution needs `code` in `{EACCES, ENOENT}` (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:15`), a string `syscall`, and `path === runnerProgram` when a path is supplied (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:52`); an unusable workdir disables it (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:47`) |
| `B10` | unattributed spawn error rethrown | the original spawn error reaches the caller unchanged and no sandbox facts are produced | `isRunnerSpawnFailure(error, confined.argv[0], spec.workdir)` is false, so `throw error` runs at `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:138` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:135` | synchronous `{ code: 'EMFILE', syscall: 'spawn', path: 'node' }` → rejects `sync-emfile` | default of the `mapError` arm; keeps the stage-neutral local-executor failure instead of blaming confinement |
| `B11` | background facts stamped | `proc.sandbox = { mode, denied, enforcement }` is visible on the handle before `done` settles; the tool layer reads it after `done` | `if (facts !== undefined)` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:167` | background `echo background-ok` → `proc.sandbox { mode: 'read-only', denied: false, enforcement: 'full' }` | default of the background entry; facts are keyed on the exact handle instance and deleted at settlement (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:66`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:168`), so a full-access handle has no entry (B04) |
| `B12` | background provider rejection attributed | `proc.sandbox.runnerFailed: true` with `denied: false`; the spawn-failure note is readable on the stderr stream | `isRunnerSpawnFailure(providerError, facts.runnerProgram, facts.workdir)` + gate `providerRejected` (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:172`) | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:173` | argv `['definitely-not-a-real-runner', '--', 'pwsh']` whose spawn rejects → `{ mode, denied: false, enforcement: 'full', runnerFailed: true }` | the key is added only when true (`...(runnerFailed ? { runnerFailed } : {})`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:179`); the settled-evidence arm is B13 |
| `B13` | background settled runner evidence | `proc.sandbox.runnerFailed: true` and `denied: false`; the same evidence on the foreground path rejects instead (B06) | `classifyRunnerFailure(proc.exitCode, stderr, facts.runnerFailureRules) !== undefined` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:174` | background runner prints `fake-runner: profile refused`, exits 127 | denial stays suppressed while runner evidence holds (`denied: !runnerFailed && matchesSignature(proc.exitCode, stderr, facts.denialSignatures)`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:177`); a signal death is never evidence (B14) |
| `B14` | nonzero exit required for runner evidence | a zero-exit or signal-terminated process never reports `runnerFailed`; `denied` likewise stays false for exit 0 | `if (exitCode === null \|\| exitCode === 0) return undefined` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:89` | `matchesSignature(0, 'access is denied', ['access is denied'])` → `false` | the denial matcher repeats the gate (`if (exitCode === null \|\| exitCode === 0) return false`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:116`) |
| `B15` | per-rule exit-code gate | fatal signatures are ignored on any exit outside the rule's `allowedExitCodes`, so the run stays a command failure instead of `SANDBOX_UNAVAILABLE`/`runnerFailed` | `if (rule.allowedExitCodes !== undefined && !rule.allowedExitCodes.includes(exitCode)) continue` | `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:92` | rule `{ allowedExitCodes: [127], fatalSignatures: ['fake-runner: '] }` with exit 1 and `fake-runner: x` on stderr → no evidence | policy/limit; informational lines are dropped by exact lowercased equality (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:101`) before fatal matching (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:102`); `allowedExitCodes` is provider-owned |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.shell.resolve(request) / execute(spec)"])
  P0{"this.mode = ctx.sandboxPolicy.defaultMode<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:79"}
  B01["B01 default-mode advertisement"]
  P1{"request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:93"}
  B02["B02 per-call policy wins"]
  B03["B03 deployment-policy fallback"]
  S2(["ShellExecSpec.sandboxPolicy"])
  P2{"if (mode === 'danger-full-access')<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:99"}
  B04["B04 full-access bypass"]
  PREP["this.confine(spec, policy, signal)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:107"]
  P3{"if (confined === undefined)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:123"}
  B05["B05 preparation-timeout settlement"]
  CLASS["result classification, second graph<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:127"]
  P5{"if (spec.signal?.aborted === true) spec.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:134"}
  B08["B08 upstream abort wins"]
  P6{"isRunnerSpawnFailure(error, confined.argv[0], spec.workdir)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:135"}
  B09["B09 attributed spawn failure fails closed"]
  B10["B10 unattributed spawn error rethrown"]
  E1 --> P0
  P0 --> B01
  E1 --> P1
  P1 -- "request carries a policy" --> B02
  P1 -- "fallback" --> B03
  E1 -- "resolved spec" --> S2
  S2 --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> PREP
  PREP -- "handle settles" --> P3
  PREP -- "result rejects" --> P5
  P3 -- "yes" --> B05
  P3 -- "no" --> CLASS
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> B10
```

```mermaid
flowchart TD
  S3(["ShellExecution.result() settles"])
  P4{"if (runnerFailure !== undefined)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:128"}
  B06["B06 foreground fails closed"]
  B07["B07 foreground facts"]
  S4(["ShellProcess.done settles"])
  P7{"if (facts !== undefined)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:167"}
  FACTS["this.processFacts.set(process, ...)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:113"]
  B11["B11 background facts stamped"]
  NF["no sandbox facts on the handle<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:167"]
  P8{"providerRejected<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:172"}
  P9{"isRunnerSpawnFailure(providerError, facts.runnerProgram, facts.workdir)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:173"}
  B12["B12 background runnerFailed fact"]
  P11{"denied: !runnerFailed && matchesSignature(proc.exitCode, stderr, facts.denialSignatures)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:177"}
  DENIED["denied true on a dialect match, else false<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:177"]
  P14{"if (exitCode === null || exitCode === 0)<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:89"}
  B14["B14 nonzero exit required"]
  P15{"if (rule.allowedExitCodes !== undefined && !rule.allowedExitCodes.includes(exitCode))<br/>vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:92"}
  B15["B15 rule exit-code gate"]
  B13["B13 background settled runner evidence"]
  S3 --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> B07
  S4 --> P7
  P7 -- "yes" --> FACTS
  FACTS --> B11
  FACTS --> P8
  P7 -- "no" --> NF
  P8 -- "providerRejected" --> P9
  P8 -- "settled outcome" --> P14
  P9 -- "yes" --> B12
  P9 -- "no" --> P11
  P14 -- "gate holds" --> B14
  P14 -- "nonzero" --> P15
  P15 -- "rule skips" --> B15
  P15 -- "fatal line matches" --> B13
  P15 -- "no fatal line" --> P11
  P11 -- "denied" --> DENIED
```

## Invariants and traps

- **Facts are per handle, keyed by identity, and written before settlement.** `onStarted` records them synchronously (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:111`) and `onProcessDone` deletes them (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:168`); `decorateResult` rebinds `ex.result` in place (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:147`) so the handle instance never changes. Wrapping the returned handle in a second object, or cloning the result promise, silently loses both foreground facts and the denial flag.
- **One deadline covers confinement preparation and native execution** (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:260`). Do not arm a second timer: a preparation timeout must settle as `timedOut` with no spawn, while a preparation rejection must propagate unchanged.
- **`execute()` trusts `spec.sandboxPolicy` as complete** (`const policy = spec.sandboxPolicy as SandboxExecutionPolicy`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:97`); only `resolve()` defaults it (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:93`). A hand-built spec without a policy throws before any facts exist — callers must go through `resolve()`.
- **Fail closed, always.** `danger-full-access` is the only arm that does not call `ctx.sandbox.confine` (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:99`), and `ConfinedSandboxMode` excludes it (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:41`); every other mode must return an enforcing argv or throw, and a provider throw propagates (`vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:289`).
- **Runner failure outranks denial, and the detail is the fatal line, not an informational line that preceded it** (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:127`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:101`). A new classification rule that matches informational stderr turns ordinary command failures into `SANDBOX_UNAVAILABLE`.
- **The classification dialect is a literal copy.** `helpers.ts` duplicates `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts` under `jscpd:ignore` markers (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/helpers.ts:9`); the bash twin now imports that shared module (`vendor/dsh-harness/packages/shell/bash-sandbox/src/helpers.ts:3`). Changing a signature here without changing the shared copy makes the twins disagree about the same stderr.
- **`sandboxMode` is the deployment default, not the running mode** (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:79`, `vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:83`): filtering the advertised schema by it is correct, but reporting it as the mode a command used is not — that value is on `result.sandbox.mode`.
- **`enforcement` is provider-owned and mode-dependent.** It is absent for `danger-full-access` (B04) and for a timed-out preparation (B05), so a consumer that reads it unconditionally must treat absence as "unknown", never as `full`.
- **Synchronous and asynchronous spawn failures share one attribution rule** (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:135` covers both because `execute()` never throws for a spawn problem — `vendor/dsh-harness/packages/shell/pwsh-local/src/index.ts:295`); a test that only exercises the async rejection leaves the sync path unverified.

## Verify

```
pnpm exec vitest run packages/shell/pwsh-sandbox/tests/sandbox.spec.ts
pnpm exec vitest run packages/shell/pwsh-sandbox/tests/foreground-timeout.spec.ts
pnpm exec vitest run --config vitest.e2e.config.ts packages/shell/pwsh-sandbox/tests/acl.e2e.ts   # win32 + pwsh only
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its confinement, pwsh process mechanics, and policy resolution live in `vendor/dsh-harness/packages/sandbox/` and `vendor/dsh-harness/packages/shell/pwsh-local/`, which are separate units.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/pwsh-sandbox`
<!-- study:end -->
