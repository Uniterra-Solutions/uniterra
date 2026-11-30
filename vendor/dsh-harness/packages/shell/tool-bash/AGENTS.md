# tool-bash

<!-- study:begin -->
## Scope

This package is the model-facing consumer of the `ctx.shell` capability seam. It registers one `bash` tool whose caller is the model (and, through the tool registry, a host presenter): a call validates its args, optionally escalates the sandbox through `ctx.approval`, then either starts a job in `ctx.jobs` and returns its id at once, waits on a registered job until it settles or the wait expires, or runs the command under the executor's deadline kill. What the caller gets back is one of three tagged results — `background`, `promoted`, `foreground` — plus the rendering that turns a foreground result into the model-visible stdout/stderr/exit-marker text.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin load / tool registration | `ctx.plugin(toolBash, { enableRunInBackground?: boolean, promoteOnTimeout?: boolean })` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:218` |
| Model tool `bash` | `bash { command, description, timeoutMs?, workdir?, run_in_background?, sandbox_permissions?, justification? }` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:392` |
| Job hooks consumed by `ctx.jobs` | `processJob(start, outcome)` / `processOutcome(proc, escalationModes)` | `vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:110` |
| Result renderers (re-exported for consumers) | `renderResult(result, escalationModes)` / `renderPromoted(value)` / `renderJobRead(delta, lossy, spillPaths, sandbox?, escalationModes?)` | `vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | foreground, deadline kill | result `kind: "foreground"` with `exitCode`/`signal`/`timedOut`/`stdout`/`stderr`/`sandbox`; the executor's deadline kills the command on expiry | absence of `args.run_in_background === true` and of the job-wait gate `if (jobs !== undefined && promote) {` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:540`) | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:550` | `bash {command:"pwd", description:"Print working directory"}` with no job registry | default; `timeoutMs` keeps the kill wording (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:408`), and `signal` is threaded into the executor spec at the same site |
| `B02` | background start | returns at once with `kind:"background"`, `jobId`, `cwd`; model text `started background job {jobId}` | `if (args.run_in_background === true) {` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:522`), with `enableRunInBackground` default `true` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:60`, `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:219`) and a registry present | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:522` | `bash {command:"sleep 60", description:"Wait one minute", run_in_background:true}` | the parameter is advertised only while the job-backed variant is registered (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:411`); the spec resolves with `onExpiry: 'none'` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:532`) |
| `B03` | background refused by config | isError `JobError` code `JOB_BACKGROUND_DISABLED`; the command never runs | `if (!backgroundEnabled) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:524` | `run_in_background:true` with plugin config `{enableRunInBackground: false}` | the hidden key still reaches execute because undeclared keys are allowed (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:523`); test `vendor/dsh-harness/packages/shell/tool-bash/tests/tools.spec.ts:722` |
| `B04` | background refused, no registry | isError `ToolContextUnavailableError` naming `dsh-jobs` / `dsh-tool-jobs` | `if (jobs === undefined) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:527` | `run_in_background:true` on the foreground-only registration | `promoteOnTimeout` is forced false whenever `enableRunInBackground` is false (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:222`) |
| `B05` | promoted on timeout | `kind:"promoted"` with `jobId` + output so far; model text ends `[still running after {timeoutMs}ms; moved to background job {jobId}]` | `if (view.status === 'running' \|\| view.status === 'stopping') {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:361` | `bash {command:"sleep 60", description:"Wait", timeoutMs:50}` with a registry | reached after the wait at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:335`; a wait that expires before the spawn takes `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:343` and returns an empty `timedOut` foreground result instead; the read seeds `job_output` from the registry (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:365`) |
| `B06` | registration refused | the command runs in the foreground under the deadline kill; the only signal is a logged warning | `} catch (error) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:545` | foreground `bash` when the owner's job limit rejects admission | `attached` stays undefined at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:548`, so the plain foreground result applies (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:558`) |
| `B07` | aborted call | throws `HarnessError` with code `TOOL_ABORTED` and `name = 'AbortError'`; no result | `if (result.aborted) throw toolAborted()` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:557` | caller aborts the tool call mid-command | the wait path aborts too: a rejected `registry.wait` stops the job, then throws the same error (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:335`–`341`); background start aborts at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:531` |
| `B08` | escalation approved | user approval prompt for the exact command; on approval the result's `sandbox.mode` is the widened mode | `args.sandbox_permissions !== undefined && args.justification !== undefined` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:506` | `bash {command:"cat /etc/hosts", description:"Read hosts", sandbox_permissions:"danger-full-access", justification:"..."}` | the fields must be advertised (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:414`); standing policy is resolved per call (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:230`) |
| `B09` | escalation unavailable | isError `SandboxEscalationError` code `SANDBOX_ESCALATION_UNAVAILABLE`; nothing executes | `if (escalationModes.length === 0) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:250` | `sandbox_permissions:"workspace-write"` on an unconfined executor | the fields are unadvertised there, so this fires only from an undeclared key; `escalationModes` is `ESCALATION_TARGETS` or `[]` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:224`) |
| `B10` | argument rejected | isError `ToolArgsError` with the specific message; nothing executes | `if (args.command.trim().length === 0) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:77` | `bash {command:"  ", description:"d"}` | siblings: empty `description` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:80`), non-finite or non-positive `timeoutMs` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:83`); a `sandbox_permissions` equal to the standing mode returns before justification validation (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:86`), otherwise `validateEscalationArgs` runs (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:90`) |
| `B11` | load fails on split sandbox composition | plugin load throws `tool-bash: the mounted bash executor confines but ctx.sandboxPolicy is missing`; `bash` never registers | `if (defaultMode !== undefined && sandboxPolicy === undefined) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:226` | bash executor mounted with confinement but `dsh-sandbox-policy` absent | `defaultMode` is read from `ctx.shell.sandboxMode` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:223`) |
| `B12` | registration variant | the registry's tool list holds the foreground-only `bash` (no `run_in_background` key), replaced by the job-backed one while `ctx.jobs` is composed and restored on unload | `ctx.get('jobs') === undefined ?` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:574` | `{enableRunInBackground: true}` with no job registry | default for a composition without `ctx.jobs`; `if (!backgroundEnabled) {` short-circuits the whole lifecycle (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:570`); restore only while `ctx.fiber.state === FiberState.ACTIVE` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:581`); test `vendor/dsh-harness/packages/shell/tool-bash/tests/tools.spec.ts:549` |
| `B13` | schema exposure varies | model sees or does not see `run_in_background`, `sandbox_permissions`/`justification`, and a different `timeoutMs` description | `...background ? {` | `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:411` | unconfined executor: `parameters.properties` has no `sandbox_permissions` | also `...escalationModes.length > 0 ? {` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:414`) and `description: promote ?` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:406`); hiding is not enforcement (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:523`) |
| `B14` | job terminal outcome | `job_output`/roster status `killed` with `signal: …` detail, else `completed` with `exit code: N`; a nonzero exit stays `completed`, not failed | `proc.status === 'killed'` | `vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:60` | `bash {command:"kill -TERM $$", run_in_background:true}`, then `job_kill` | sandbox notices append to `detail` (`vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:63`); a preparation that throws maps to `failed` at `vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:130` |
| `B15` | render markers | model text: output body (or `(no output)`), `[stderr]` section, truncation/denial/timeout/stopped notices, then exactly one of `[killed by signal: …]` / `[exit code: N]` | `if (result.signal !== null) {` | `vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:57` | run killed by `SIGKILL`: `[killed by signal: SIGKILL]`, no `[exit code:]` | default (exit 0, no signal, no timeout, no denial): body alone, no marker (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:62`); signal wins over exit code because the arms are `if`/`else if` (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:57`–`60`); the exit marker must stay last (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:44`); escalation hint only when `escalationModes.length > 0` (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:48`) |

Not tabulated (presentation-only, no caller contract depends on the choice): `streamText`'s truncation suffix (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:13`) and `renderJobRead`'s lossy/spill notice (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:105`) format the same result value; `presentBashCall`/`presentBashResult` pick a card from the same args (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:112`, `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:140`); `resolveWorkdir` resolves a path without selecting a branch (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:150`).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(tool-bash, config)"]) --> P1{"if (defaultMode !== undefined && sandboxPolicy === undefined) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:226"}
  E1 -- "schema built for this variant" --> B13["B13 model sees or hides run_in_background, sandbox_permissions, timeoutMs wording; ...background ? {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:411"]
  P1 -- "yes" --> B11["B11 load fails: ctx.sandboxPolicy missing"]
  P1 -- "no" --> P2{"if (!backgroundEnabled) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:570"}
  P2 -- "yes" --> B12["B12 registration variant: foreground-only bash, no run_in_background key"]
  P2 -- "no" --> P3{"ctx.get('jobs') === undefined ?<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:574"}
  P3 -- "yes" --> B12
  P3 -- "no" --> E2(["bash {command, description, timeoutMs?, workdir?, run_in_background?, sandbox_permissions?, justification?}"])
  E2 --> P4{"if (args.command.trim().length === 0) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:77"}
  P4 -- "yes" --> B10["B10 ToolArgsError, nothing executes"]
  P4 -- "no" --> P5{"args.sandbox_permissions !== undefined && args.justification !== undefined<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:506"}
  P5 -- "yes" --> P6{"if (escalationModes.length === 0) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:250"}
  P6 -- "yes" --> B09["B09 SANDBOX_ESCALATION_UNAVAILABLE"]
  P6 -- "no" --> B08["B08 approval prompt; widened sandbox.mode"]
  P5 -- "no" --> P7{"if (args.run_in_background === true) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:522"}
  P7 -- "yes" --> P8{"if (!backgroundEnabled) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:524"}
  P8 -- "yes" --> B03["B03 JOB_BACKGROUND_DISABLED"]
  P8 -- "no" --> P9{"if (jobs === undefined) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:527"}
  P9 -- "yes" --> B04["B04 ToolContextUnavailableError"]
  P9 -- "no" --> B02["B02 kind:background + jobId at once"]
  P7 -- "no" --> P10{"if (jobs !== undefined && promote) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:540"}
  P10 -- "no" --> P11{"if (result.aborted) throw toolAborted()<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:557"}
  P11 -- "yes" --> B07["B07 HarnessError TOOL_ABORTED"]
  P11 -- "no" --> B01["B01 foreground result, deadline killed on expiry (DEFAULT)"]
  P10 -- "yes" --> P12{"} catch (error) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:545"}
  P12 -- "yes" --> B06["B06 registration refused: deadline kill instead"]
  P12 -- "no" --> P13{"if (view.status === 'running' || view.status === 'stopping') {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:361"}
  P13 -- "yes" --> B05["B05 kind:promoted + jobId + output so far"]
  P13 -- "no" --> B01
  B01 --> E3(["renderResult(result, escalationModes)"])
  B02 --> E4(["ctx.jobs terminal status"])
  B05 --> E4
  B06 --> E4
  E3 --> B15["B15 exactly one of [killed by signal: ...] / [exit code: N]; if (result.signal !== null) {<br/>vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:57"]
  E4 --> B14["B14 job status: proc.status === 'killed' ? killed (signal detail) : completed (exit code detail)<br/>vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:60"]
```

## Invariants and traps

- `promoteOnTimeout` is only effective together with `enableRunInBackground`: `const promoteOnTimeout = (config.promoteOnTimeout ?? true) && backgroundEnabled` — enforced at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:222`.
- Every job-watched spec resolves with `onExpiry: 'none'` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:532`, `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:541`); the plain foreground path resolves with `signal: exec.signal` instead (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:550`). Swapping them makes the executor's deadline kill a command the wait is supposed to promote, or leaves a foreground kill uncancellable.
- Hiding a schema key is not enforcement: `sandbox_permissions` and `run_in_background` are absent from the schema on some variants but still reach `execute`, which is why `validateBashArgs` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:86`) and the `JOB_BACKGROUND_DISABLED` guard (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:524`) exist.
- Job-backed registration is swapped by the `ctx.inject(['jobs'], …)` callback and restored only while `ctx.fiber.state === FiberState.ACTIVE` (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:581`); on plugin unload no `bash` tool is left behind.
- The exit marker stays the last marker because `parseExitStatus` anchors there (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:44`); `parseExitStatus` itself is owned by `@deepseek-ai/dsh-shell` and re-exported here for consumers (`vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:126`).
- A nonzero command exit is `completed`/reported, never `failed`: only launch failures and aborts surface as isError (`vendor/dsh-harness/packages/shell/tool-bash/src/background.ts:62`, `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:199`).
- A relative `workdir` override is joined as text with the session cwd, not resolved (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:152`); an absolute one passes through (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:154`), and an omitted one falls back to the session cwd (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:150`).
- `ctx.systemPrompt.section({name:'tool:bash', …})` is registered unconditionally at load (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:270`); with `enableRunInBackground: false` the tool still registers but background support is never offered (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:570`).

## Verify

```
cd vendor/dsh-harness
pnpm run typecheck
pnpm vitest run packages/shell/tool-bash/tests
```

`vendor/dsh-harness/packages/shell/tool-bash/tests/tools.spec.ts:722` covers the schema/registration variants and `JOB_BACKGROUND_DISABLED`; `tests/background.spec.ts`, `tests/background-start.spec.ts` and `tests/integration.spec.ts` cover job start, promotion and the real job-tool round-trip.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (`vendor/dsh-harness/packages/shell/tool-bash/tests/` and `vendor/dsh-harness/packages/shell/tool-bash/locale/` carry no package manifest).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/shell/tool-bash`
<!-- study:end -->
