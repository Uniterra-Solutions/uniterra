# @deepseek-ai/dsh-tool-pwsh

<!-- study:begin -->
## Scope

Registers the model-facing `pwsh` tool on top of the `ctx.shell` capability seam: one PowerShell command per call, run in a fresh process, returning stdout/stderr plus exit facts. What the caller gets that is not just "the command ran" is the surrounding lifecycle: with a job registry composed every call is a job from its first moment, so `run_in_background` returns an id at once and a foreground call that outlives `timeoutMs` comes back as a promoted job instead of being killed; sandbox confinement facts and a same-turn escalation surface (`sandbox_permissions` + `justification` through `ctx.approval`) are advertised and enforced only when a confining executor is mounted. The command text is never translated — it is PowerShell dialect passed to the executor.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `apply` (cordis function plugin) | `- name: '@deepseek-ai/dsh-tool-pwsh'` in `cordis.yml`, or `ctx.plugin` with `{enableRunInBackground, promoteOnTimeout}` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:228` |
| tool `pwsh` | agent calls `pwsh` with `{description, command, timeoutMs?, workdir?, run_in_background?, sandbox_permissions?, justification?}` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:526` |
| tool result rendering | registry calls `output.render` / `presentResult` for the tool result | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:515` |
| `tool:pwsh` system-prompt section | auto-registered at `apply`, text is the `[exit code: N]` contract | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:283` |
| exported helpers `processJob` / `processOutcome` / `renderPwshResult` | imported by `index.ts` and by tests only | `vendor/dsh-harness/packages/shell/tool-pwsh/src/background.ts:112` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | background ack | result is `{"kind":"background","jobId":…,"cwd":…}` with no output and no timeout; the process keeps running in the roster | `args.run_in_background === true` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:545` | `{command:"Start-Sleep -Seconds 60", description:"test command", run_in_background:true}` with `ctx.jobs` mounted | takes precedence over every foreground arm below; needs `backgroundEnabled` and a registry (`B02`, `B03`) |
| `B02` | background disabled | call fails with `JobError` code `JOB_BACKGROUND_DISABLED`; nothing spawns | `!backgroundEnabled` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:547` | config `enableRunInBackground: false` plus `run_in_background:true` | default of `enableRunInBackground` is `true` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:77`), so only explicit config reaches this |
| `B03` | no job registry | call fails with `ToolContextUnavailableError` naming `dsh-jobs` / `dsh-tool-jobs`; nothing spawns | `jobs === undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:550` | foreground-only composition (no `dsh-tool-jobs`) called with `run_in_background:true` | schema also omits `run_in_background` here (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:428`), yet the key still reaches execute |
| `B04` | foreground registered job (default) | command is visible and killable in the job roster from its start; the call still returns one complete `kind:"foreground"` result, and the job record is removed so the model never sees the id | `jobs !== undefined && promote` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:563` | `{command:"Get-Date", description:"Show current time"}` with a registry and both defaults | default arm; `promote` is `background && promoteOnTimeout` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:297`) and `promoteOnTimeout` is itself `&& backgroundEnabled` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:232`) |
| `B05` | promoted on timeout | result is `{"kind":"promoted","jobId","timeoutMs","output"}` — output so far; `job_output <id>` continues exactly after it | `view.status === 'running' \|\| view.status === 'stopping'` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:376` | `{command:"Start-Sleep -Seconds 60", description:"…", timeoutMs:1000}` under `B04` | the wait is one consuming registry read (`ringDelta`, `vendor/dsh-harness/packages/shell/tool-pwsh/src/background.ts:98`), so output is not repeated |
| `B06` | preparation timeout | `kind:"foreground"` with `timedOut:true`, `exitCode:null`, empty stdout/stderr; job killed as `timed out during preparation` | `(view.status === 'running' \|\| view.status === 'stopping') && attached.process() === undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:358` | executor takes longer than `timeoutMs` to prepare a confined spawn | checked *before* `B05`: nothing was spawned, so the call is never promoted |
| `B07` | plain foreground (default fallback) | one awaited `kind:"foreground"` result under the executor's own deadline kill; no job record, no promotion | `const spec = ctx.shell.resolve({ ...request, signal: exec.signal })` (nothing above matched) | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:573` | no registry composed, or `promoteOnTimeout:false`, or `startJob` threw and was logged (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:568`) | default for the no-registry composition; abort surfaces as `TOOL_ABORTED` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:580`) |
| `B08` | sandbox surface advertised | `sandbox_permissions` (enum of escalation targets) and `justification` exist in the schema and the description gains the ConstrainedLanguage / named-pipe clauses; without confinement both are absent | `defaultMode === undefined ? [] : ESCALATION_TARGETS` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:234` | mount `dsh-pwsh-local` with a sandbox mode set vs. a sandbox-less executor | `cross: @deepseek-ai/dsh-shell` — `ctx.shell.sandboxMode` decides; description gate at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:410`, params at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:431` |
| `B09` | escalation requested and granted | approval round-trip completes before anything spawns; the call then runs under the approved `sandboxPolicy.mode` | `args.sandbox_permissions !== undefined && args.justification !== undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:530` | `{command:"Set-Content …", description:"…", sandbox_permissions:"danger-full-access", justification:"…"}` from a workspace-write session | delegated to `approveEscalation` (`@deepseek-ai/dsh-sandbox`), local call site `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:270` |
| `B10` | escalation unavailable | fails closed with `SandboxEscalationError` code `SANDBOX_ESCALATION_UNAVAILABLE`; nothing spawns | `escalationModes.length === 0` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:263` | sandbox-less composition whose caller still passes `sandbox_permissions` | schema omission is not enforcement: unadvertised keys reach execute |
| `B11` | load-time fail | plugin load throws `tool-pwsh: the mounted bash executor confines but ctx.sandboxPolicy is missing`; no `pwsh` tool is registered | `defaultMode !== undefined && sandboxPolicy === undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:236` | confining executor mounted without `dsh-sandbox-policy` | fail-loud at load rather than at first call |
| `B12` | arguments rejected | `ToolArgsError` listing the offending field; nothing spawns (also `invalid description` `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:114`, `invalid timeoutMs` `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:117`, escalation field pairing `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:120`) | `args.command.trim().length === 0` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:111` | `{command:"   ", description:"x"}` | schema `required` does not imply non-empty; `description` is display metadata yet still validated |
| `B13` | result-text dispatch | model sees `started background job <id>`, or the promoted text `[still running after <n>ms; moved to background job <id>]`, or the full rendered result | `value.kind === 'background'` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:517` | the three result kinds of `B01`, `B05`, `B04` | the promoted branch is the next arm of the same expression at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:519`; promoted text at `vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:101` |
| `B14` | exit-status marker | `[killed by signal: X]`, else `[exit code: N]`, else no marker at all — always the last line of the text | `result.signal !== null` else `result.exitCode !== 0` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:77` | clean `Get-Date` → no marker; `Get-Process nonexistent` → `[exit code: 1]` | the `else if` is at `vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:79`; ordering is load-bearing (`vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:64`) |
| `B15` | tool surface per `ctx.jobs` | without a registry the tool registers with no `run_in_background` parameter; when `ctx.jobs` mounts the job-backed definition replaces it, and the foreground-only one returns when the registry unloads | `ctx.get('jobs') === undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:633` | boot the composition without `dsh-tool-jobs`, then load it | `!backgroundEnabled` short-circuits to foreground-only forever (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:629`); the restore is guarded by `ctx.fiber.state === FiberState.ACTIVE` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:640`) |

## Selection paths

```mermaid
flowchart TD
  E0(["cordis.yml: '@deepseek-ai/dsh-tool-pwsh'"])
  A1{"defaultMode !== undefined && sandboxPolicy === undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:236"}
  A2{"defaultMode === undefined ? [] : ESCALATION_TARGETS<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:234"}
  A3{"!backgroundEnabled<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:629"}
  A4{"ctx.get('jobs') === undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:633"}
  R1(["pwsh tool call"])
  A5{"args.command.trim().length === 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:111"}
  A6{"args.sandbox_permissions !== undefined && args.justification !== undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:530"}
  A7{"escalationModes.length === 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:263"}
  A8{"args.run_in_background === true<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:545"}
  A9{"!backgroundEnabled<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:547"}
  A10{"jobs === undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:550"}
  A11{"jobs !== undefined && promote<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:563"}
  A12{"(view.status === 'running' || view.status === 'stopping') && attached.process() === undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:358"}
  A13{"view.status === 'running' || view.status === 'stopping'<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:376"}
  E2(["tool result"])
  A14{"value.kind === 'background'<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:517"}
  A15{"result.signal !== null<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:77"}
  A16{"result.exitCode !== 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:79"}
  R2(["clean exit: body only"])

  E0 --> A1
  A1 -- "yes" --> B11["B11 load throws"]
  A1 -- "no" --> A2
  A2 -- "non-empty" --> B08["B08 sandbox fields in schema"]
  A2 -- "empty" --> A3
  A3 -- "yes" --> B15["B15 foreground-only registration"]
  A3 -- "no" --> A4
  A4 -- "yes" --> B15
  A4 -- "no" --> R1

  R1 --> A5
  A5 -- "yes" --> B12["B12 ToolArgsError"]
  A5 -- "no" --> A6
  A6 -- "yes" --> A7
  A7 -- "yes" --> B10["B10 SANDBOX_ESCALATION_UNAVAILABLE"]
  A7 -- "no" --> B09["B09 runs under approved mode"]
  A6 -- "no" --> A8
  A8 -- "yes" --> A9
  A9 -- "yes" --> B02["B02 JOB_BACKGROUND_DISABLED"]
  A9 -- "no" --> A10
  A10 -- "yes" --> B03["B03 ToolContextUnavailableError"]
  A10 -- "no" --> B01["B01 background ack + jobId"]
  A8 -- "no" --> A11
  A11 -- "yes" --> A12
  A12 -- "yes" --> B06["B06 timedOut foreground, empty"]
  A12 -- "no" --> A13
  A13 -- "yes" --> B05["B05 kind:promoted"]
  A13 -- "no" --> B04["B04 foreground result"]
  A11 -- "no" --> B07["B07 plain foreground result"]

  E2 --> A14
  A14 -- "yes" --> B13["B13 started background job id"]
  A14 -- "promoted or foreground" --> A15
  A15 -- "yes" --> B14["B14 exit or signal marker"]
  A15 -- "no" --> A16
  A16 -- "yes" --> B14
  A16 -- "no" --> R2
```

## Invariants and traps

- **The exit marker must stay the last line.** `parseExitStatus` anchors on it and `presentResult` strips it into the card's exit pill — enforced by the ordering comment at `vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:64` and the parse at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:617`. Any notice appended after the exit marker silently stops being a pill.
- **`exitCode` is nullable and the marker test is `!== 0`.** A signal-less `null` exit renders `[exit code: null]` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/render.ts:79`), not nothing.
- **Each arm resolves its own spec.** `ctx.shell.resolve(...)` is called three times — `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:555` (background, `onExpiry:'none'`), `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:564` (foreground job, `onExpiry:'none'`), `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:573` (plain, with `signal`). A request-field change must be mirrored in all three or the paths diverge.
- **`promote` is not just `promoteOnTimeout`.** `enableRunInBackground:false` forces `promote` false (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:232`), so the timeout kills instead of promoting even with `promoteOnTimeout:true`.
- **Admission failure degrades, it does not fail.** A refused `startJob` is logged and the call falls through to the deadline-kill path (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:568`); a failed *preparation* after admission is rethrown with its own class (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:399`, `launchFailure` at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:206`).
- **Registration is an effect on this plugin's fiber.** The foreground-only fallback is restored only while `ctx.fiber.state === FiberState.ACTIVE` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:640`); dropping that guard registers a tool from a disposed fiber.
- **Windows-only prose is gated on confinement, not platform.** `pwshDescription` appends the ConstrainedLanguage/named-pipe clauses when `escalationModes.length > 0` (`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:410`, rationale in the comment at `vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:136`–`vendor/dsh-harness/packages/shell/tool-pwsh/src/index.ts:141`) — a POSIX pwsh-sandbox composition would advertise Windows contracts. `not enforced`.
- **A non-zero exit is a result, not an error.** Only spawn failures and aborts surface as `isError`; `processOutcome` maps every non-killed process to `completed` with `exit code: N` in the detail (`vendor/dsh-harness/packages/shell/tool-pwsh/src/background.ts:62`), a TODO-tracked aliasing of spawn failures (`vendor/dsh-harness/packages/shell/tool-pwsh/src/background.ts:57`–`vendor/dsh-harness/packages/shell/tool-pwsh/src/background.ts:61`).

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/shell/tool-pwsh
cd vendor/dsh-harness && pnpm exec vitest run packages/shell/tool-pwsh/tests/tools.spec.ts -t 'registration'
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds `index.ts` (plugin, tool, execute), `background.ts` (job adaptation) and `render.ts` (model-facing text), all in this row set. The persistent sibling `packages/shell/tool-pwsh-persistent/` is a separate unit, not nested.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/tool-pwsh`
<!-- study:end -->
