# @deepseek-ai/dsh-tool-terminal

<!-- study:begin -->
## Scope

This package is the model-facing consumer of the persistent-terminal capability: on `apply` it registers six tools (`terminal_open`, `terminal_send`, `terminal_read`, `terminal_signal`, `terminal_close`, `terminal_list`) and one system-prompt section, forwards every operation to `ctx.terminals` with the executing agent as owner, bounds each terminal-owned single-text result to `maxResultBytes`, and optionally routes one `terminal_send` through the generic `ctx.jobs` registry so a caller gets a job id instead of a settled viewport. It owns the tool schemas, the wait/status/truncation text the model reads, and the background-job adaptation; it does not own PTY lifecycle, owner fencing, or signal policy (those belong to `@deepseek-ai/dsh-terminal`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| cordis plugin `apply` | `- name: '@deepseek-ai/dsh-tool-terminal'` with optional `config:` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:149` |
| tool `terminal_open` | `terminal_open {type, name?, cwd?}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:166` |
| tool `terminal_send` | `terminal_send {sessionId, text, submit?, run_in_background?}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:203` |
| tool `terminal_read` | `terminal_read {sessionId, offset?, count?}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:307` |
| tool `terminal_signal` | `terminal_signal {sessionId, signal}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:340` |
| tool `terminal_close` | `terminal_close {sessionId}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:365` |
| tool `terminal_list` | `terminal_list {}` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:396` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | background field exposed | `terminal_send` schema carries `run_in_background` and the description sentence about `job_output`/`job_kill` | `...enableRunInBackground` + config `enableRunInBackground=true` (`vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:47`) | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:210` | default config, then read the registered `terminal_send` parameters | shares the config key with `B02` |
| `B02` | background argument rejected | tool error `background terminal sends are disabled by tool-terminal configuration`; no text is written to the terminal | `!enableRunInBackground` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:256` | `{enableRunInBackground: false}` plus `terminal_send {sessionId:"pty-1", text:"work", run_in_background:true}` | the model can still send the field even when the schema omits it |
| `B03` | background job started | result `{"kind":"background","jobId":…}` returns immediately; render text `started background job <id>`; no viewport, no wait reason | `args.run_in_background === true` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:255` | `terminal_send {sessionId:"pty-1", text:"build", run_in_background:true}` | cross: `@deepseek-ai/dsh-jobs` owns the id and collection |
| `B04` | background refused without jobs | tool error naming both `@deepseek-ai/dsh-jobs` and `@deepseek-ai/dsh-tool-jobs`; the terminal is untouched | `jobs === undefined` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:258` | mount the plugin without the jobs service and pass `run_in_background:true` | fails before `startSend` |
| `B05` | foreground result (default) | call waits for settle, then returns `kind:"foreground"` with `viewport`, `waitReason`, `sessionStatus`, `truncated`, plus presentation metadata | `kind: 'foreground' as const` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:288` | `terminal_send {sessionId:"pty-1", text:"ls"}` | default when `run_in_background` is not `true`; `submit` defaults to `true` (`vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:254`) |
| `B06` | send aborted after settle | tool error `terminal send aborted`, reported even though the write may already have reached the PTY | `exec.signal.aborted` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:287` | cancel the tool call while the foreground send is waiting | unknown outcome by design; the error text is the only signal |
| `B07` | background job settled | job status `completed`, or `killed` when `job_kill` cancelled it; detail `wait: <reason>` while running, `session exited: <code\|signal\|unknown>` after exit | `cancelRequested ? 'killed' as const : 'completed' as const` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:277` | `terminal_send {…, run_in_background:true}` then `job_kill` | detail text from `sendDetail` (`vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:142`) |
| `B08` | background job failed | job status `failed` with `detail: String(error)` — the backend's rejection message verbatim | `status: 'failed' as const` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:278` | `startSend` rejects for an unknown session id | |
| `B09` | close outcome | `{"outcome":"closed"}` renders `closed terminal session <id>`; `already-closing` renders `terminal session <id> was already closing` | `closed ? 'closed' as const : 'already-closing' as const` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:390` | `terminal_close` twice on the same session id | cross: `ctx.terminals.kill` decides which side |
| `B10` | empty session list | result text is `(no terminal sessions)` instead of one line per session | `sessions.length === 0` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/render.ts:167` | `terminal_list` from an agent that never opened a session | the non-empty path is one line per owner-scoped snapshot |
| `B11` | open working directory | session starts in the Session cwd when `cwd` is omitted; a relative `cwd` resolves against that cwd, an absolute one is used as given | `args.cwd === undefined ? cwd : resolve(cwd, args.cwd)` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:192` | `terminal_open {type:"shell", cwd:"sub"}` | cross: `ctx.workingDirectory.ensure` supplies the base; the terminal keeps it after the Session moves |
| `B12` | read default page | omitted `offset`/`count` are not forwarded at all, so the backend's own defaults apply (schema: `default 0`, `default 500`) | `args.count !== undefined` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:332` | `terminal_read {sessionId:"pty-1"}` with no `count` | cross: backend caps the page; `truncated` and `lineBegin`/`lineEnd` come back from it |
| `B13` | signal allow-list | only the five enum signals reach the backend; shell-targeted `SIGKILL` is rejected downstream with the schema's guidance to use `terminal_close` | `enum: ['SIGINT', 'SIGTERM', 'SIGKILL', 'SIGTSTP', 'SIGHUP']` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:344` | `terminal_signal {sessionId:"pty-1", signal:"SIGINT"}` | cross: `@deepseek-ai/dsh-terminal` owns the rejection of shell-targeted `SIGKILL` |
| `B14` | invalid cap at load | `apply` throws `tool-terminal: maxResultBytes must be a safe integer of at least 64`; no tool and no prompt section is registered | `!Number.isSafeInteger(maxResultBytes) \|\| maxResultBytes < MIN_MAX_RESULT_BYTES` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:152` | `{maxResultBytes: 63}` | minimum is `64` (`vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:35`) |
| `B15` | oversized result | a single-text result is cut on a UTF-8 boundary with `[output truncated]` appended; multi-block results are returned unchanged | `byteLength(text) <= maxBytes` | `vendor/dsh-harness/packages/experimental/tool-terminal/src/render.ts:94` | a 3 KiB viewport with `maxResultBytes: 64` | the head is kept and room for the marker is reserved (`vendor/dsh-harness/packages/experimental/tool-terminal/src/render.ts:95`) |

Excluded, because no caller-observable difference: the `??` fallbacks inside `renderSend`/`renderList` for a missing `exitCode`/`signal` only choose between `null` spellings, and `boundBodyWithSuffix`'s fit branch is the same truncation decision recorded as `B15`.

## Selection paths

```mermaid
flowchart TD
  APPLY(["apply(ctx, config)"]) --> CAP{"!Number.isSafeInteger(maxResultBytes) || maxResultBytes < MIN_MAX_RESULT_BYTES<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:152"}
  CAP -- "throws" --> B14["B14 invalid cap at load"]
  CAP -- "registers tools" --> FIELD{"...enableRunInBackground<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:210"}
  FIELD -- "present" --> B01["B01 run_in_background in schema"]
  FIELD -- "absent" --> OFF{"!enableRunInBackground<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:256"}
  OFF -- "argument still sent" --> B02["B02 background argument rejected"]
  SEND(["terminal_send"]) --> BG{"args.run_in_background === true<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:255"}
  BG -- "true" --> JOBS{"jobs === undefined<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:258"}
  JOBS -- "true" --> B04["B04 background refused"]
  JOBS -- "false" --> B03["B03 job id returned"]
  BG -- "false" --> ABORT{"exec.signal.aborted<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:287"}
  ABORT -- "true" --> B06["B06 send aborted after settle"]
  ABORT -- "false" --> B05["B05 foreground result (default)"]
  JOB(["background job settle"]) --> SETTLE{"cancelRequested ? 'killed' as const : 'completed' as const<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:277"}
  SETTLE -- "killed or completed" --> B07["B07 job settled"]
  SETTLE -- "status: 'failed' as const" --> B08["B08 job failed"]
  OPEN(["terminal_open"]) --> CWD{"args.cwd === undefined ? cwd : resolve(cwd, args.cwd)<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:192"}
  CWD -- "resolved override" --> B11["B11 open working directory"]
  READ(["terminal_read"]) --> CNT{"args.count !== undefined<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:332"}
  CNT -- "omitted" --> B12["B12 read backend default page"]
  SIG(["terminal_signal"]) --> SIGE{"enum: ['SIGINT', 'SIGTERM', 'SIGKILL', 'SIGTSTP', 'SIGHUP']<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:344"}
  SIGE -- "allowed" --> B13["B13 signal delegated"]
  CLOSE(["terminal_close"]) --> CLD{"closed ? 'closed' as const : 'already-closing' as const<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:390"}
  CLD -- "already closing" --> B09["B09 close outcome"]
  LIST(["terminal_list"]) --> EMPTY{"sessions.length === 0<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/render.ts:167"}
  EMPTY -- "true" --> B10["B10 empty list marker"]
  ANY(["any single-text tool result"]) --> BOUND{"byteLength(text) <= maxBytes<br/>vendor/dsh-harness/packages/experimental/tool-terminal/src/render.ts:94"}
  BOUND -- "false" --> B15["B15 truncated result"]
```

## Invariants and traps

- Owner identity is read from `exec.agent` and a missing agent throws before any session lookup, so no tool can act on behalf of another agent — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:121`.
- `startSend` runs inside the job's `run` callback, not before `jobs.start`; `sendSource` closes over `operation` and returns an empty read while it is `undefined`, so an early incremental read is lossy-free but empty — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/background.ts:26`.
- `cancelRequested` is set before `started.cancel()`, so a cancelled job settles as `killed` rather than `completed` — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:273`.
- `finalizeContent` only re-bounds results whose content is exactly one text block; structured multi-block results keep their shape and escape the cap — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:137`.
- The 64-byte minimum exists so registry-issued session and job ids stay visible in creation acknowledgements; lowering it silently truncates the id the model needs — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:152`.
- `SESSION_STATUS_SCHEMA` requires `exitCode` and `signal` on the `exited` arm, so a new status field added by the terminal service must be mirrored here or the tool result fails schema validation — enforced at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:89`.
- `terminal_open` resolution is captured at spawn; a later Session directory change does not move an open terminal — not enforced, it follows from `cwd` being passed once at `vendor/dsh-harness/packages/experimental/tool-terminal/src/index.ts:189`.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/experimental/tool-terminal/tests
cd vendor/dsh-harness && pnpm exec vitest run packages/experimental/tool-terminal/tests/loader-composition.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

The loader spec boots a real `cordis.yml`; the remaining specs are unit-level. The first command is the cheapest complete signal for this unit.

## Nested package roots

None — this directory is a leaf; `src/` holds `index.ts`, `render.ts`, and `background.ts`, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/tool-terminal`
<!-- study:end -->
