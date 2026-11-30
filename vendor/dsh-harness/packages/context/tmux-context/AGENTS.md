# tmux-context

<!-- study:begin -->
## Scope

This package gives the model one durable, source-attributed user message that names the tmux session, window, pane, and pane-tree layout of the process running the agent — but only on the first step of a turn, only when the process genuinely owns the pane's tty (not merely inherited `$TMUX`), and only when the rendered location differs from the latest one already in the session. Everything else is a silent no-op: no message, no error, the turn continues. It is opt-in and is not mounted by the shipped Web or headless profiles.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin mount (`name` / `inject` / `Config` / `apply`, no default export) | `ctx.plugin(tmuxContext, { refreshIntervalMs })` | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:220` |
| `agent/pre-step` waterfall listener, registered `{ prepend: true }` | agent loop emits `agent/pre-step` on every step of every turn | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:240` |
| session projection `tmuxContext` (fold over durable events) | `ctx.sessionProjections.register({ key: 'tmuxContext', … })` during activation | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:224` |
| config `refreshIntervalMs` | plugin entry `config:` in `cordis.yml` | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:53` |
| exported `apply` return value | `await ctx.plugin(...)` resolves only after the projection is ready | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:271` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid refresh interval | plugin load rejects with `TypeError` (`refreshIntervalMs must be a non-negative safe integer`); nothing mounts, no listener queries | `!Number.isSafeInteger(refreshIntervalMs)` (`:197`) or `refreshIntervalMs < 0` (`:198`), guarded by `refreshIntervalMs !== undefined` (`:196`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:196` | `config: { refreshIntervalMs: -1 }` or `1.5` | schemastery `z.number()` (`src/index.ts:54`) accepts both, so the check lives in `apply`, not the schema; throw at `:200` |
| `B02` | stable state recorded | the projection's `state`/`time` become the baseline that later turns compare against; no model-visible text | `newline === -1 ? '' : block.text.slice(newline + 1)` (`:235`), reached when `event.type` is `'user/message'` and `event.data.source.kind` is `name` | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:235` | any injected `tmux location (turn 3):\n…` message | default of the fold; a no-newline reading records `''`, which never equals the multi-line render, so the next turn re-injects |
| `B03` | projection ignores other events | `state` stays at its previous value (or `null`), so an unrelated user message neither resets nor refreshes suppression | `event.type !== 'user/message'` or `event.data.source.kind !== name` (`:230`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:230` | a plain `{ kind: 'user' }` prompt between two tmux turns | cross: `dsh-session-projection` supplies the fold; dropping this guard would re-inject every turn |
| `B04` | projection ignores non-text block | the whole reading is treated as absent; the next step-1 turn injects afresh | `block?.type !== 'text'` (`:233`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:233` | prior `tmux-context` message whose first block is `{ type: 'reasoning' }` | only the first content block is inspected (`:232`) |
| `B05` | later-step no-op (default) | nothing is queried and nothing is appended on steps 2+ of a turn; a pane moved mid-turn is reported on the next turn | `step !== 1` (`:247`), evaluated after `const decision = await next()` (`:246`); config `refreshIntervalMs` unset | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247` | `fire(ctx, agent, turn: 1, step: 2)` | default of the pre-step entry point; the most common path |
| `B06` | downstream reject wins | the pre-step decision is returned unchanged: no query, no message; the turn is rejected by the other listener | `decision.kind === 'reject'` (`:247`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247` | a later pre-step listener rejects the prompt | listener order matters: `next()` is awaited first (`:246`) so this plugin sees the final decision |
| `B07` | aborted turn | `signal.aborted` short-circuits before the shell query: no command runs, no message is appended; the turn is cancelled | `signal.aborted` (`:247`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247` | `abort.abort()` before the first step, or cancel during activation | cross: signal owned by the agent loop |
| `B08` | activation not ready | plugin activation rejects when the projection registration fails; a disposed owner throws from the step; either way no shell query and no reading | `await projectionReady` (`:244`) rejects, or `ctx.fiber.assertActive()` (`:245`) throws | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:244` | `sessionProjections.register` rejects for key `tmuxContext`; or the plugin fiber is disposed before the first step | cross: `dsh-session-projection`; the spec covers `ready` / `cancelled` / `disposed` / `failed`, only `failed` rejects the mount |
| `B09` | no shell service | decision returned unchanged: no query, no message, no warning | `bash === undefined` (`:249`) from `ctx.get('shell')` (`:248`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:249` | profile mounts the plugin without a `shell` executor | deliberate optional read: `shell` is absent from `inject = ['agents', 'sessionProjections']` (`:44`), so the property proxy is not used |
| `B10` | refresh-interval floor | inside the floor the location is not even queried, so no message and no side effect at all | `refreshIntervalMs !== undefined && refreshIntervalMs > 0 && previous !== null` (`:251`) then `now >= previous.time && now - previous.time < refreshIntervalMs` (`:253`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:253` | `refreshIntervalMs: 60000`, last reading 5 s ago | precedence: the floor suppresses *before* the query, so it wins over a changed pane; `refreshIntervalMs: 0` or omitted disables it |
| `B11` | not a genuine tmux pane | no message, no error: the shell script emits nothing on a tty mismatch, an inherited environment, or a failed `display-message` | `[ "$pane_tty" = "/dev/$self_tty" ] \|\| exit 1` (`:132`) makes `result.exitCode !== 0` (`:143`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:143` | VS Code integrated terminal launched from a tmux shell: `$TMUX_PANE` set, tty differs | also fires on `[ -n "$TMUX_PANE" ] \|\| exit 1` (`:128`), `[ -n "$self_tty" ] \|\| exit 1` (`:130`), `tmux display-message … \|\| exit 1` (`:131`); nonzero exit is silent, unlike `B12` |
| `B12` | executor rejection contained | no message, and the turn still proceeds; the only trace is one warning `tmux location query failed: …` | `catch (error: unknown)` (`:138`) around `(await bash.execute(…)).result()` (`:137`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:138` | the sandbox policy rejects `tmux display-message` at `resolve()`; or `run()` rejects | the containment guarantee: a location is optional context, never a turn failure; logging-only reason: the warning is the sole difference from `B11` |
| `B13` | malformed reading discarded | no message, no warning, turn continues — the reading is treated exactly like "not in tmux" | `parts.length !== TMUX_FIELDS.length` (`:146`) and `paneId.length === 0` (`:157`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:146` | a window name containing the two-character sequence `\t` mis-splits the line, or tmux returns an empty pane id | fields are split on the literal `\t` (`:93`, `:145`); only the first stdout line is parsed (`:144`); documented limitation |
| `B14` | unchanged location suppressed | no new durable event and no model-visible text; the session keeps the earlier reading | `previous !== null && previous.state === state` (`:258`) | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:258` | turn 2 in the same pane, same window layout | the compared `state` excludes the turn preamble (`renderState` `:175` vs `renderReading` `:184`), so loop position alone never re-injects |
| `B15` | reading injected | exactly one durable `user/message` with `source.kind = 'tmux-context'`, `form: 'snapshot'`, prepended ahead of the other pre-step messages; the turn proceeds | `previous !== null && previous.state === state` (`:258`) is false — first reading (`init: () => null`, `:228`) or a changed location | `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:258` | turn 3 after the pane moved to `%12` in window `"shell"` | the model-visible payload: `tmux location (turn N):` + the three-line state block (`:184`, `:259`) |

## Selection paths

```mermaid
flowchart TD
  E1(["mount @deepseek-ai/dsh-tmux-context"])
  V1{"!Number.isSafeInteger(refreshIntervalMs)<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:197"}
  E1 --> V1
  V1 -- "true" --> B01["B01 load rejected"]
  V1 -- "false" --> L1(["agent/pre-step (turn, step, signal)<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:240"])
  V1 -- "false" --> E2(["sessionProjections.register key 'tmuxContext'<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:224"])
  E2 --> V2{"event.type !== 'user/message'<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:230"}
  V2 -- "true" --> B03["B03 projection ignores other events"]
  V2 -- "false" --> V3{"event.data.source.kind !== name<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:230"}
  V3 -- "true" --> B03
  V3 -- "false" --> V4{"block?.type !== 'text'<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:233"}
  V4 -- "true" --> B04["B04 projection ignores non-text block"]
  V4 -- "false" --> B02["B02 stable state recorded"]
  L1 --> L0{"await projectionReady<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:244"}
  L0 -- "rejects" --> B08["B08 activation not ready"]
  L0 -- "ready" --> L0b{"ctx.fiber.assertActive()<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:245"}
  L0b -- "throws" --> B08
  L0b -- "ok" --> N1(["const decision = await next()<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:246"])
  N1 --> L2{"decision.kind === 'reject'<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247"}
  L2 -- "true" --> B06["B06 downstream reject wins"]
  L2 -- "false" --> L3{"signal.aborted<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247"}
  L3 -- "true" --> B07["B07 aborted turn"]
  L3 -- "false" --> L4{"step !== 1<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247"}
  L4 -- "true" --> B05["B05 later-step no-op"]
  L4 -- "false" --> L5{"bash === undefined<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:249"}
  L5 -- "true" --> B09["B09 no shell service"]
  L5 -- "false" --> L6{"refreshIntervalMs !== undefined && refreshIntervalMs > 0 && previous !== null<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:251"}
  L6 -- "false" --> Q(["queryTmuxLocation - one shell run<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:255"])
  L6 -- "true" --> L7{"now >= previous.time && now - previous.time < refreshIntervalMs<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:253"}
  L7 -- "true" --> B10["B10 refresh-interval floor"]
  L7 -- "false" --> Q
  Q --> L12{"catch (error: unknown)<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:138"}
  L12 -- "rejection" --> B12["B12 executor rejection contained"]
  L12 -- "resolved" --> L8{"result.exitCode !== 0<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:143"}
  L8 -- "true" --> B11["B11 not a genuine tmux pane"]
  L8 -- "false" --> L9{"parts.length !== TMUX_FIELDS.length<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:146"}
  L9 -- "true" --> B13["B13 malformed reading discarded"]
  L9 -- "false" --> L10{"paneId.length === 0<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:157"}
  L10 -- "true" --> B13
  L10 -- "false" --> L11{"previous !== null && previous.state === state<br/>vendor/dsh-harness/packages/context/tmux-context/src/index.ts:258"}
  L11 -- "true" --> B14["B14 unchanged location suppressed"]
  L11 -- "false" --> B15["B15 reading injected"]
```

## Invariants and traps

- **First step only, and the query is the only side effect.** A pane moved or resized mid-turn is reported at the next turn's step 1; the gate is `step !== 1` at `vendor/dsh-harness/packages/context/tmux-context/src/index.ts:247`.
- **Suppression compares the rendered state, not the reading.** `renderState` (`:175`) omits the `READING_PREFIX` turn line that `renderReading` (`:184`) adds; moving the turn number into the compared value would re-inject on every turn (`:258`).
- **tty identity is the only definition of "in tmux".** `[ "$pane_tty" = "/dev/$self_tty" ]` at `:132`; relaxing it to a `$TMUX_PANE` presence check makes an inherited VS Code/desktop-launcher environment read as a genuine pane.
- **The session projection is the whole memory.** Key `'tmuxContext'` (`:225`) and `stateVersion: 1` (`:226`) — renaming the key or bumping the version loses suppression for existing sessions; the fold is `dsh-session-projection`'s (cross-package), and the schedule survives compaction and resumed processes because nothing is cached in-process (`:194`, `:250`).
- **Field protocol.** The format is joined with the literal two-character sequence `\t` (`:93`, `:126`) because tmux does not expand C escapes in a format, and split back on the same sequence (`:145`); a window name containing `\t` mis-splits and is silently skipped (`:146`) — documented limitation, not a bug to "fix" by guessing a separator.
- **Only the first stdout line is parsed** (`result.stdout.text.split('\n', 1)[0]`, `:144`), and an empty pane id is a discarded reading (`:157`).
- **Failure classes are distinguished by containment, not by message.** A nonzero exit is silent (`:143`); a thrown `resolve()`/`run()` logs one warning and returns `undefined` (`:138-142`). Neither may throw: the location is optional context.
- **The reading is prepended, not appended.** `messages: [createUserMessage(...), ...decision.messages]` (`:262-267`) puts the tmux block ahead of other pre-step context, and `source: { kind: name, form: 'snapshot', sections: [{ name, text }] }` (`:265`) is what `MessageSourceMap['tmux-context']` declares with `@persistenceAttribution` (`:30-38`) so readers can rebuild it.
- **Listener order is load-bearing.** Registered with `{ prepend: true }` (`:270`) yet it awaits `next()` before deciding (`:246`), so a downstream `reject` is visible at `:247` and this plugin adds nothing to a turn that will not run.
- **`ctx.get('shell')` is deliberate.** `inject` names only `agents` and `sessionProjections` (`:44`); the property proxy for an undeclared service is topology-sensitive, so an optional service is read with `ctx.get` (`:248`).
- **Activation completes before `apply` resolves.** The listener is installed before the first `await projectionReady` (`:244`) and `apply` awaits it again at `:271`, so a caller that awaits the mount cannot race an unregistered projection.

## Verify

Read the gate chain first, then the package suite (not executed in this read-only study):

```
sed -n '244,271p' vendor/dsh-harness/packages/context/tmux-context/src/index.ts
sed -n '126,147p' vendor/dsh-harness/packages/context/tmux-context/src/index.ts
pnpm vitest run packages/context/tmux-context/tests/tmux-context.spec.ts
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/index.ts` is the only source file; `locale/` and `tests/` carry no entry point of their own.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/context/tmux-context`
<!-- study:end -->
