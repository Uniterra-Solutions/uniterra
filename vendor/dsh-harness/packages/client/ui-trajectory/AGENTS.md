# ui-trajectory

<!-- study:begin -->
## Scope

The Trajectory ledger: a browser plugin that adds one `conversation.view` tab next to the conversation, plus a
Host Remote service that lets that tab inspect tool result *values* without loading Session history. Callers
get two things — a view entry (`trajectory`, `order: 10`, its own `trajectory` snapshot target and a
`conversation.trajectory.images` slot) assembled from Conversation Nodes other packages register, and a live
`toolResults.watch` stream that reports a value only while the exact live `Session` instance still holds it.
The tab's key, order and locale label come from the registration; the ledger body comes from the
`TrajectorySnapshot` that the target builder folds out of registered contributions.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote stream `toolResults.watch` | `remote.toolResults.watch({ sessionId, seq }, signal)` (Typert `{ mode: 'stream' }`, namespace `toolResults`) | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:106` |
| Client plugin `apply` | `ctx.slots.register({ name: 'conversation.view', id: 'trajectory', order: 10, … }, TrajectoryView)` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:80` |
| Host service construction | `new SessionToolResults(ctx, config)`; `Config.maxResultsPerSession` default `1000` | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:34` |
| View target factory | `ctx.uiConversation.views.register(trajectoryViewDefinition)` (`target: 'trajectory'`) | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:319` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | result discarded | the value is never retained, so a stream for its seq reports only `available: false` | `if (result.isError \|\| session === undefined \|\| ctx.sessions.get(session.id) !== session) return` | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:47` | a tool call that fails (`isError: true`) | the third disjunct drops values for a reloaded Session with the same id — retention is per instance, not per id |
| `B02` | count eviction | the oldest retained key is dropped and its followers wake; that seq stops being addressable | `if (state.values.size <= config.maxResultsPerSession) return` — eviction runs when the size is **above** the limit (`z.natural().min(1).default(1000)`, `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:34`) | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:50` | the 1001st retained result in one Session | the boundary is the branch; eviction order is map insertion order, so re-anchoring (B03) protects a value |
| `B03` | re-anchor by durable seq | a value keyed by a tool-call id becomes keyed by the durable event `seq`; existing followers are notified with that seq | `const callId = event.type === 'tool/result' ? event.data.message.toolCallId` | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:58` | a committed `tool/result` event for a call whose value is still retained | the second arm is `event.type === 'tool/ptc-dispatch' ? event.data.subCallId` (`vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:59`); any other event type re-keys nothing |
| `B04` | session disposal | retained values are cleared, followers wake, and an open stream keeps reporting `available: false` | `ctx.on('session/disposed', (session) => {` | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:68` | the Session closes while the inspector stream is open | cold read stays unavailable after disposal; reopening a Session observes the new instance only |
| `B05` | stream default: unavailable frame | one `{ available: false }` frame is yielded, then the stream waits for a change | `yield value === undefined ? { available: false } : { available: true, value }` | `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:119` | `watch({ sessionId, seq })` for a seq already evicted, or for an archived Session | default; `available` exists so a stored JSON `null` is not mistaken for absence (`vendor/dsh-harness/packages/client/ui-trajectory/src/types.ts:11`) |
| `B06` | inject throws on unavailable Session | the tab cannot render for that binding: `inject` throws `ui-trajectory: session "<id>" is unavailable` | `if (session === undefined) {` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:89` | the view is bound to a session id that has left `ctx.sessions` | the error propagates through the slot inject, not into a rendered fallback |
| `B07` | image routed to the images slot | the record renders whatever contribution owns `conversation.trajectory.images`, else nothing | `{block.attachment !== undefined` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/TrajectoryTable.tsx:1280` | an assistant `image` block, or a file attachment with `attachment` set | default: with no registration the slot draws nothing, so images are omitted (declaration doc at `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-contract.ts:98`); non-attachment files fall back to a file icon at `vendor/dsh-harness/packages/client/ui-trajectory/src/client/TrajectoryTable.tsx:1281` |
| `B08` | AUTH failure redacted | the failure cell carries code `AUTH` and an **empty** message; the raw diagnostic stays only in the Session log | `if (code === 'AUTH') return { code, message: '' }` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-event-projection.ts:133` | a provider auth failure whose message echoed a credential | other codes keep `code` + `message`; a non-string message is `JSON.stringify`-ed (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-event-projection.ts:136`) |
| `B09` | turn error lands on the last assistant request | only the turn's last `purpose: 'assistant'` request row flips to `status: 'error'` with `error`/`errorCode`; compactions in the turn keep their status | `if (request.purpose === 'assistant') lastAssistantByTurn.set(request.turn, index)` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:132` | a `turn-end` carrying `error: 'provider failed'` after two assistant requests | `completedAt` is preserved when already set (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:142`); a turn with no assistant request is skipped at `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:137` |
| `B10` | interrupted compaction | a compaction still `running` when a `session-end` boundary arrives is rewritten to `status: 'error'` with `error: COMPACTION_INTERRUPTED_ERROR` | `if (request.purpose === 'compaction' && request.status === 'running')` | `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:105` | Session ends mid-compaction (user closes the window) | only the most recent still-running compaction per boundary is closed (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:110`–`:114`); `completedAt` becomes the boundary time |

Excluded because nothing caller-observable differs: the `ctx.logger.warn` sink for an unavailable inspector
(`vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:96`), the `WeakMap` memo of trajectory
sources (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:50`), the record-key encoding
(`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-virtual-rows.ts:38`), and the
`positions` lookup that only decides whether `apply` rebuilds contributions in place
(`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:180`).

## Selection paths

```mermaid
flowchart TD
  E1(["remote.toolResults.watch({ sessionId, seq }, signal)<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:106"])
  E1 --> P5{"value === undefined<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:119"}
  P5 -- "no" --> R1["tools/result listener<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:45"]
  P5 -- "yes" --> B05["B05 stream default: available:false"]
  R1 --> P1{"result.isError || session === undefined<br/>|| ctx.sessions.get(session.id) !== session<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:47"}
  P1 -- "true" --> B01["B01 result discarded"]
  P1 -- "false" --> P2{"state.values.size <= config.maxResultsPerSession<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:50"}
  P2 -- "false (over limit)" --> B02["B02 count eviction"]
  P2 -- "true" --> S1["session/event listener<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:57"]
  S1 --> P3{"event.type === 'tool/result' ? event.data.message.toolCallId<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:58"}
  P3 -- "matched" --> B03["B03 re-anchor by durable seq"]
  E1 --> D1["session/disposed listener<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:68"]
  D1 --> P4{"state === undefined<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:70"}
  P4 -- "false" --> B04["B04 session disposal clears values"]
  P4 -- "true" --> X1["nothing retained"]
```

```mermaid
flowchart TD
  E2(["slots.register({ name: 'conversation.view', id: 'trajectory' })<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:80"]) --> P6{"session === undefined<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:89"}
  P6 -- "true" --> B06["B06 inject throws"]
  P6 -- "false" --> P7["Trajectory ledger fold<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:318"]
  P7 --> P8{"block.attachment !== undefined<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/TrajectoryTable.tsx:1280"}
  P8 -- "true" --> B07["B07 image routed to images slot"]
  P7 --> P9{"request.purpose === 'assistant'<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:132"}
  P9 -- "true" --> B09["B09 turn error lands on last assistant request"]
  P7 --> P10{"request.purpose === 'compaction' && request.status === 'running'<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:105"}
  P10 -- "true" --> B10["B10 interrupted compaction"]
  P7 --> P12{"code === 'AUTH'<br/>vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-event-projection.ts:133"}
  P12 -- "true" --> B08["B08 AUTH failure redacted"]
```

## Invariants and traps

- **Retention is per `Session` instance, not per id.** `ctx.sessions.get(session.id) !== session` at
  `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:47` is what makes a cold read unavailable:
  values disappear when the exact instance leaves the registry or the Session is disposed
  (`vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:68`–`:74`). Keying `this.results` by id
  silently turns this into a cross-reload cache.
- **Values never enter Session history.** `SessionToolResultValue` is documented as live-only and is exported
  from `vendor/dsh-harness/packages/client/ui-trajectory/src/types.ts:5`; the ledger reads it through the stream,
  never from a projected node.
- **Re-anchoring moves a value to the tail of the map,** so it is the newest insertion for B02's eviction loop;
  that loop's `break` drops exactly one key per overflow
  (`vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:51`–`:55` and `:64`–`:65`). Dropping the
  `break` would evict a live value on every unrelated result.
- **The watch cursor must be re-created after each yield.** `update` is replaced with fresh resolvers at
  `vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts:121`; reusing the resolved promise stalls the
  stream instead of reporting the next change.
- **Locale dictionaries ride the plugin effect**
  (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:63`), and the tab label is the thunk
  `() => t('view.trajectory')` (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:85`), so a
  locale switch needs no re-registration.
- **The tab is a single `conversation.view` entry** with `id: 'trajectory'` and `order: 10`
  (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/index.ts:80`), and the same package owns the only
  `conversation.trajectory.images` declaration
  (`vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-contract.ts:103`). A second
  `single`-scope contribution to that slot fails at load; with none, images are simply not drawn.
- **A fold may not reorder durable nodes by arrival.** `finalized.sort((left, right) => left.seq - right.seq)` at
  `vendor/dsh-harness/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts:280` is what keeps
  the ledger log-ordered after `apply` upserts; dropping it makes upsert order the display order.

## Verify

Run from `vendor/dsh-harness`; the package's specs live in `tests/` (never under `src/`).

```
pnpm vitest run packages/client/ui-trajectory/tests          # this unit only
pnpm run test:gui                                            # client ladder rung 1 (inner loop)
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf. `vendor/dsh-harness/packages/client/ui-trajectory/locale/` holds JSON
dictionaries only and owns no entry point; the browser half is
`vendor/dsh-harness/packages/client/ui-trajectory/src/client/` and the Host half is
`vendor/dsh-harness/packages/client/ui-trajectory/src/index.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-trajectory`
<!-- study:end -->
