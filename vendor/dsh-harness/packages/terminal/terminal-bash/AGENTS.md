# @deepseek-ai/dsh-terminal-bash

<!-- study:begin -->
## Scope

The shipped `shell` terminal backend: one persistent interactive bash or pwsh PTY per session, registered on
`@deepseek-ai/dsh-terminal` and executed through the mounted subprocess provider under the deployment's sandbox
policy. A caller gets a session that survives across tool calls, `startSend` settling with a readiness
`waitReason` plus a bounded viewport, `read` returning line-windowed retained output, `signal` reaching the
foreground process group, and `close` tearing the process down. Requests that cannot be accepted fail with coded
`TerminalError`/`SubprocessError`; there is no full-screen terminal emulation, only line-oriented output and the
backend's own prompt marker.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | mount `@deepseek-ai/dsh-terminal-bash` in `cordis.yml` under optional `config` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:237` |
| `BashTerminalBackend.spawn` | `ctx.terminals` spawn of the registered backend type (default `shell`) with `{ owner, sessionId, cwd?, signal? }` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:204` |
| `LocalPtySession.startSend` | send `{ text, submit, signal? }` and await `operation.done` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:328` |
| `LocalPtySession.read` | read `{ offset?, count? }` from retained scrollback | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:434` |
| `LocalPtySession.signal` | deliver a `TerminalSignal` to the foreground process group | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:459` |
| `LocalPtySession.close` | close the session with a `reason` used in cleanup errors | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:469` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | dialect default | resolved dialect is `bash`: argv `/bin/bash --noprofile --norc -i` and a marker-emitting `PS1`/`PROMPT_COMMAND` environment; `pwsh` instead gets `-NoLogo -NoProfile` and `NO_COLOR` with no `PS1` | `const shellDialect = config.shellDialect ?? 'bash'` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:79` | plugin mounted with no `shellDialect` | default; a non-empty explicit `shellPath`/`shellArgs` always beats the dialect default (`config.shellPath !== undefined && config.shellPath.length > 0`, `config.ts:83`, args at `:86`); dialect defaults at `config.ts:63`/`:65`/`:67`; env arms at `index.ts:73`/`:78`; `TERM=dumb` and `terminalType: 'dumb'` at `index.ts:66`/`:217` |
| `B02` | config rejected at load | `apply` throws before `registerBackend`, so no backend type exists and the plugin fails to load | `if (resolved.maxReadBytes > resolved.scrollbackMaxBytes) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:133` | `maxReadBytes: 5_000_000` with `scrollbackMaxBytes: 1_000_000` | other rejections: empty `backendType` (`:121`), empty `shellPath` (`:122`), non-positive numeric field (`:125`), `handoffGraceMs < pollIntervalMs` (`:136`), non-zero `promptTailGraceMs < pollIntervalMs` (`:139`); `promptTailGraceMs` is the only field allowed `0` (`:107`, skipped at `:124`) |
| `B03` | sandbox-mode fence | a `sandbox/mode` session event throws instead of applying, so policy cannot change while this owner's terminal sessions are open or being created | `if (event.data.mode === currentMode \|\| !state.pty.hasOwnerActivity(owner)) return` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:55` | `event.data.mode: 'read-only'` emitted while `hasOwnerActivity(owner)` is true | cross: `dsh-sandbox-policy` owns `overrideOf`/`defaultMode` (`index.ts:53`), `dsh-terminal` owns `hasOwnerActivity`; per-owner listener on `internal/dispatch` (`index.ts:49`) held in a `WeakMap` (`:35`); armed by every spawn (`:206`) |
| `B04` | spawn confinement | confined modes hand the provider the argv returned by `ctx.sandbox.confine`; `danger-full-access` launches the shell directly | `if (policy.mode === 'danger-full-access') return argv` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:105` | session policy resolving to `danger-full-access` | default is the confined arm at `index.ts:111`; confined mode with no same-world `ctx.sandbox` rejects `NO_SANDBOX` (`:107`-`:108`); empty confined argv rejects `SUBPROCESS_INVALID_ARGV` (`:210`); opening `signal` reaches `confine` (`:111`) |
| `B05` | startup by dialect | bash resolves once `initialize()` reaches readiness; pwsh writes its prompt function and only accepts a backend `stdin_read` before the session is returned (echoed prompt text is not readiness) | `if (dialect === 'bash') {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:125` | default bash session; `shellDialect: 'pwsh'` for the other arm | pwsh loop `index.ts:135`-`:147`, failures `STARTUP_EXITED`/`STARTUP_TIMEOUT` (`:143`-`:144`, also `session.ts:317`-`:318`), absolute startup deadline only for pwsh (`if (dialect === 'pwsh')`, `index.ts:159`); spawn failures quiesce the terminal (`:225`) or session (`:231`) before rejecting, cleanup failure becomes `TerminalBackendCleanupError` (`:180`-`:181`) |
| `B06` | send refused while busy | `startSend` throws `SEND_ACTIVE`; the request is never queued | `if (this.active !== undefined) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:331` | two tool calls send to one session concurrently | closing/exited are refused first as `SESSION_CLOSING`/`SESSION_EXITED` (`:329`-`:330`); message names whether a provider write or foreground interrupt is draining (`:332`-`:337`) |
| `B07` | cancellation | a pre-aborted signal throws `AbortError` before any write; an abort after that point sends `SIGINT` to the foreground group and the send still settles normally instead of rejecting | `if (request.signal?.aborted === true) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:339` | caller aborts during a foreground `sleep 60` | mid-flight arm registers the listener (`:354`-`:357`) then `interrupt` (`:753`) and `signalForeground('SIGINT')` (`:764`), readiness polling resumes and `done` resolves (`:771`-`:776`); listener removed when the slot clears (`:736`-`:744`) |
| `B08` | prompt readiness | `done` resolves with `waitReason: 'stdin_read'` once the controlled prompt and its printable tail arrived and the shell group owns the foreground | `if (this.promptSeen && this.promptTextSeen && idleFor >= this.config.pollIntervalMs` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:574` | `echo hi` then the `dsh> ` prompt | continuation `&& foreground?.processGroupId === this.shellPgid` at `:575`; `promptTextSeen` requires the tail to equal `CONTROLLED_PROMPT` exactly (`:518`); marker is OSC `133;D;` from `PROMPT_COMMAND` (`index.ts:84`); `pollIntervalMs` default 50 (`config.ts:103`) |
| `B09` | syscall probe | `done` resolves `'stdin_read'` when the foreground process group reports an input wait after the probe delay | `if (elapsed >= this.config.exactProbeAfterMs && acceptsStdinWait) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:583` | foreground `cat` blocked on stdin 150 ms after the write | `acceptsStdinWait` rejects a wait that already existed before the write (`:219`-`:226`); `startupHasOutput` excludes a still-empty buffer (`:580`-`:582`); `exactProbeAfterMs` default 150 (`config.ts:104`) |
| `B10` | silence fallback | `done` resolves `'inferred_idle'` when no prompt or syscall evidence arrives — the path a broken or custom prompt takes | `if (startupHasOutput && idleFor >= this.config.idleSilenceMs + handoffGrace + tailGrace) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:600` | shell prints output but no marker; settles at 3000 ms + 500 ms handoff | default fallback; `handoffGrace` only when a marker was seen (`:591`); `tailPending` adds `promptTailGraceMs` only while the tail is a prefix of `dsh> ` (`:598`-`:599`); defaults `idleSilenceMs` 3000, `handoffGraceMs` 500, `promptTailGraceMs` 0 (`config.ts:105`-`:107`) |
| `B11` | absolute timeout | `done` resolves `waitReason: 'timeout'` after `timeoutMs`; if a provider write or protocol reply is still in flight the slot stays owned and is released later | `if (this.active === operation) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:360` | command that never returns and emits no output | timer armed at `:359` with `timeoutMs` (default 30000, `config.ts:108`); retain-ownership arm `:361`-`:364`; a following send gets `SEND_ACTIVE` until release (`:691`-`:696`) |
| `B12` | exit settles send | an in-flight send resolves `'session_exit'` and the exit code reaches the caller through `sessionStatus` | `if (this.statusValue.kind === 'exited') {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:558` | `exit 0` typed into the shell | status set by `onExit` after output ends (`:522`-`:526`); `close()` also settles `'session_exit'` (`:791`) so teardown never reports a readiness reason (`:779`-`:782`) |
| `B13` | read window | returns the `count` newest lines below `totalLines - offset`; an offset at or past the end returns an empty viewport with `lineBegin === lineEnd === offset`, and `truncated` reports dropped or byte-cut text | `if (offset >= totalLines) {` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:442` | `read({ offset: 10_000 })` on a 200-line buffer | default `offset 0`/`count 500` (`:438`-`:439`); invalid values throw (`:440`-`:441`); byte tail cut by `utf8Tail` (`:31`, `:448`); buffer eviction sets `dropped` (`:106`, `:117`); viewport text is sanitizer output — escapes stripped (`sanitize.ts:62`, `:84`), CR→`\n` (`sanitize.ts:187`) |
| `B14` | signal | resolves `{ delivered: true, targetPgid }`, or throws `SESSION_CLOSING` | `if (this.closing) throw new TerminalError('PTY session is closing', 'SESSION_CLOSING')` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:460` | `signal('SIGTERM')` on a live session | default forwards to `signalForeground` (`:461`-`:462`); there is no `delivered: false` arm — a provider failure rejects |
| `B15` | close | the first close terminates the process, settles any in-flight send as `session_exit`, and rethrows a recorded transport failure; later closes return that same promise | `if (this.closePromise !== undefined) return this.closePromise` | `vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:471` | two callers close during shutdown | default is terminate → settle → await completion (`:783`-`:792`); terminate failure becomes ``PTY cleanup failed ({reason})`` (`:786`-`:788`); transport failure rethrown (`:796`); output listeners removed (`:793`-`:795`) |

Excluded, because the arms are not caller-distinguishable: the sanitizer's OSC/CSI/two-byte escape arms
(`sanitize.ts:62`, `:84`, `:99`) all remove bytes from the viewport, and its overflow discard
(`:136`-`:140`) only logs nothing to the caller; poll re-scheduling (`session.ts:545`-`:552`) and
`releaseSettledActive` (`:691`-`:696`) are internal guards with no response difference.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:237"]) --> V1{"resolved.maxReadBytes > resolved.scrollbackMaxBytes<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:133"}
  V1 -- "yes" --> B02["B02 config rejected at load"]
  V1 -- "no" --> P1{"config.shellDialect ?? 'bash'<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:79"}
  P1 -- "unset: bash" --> B01["B01 dialect default"]
  P1 -- "'pwsh'" --> B01
  E2(["BashTerminalBackend.spawn(spec)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:204"]) --> P4{"policy.mode === 'danger-full-access'<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:105"}
  P4 -- "yes" --> B04["B04 spawn confinement"]
  P4 -- "no: ctx.sandbox.confine(argv)" --> P5{"dialect === 'bash'<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:125"}
  P5 -- "bash: initialize()" --> B05["B05 startup by dialect"]
  P5 -- "pwsh: prompt bootstrap" --> B05
  E3(["session/event 'sandbox/mode'<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:49"]) --> P3{"event.data.mode === currentMode || !state.pty.hasOwnerActivity(owner)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/index.ts:55"}
  P3 -- "yes: ignored" --> N1(["no policy change"])
  P3 -- "no: throws" --> B03["B03 sandbox-mode fence"]
```

```mermaid
flowchart TD
  E4(["LocalPtySession.startSend(request)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:328"]) --> P6{"this.active !== undefined<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:331"}
  P6 -- "yes" --> B06["B06 SEND_ACTIVE"]
  P6 -- "no" --> P7{"request.signal?.aborted === true<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:339"}
  P7 -- "yes" --> B07["B07 cancellation"]
  P7 -- "no" --> P8{"this.promptSeen && this.promptTextSeen && idleFor >= this.config.pollIntervalMs<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:574"}
  P8 -- "yes: stdin_read" --> B08["B08 prompt readiness"]
  P8 -- "no" --> P9{"elapsed >= this.config.exactProbeAfterMs && acceptsStdinWait<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:583"}
  P9 -- "yes: stdin_read" --> B09["B09 syscall probe"]
  P9 -- "no" --> P10{"startupHasOutput && idleFor >= this.config.idleSilenceMs + handoffGrace + tailGrace<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:600"}
  P10 -- "yes: inferred_idle" --> B10["B10 silence fallback"]
  P10 -- "no: poll again" --> T1(["setTimeout(config.timeoutMs)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:359"])
  T1 --> P11{"this.active === operation<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:360"}
  P11 -- "yes: timeout" --> B11["B11 absolute timeout"]
  E5(["terminal.done settles<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:522"]) --> P12{"this.statusValue.kind === 'exited'<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:558"}
  P12 -- "yes: session_exit" --> B12["B12 exit settles send"]
  E6(["LocalPtySession.read(request)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:434"]) --> P13{"offset >= totalLines<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:442"}
  P13 -- "yes: empty viewport" --> B13["B13 read window"]
  P13 -- "no: count-line window" --> R1(["viewport text, truncated flag"])
  E7(["LocalPtySession.signal(signal)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:459"]) --> P14{"this.closing<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:460"}
  P14 -- "yes: SESSION_CLOSING" --> B14["B14 signal"]
  P14 -- "no: delivered true" --> S1(["targetPgid"])
  E8(["LocalPtySession.close(reason)<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:469"]) --> P15{"this.closePromise !== undefined<br/>vendor/dsh-harness/packages/terminal/terminal-bash/src/session.ts:471"}
  P15 -- "yes: same promise" --> B15["B15 close"]
  P15 -- "no: terminate, settle session_exit" --> C1(["cleanup error or transport failure"])
```

## Invariants and traps

- One send owns a session at a time; nothing is queued. `this.active` is the reservation (`session.ts:331`), and a
  cancellation keeps it via `interrupting` until the post-`SIGINT` poll settles (`session.ts:753`-`:777`). A second
  `startSend` in that window gets `SEND_ACTIVE`, not a wait.
- A `timeout` settlement can retain the slot: when `activeWrite`, an interrupt, or protocol work is pending, the
  operation resolves `timeout` while the session still owns it (`session.ts:361`-`:364`, `:691`-`:696`). Callers
  that retry immediately can therefore see `SEND_ACTIVE` after a `timeout`.
- Readiness is only ever the shell's own evidence: the private OSC `133;D;` marker (`sanitize.ts:6`) plus the exact
  printable prompt, or a kernel input wait. A pwsh prompt literal echoed back is explicitly not readiness — the
  startup loop breaks only on `'stdin_read'` (`index.ts:146`), and silence stays the bound so an inherited
  `PROMPT_COMMAND` in a child cannot suppress readiness forever (`session.ts:587`-`:590`).
- The sanitizer consumes the marker and every escape sequence before text is retained, and a prompt tail split
  across chunks is carried forward (`sanitize.ts:42`, `:75`-`:80`). A chunk ending in an incomplete escape is
  re-parsed next push; `flush()` on PTY end discards the incomplete escape (`sanitize.ts:114`-`:119`), so the last
  printable bytes of a truncated sequence are lost, not rendered.
- A trailing carriage return is deferred across the chunk boundary (`sanitize.ts:126`-`:132`) and all CR/CRLF
  become `\n` (`sanitize.ts:187`); `read` line counts depend on that normalization.
- `read` semantics are end-relative: `offset` counts backwards from the newest line (`session.ts:445`-`:446`), so
  `offset 0` is the newest window, not the oldest. `truncated` is the OR of buffer eviction and the `maxReadBytes`
  tail cut (`session.ts:455`).
- Teardown settles in-flight work as `session_exit`, never as a readiness reason, even across the
  `disposeGraceMs` window (`session.ts:779`-`:791`). The `reason` string only surfaces inside
  ``PTY cleanup failed ({reason})`` (`session.ts:788`).
- The backend registers exactly one type, `config.backendType` (default `shell`, `config.ts:94`), through
  `registerBackend`; `apply` validates before registering so a bad config registers nothing (`index.ts:238`-`:240`).
- No full-screen emulation: `TERM=dumb`, `PAGER=cat`, `GIT_PAGER=cat` (`index.ts:65`-`:72`) — not enforced
  against the child, which may still emit any sequence; the sanitizer simply removes it.

## Verify

```
pnpm exec vitest run packages/terminal/terminal-bash
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` are not package roots.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/terminal/terminal-bash`
<!-- study:end -->
