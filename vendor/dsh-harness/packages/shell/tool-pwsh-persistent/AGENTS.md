# @deepseek-ai/dsh-tool-pwsh-persistent

<!-- study:begin -->
## Scope

A Cordis function plugin that registers one model-facing `pwsh` tool. Each calling Agent gets one persistent
PowerShell shell whose cwd, `$env:` variables, functions and background jobs survive across calls; commands for
one owner run one at a time, different owners never share a shell. The plugin owns command wrapping, output
extraction from the PTY scrollback, the truncation and exit-status notices in the tool result, and the
"reset, never repair" rule that closes an uncertain shell and tells the model the next call starts fresh. The
shell itself, its readiness and its prompt markers belong to `@deepseek-ai/dsh-terminal` and its backend.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin load (`name`/`inject`/`Config`/`apply`) | `- name: '@deepseek-ai/dsh-tool-pwsh-persistent'` in a `cordis.yml` profile | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:478` |
| Model tool call `pwsh` | `pwsh({ command: "..." })` through the tool executor | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:441` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid config at load | plugin activation throws; the `pwsh` tool never registers | `if (resolved.backendType.trim().length === 0) {` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:485` | `apply(ctx, { backendType: '' })` → `tool-pwsh-persistent: backendType must be non-empty` | same shape at `:488` (`timeoutMs` safe integer > 0), `:491` (`maxOutputChars`), `:494` (`description`); messages are the observable |
| `B02` | config defaults | tool registers with `backendType 'shell'`, `timeoutMs 300000`, `maxOutputChars 16000`, the default description; `backendType` is the PTY backend every `spawn` requests | `config.backendType ?? 'shell'` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:480` | `apply(ctx, {})` | default; siblings `:481`–`:483`; `??` means an explicit `''` is not defaulted — it takes `B01`; `backendType` reaches the backend lookup at `:282` |
| `B03` | blank command | `ToolArgsError` (`INVALID_ARGS`) before any shell exists | `args.command.trim().length === 0` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:442` | `pwsh({ command: " " })` | no spawn, no queue slot |
| `B04` | no owning agent | `ToolContextUnavailableError` (`TOOL_CONTEXT_UNAVAILABLE`) | `owner === undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:444` | `pwsh` invoked with an exec context carrying no agent | the tool is owner-scoped; a session without an `Agent` cannot use it |
| `B05` | queued call already aborted | result is the empty string and no command reaches the shell; the runtime publishes `ABORTED` | `exec.signal.aborted` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:446` | abort the second of two queued calls while the first still runs | `serialized` delay is the window; the shell is not reset because nothing was sent |
| `B06` | normal completion (DEFAULT) | tool result is the captured stdout with completion markers and the echoed wrapper removed, no status line | `latest.text.includes(marker.end)` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:382` | `pwsh({ command: "Get-Location" })` | default; completion also needs status digits + LF (`:114`), and `content.length <= maxOutputChars && !incomplete` for the untruncated form (`:59`, else `B12`/`B13`) |
| `B07` | non-zero exit code | result gains a trailing `[exit code: N]` | `output.exitCode !== undefined && output.exitCode !== 0` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:192` | `pwsh({ command: "cmd /c exit 3" })` → `[exit code: 3]` | N is the native code, or `1` for a terminating PowerShell error (wrapper at `:99`); `0` appends nothing |
| `B08` | shell exits mid-call | captured partial output plus `[shell exited: code N]` / `[shell killed by signal: SIG]` / `[shell exited]`, then the shell is reset and `The persistent pwsh shell was reset; ...` is appended | `result.sessionStatus.kind === 'exited'` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:386` | `pwsh({ command: "exit 0" })` | the pre-send re-check `status?.kind === 'exited'` (`:339`) closes the send/exit race; marker choice `:208`/`:210`/`:212`, reset `:236`, notice `:243` |
| `B09` | command timeout | result is `Your command timed out after N seconds or experienced an OOM error. Below is partial output:` plus bounded partial output plus the reset notice; shell closed | `timedOut !== undefined` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:363` | command sleeps longer than `timeoutMs: 300000` | `timeoutOf(commandDeadline.signal, TIMEOUT_CODE)` at `:362`, deadline from `config.timeoutMs` at `:318`, reset `:369`; N is `Math.round(timeoutMs / 1000)` (`:372`) |
| `B10` | abort during command | result is the empty string, command output is discarded and the shell is reset; runtime publishes `ABORTED` | `commandDeadline.signal.aborted` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:377` | caller aborts a running long command | `deadline(upstream, ...)` (`:318`) makes the timeout branch win when both fire; reset `:378` |
| `B11` | shell reads stdin again | partial output is returned and the session is kept alive for the next call | `result.waitReason === 'stdin_read'` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:395` | foreground child reads input (e.g. `Read-Host`) | partial extraction `:398`; output may end with the backend's own prompt text; a later call can be consumed by the still-reading child until `timeoutMs` |
| `B12` | oversized output | result keeps the first `maxOutputChars` characters (surrogate-pair safe) and appends `<response clipped><NOTE>...` | `content.length <= maxOutputChars && !incomplete` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:59` | `Get-ChildItem -Recurse` under `maxOutputChars: 1000` | clipping arm `:62`; the bound covers command text only — clip, lost-prefix, status, timeout and reset notices are appended after (`:60`–`:63`, `:187`–`:196`) |
| `B13` | lost output prefix | result begins with `<response clipped><NOTE>The beginning of this command output was dropped by the terminal scrollback limit. ...` | `output.incomplete && output.text.length > 0` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:189` | start marker scrolled past the retained pages; fallback truncated | `incomplete` set at `:126` (start marker gone) and `:153` (fallback start/truncation); an empty incomplete body gets only the clip notice (`:60`–`:61`) |
| `B14` | unregistered backendType | first call rejects with `no PTY backend registered for "..."` (`NO_BACKEND`); activation itself succeeds | `backend === undefined` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:140` | `apply(ctx, { backendType: 'nope' })`, then any `pwsh` call | cross: `packages/terminal/terminal` owns the backend lookup and the predicate; local call site is `ctx.terminals.spawn` at `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:281` |
| `B15` | spawn cancelled by the caller | result is the empty string and no error escapes; in-flight creation is rolled back | `if (upstream.aborted && error === upstream.reason) return ''` | `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:324` | abort while the first call is still spawning its shell | only this caller's own cancellation is swallowed; any other rejection rethrows (`:325`) after `reset(owner, 'persistent pwsh initialization failed')` (`:295`) |

## Selection paths

```mermaid
flowchart TD
  E2(["apply(ctx, config) — plugin load<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:478"])
  P1{"resolved.backendType.trim().length === 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:485"}
  B01["B01 invalid config at load"]
  B02["B02 config defaults"]
  E1(["pwsh tool call — execute<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:441"])
  P2{"args.command.trim().length === 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:442"}
  B03["B03 blank command"]
  P3{"owner === undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:444"}
  B04["B04 no owning agent"]
  P4{"exec.signal.aborted<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:446"}
  B05["B05 queued call already aborted"]
  P14{"backend === undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:140"}
  B14["B14 unregistered backendType"]
  P15{"upstream.aborted && error === upstream.reason<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:324"}
  B15["B15 spawn cancelled by caller"]
  P8{"status?.kind === 'exited'<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:339"}
  B08["B08 shell exits mid-call"]
  P9{"timedOut !== undefined<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:363"}
  B09["B09 command timeout"]
  P10{"commandDeadline.signal.aborted<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:377"}
  B10["B10 abort during command"]
  P5{"latest.text.includes(marker.end)<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:382"}
  P7{"output.exitCode !== undefined && output.exitCode !== 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:192"}
  B07["B07 non-zero exit code"]
  P12{"content.length <= maxOutputChars && !incomplete<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:59"}
  B06["B06 normal completion (DEFAULT)"]
  P13{"output.incomplete && output.text.length > 0<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:189"}
  B13["B13 lost output prefix"]
  B12["B12 oversized output"]
  P6{"result.sessionStatus.kind === 'exited'<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:386"}
  P11{"result.waitReason === 'stdin_read'<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:395"}
  B11["B11 shell reads stdin again"]
  L1["await pause() — poll the scrollback again<br/>vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:402"]
  E2 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E1 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P5
  P5 -- "yes" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P12
  P12 -- "yes" --> B06
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> B12
  P5 -- "no" --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> L1
  L1 --> P9
```

## Invariants and traps

- One shell per Agent, cached in `pending`/`live` and spawned from the working directory resolved at creation time — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:248`-`:249`, cwd at `:280`; a later Session directory change does not move an existing shell.
- Per-owner commands serialize on one promise chain, and a rejected call does not stall it (`prior.then(operation, operation)` with the tail stored) — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:417`; two concurrent `pwsh` calls never interleave in one shell.
- Reset, never repair: every uncertain end closes the shell and the next call starts fresh — exit `:236`, timeout `:369`, abort `:378`, send failure `:355`.
- A send failure (`ctx.terminals.startSend` or its `done`) resets the shell and rethrows the backend error unchanged — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:354`-`:356`; no retry, so the model sees the backend's failure text plus a fresh shell on the next call.
- The output bound applies to command text only; the clip notice, lost-prefix notice, status marker, timeout text and reset notice are added afterward, so a result can exceed `maxOutputChars` — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:58`-`:63`.
- The wrapper is emitted as one physical line and escapes backtick, `"`, `$`, CR/LF and ESC (`quoteForPwsh`) so PSReadLine's echo can never fabricate completion — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:82`-`:99`; the status regex additionally requires digits and LF after the end marker (`:114`).
- Every call is presented as a `terminal` card whose title is the raw command — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:450`; GUI callers see the command text as the title, never the result.
- Disposal aborts in-flight spawns and kills live shells — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:259`-`:265`; owner disposal only drops the cache entry (`:288`-`:291`), the terminal service owns killing.
- The file is a deliberate twin of `tool-bash-persistent` and sits inside `jscpd:ignore` — `vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:1`, `:500`; the duplication gate will not flag divergence from the twin, so parity is a reviewer's job, not a gate's.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/shell/tool-pwsh-persistent/tests/tools.spec.ts   # stub-backed: no pwsh binary needed
pnpm vitest run packages/shell/tool-pwsh-persistent/tests                  # adds loader-composition, which self-skips without a real pwsh
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/readiness-timeline.ts` is test support for the Loader composition spec, not an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/tool-pwsh-persistent`
<!-- study:end -->
