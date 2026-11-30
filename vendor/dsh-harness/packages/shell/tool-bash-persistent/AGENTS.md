# @deepseek-ai/dsh-tool-bash-persistent

<!-- study:begin -->
## Scope

Registers the model-facing `bash` tool backed by the owner-scoped PTY service, so an agent gets one shell per
`Agent` whose cwd, exported environment, functions, and background jobs survive across calls. Callers get a
single string tool result: the command text with the private completion markers stripped, plus a status trailer
(`[Command finished with exit code N]`, an exit/signal trailer, `[Command timed out or OOM]`, or a reset
notice), or a typed failure that the ToolRuntime renders. One source module owns the shell registry, the
marker-anchored extraction, the scrollback poll, and the rendering. `locale/*.json` and `README.i18n.yaml`
are documentation copy for this package, not a runtime path.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported model tool `bash` | `bash({ "command": "cd /tmp && pwd" })` through `ctx.tools` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:417` |
| Cordis plugin `apply` (load-time config) | `- name: '@deepseek-ai/dsh-tool-bash-persistent'` with `config:` keys | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:468` |
| exported `Config` schema | `config: { timeoutMs: …, maxOutputChars: …, backendType: …, description: … }` in `cordis.yml` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:460` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | blank command | `ToolArgsError` `INVALID_ARGS`; no shell touched, nothing sent | `args.command.trim().length === 0` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:432` | `bash({ "command": "   " })` | thrown before the per-owner queue, so a queued call is unaffected |
| `B02` | no owning agent | `ToolContextUnavailableError` `TOOL_CONTEXT_UNAVAILABLE`, message `bash requires an owning agent session` | `owner === undefined` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:434` | `bash` executed on a context whose tool call carries no agent | cross: `exec.agent` is supplied by `dsh-tools` |
| `B03` | call cancelled before dispatch | empty result; ToolRuntime publishes `ABORTED`; no command reaches the shell | `exec.signal.aborted` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:436` | a call cancelled while still queued behind another call for the same agent | the check runs inside `serialized(...)` (`:435`), which is why a queued cancelled call sends nothing |
| `B04` | config defaults | tool description, `300000` ms deadline, `16000`-char clip unless overridden | `config.backendType ?? 'shell'` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:470` | plugin loaded with no `config:` block | defaults applied twice: schema `:461`–`:464`, then `??` at `:470`–`:473`; the resolved values are validated at `:475`–`:486` |
| `B05` | invalid config | plugin load throws, `bash` never registers, composition fails loud | `resolved.backendType.trim().length === 0` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:475` | `config: { backendType: "" }` | siblings of the same shape: `:478` `timeoutMs`, `:481` `maxOutputChars`, `:484` `description` |
| `B06` | shell initialization rejected | call fails as `TerminalError` `INIT_REJECTED` (`persistent bash shell did not accept initialization`); the shell is killed | `result.sessionStatus.kind === 'exited' \|\| result.waitReason === 'timeout'` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:281` | PTY backend whose shell dies on the `stty -echo; set +H` setup line | rollback at `:286`; a missing `shell` backend surfaces here as the spawn rejection from `dsh-terminal` |
| `B07` | cancelled during shell creation | empty result → `ABORTED`; the caller's cancellation is never rendered as a command result | `upstream.aborted && error === upstream.reason` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:315` | user cancels while `ctx.workingDirectory.ensure` or `ctx.terminals.spawn` is in flight | only this caller's cancellation is swallowed; every other error rethrows, and init rollback owns the reset |
| `B08` | shell already exited | captured output plus `[shell exited: code N]` / `[shell killed by signal: SIG]` / `[shell exited]`, then the reset notice; shell killed | `status?.kind === 'exited'` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:329` | the previous call ended with `exit 0` and its exit event landed after that call settled | trailer variants at `:187`–`:191`; reset ordered before the response at `:214` |
| `B09` | send failure | error rethrown to the ToolRuntime; shell killed; the next call starts fresh | `catch (error: unknown)` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:344` | PTY backend rejects `startSend` | catch-all: no error class is matched; reset reason `persistent bash send failed` at `:345` |
| `B10` | command timeout | `Your command timed out after N seconds or experienced an OOM error.` + bounded partial output + `[Command timed out or OOM]` + reset notice; shell killed | `timedOut !== undefined` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:353` | `config: { timeoutMs: 1000 }` and `bash({ "command": "sleep 60" })` | code `PERSISTENT_BASH_TIMEOUT` (`:24`); the OOM wording is emitted for every timeout (`:361` TODO); reset at `:359` |
| `B11` | command aborted mid-flight | empty result → `ABORTED`; partial output and even a complete end marker are discarded; shell killed | `commandDeadline.signal.aborted` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:367` | cancel a `bash({ "command": "sleep 60" })` call after 2 s | reset reason `persistent bash command aborted` (`:368`) |
| `B12` | settled command | command text with markers stripped + `[Command finished with exit code N]`; shell and state kept | `latest.text.includes(marker.end)` and `complete !== undefined` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:372` | `bash({ "command": "echo hi" })` → `hi` then `[Command finished with exit code 0]` | default path; check at `:374`, extraction at `:99`–`:108`; empty output yields the trailer alone (`:179`) |
| `B13` | shell exits during the send | partial captured output + exit/signal trailer + reset notice; shell killed | `result.sessionStatus.kind === 'exited'` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:376` | `bash({ "command": "exit 7" })` → `[shell exited: code 7]` | trailer variants share `:187`–`:191` with `B08`; precedence: this is checked only after the marker search misses |
| `B14` | shell reads stdin again | early return with captured partial output; shell **not** reset | `result.waitReason === 'stdin_read'` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:385` | `bash({ "command": "cat" })` on a backend that proves its stdin wait | output may end with the backend's own prompt; where the provider does not prove the wait, the call runs to `B10` |
| `B15` | short output passes verbatim | command text exactly as captured, no clipping notice | `content.length <= maxOutputChars && !incomplete` | `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:61` | `bash({ "command": "ls" })` with the default `maxOutputChars: 16000` | clipped path appends `TRUNCATED_MESSAGE` (`:62`–`:64`, text at `:18`); a dropped prefix prepends `LOST_PREFIX_MESSAGE` (`:168`, text at `:19`); both diagnostics sit outside `maxOutputChars` |

## Selection paths

```mermaid
flowchart TD
  E1(["bash({ command }) via ctx.tools"])
  P1{"args.command.trim().length === 0<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:432"}
  B01["B01 blank command"]
  P2{"owner === undefined<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:434"}
  B02["B02 no owning agent"]
  P3{"exec.signal.aborted<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:436"}
  B03["B03 cancelled before dispatch"]
  CRE(["shell creation: workingDirectory.ensure, terminals.spawn, stty -echo; set +H"])
  PE2{"upstream.aborted && error === upstream.reason<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:315"}
  B07["B07 cancelled during shell creation"]
  THROW["error rethrown<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:287"]
  PE1{"result.sessionStatus.kind === 'exited' || result.waitReason === 'timeout'<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:281"}
  B06["B06 shell initialization rejected"]
  P4{"status?.kind === 'exited'<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:329"}
  B08["B08 shell already exited"]
  SND(["startSend + await operation.done<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:337"])
  B09["B09 send failure"]
  P5{"timedOut !== undefined<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:353"}
  B10["B10 command timeout"]
  P6{"commandDeadline.signal.aborted<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:367"}
  B11["B11 command aborted mid-flight"]
  P7{"latest.text.includes(marker.end)<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:372"}
  P7B{"complete !== undefined<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:374"}
  B12["B12 settled command (default)"]
  P8{"result.sessionStatus.kind === 'exited'<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:376"}
  B13["B13 shell exits during the send"]
  P9{"result.waitReason === 'stdin_read'<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:385"}
  B14["B14 shell reads stdin again"]
  POLL(["await pause() 25 ms<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:392"])

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> CRE
  CRE -- "creation threw" --> PE2
  PE2 -- "yes" --> B07
  PE2 -- "no" --> THROW
  CRE -- "returned" --> PE1
  PE1 -- "yes" --> B06
  PE1 -- "no" --> P4
  P4 -- "yes" --> B08
  P4 -- "no" --> SND
  SND -- "threw" --> B09
  SND -- "settled" --> P5
  P5 -- "yes" --> B10
  P5 -- "no" --> P6
  P6 -- "yes" --> B11
  P6 -- "no" --> P7
  P7 -- "yes" --> P7B
  P7 -- "no" --> P8
  P7B -- "yes" --> B12
  P7B -- "no" --> P8
  P8 -- "yes" --> B13
  P8 -- "no" --> P9
  P9 -- "yes" --> B14
  P9 -- "no" --> POLL
  POLL -- "poll again" --> P4
```

```mermaid
flowchart TD
  A(["apply(ctx, config)<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:468"])
  P04{"config.backendType ?? 'shell'<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:470"}
  B04["B04 config defaults (then validated at :475)"]
  P05{"resolved.backendType.trim().length === 0<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:475"}
  B05["B05 invalid config rejects load"]
  REG(["ctx.tools.register(defineTool bash)<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:401"])
  R(["renderCaptured(output, maxOutputChars)<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:166"])
  P15{"content.length <= maxOutputChars && !incomplete<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:61"}
  B15["B15 short output passes verbatim"]
  CLIP["trim to maxOutputChars + TRUNCATED_MESSAGE<br/>vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:62 (no row)"]

  A --> P04
  P04 -- "unset" --> B04
  P04 -- "set" --> P05
  P05 -- "yes" --> B05
  P05 -- "no" --> REG
  R --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> CLIP
```

## Invariants and traps

- One shell per `Agent`; commands for the same agent run one at a time through the per-owner promise chain, whose
  queue entry is removed only if it is still the tail — enforced at
  `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:405`–`:415`.
- Every send failure, timeout, abort, explicit exit, and failed initialization kills the shell ("reset, never
  repair"): sites `:286`, `:345`, `:359`, `:368`, `:214`. A caller who sees a reset notice must re-establish cwd
  and environment (`SHELL_RESET_MESSAGE`, `:20`).
- The wrapper must stay on one physical line. An interactive bash prints PS2 for embedded newlines before
  executing the buffer, which would leak prompts and marker source into the model-visible result — enforced by
  the single-line `printf …; eval -- …; printf …` at
  `vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:83`–`:88`.
- Setup `stty -echo; set +H` is sent before any command and awaited (`:275`–`:283`). Without `set +H`, a `!`
  sequence rewrites the wrapper line before bash parses it; without `-echo`, the wrapper text returns as output.
- Marker extraction is anchored on the per-call UUID nonce (`:68`) and on the trailing status digits
  (`:100`); a command that prints the end marker without a status keeps the poll running, so a marker-shaped
  string in command output cannot terminate the call early.
- `maxOutputChars` bounds only the command text; the clipping, lost-prefix, status, timeout, and reset
  diagnostics are appended after it (`:167`–`:170`). Do not read a `B12` result as "≤ maxOutputChars".
- Scrollback is read in 1000-line pages (`:27`); when the terminal has already dropped the prefix, the result is
  flagged `incomplete` (`:106`) and prefixed with `LOST_PREFIX_MESSAGE` rather than presenting a tail as the
  whole output.
- Disposal kills live shells through `ctx.effect` (`:237`) and drops the per-owner cache entry on owner teardown
  (`:266`); nothing else clears the cache, and the `live`/`pending` maps are module-instance state, not a
  service.

## Verify

```
pnpm --filter @deepseek-ai/dsh-tool-bash-persistent exec vitest run tests
pnpm vitest run packages/shell/tool-bash-persistent/tests
pnpm run typecheck
```

`tests/tools.spec.ts` drives the tool through the native executor; `tests/loader-composition.spec.ts` boots a
real `cordis.yml` composition through the Loader.

## Nested package roots

None — this directory is a leaf; `src/index.ts` is its only source module and no deeper unit owns an entry
point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/tool-bash-persistent`
<!-- study:end -->
