# @deepseek-ai/dsh-session

<!-- study:begin -->
## Scope

Callers get an event-sourced session: an append-only, lossless-JSON event log per session, plus the derived
model-visible message history (`surface`) folded from that log, fork/replay construction from an exact event
prefix, synthetic tail repair for interrupted and forked logs, and an in-memory store (`ctx.sessions`) that owns
session lifecycle events and the awaited durability checkpoint. Persistence is deliberately absent — a backend
plugin subscribes to `session/event`, buffers, and drains on `session/flush`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `SessionStore` service | `ctx.sessions.create(id?, options?)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1206` |
| publish transaction | `ctx.sessions.prepare(…)` then `.enter(session)` then `.announce(session)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1238` |
| `Session.append` (one event) | `session.append('user/message', data, { surfaceOp: 'append' })` | `vendor/dsh-harness/packages/core/session/src/index.ts:853` |
| `Session.append` (batch) | `session.append([[type, data], …])` | `vendor/dsh-harness/packages/core/session/src/index.ts:858` |
| `Session.deriveMessages` | `session.deriveMessages()` | `vendor/dsh-harness/packages/core/session/src/index.ts:1079` |
| `Session.requestHeader` / `requestContext` / `toolHistory` | `session.requestHeader()` | `vendor/dsh-harness/packages/core/session/src/index.ts:1007` |
| durability checkpoint | `await ctx.sessions.flush(session)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1422` |
| fork | `ctx.sessions.fork(source, boundary?, childSessionId?)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1483` |
| plugin record write/read | `appendPluginRecord(session, 'plugin:ns/name', data)` | `vendor/dsh-harness/packages/core/session/src/index.ts:498` |
| message-projection registry | `ctx.sessions.registerMessageProjection({ type, project })` | `vendor/dsh-harness/packages/core/session/src/index.ts:1161` |
| crash repair | `interruptedTurnClosers(events)` / `openTurnClosers(events, cause)` | `vendor/dsh-harness/packages/core/session/src/repair.ts:209` |
| fork-seed builder | `buildForkSeed(events, boundary)` | `vendor/dsh-harness/packages/core/session/src/fork.ts:21` |
| offline surface fold | `foldSurface(events, projections)` / `deriveEventMessage(event)` | `vendor/dsh-harness/packages/core/session/src/surface.ts:600` |
| events | `ctx.on('session/created' \| 'session/disposed' \| 'session/event' \| 'session/flush', …)` | `vendor/dsh-harness/packages/core/session/src/index.ts:56` |
| unpublished ownership | `SessionPreparation.create(session)` under `using` | `vendor/dsh-harness/packages/core/session/src/preparation.ts:39` |
| storage seq-range codec | `encodeSeqRanges` / `decodeSeqRanges(value, maxEntries)` | `vendor/dsh-harness/packages/core/session/src/seq-ranges.ts:37` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | fresh session | entered + announced session with a synthesized header (`version: 4`, `isSeeded: false`, `createdAt` = now); appends enabled | `case undefined:` — the `eventState` switch arm reached when `prepare`/`create` gets no `eventState` | `vendor/dsh-harness/packages/core/session/src/index.ts:1263` | `ctx.sessions.create()` | default |
| `B02` | adopted restore | seed events adopted without copy or freeze (`fromRestore`), entry attached as unentered/read-only | `case 'detached':` | `vendor/dsh-harness/packages/core/session/src/index.ts:1250` | `ctx.sessions.prepare(id, { eventState: 'shared-frozen', seed, meta, inheritedEventCount })` | cross: persistence backend owns the events |
| `B03` | surface tail append | node appended to the surface tail; `deriveMessages()` includes it; `replaceGeneration` unchanged | `if (op === 'append') return op` | `vendor/dsh-harness/packages/core/session/src/surface.ts:319` | `session.append('user/message', msg, { surfaceOp: 'append' })` | default surface path |
| `B04` | missing surface marker | throw before the log changes: `surface-eligible and requires a surfaceOp marker` | `if (op === undefined)` | `vendor/dsh-harness/packages/core/session/src/surface.ts:316` | `session.append('user/message', msg)` from restored/plugin JSON | compiler already rejects it for typed callers |
| `B05` | log-only event | event enters the log and `session/event`, never the surface or derived history; carrying `surfaceOp`/`sourceEventSeqs` throws | `if (!isSurfaceEligibleType(event.type))` | `vendor/dsh-harness/packages/core/session/src/surface.ts:304` | `session.append('turn/start', { turn: 1 })` | |
| `B06` | batch append | every member committed before any observer runs; `session.seq`/`session.surface` show the whole batch; empty array records nothing | `if (typeof type !== 'string')` | `vendor/dsh-harness/packages/core/session/src/index.ts:863` | `session.append([['step/start', { turn: 1, step: 1 }], ['user/message', msg, { surfaceOp: 'append' }]])` | empty batch `return []` at `index.ts:881` |
| `B07` | range replacement | nodes `startSeq..endSeq` removed and the new node takes the first removed position; `deriveMessages()` rebuilds; `contentGeneration` bumps | `op['op'] === 'replace'` | `vendor/dsh-harness/packages/core/session/src/surface.ts:296` | compaction summary replacing seqs 3..9 | cross: `dsh-compaction` is the producer |
| `B08` | uncited shadowed node | throw `sourceEventSeqs must include every shadowed surface node` | `if (missing.length > 0)` | `vendor/dsh-harness/packages/core/session/src/surface.ts:362` | replacement over 3..9 citing only 3..7 | also node-0 system-prompt protection `surface.ts:501`, content-only tool/result rewrite `surface.ts:479` |
| `B09` | projection event without interpreter | append or restore throws `requires a message projection; load its owning plugin` | `if (MESSAGE_PROJECTION_EVENT_TYPES.has(event.type))` | `vendor/dsh-harness/packages/core/session/src/surface.ts:535` | `session.append('image/offload', …)` with no registered projection | cross: owning plugin registers at `index.ts:1161` |
| `B10` | content-less message | empty-content `system/message`, `developer/message`, or `assistant/message` contributes no wire message; node stays on the surface | `if (event.data.message.content.length === 0) return null` | `vendor/dsh-harness/packages/core/session/src/surface.ts:141` | max-tokens step logging usage only | `deriveMessages` skips null projections at `index.ts:1096` |
| `B11` | fork cut | forks through the given inclusive seq; omitted boundary cuts at the source's last event; empty source yields an empty child | `if (requestedBoundary !== undefined)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1507` | `ctx.sessions.fork(src)` vs `ctx.sessions.fork(src, SessionSeq(12))` | seed adds `session/end-seed {inherited:true}` plus forked closers (`fork.ts:29`); out-of-range boundary throws `INVALID_BOUNDARY` (`index.ts:1519`) |
| `B12` | non-live fork source | rejection code `SESSION_NOT_LIVE`; unknown id gives `SESSION_NOT_FOUND`, taken child id `SESSION_ALREADY_EXISTS` | `if (live !== source)` | `vendor/dsh-harness/packages/core/session/src/index.ts:1548` | `ctx.sessions.fork(staleDetachedSession)` | error kinds are `SessionForkError.code` |
| `B13` | balanced log repair | no synthetic events returned; an open tail gets error tool results, then `step/end`, then `turn/end` with the cause | `if (openTurn === null \|\| last === undefined) return []` | `vendor/dsh-harness/packages/core/session/src/repair.ts:83` | `interruptedTurnClosers(load())` on a log ending in `turn/end` | default; recovered calls carry `TOOL_OUTCOME_UNKNOWN` vs `TOOL_NOT_STARTED` (`repair.ts:167`) |
| `B14` | flush outcome | resolves `true` when at least one durability listener ran, `false` when none; a listener rejection rejects after all settle | `if (failure !== undefined) throw failure.reason` | `vendor/dsh-harness/packages/core/session/src/index.ts:1437` | `await ctx.sessions.flush(session)` with no persistence plugin installed | `return callbacks.length > 0` at `index.ts:1438` |
| `B15` | non-plugin record name | throw `plugin record type "…" must be "plugin:" followed by lowercase slash-separated segments` | `if (!isPluginRecordType(type))` | `vendor/dsh-harness/packages/core/session/src/index.ts:464` | `appendPluginRecord(s, 'my/state', {})` | accepted records commit `ignorable: true` (`index.ts:941`) and stay off the surface; read back via `pluginRecordOf` (`index.ts:514`) |

Excluded, because they change no caller-observable value: the derived-message cache reset
(`if (generation !== this.derivedGeneration)`, `vendor/dsh-harness/packages/core/session/src/index.ts:1083`) returns
the same messages; the fold cursors behind `requestHeader()`/`requestContext()`/`toolHistory()` are caches whose
default `undefined` is stated below; the range-pair packing (`if (end - start >= 2)`,
`vendor/dsh-harness/packages/core/session/src/seq-ranges.ts:24`) is lossless and expands back; the tool-history
fallback `if (this.active.length !== this.available.size …)` (`tool-history.ts:70`) only narrows `updates` for logs
whose header and available names already disagree.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.sessions.create / prepare / fork"])
  E2(["session.append(type, data, opts?)"])
  E3(["ctx.sessions.flush(session)"])
  E4(["openTurnClosers / interruptedTurnClosers"])
  E5(["appendPluginRecord(session, type, data)"])
  E6(["session.deriveMessages()"])

  P1{"case undefined:<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1263"}
  B01["B01 fresh session"]
  P2{"case 'detached':<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1250"}
  B02["B02 adopted restore"]

  P4{"if (op === undefined)<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:316"}
  B04["B04 missing surface marker"]
  P3{"if (op === 'append') return op<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:319"}
  B03["B03 surface tail append"]
  P7{"op['op'] === 'replace'<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:296"}
  P8{"if (missing.length > 0)<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:362"}
  B07["B07 range replacement"]
  B08["B08 uncited shadowed node"]
  P5{"if (!isSurfaceEligibleType(event.type))<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:304"}
  B05["B05 log-only event"]
  P6{"if (typeof type !== 'string')<br/>vendor/dsh-harness/packages/core/session/src/index.ts:863"}
  B06["B06 batch append"]
  P9{"if (MESSAGE_PROJECTION_EVENT_TYPES.has(event.type))<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:535"}
  B09["B09 projection event without interpreter"]
  P10{"if (event.data.message.content.length === 0) return null<br/>vendor/dsh-harness/packages/core/session/src/surface.ts:141"}
  B10["B10 content-less message"]

  P11{"if (requestedBoundary !== undefined)<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1507"}
  B11["B11 fork cut"]
  P12{"if (live !== source)<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1548"}
  B12["B12 non-live fork source"]

  P13{"if (openTurn === null &#124;&#124; last === undefined) return []<br/>vendor/dsh-harness/packages/core/session/src/repair.ts:83"}
  B13["B13 balanced log repair"]
  P14{"if (failure !== undefined)<br/>vendor/dsh-harness/packages/core/session/src/index.ts:1437"}
  B14["B14 flush outcome"]
  P15{"if (!isPluginRecordType(type))<br/>vendor/dsh-harness/packages/core/session/src/index.ts:464"}
  B15["B15 non-plugin record name"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  E1 --> P11
  P11 -- "yes" --> B11
  E1 --> P12
  P12 -- "yes" --> B12

  E2 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P5
  P5 -- "no" --> P4
  P4 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P7
  P7 -- "yes" --> P8
  P8 -- "no" --> B07
  P8 -- "yes" --> B08
  E2 --> P9
  P9 -- "yes" --> B09

  E6 --> P10
  P10 -- "yes" --> B10

  E4 --> P13
  P13 -- "yes" --> B13
  E3 --> P14
  P14 -- "yes" --> B14
  E5 --> P15
  P15 -- "yes" --> B15
```

## Invariants and traps

- The next event's seq is always the log length (`get seq()`, `vendor/dsh-harness/packages/core/session/src/index.ts:791`); a seed must be contiguous from 0 or the whole seed rejects (`vendor/dsh-harness/packages/core/session/src/index.ts:686`).
- The event envelope is closed: only `type`, `seq`, `time`, `data`, `surfaceOp`, `sourceEventSeqs`, `ignorable` (`vendor/dsh-harness/packages/core/session/src/index.ts:211`); one extra key rejects the event.
- `append` returns the frozen snapshot that entered the log, never the caller's object (`vendor/dsh-harness/packages/core/session/src/index.ts:833`; snapshot at `vendor/dsh-harness/packages/core/session/src/index.ts:529`), so mutating a returned payload throws instead of desynchronizing disk.
- `session/event` and `session/disposed` listeners are contained: a throw or rejection is logged and the append stays committed (`vendor/dsh-harness/packages/core/session/src/index.ts:404`). Only a synchronous throw inside `session/created` vetoes publication (`vendor/dsh-harness/packages/core/session/src/index.ts:1379`).
- Appends are refused until `session/created` completes, and a failed announcement can never be retried (`vendor/dsh-harness/packages/core/session/src/index.ts:1369`); a detach requested mid-dispatch is deferred to the unwinding publication (`vendor/dsh-harness/packages/core/session/src/index.ts:1337`).
- Model-visible ⟺ logged: derived history is exactly the surface nodes (`vendor/dsh-harness/packages/core/session/src/index.ts:1088`), so an event appended without `surfaceOp` can never reach a model request. A reader meeting an unrecognized event type must refuse the log unless the event carries `ignorable: true` — expected of the persistence reader, not enforced here (`vendor/dsh-harness/packages/core/session/src/known-event-types.ts:8`; `vendor/dsh-harness/packages/core/session/src/types.ts:516`).
- `isSeeded` without a seed, without an inherited count, or with a count above the log is rejected (`vendor/dsh-harness/packages/core/session/src/index.ts:702`), and the constructor itself appends the tagged inherited `session/end-seed` marker (`vendor/dsh-harness/packages/core/session/src/index.ts:728`) — that marker consumes the seq documented as `firstLiveSeq`, it is not caller-written.
- Surface node 0 is the protected system prompt: rewriting it requires a `system/message` over exactly that node (`vendor/dsh-harness/packages/core/session/src/surface.ts:501`), and a `tool/result` replacement may change only `content` (`vendor/dsh-harness/packages/core/session/src/surface.ts:479`).
- `ctx.sessions.flush` is the one flush spelling because it dispatches with the carrier captured at `enter` (`vendor/dsh-harness/packages/core/session/src/index.ts:1409`); a raw `ctx.parallel('session/flush', …)` bypasses the session's owner scope.
- One projection per event type (`vendor/dsh-harness/packages/core/session/src/index.ts:1162`); disposing the owning plugin makes later derivation of an already-restored session throw (`vendor/dsh-harness/packages/core/session/src/surface.ts:752`), and the derived cache is rebuilt on any replacement or projection (`contentGeneration`).
- Folds are frozen on update (`vendor/dsh-harness/packages/core/session/src/index.ts:1013`), and canonical headers drop empty `tools` and empty `adapterDefaults` (`vendor/dsh-harness/packages/core/session/src/request-header.ts:25`); `requestHeader()` returns `undefined` before the first `request/header`, `requestContext()`/`toolHistory()` return `undefined`/empty history before their first event.
- Payload getters can detach the session while snapshots are read, so `publicationEntry()` is re-read after snapshotting (`vendor/dsh-harness/packages/core/session/src/index.ts:866`) — a plugin must not read caller state twice and expect the same answer.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/core/session/tests/surface.spec.ts
pnpm exec vitest run packages/core/session/tests/append.spec.ts packages/core/session/tests/session.spec.ts packages/core/session/tests/fork.spec.ts packages/core/session/tests/repair.spec.ts
pnpm run typecheck
```

The study itself ran none of these commands (read-only snapshot).

## Nested package roots

None — this directory is a leaf; `locale/` holds JSON message catalogs and `tests/` holds this package's specs, and neither owns an entry point of its own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/core/session`
<!-- study:end -->
