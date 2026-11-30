# @deepseek-ai/dsh-terminal-panel

<!-- study:begin -->
## Scope

Registers a `ctx.terminals` backend whose sessions are Agent terminals rendered in the Web sidebar, so the six `terminal_*` tools keep their names and parameters while `terminal_open` produces something the person can watch and type into. Callers get one registry backend of type `backendType` (default `shell`), five session behaviours with fixed readiness/takeover/policy rules (open, send, read, signal, close), one system-prompt guidance section, and — unless `readUserTerminals` is off — the two read-only tools `user_terminal_list` and `user_terminal_read` over terminals the person controls. The package decides *when a terminal operation settles and what the model is told*; the controller (`dsh-api-terminal-controller`) owns the PTY itself.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `- name: '@deepseek-ai/dsh-terminal-panel'` in a group that isolates `terminals` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/index.ts:32` |
| Terminal registry backend `spawn` | `terminal_open` (through `ctx.terminals`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:97` |
| Session `startSend` | `terminal_send` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:328` |
| Session `read` | `terminal_read` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:341` |
| Session `signal` | `terminal_signal` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:349` |
| Session `close` | `terminal_close` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:362` |
| Tool `user_terminal_list` | `user_terminal_list` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:86` |
| Tool `user_terminal_read` | `user_terminal_read` | `vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:115` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid timing config | plugin mount throws; no sidebar backend, no guidance, no user-terminal tools | `config.promptSilenceMs > config.idleSilenceMs` (`src/config.ts:60`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/config.ts:60` | `{ promptSilenceMs: 5000, idleSilenceMs: 3000 }` | also `config.idleSilenceMs > config.timeoutMs` (`src/config.ts:63`) and `config.startupSilenceMs > config.startupTimeoutMs` (`src/config.ts:66`); enforced only because `apply` calls `validateConfig` (`src/index.ts:33`) |
| `B02` | default mount | registry gains backend type `shell`; system prompt gains the sidebar guidance; `user_terminal_list` / `user_terminal_read` register | `ctx.terminals.registerBackend(new PanelTerminalBackend({` (unconditional, `src/index.ts:34`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/index.ts:34` | cordis.yml entry with no `config` block | default; the backend `type` is `config.backendType` (`src/backend.ts:94`), default `'shell'` (`src/config.ts:40`) |
| `B03` | user-terminal tools hidden | both user-terminal tools are absent from the tool registry | `config.readUserTerminals` (`src/index.ts:39`, default `true` at `src/config.ts:52`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/index.ts:39` | `{ readUserTerminals: false }` | the only switch that removes a tool; backend and guidance stay |
| `B04` | subagent terminal refused | `terminal_open` fails with `SUBAGENT_REFUSAL`; no terminal is opened or shown | `spec.owner.session.header.origin === 'subagent'` (`src/backend.ts:100`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:100` | a subagent calls `terminal_open` | the user-terminal tools repeat the refusal at `src/tools.ts:35`; only the exact origin string `'subagent'` is refused |
| `B05` | terminal opened with startup screen | `terminal_open` returns a session whose `motd` is the rendered screen of the shell at its prompt | `foreground === undefined \|\| waitsForInput(terminal, foreground)` (`src/backend.ts:57`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:57` | `terminal_open { name: "dev" }` returns the prompt after `startupSilenceMs=300` | default of `spawn`; title is `spec.name ?? spec.sessionId` (`src/backend.ts:104`); an unobservable foreground also ends startup, so silence alone can satisfy it |
| `B06` | startup failure | `terminal_open` throws; the just-opened terminal is closed and never appears in the sidebar | `terminal.info.state !== 'running'` (`src/backend.ts:45`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:45` | a `~/.zshrc` that exits the shell → `The terminal shell exited during startup` | deadline arm `time >= deadline` (`src/backend.ts:47`, `startupTimeoutMs=15000`); a close failure during cleanup is wrapped as `TerminalBackendCleanupError` (`src/backend.ts:119`) while a `'user-control'` close failure is swallowed (`src/backend.ts:81`) |
| `B07` | takeover refusal | `terminal_send` and `terminal_signal` fail with `TAKEN_OVER`; `terminal_read` keeps working; `terminal_close` becomes release-only | `this.terminal.info.control !== 'agent'` (`src/session.ts:332`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:332` | the person types one keystroke into the Agent terminal, then the Agent calls `terminal_send` | `signal` reaches the same mapping through `modelError` (`src/session.ts:74`, called at `src/session.ts:352`); `close` then only releases (`src/session.ts:365`) |
| `B08` | policy change refusal | `terminal_send` fails with `POLICY_CHANGED`; reads, signals and close still succeed | `!samePolicy(this.policy.launched, this.policy.current())` (`src/session.ts:333`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:333` | person switches the Session to `danger-full-access`, then the Agent sends | cross: `dsh-sandbox` owns `SandboxExecutionPolicy`; equality is mode + workspace root + sorted extra roots only (`src/session.ts:49`), so a root reorder or an env change is *not* a change |
| `B09` | send refused before write | `terminal_send` throws; nothing is written to the shell | `this.active !== undefined` (`src/session.ts:330`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:330` | two `terminal_send` calls overlap → `TerminalError` code `SEND_ACTIVE` | also `this.closing` (`src/session.ts:329`), `this.terminal.info.state !== 'running'` (`src/session.ts:331`), `request.signal?.aborted === true` (`src/session.ts:334`) |
| `B10` | send returns `stdin_read` | `terminal_send` settles `waitReason: 'stdin_read'`, viewport = screen since the send mark | `waitsForInput(terminal, foreground)` (`src/session.ts:277`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:277` | `terminal_send { text: "y" }` answering a `read -p` prompt | requires `time - lastChange >= options.promptSilenceMs` and at most one inspection per `probeIntervalMs` (`src/session.ts:271`) |
| `B11` | send returns `inferred_idle`, else `timeout` | a quiet command settles as `inferred_idle`; a command that keeps printing settles as `timeout` | `time - lastChange >= options.idleSilenceMs` (`src/session.ts:270`, default `3000`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:270` | `terminal_send { text: "make build" }` on a target that prints nothing → `inferred_idle` | precedence: the deadline `time - startedAt >= options.timeoutMs` (`src/session.ts:269`, default `30000`) is checked first, but `idleSilenceMs=3000` elapses first for a command that stops printing; a command that keeps printing reaches the deadline instead, so both reasons settle here |
| `B12` | send returns `session_exit` | settles `waitReason: 'session_exit'` and reports the shell's exit status in `sessionStatus` | `this.stop.signal.aborted \|\| terminal.info.state !== 'running'` (`src/session.ts:267`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:267` | the person runs `exit` while a send waits | `this.stop` is also aborted by `release()` (`src/session.ts:238`), which `close` always calls in its `finally` (`src/session.ts:371`) |
| `B13` | read paging rejected | `terminal_read` throws instead of returning a page | `!Number.isSafeInteger(offset) \|\| offset < 0` (`src/session.ts:344`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:344` | `terminal_read { offset: -1 }` | count arm `!Number.isSafeInteger(count) \|\| count <= 0` (`src/session.ts:345`); defaults `request.offset ?? 0` / `request.count ?? DEFAULT_READ_LINES` = 500 (`src/session.ts:342`) |
| `B14` | user-terminal list fields | one line per person-controlled terminal with id, title, `cwd` and `running` = `yes`, `no` or `unknown`; `(no user terminals)` when none | `activity === 'busy' ? 'yes' : activity === 'idle' ? 'no' : 'unknown'` (`src/tools.ts:79`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:79` | the person runs `npm run dev` → `running: yes` | `info.state !== 'running'` returns `'no'` (`src/tools.ts:76`), a failed inspection `'unknown'` (`src/tools.ts:82`); only `info.control === 'user'` rows are listed (`src/tools.ts:74`); empty list at `src/tools.ts:45`; a missing agent or subagent is refused first (`src/tools.ts:34`) |
| `B15` | unknown user-terminal id | `user_terminal_read` fails with `No user terminal has id {id}; call user_terminal_list for current ids.` | `info === undefined` (`src/tools.ts:143`) | `vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:143` | `user_terminal_read { id: "t-42" }` after the person closed `t-42` | default `lines` = `DEFAULT_READ_LINES` 500 (`src/tools.ts:140`); `if (!Number.isSafeInteger(lines) \|\| lines <= 0)` rejects (`src/tools.ts:141`); the rendered result stays within `maxReadBytes` including the position suffix (`src/tools.ts:59`) |

## Selection paths

```mermaid
flowchart TD
  E1["mount @deepseek-ai/dsh-terminal-panel"]
  E2["terminal_open"]
  E3["terminal_send"]
  E4["terminal_read"]
  E5["terminal_close / terminal_signal"]
  E6["user_terminal_list"]
  E7["user_terminal_read"]

  E1 --> P1{"config.promptSilenceMs > config.idleSilenceMs<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/config.ts:60"}
  P1 -- "yes" --> B01["B01 config rejected at load"]
  P1 -- "no" --> P2{"config.readUserTerminals<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/index.ts:39"}
  P2 -- "false" --> B03["B03 user-terminal tools hidden"]
  P2 -- "true" --> B02["B02 default mount: shell backend, guidance, both tools"]

  E2 --> P3{"spec.owner.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:100"}
  P3 -- "yes" --> B04["B04 subagent terminal refused"]
  P3 -- "no" --> P4{"terminal.info.state !== 'running'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:45"}
  P4 -- "yes" --> B06["B06 startup failure"]
  P4 -- "no" --> P5{"foreground === undefined || waitsForInput(terminal, foreground)<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/backend.ts:57"}
  P5 -- "yes" --> B05["B05 terminal opened with startup screen"]
  P5 -- "no, wait for output" --> P4

  E3 --> P6{"this.terminal.info.control !== 'agent'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:332"}
  P6 -- "yes" --> B07["B07 takeover refusal"]
  P6 -- "no" --> P7{"!samePolicy(this.policy.launched, this.policy.current())<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:333"}
  P7 -- "yes" --> B08["B08 policy change refusal"]
  P7 -- "no" --> P8{"this.active !== undefined<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:330"}
  P8 -- "yes" --> B09["B09 send refused before write"]
  P8 -- "no" --> P9{"this.stop.signal.aborted || terminal.info.state !== 'running'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:267"}
  P9 -- "yes" --> B12["B12 send returns session_exit"]
  P9 -- "no" --> P12{"time - startedAt >= options.timeoutMs<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:269"}
  P12 -- "yes" --> B11["B11 send returns inferred_idle, else timeout"]
  P12 -- "no" --> P11{"time - lastChange >= options.idleSilenceMs<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:270"}
  P11 -- "yes" --> B11
  P11 -- "no" --> P10{"waitsForInput(terminal, foreground)<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:277"}
  P10 -- "yes" --> B10["B10 send returns stdin_read"]
  P10 -- "no, wait for output" --> P9

  E4 --> P13{"!Number.isSafeInteger(offset) || offset < 0<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:344"}
  P13 -- "yes" --> B13["B13 read paging rejected"]
  P13 -- "no" --> R13["page within maxReadBytes"]

  E5 --> P16{"this.terminal.info.control === 'agent'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/session.ts:365"}
  P16 -- "no" --> B07
  P16 -- "yes" --> R16["shell ended, sidebar tab removed"]

  E6 --> P14{"activity === 'busy' ? 'yes' : activity === 'idle' ? 'no' : 'unknown'<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:79"}
  P14 -- "each listed terminal" --> B14["B14 user-terminal list fields"]

  E7 --> P15{"info === undefined<br/>vendor/dsh-harness/packages/experimental/terminal-panel/src/tools.ts:143"}
  P15 -- "yes" --> B15["B15 unknown user-terminal id"]
  P15 -- "no" --> R15["screen page within maxReadBytes"]
```

Precedence, in the order the code checks it: a send is refused before any write by takeover (`src/session.ts:332`), then policy (`src/session.ts:333`), then agent-side state (`src/session.ts:330`); once writing, `session_exit` wins over `timeout`, which wins over `inferred_idle`, which wins over `stdin_read` (`src/session.ts:267-277`). Opening a terminal checks the subagent origin before it allocates anything (`src/backend.ts:100`), and startup failure aborts before readiness is ever evaluated.

## Invariants and traps

- The five timing keys are ordered by `validateConfig`, not by the schema: `promptSilenceMs <= idleSilenceMs <= timeoutMs` and `startupSilenceMs <= startupTimeoutMs` — enforced only at `src/config.ts:60-68`, so constructing `PanelTerminalBackend` directly (as tests do) skips the check.
- `environment` is a `z.dict` whose default is the whole object `{ PAGER: 'cat', GIT_PAGER: 'cat' }` (`src/config.ts:44`): a configured value replaces the defaults, so omitting `PAGER` reintroduces pager hangs rather than merging.
- Every timing key is capped at `MAX_TIMER_MS = 2 ** 31 - 1` (`src/config.ts:36`) because a longer Node timer fires immediately.
- The launch policy is captured once (`src/backend.ts:114`) and re-resolved per send through the `current` closure (`src/backend.ts:113`); the shell is never relaunched, which is why `B08` is a refusal and not a re-confine.
- `close` sets `this.closing = true` *before* the control check (`src/session.ts:363`), so a send racing a close sees `closing` (`src/session.ts:329`), and its `finally` still releases the in-flight send even when the close itself threw (`src/session.ts:371`).
- Only one send may be active: `this.active` is cleared by the send's own settlement callback (`src/session.ts:336`, invoked at `src/session.ts:218`), never by the caller.
- A cancelled send interrupts only after the write was issued (`src/session.ts:231`), and the interrupt is queued behind that write (`src/session.ts:243`) — a cancel before the write skips both write and `SIGINT` (`src/session.ts:254`).
- `OutputReader.consume()` drops the last rendered line because it can still change (`src/session.ts:163`); the dropped line is re-read on the next consume, so a caller that concatenates deltas must not assume every visible line was delivered.
- `renderUserScreen` bounds the *complete* result including `[lines: …]` and `[output truncated]`; when the fixed suffix alone exceeds `maxBytes` only the newest bytes of the suffix survive (`src/tools.ts:63`) — the caller can receive a page with no screen text at all.
- `user_terminal_read` resolves the id against a fresh `terminals.list(...).filter(info => info.control === 'user')` (`src/tools.ts:74`), so a terminal the Agent took back is invisible even though `readScreen` would accept its id.
- The startup screen counts pre-existing output as activity (`src/backend.ts:40-41`); without that `printed` term a shell that printed before setup began would wait out `startupTimeoutMs`.
- Subagent refusal is duplicated at two sites with different wording (`src/backend.ts:100`, `src/tools.ts:35`) and depends on the exact string `'subagent'` — a new origin value silently becomes allowed. Not enforced centrally.
- There is no unregister/teardown logic in this package: the backend, the prompt section and both tools are contributed through `apply` (`src/index.ts:34-39`); disposal follows the registries' own disposers. Not enforced here.

## Verify

```
pnpm vitest run packages/experimental/terminal-panel/tests
pnpm vitest run packages/experimental/terminal-panel/tests/session.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds only specs and helpers (`tests/fake.ts`, `tests/agent.ts`) and no `package.json`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/experimental/terminal-panel`
<!-- study:end -->
