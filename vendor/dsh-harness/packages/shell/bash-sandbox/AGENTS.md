# @deepseek-ai/dsh-bash-sandbox

<!-- study:begin -->
## Scope

This package is the sandboxing provider for the `ctx.shell` seam: it runs each Bash command as the exact local executor would, except that the command's `['bash', '-c', command]` argv is replaced by the argv the `ctx.sandbox` provider returns for the call's resolved policy, and the result carries which mode actually ran, whether the run was a file-access denial, and how completely the runner enforced that mode. Callers get four observable outcomes: a normal result with `sandbox: { mode, denied }` (plus `enforcement` when confined), a `SANDBOX_UNAVAILABLE` failure when a confined mode has no usable runner, a `denied: true` fact the tool layer turns into the model-visible denial marker, and a background process whose `proc.sandbox.runnerFailed` fact the job tooling turns into the runner-failure marker. It never grants permission — approval and escalation stay in the tool layer — and `danger-full-access` skips the provider entirely.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported class `SandboxBashExecutor` (registers as `ctx.shell`) | `ctx.plugin(SandboxBashExecutor, config)` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:45` |
| `resolve(request)` | `ctx.shell.resolve({ ...request, signal: exec.signal })` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:550`) | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:85` |
| `execute(spec)` — foreground | `await (await ctx.shell.execute(spec)).result()` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:553`) | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:89` |
| `execute(spec)` — background | `const proc = await ctx.shell.execute(spec)`; caller keeps the handle (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:298`) | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:89` |
| `sandboxMode` getter (models the capability fact) | `ctx.shell.sandboxMode` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:223`) | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:76` |
| protected `onProcessDone` settlement seam | inherited call from `executeArgv` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:314`, `:339`) | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:158` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | per-call policy wins | the spec runs under the calling session's mode and workspace root (an escalation grant included), not the deployment default | `request.sandboxPolicy` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:86` | tool call with `sandbox_permissions: 'workspace-write'` approved under a `read-only` deployment | `??` fallback: nothing is defaulted inside `execute()` |
| `B02` | deployment policy default | a request without a policy is stamped with `ctx.sandboxPolicy.resolve()` — deployment mode + fallback workspace root, `read-only` in the shipped config | absence of `request.sandboxPolicy` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:86` | plain `bash` call with no `sandbox_permissions` | default path of `resolve()`; root falls back to `process.cwd()` when unconfigured |
| `B03` | danger-full-access bypass | the provider is never called; result is `sandbox: { mode: 'danger-full-access', denied: false }` with no `enforcement` and no background stamp | `mode === 'danger-full-access'` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:92` | user approves `sandbox_permissions: 'danger-full-access'` for one call | a spawn failure here stays an ordinary error — no runner can be blamed |
| `B04` | confined execution | the provider's argv is spawned and the result carries `{ mode, denied, enforcement }`; `enforcement` is `'full'` or the provider's partial claim, passed through unchanged | absence of `mode === 'danger-full-access'` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:100` | ordinary command under `read-only` | default path of `execute()`; `enforcement` originates in `confine()` (`:188`), never computed here |
| `B05` | unconfined settled result | a handle that settled without confinement facts reports `sandbox: { mode, denied: false }` and no `enforcement`; nothing was spawned | `confined === undefined` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:116` | the foreground deadline expires while `ctx.sandbox.confine()` is still pending | reachable only via preparation-timeout settlement (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:271`), not via a failed prepare |
| `B06` | foreground runner failure | `result()` rejects with `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`) carrying the matched fatal stderr line, instead of returning a task result | `runnerFailure !== undefined` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:121` | bwrap dies with `bwrap: setting up uid map: Permission denied` | runner failure outranks denial because the command never ran; error text is the matched line, not the preceding informational line |
| `B07` | cancellation preserved | the caller's abort reason is rethrown — the call is cancellation, never `SANDBOX_UNAVAILABLE` | `spec.signal?.aborted === true` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:127` | turn interrupted while the wrap was being spawned | precedence: this throw runs before any spawn-failure attribution (`:128`) |
| `B08` | spawn failure attributed to runner | throws `SandboxUnavailableError`; the command's own spawn problem is reported as missing confinement | `confined !== undefined && isRunnerSpawnFailure(error, confined.argv[0], spec.workdir)` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:128` | synchronous `EACCES` whose `path` equals the runner argv[0] | delegated predicate: `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:38` requires `ENOENT`/`EACCES` plus a syscall naming `argv[0]`; a cwd-owned `ENOENT` stays an ordinary error |
| `B09` | denial fact | `denied: true` in `result.sandbox`, which the tool layer turns into the model-visible `[sandbox: file access denied under <mode> mode]` marker | `signatures.some(signature => lowered.includes(signature.toLowerCase()))` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:99` | `touch /etc/x` under Seatbelt failing on `EPERM` | delegated predicate; local call sites are `vendor/dsh-harness/packages/shell/bash-sandbox/src/helpers.ts:13` (foreground) and `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:170` (background); a clean exit or signal kill never matches (`vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:97`) |
| `B10` | background facts stamped | `proc.sandbox` appears on the background handle at settlement; without facts the handle stays unstamped | `facts !== undefined` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:160` | a confined background job settles; a `danger-full-access` job gets no facts | facts are keyed on the exact handle instance (`:106`) and deleted before stamping (`:161`) |
| `B11` | background runner-failed fact | `proc.sandbox.runnerFailed` is present and `denied` is `false`; the job tooling appends the runner-failure marker instead of the denial marker | `providerRejected` | `vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:165` | background bwrap job dies with a fatal signature on stderr | second evidence arm is `classifyRunnerFailure(proc.exitCode, stderr, facts.runnerFailureRules) !== undefined` (`:167`); a provider rejection only qualifies via `isRunnerSpawnFailure(providerError, facts.runnerProgram, facts.workdir)` (`:166`); suppression and conditional field at `:170`, `:172` |
| `B12` | capability advertisement | the model-facing `bash` schema advertises `sandbox_permissions` and `justification` because the executor reports a defined mode | `defaultMode === undefined ? [] : ESCALATION_TARGETS` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:224` | mounting this executor makes the escalation fields appear in the `bash` schema | cross: `tool-bash`; this executor always returns `ctx.sandboxPolicy.defaultMode` (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:72`, `:76`), so the empty arm never fires |

Excluded: `decorateResult`'s memoization (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:148`) and `processFacts` bookkeeping are unobservable to callers except through `B10`; the `enforcement` passthrough is a data-carrying invariant (see `B04` notes), not a decision here — the provider owns it.

## Selection paths

```mermaid
flowchart TD
  R(["ctx.shell.resolve(request)<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:85"])
  P1{"request.sandboxPolicy<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:86"}
  B01["B01 per-call policy wins"]
  B02["B02 deployment policy default"]
  R --> P1
  P1 -- "present" --> B01
  P1 -- "absent" --> B02

  E(["ctx.shell.execute(spec)<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:89"])
  P3{"mode === 'danger-full-access'<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:92"}
  B03["B03 danger-full-access bypass"]
  B04["B04 confined execution"]
  E --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04

  EX(["result() decoration<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:115"])
  P5{"confined === undefined<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:116"}
  B05["B05 unconfined settled result"]
  P6{"runnerFailure !== undefined<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:121"}
  B06["B06 foreground runner failure"]
  P7{"signatures.some(signature => lowered.includes(signature.toLowerCase()))<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:99"}
  B09["B09 denial fact"]
  ND1["result stamped denied: false"]
  E --> EX
  EX --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> ND1

  X(["execute() rejection path<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:125"])
  P8{"spec.signal?.aborted === true<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:127"}
  B07["B07 cancellation preserved"]
  P9{"confined !== undefined && isRunnerSpawnFailure(error, confined.argv[0], spec.workdir)<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:128"}
  B08["B08 spawn failure attributed to runner"]
  OE["original error rethrown"]
  E --> X
  X --> P8
  P8 -- "yes" --> B07
  P8 -- "no" --> P9
  P9 -- "yes" --> B08
  P9 -- "no" --> OE

  S(["protected onProcessDone(proc, stderr, providerRejected, providerError)<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:158"])
  P10{"facts !== undefined<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:160"}
  B10["B10 background facts stamped"]
  NST["no proc.sandbox stamp"]
  S2(["runner evidence for the settled process<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:164"])
  P11{"providerRejected<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:165"}
  P12{"isRunnerSpawnFailure(providerError, facts.runnerProgram, facts.workdir)<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:166"}
  P13{"classifyRunnerFailure(proc.exitCode, stderr, facts.runnerFailureRules) !== undefined<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:167"}
  B11["B11 background runner-failed fact"]
  ND2["denied via matchesSignature"]
  S --> P10
  P10 -- "no" --> NST
  P10 -- "yes" --> B10
  S --> S2
  S2 --> P11
  P11 -- "yes" --> P12
  P11 -- "no" --> P13
  P12 -- "yes" --> B11
  P12 -- "no" --> ND2
  P13 -- "yes" --> B11
  P13 -- "no" --> ND2

  C(["ctx.shell.sandboxMode<br/>vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:76"])
  P14{"defaultMode === undefined ? [] : ESCALATION_TARGETS<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:224"}
  B12["B12 capability advertisement"]
  NE["no escalation fields"]
  C --> P14
  P14 -- "defined: always here" --> B12
  P14 -- "undefined: never here" --> NE
```

## Invariants and traps

- **`execute()` consumes a resolved spec, never a raw request.** `spec.sandboxPolicy as SandboxExecutionPolicy` (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:90`) is a cast, so a direct caller that skips `resolve()` gets a `TypeError` at `const { mode } = policy` (`:91`), not a default policy — not enforced.
- **The handle is mutated, never wrapped.** `decorateResult` replaces `ex.result` in place (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:147`) because `processFacts` and `onProcessDone` key on the exact instance (`:159`); returning a new object would silently drop every background `sandbox` fact.
- **Facts are deleted before they are stamped** (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:161`), so a second settlement cannot reuse stale confinement facts and the map cannot grow per process.
- **Runner failure outranks denial, in both projections** — `:120` before `:124` for foreground, `:165` before `:170` for background. Reordering lets a runner error whose text contains denial vocabulary (`EPERM`, `Permission denied`) be reported as the command's denial.
- **Cancellation outranks spawn-failure attribution.** `spec.signal.throwIfAborted()` sits immediately before `isRunnerSpawnFailure` (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:127`); without it an interrupted call is reported as a broken sandbox.
- **`confined` is written before spawn and read after settlement.** The `confined as ConfinedArgv` cast (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:105`) is safe only because `onStarted` fires after preparation (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:387`); it is `undefined` on the preparation-timeout path, which is exactly `B05`.
- **Classification reads only the retained stderr tail.** Foreground uses `finalOutput(collected.stderr)` (`vendor/dsh-harness/packages/shell/bash-local/src/index.ts:381`) and the settlement hook gets `collected.stderr.readFrom(0).text` (`:314`), so a fatal runner line past the output cap cannot classify — the run falls through to an ordinary failure. Not enforced by any cap-aware check.
- **The reported mode is the policy's, the advertised mode is the deployment default.** `execute()` destructures `mode` from the per-call policy (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:91`) while `sandboxMode` returns `ctx.sandboxPolicy.defaultMode` captured once in the constructor (`:72`, `:76`); an escalated call therefore reports its own mode while the `bash` schema keeps advertising the deployment default.
- **`danger-full-access` never consults `ctx.sandbox`** (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:92`), so no enforcement claim and no denial fact can be produced for it — `denied` is pinned `false` (`:95`).

## Verify

```
pnpm vitest run packages/shell/bash-sandbox/tests/sandbox.spec.ts packages/shell/bash-sandbox/tests/foreground-timeout.spec.ts packages/shell/bash-sandbox/tests/partial-landlock.spec.ts
pnpm vitest run packages/shell/bash-sandbox/tests/bwrap.e2e.ts   # real runner; skips where the backend is absent
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The confinement providers it calls are siblings, not children: `vendor/dsh-harness/packages/sandbox/sandbox-local/` (runner backends), `vendor/dsh-harness/packages/sandbox/sandbox-policy/` (mode and workspace root), `vendor/dsh-harness/packages/sandbox/sandbox/` (denial and runner-failure vocabulary).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/bash-sandbox`
<!-- study:end -->
