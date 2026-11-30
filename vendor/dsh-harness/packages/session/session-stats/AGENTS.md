# session-stats

<!-- study:begin -->
## Scope

This package is the `sessionStats` projection unit: a pure fold over the committed session log that serves whole-session turn/step counts and model, tool, first-token, and decode wall times to any client reading the projection registry. The figures come from the complete durable log, so paging and compaction cannot change them; an assembly without that projection value falls back to a window-scoped fold with the same field names. The package owns only the fold — registration, snapshot serving, and the change feed belong to `@deepseek-ai/dsh-session-projection` — and registers nothing model-facing, so nothing here reaches a provider request.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin | `- name: '@deepseek-ai/dsh-session-stats'` in `cordis.yml`, or `ctx.plugin(SessionStatsPlugin)` | `vendor/dsh-harness/packages/session/session-stats/src/index.ts:28` |
| `sessionStats` projection unit | `ctx.sessionProjections.register(sessionStatsProjectionDefinition)`, performed by the plugin's `apply` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:107` |
| Served value on snapshot and change feed | `ctx.sessionProjections.snapshot(session).values.sessionStats`, `useProjection('sessionStats')` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:195` |
| Type inlet (host and client) | `import type {} from '@deepseek-ai/dsh-session-stats/types'` / `/client` | `vendor/dsh-harness/packages/session/session-stats/src/client.ts:10` |

The type inlet is declaration-merging only: `src/types.ts:43` adds `sessionStats: SessionProjectionSummaryExcluded<SessionStatsProjection>` to `SessionProjectionMap`, and `src/client.ts:10` re-exports the same single-source types for client code. No runtime branch lives there.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no projection registry | the plugin fiber stays pending and never registers: no `sessionStats` key appears in any snapshot, so consumers take their window-scoped fallback | `export const inject = ['sessionProjections']` | `vendor/dsh-harness/packages/session/session-stats/src/index.ts:20` | cordis.yml composing `@deepseek-ai/dsh-session` but not `@deepseek-ai/dsh-session-projection` | the default path for any bare assembly; registration is an effect on the mounting fiber, so disposal removes the key (`src/index.ts:29`) |
| `B02` | step boundary opened | the change feed fires for `sessionStats` while all eight totals stay identical — the notification carries the unchanged view | `case 'step/start':` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:127` | `turn/start{1}` then `step/start{turn:1,step:1}` | the new state reference, not a figure, is what notifies; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:86` |
| `B03` | stale attempt ignored | an attempt for a step that is not the open one changes nothing: same state reference, no notification, no first-token record | `if (open === null \|\| open.turn !== event.data.turn \|\| open.step !== event.data.step) return state` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:134` | `assistant/attempt` for `{turn:2, step:9}` while step `1/1` is open | also covers an attempt in a log with no `step/start`; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:239` |
| `B04` | first-token latch | a later attempt cannot move the first-token boundary and a tokenless stream records nothing, so `ttftMs` always dates from the earliest qualifying chunk | `if (open.firstTokenTime !== null \|\| first === null) return state` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:136` | `text-delta` with `text: ''`, then a retry whose `reasoning-delta` arrives at 1200 → first token 1200 | retry parity with the client window fold; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:212` |
| `B05` | duplicate or late message | a second assembled message for the same step is ignored: same reference and `llmMs` is not accrued twice | `if (open === null \|\| open.turn !== event.data.turn \|\| open.step !== event.data.step) return state` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:141` | two `assistant/message` events for `{turn:1, step:1}` | the first message cleared `openStep` (`projection.ts:148`), so the duplicate finds none; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:346` |
| `B06` | message closes the step | `openStep` is cleared and `llmMs` grows by `max(0, time − startTime)`; a step with no recorded first token closes timed only by model time | `case 'assistant/message': {` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:139` | max-tokens usage-host message (`content: []`) at 2000 after `step/start` at 1000 → `llmMs` 1000, `ttftSteps` 0 | `llmMs` accrues on every message that passes `B05`; a cancelled step assembles no message at all, so it stays untimed (`tests/projection.spec.ts:274`) |
| `B07` | first-token latency accrued | `ttftMs` grows by `max(0, firstToken − startTime)` and `ttftSteps` by 1, so the average latency denominator moves with it | `if (firstToken !== null)` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:150` | `step/start` at 1000, first delta at 1800 → `ttftMs` 800, `ttftSteps` 1 | `firstToken` prefers the latched boundary and otherwise the message's own stream (`projection.ts:142`) |
| `B08` | malformed usage ignored | a provider report that is not a finite non-negative number yields no decode wall time and no output tokens for that step | `return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:103` | `usage: { inputTokens: 1, outputTokens: -5 }` on the closing message | non-number, `NaN`, and negative all read as unreported; the local call site is `projection.ts:153`; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:330` |
| `B09` | decode time accrued | `decodeMs` grows by `max(0, time − firstToken)` and `decodeTokens` by the provider's output tokens | `if (outputTokens !== null)` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:154` | first token at 1800, message at 4800, `outputTokens: 60` → `decodeMs` 3000, `decodeTokens` 60 | reads `B08`'s result, so both a first token and a valid report are required; same config block as `B08` |
| `B10` | matched tool pair | `toolMs` grows by `max(0, result.time − call.time)` and that callId leaves `pendingCalls` | `case 'tool/result': {` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:163` | `tool/call` `a` at 1100, `tool/result` for `a` at 1600 → `toolMs` 500 | pairs by id, not adjacency; the dispatch time comes from `case 'tool/call':` (`projection.ts:161`), which moves no figure |
| `B11` | unmatched tool result | a result with no recorded call is ignored: same reference, `toolMs` unchanged and free of `NaN` | `if (dispatched === undefined) return state` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:170` | `tool/result` for callId `toString` with no preceding `tool/call` | `Object.hasOwn` at `projection.ts:169` is what makes a prototype name read as absent; crash recovery emits such results; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:309` |
| `B12` | step counted | `steps` increments once per `step/end`, whatever closed the step (completed, failed, cancelled, max-tokens) | `case 'step/end':` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:176` | aborted turn: `step/start` then `step/end`, no `assistant/message` → `steps: 1` | always increments (`projection.ts:180`); the choice of `step/end` over `assistant/message` is the package's central decision (`projection.ts:6`) |
| `B13` | turn counted once | `turns` increments only when the closing step's turn is newer than the last counted one | `state.lastTurn === event.data.turn ? state.turns : state.turns + 1` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:179` | two steps closed in turn 1 → `turns: 1`; the first step of turn 2 → `turns: 2` | a single `lastTurn` slot, so host turn numbers must stay monotonic (`projection.ts:52`) |
| `B14` | leftover tool calls pruned | `turn/end` clears `pendingCalls`, so a result arriving afterwards cannot pair; with nothing pending the same reference is returned and the feed stays silent | `return Object.keys(state.pendingCalls).length === 0 ? state : { ...state, pendingCalls: {} }` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:188` | `tool/call` with no result, then `turn/end` with `reason.kind: 'aborted'` | bounds persisted state; pinned at `vendor/dsh-harness/packages/session/session-stats/tests/projection.spec.ts:299` |
| `B15` | every other event | no figure changes, the same state reference is returned, and no change notification reaches the caller | `default:` | `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:189` | `user/message`, `turn/start`, `llm/retry` | the fold's default path; the registry gates the change feed on `Object.is`, as noted at `projection.ts:125` |

The all-zero value is not a branch but the initial value of every entry point above: `init` (`vendor/dsh-harness/packages/session/session-stats/src/projection.ts:111`) returns the eight totals at 0, so a fresh session serves zeros rather than a missing key. Arms not given a row of their own: `case 'tool/call':` (`projection.ts:161`) records a dispatch time and notifies the feed without moving a figure, documented under `B10`; `case 'step/start':` has its own row because its notification is pinned by a regression test.

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml: '- name: @deepseek-ai/dsh-session-stats'"])
  P1{"export const inject = ['sessionProjections']<br/>vendor/dsh-harness/packages/session/session-stats/src/index.ts:20"}
  E2["ctx.sessionProjections.register(sessionStatsProjectionDefinition)"]
  S{"event.type"}
  E1 --> P1
  P1 -- "no registry" --> B01["B01 fiber pending, no sessionStats key"]
  P1 -- "registry present" --> E2
  E2 --> S
  S -- "step/start" --> B02["B02 boundary opened, figures unchanged"]
  S -- "assistant/attempt" --> P3{"if (open === null || open.turn !== event.data.turn || open.step !== event.data.step) return state<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:134"}
  P3 -- "true" --> B03["B03 stale attempt ignored"]
  P3 -- "false" --> P4{"if (open.firstTokenTime !== null || first === null) return state<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:136"}
  P4 -- "true" --> B04["B04 first token latched, retry cannot move it"]
  P4 -- "false" --> N1["first token recorded on the open boundary"]
  S -- "assistant/message" --> P5{"if (open === null || open.turn !== event.data.turn || open.step !== event.data.step) return state<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:141"}
  P5 -- "true" --> B05["B05 duplicate or late message ignored"]
  P5 -- "false" --> P7{"if (firstToken !== null)<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:150"}
  P7 -- "false" --> B06["B06 step closes, llmMs only, untimed"]
  P7 -- "true" --> B07["B07 ttftMs and ttftSteps accrue"]
  P7 -- "true" --> P8{"return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:103"}
  P8 -- "null" --> B08["B08 malformed usage, no decode"]
  P8 -- "number" --> B09["B09 decodeMs and decodeTokens accrue"]
  S -- "tool/result" --> P10{"if (dispatched === undefined) return state<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:170"}
  P10 -- "true" --> B11["B11 unmatched result ignored"]
  P10 -- "false" --> B10["B10 toolMs accrues for that callId"]
  S -- "step/end" --> P12{"case 'step/end':<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:176"}
  P12 -- "always" --> B12["B12 steps increments"]
  P12 --> P13{"state.lastTurn === event.data.turn ? state.turns : state.turns + 1<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:179"}
  P13 -- "new turn" --> B13["B13 turns increments"]
  S -- "turn/end" --> P14{"return Object.keys(state.pendingCalls).length === 0 ? state : { ...state, pendingCalls: {} }<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:188"}
  P14 --> B14["B14 pending calls pruned"]
  S -- "no case matches" --> P15{"default:<br/>vendor/dsh-harness/packages/session/session-stats/src/projection.ts:189"}
  P15 --> B15["B15 same reference, feed silent"]
```

## Invariants and traps

- Registration is an effect of the mounting fiber, never a module-level cache: `apply` awaits `register` and the registry turns it into a disposable effect — enforced at `vendor/dsh-harness/packages/session/session-stats/src/index.ts:29`; disposal must remove the key (`tests/projection.spec.ts:139`).
- `apply` must stay pure, reference-preserving, and JSON-serialisable. Returning a fresh object for an event that changes no figure breaks the change feed's `Object.is` gate and makes the notification stream a function of event volume, not figure change — `vendor/dsh-harness/packages/session/session-stats/src/projection.ts:125`.
- State is persisted, so a new or renamed state field requires `stateVersion: 1` to move (`projection.ts:109`) together with `sessionStatsStateSchema` (`projection.ts:83`); the registry refuses to share a key across differing `stateVersion` values and re-validates cached rows after its `ver` gate.
- The wire view is a strict subset of the state: `sessionStatsSchema` is `.strict()` (`projection.ts:75`) and the view lists exactly the eight totals (`projection.ts:195`). A total added to `view` but not to that schema is rejected at the value boundary rather than served.
- `pendingCalls` must be read through `Object.hasOwn` (`projection.ts:169`). A provider-minted callId such as `constructor` or `toString` otherwise resolves an inherited function, folding `NaN` into `toolMs` and failing the non-negative value schema.
- Every elapsed time is clamped with `Math.max(0, …)` (`projection.ts:147`, `:151`, `:155`, `:174`). Event times can regress (out-of-order settlement, clock skew); an unclamped subtraction makes the non-negative schema reject the row instead of folding it.
- `step/end` is the counted step event, not `assistant/message` (`projection.ts:6`). Swapping it overcounts max-tokens usage-host messages and undercounts cancelled steps — both regressions are pinned at `tests/projection.spec.ts:103` and `:114`.
- `summary: false` (`projection.ts:205`) is the runtime half of the type-level mark `SessionProjectionSummaryExcluded` (`vendor/dsh-harness/packages/session/session-stats/src/types.ts:50`). `summaryKeys()` skips exactly the keys carrying that mark; the two must change together or the served key set and the client view type disagree.
- Clients read the figure through the snapshot and change feed, not through a session-list row; the reference consumer selects the value and falls back wholesale to its window fold — `vendor/dsh-harness/packages/client/ui-chat/src/client/chat/StatsPills.tsx:168`.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/session/session-stats/tests/projection.spec.ts   # fold, wall-time math, registry drive
pnpm vitest run packages/session/session-stats/tests                    # adds loader-composition.spec.ts
pnpm run typecheck                                                       # projection-key declaration merging across both faces
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` hold the README translations (`README.md`, `README.zh.md`) and `tests/` holds the two specs; neither is a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-stats`
<!-- study:end -->
