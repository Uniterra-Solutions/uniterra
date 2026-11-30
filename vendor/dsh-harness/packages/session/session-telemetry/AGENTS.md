# session-telemetry

<!-- study:begin -->
## Scope

This package is the seam between a session's canonical event log and a reporting backend. A backend plugin extends `SessionTelemetryBackend` to register `ctx.sessionTelemetry`, then composes a `SessionTelemetryCoordinator` that decides *which* session events become outbound records (live firehose, or canonical-log replay on request, with a persisted handoff window), builds one `SessionTelemetryRecord` per event plus two ops-only signals (`shutdown`, `agent-error`), and hands each record through the `session-telemetry/record` waterfall before a synchronous, contained `emit`. What happens after `emit` — batching, retry, queueing, loss — belongs to the backend and is deliberately not modelled here. The canonical session log is never written or rewritten; redaction shapes only the exported copy.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported `Service` class (capture seam) | `class MyBackend extends SessionTelemetryBackend { constructor(ctx) { super(ctx, 'sessionTelemetry') } }` | `vendor/dsh-harness/packages/session/session-telemetry/src/index.ts:148` |
| exported coordinator (capture side) | `new SessionTelemetryCoordinator(ctx, backend, { capture, includeHistory })` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:75` |
| waterfall extension point for deployments | `ctx.on('session-telemetry/record', (record, next) => …)` | `vendor/dsh-harness/packages/session/session-telemetry/src/index.ts:44` |
| explicit replay (on-demand callers) | `coordinator.captureSession(session, throughSeq?)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:151` |
| backend contract | `backend.emit(record)` / `flush?()` / `shutdown()` | `vendor/dsh-harness/packages/session/session-telemetry/src/index.ts:108` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | live capture (default) | backend receives an adoption replay of every already-live session, one ledger record per later `session/event`, `flush` hints, `disposed`/teardown `shutdown` ops records, and `agent-error` ops records | `(options.capture ?? 'live') === 'live'` + config `SessionTelemetryCaptureOptions.capture` default `'live'` (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:34`) | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:92` | `new SessionTelemetryCoordinator(inner, backend)` with no options; `session.append('turn/start', { turn: 1 })` arrives as one ledger record | default |
| `B02` | on-demand capture | no continuous listeners: backend sees records only after an explicit `captureSession`, and never `flush` hints or ops records (not even at dispose) | `capture: 'on-demand',` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:220`), the other arm of the `capture` option (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:92`) | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:92` | OTel backend composition; `backend.records` stays `[]` across `session/flush`, `agent/error`, and `fiber.dispose()` | cross: `dsh-session-telemetry-otel` selects it |
| `B03` | resume after the handoff cursor | replay starts after the highest `seq` already handed to a backend; re-adopting or re-capturing the same object hands only new events | `const cursor = handoffCursor.get(session)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:153` | `captureSession(s)` twice on one `Session` object: the second call hands only the events appended in between | `??` short-circuits on a hit; cursor is scoped to the `Session` object |
| `B04` | replay from seq 0 | the inherited/restored prefix is handed over too, starting at the first canonical event | `this.options.includeHistory === true \|\| start === 0` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:154` | `includeHistory: true` on a seeded fork: parent-owned leading events arrive before the child's own | `includeHistory` defaults `false` (`.../coordinator.ts:36`) |
| `B05` | replay after `firstLifecycleSeq` (default window) | the stored prefix is withheld; a restored session exports only its current-lifecycle events | `SessionSeq(start - 1)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:154` | restored post-migration Session captured with default options: no stored turn re-exported | default; `start` is `session.firstLifecycleSeq`, owned by `dsh-session` |
| `B06` | boundary-truncated replay | records stop at the requested sequence, inclusively; later events stay queued for the next call | `throughSeq !== undefined && event.seq > throughSeq` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:159` | `captureSession(s, firstBoundary)` hands exactly seq 0..2 although 4 events exist | the `break`, not a filter: nothing past the boundary is copied |
| `B07` | second adoption is a no-op | no replayed prefix and no duplicate records for an object this fiber already adopted | `this.adopted.has(session)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:174` | `session/created` reaching the coordinator after the constructor sweep already adopted the same object | the guard `return`s before `this.adopted.add`/`captureSession` |
| `B08` | shutdown marker at the session's own edge | one `channel: 'ops'`, `telemetry.op: 'shutdown'` record for an adopted session, then it is retired from the adopted set | `!this.adopted.delete(session)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:100` | `session/disposed` for a session this fiber adopted | `delete` is `false` for a never-adopted session (vetoed `session/created`) → `return`, no marker |
| `B09` | teardown sweep of survivors | one `shutdown` ops record per session still adopted when the fiber disposes, emitted before `backend.shutdown()` is awaited | `for (const session of this.adopted)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:128` | `fiber.dispose()` with one live session: `shutdown` record precedes `backend.shutdown` in the backend call log | runs inside `ctx.effect` teardown (`.../coordinator.ts:125`) |
| `B10` | flush hint, adopted sessions only | `backend.flush?()` is called once per turn-end boundary, and only for sessions this fiber adopted | `this.adopted.has(session)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:217` | `ctx.parallel('session/flush', adopted)` calls `flush`; the same for a `Session` never adopted does not | returns `void`: the awaited parallel never waits on backend work |
| `B11` | failed tool result is an error | ledger record for that event carries `severity: 'error'` | `event.data.message.isError === true` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:273` | `tool/result` whose `message.isError` is `true` | arm of the `case 'tool/result'` discriminator (`.../coordinator.ts:272`) |
| `B12` | errored turn is an error | ledger record for that `turn/end` carries `severity: 'error'` | `event.data.reason.kind === 'error'` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:275` | `turn/end` with `reason: { kind: 'error' }` | arm of `case 'turn/end'` (`.../coordinator.ts:274`) |
| `B13` | every other event is info | severity `info`, body unchanged, including plugin-merged event types this package never heard of | `default:` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:276` | a plugin-merged `foo/custom` event | default; documented merge-extensible fall-through, no `assertNever` |
| `B14` | agent-error ops record | one `channel: 'ops'`, `telemetry.op: 'agent-error'`, `severity: 'error'` record with `session.id`, `agent.id`, `error.name`, `turn`, `step` and body `{ name, message }` | `ctx.on('agent/error', ({ agent, turn, step, error }) => {` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:116` | `ctx.emit('agent/error', { agent, turn: 3, step: 2, error })` | no ledger cursor advance: the record carries no `seq` (`.../coordinator.ts:212`) |
| `B15` | redaction waterfall | with no listener the record reaches the backend byte-for-byte as captured; a listener returning a value replaces it; a throwing listener withholds just that record | `this.ctx.waterfall('session-telemetry/record', record, () => record)` | `vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:206` | a listener returning `{ ...next(), body: { scrubbed: true } }` changes only the exported copy; `throw` drops the record (`.../tests/telemetry.spec.ts:146`) | ships no rules; runs inside `contain`, so a throw never reaches the agent loop |

Excluded, with the reason each fails the observability test: the warn on a rejected `backend.shutdown()` (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:136`) and the warn inside `contain` (`.../coordinator.ts:250`) change only log lines — teardown and later listeners proceed identically; `error instanceof Error ? … : new Error(String(error))` (`.../coordinator.ts:286`) normalizes the ops-record `name`/`message` text but creates no different record layout; the optional `session.cwd` / `session.parent_id` / `session.seed_length` attributes (`.../coordinator.ts:299`, `:300`, `:303`) are presence flags on one already-listed record, not decisions a caller branches on.

## Selection paths

```mermaid
flowchart TD
  E1(["new SessionTelemetryCoordinator(ctx, backend, options)"])
  E1 --> P1{"(options.capture ?? 'live') === 'live'<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:92"}
  P1 -- "yes (default)" --> B01["B01 live capture: listeners + adoption sweep"]
  P1 -- "no" --> B02["B02 on-demand capture: no listeners, no ops records"]

  E2(["session/created → adopt(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:93"])
  E2 --> P2{"this.adopted.has(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:174"}
  P2 -- "yes" --> B07["B07 second adoption is a no-op"]
  P2 -- "no" --> N1(["captureSession(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:176"])
  N1 --> P3{"const cursor = handoffCursor.get(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:153"}
  P3 -- "hit" --> B03["B03 resume after handed-off seq"]
  P3 -- "miss" --> P4{"this.options.includeHistory === true || start === 0<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:154"}
  P4 -- "yes" --> B04["B04 replay from seq 0"]
  P4 -- "no (default)" --> B05["B05 replay after firstLifecycleSeq"]
  N1 -. "each replayed event" .-> P5{"throughSeq !== undefined && event.seq > throughSeq<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:159"}
  P5 -- "yes" --> B06["B06 stop at throughSeq"]

  E4(["session/event → captureEvent<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:104"])
  E4 --> P6{"case 'tool/result' / case 'turn/end' / default:<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:272"}
  P6 -- "tool/result" --> P7{"event.data.message.isError === true<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:273"}
  P7 -- "true" --> B11["B11 severity error"]
  P6 -- "turn/end" --> P8{"event.data.reason.kind === 'error'<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:275"}
  P8 -- "true" --> B12["B12 severity error"]
  P6 -- "default:" --> B13["B13 severity info"]

  E5(["captureEvent / relayAgentError / shutdownRecord → redact(record)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:205"])
  E5 --> P9{"this.ctx.waterfall('session-telemetry/record', record, () => record)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:206"}
  P9 -- "no listener mounted" --> B15["B15 record passes through unchanged"]
  P9 -- "listener mounted" --> N2(["listener's return value replaces the record; a throw withholds it"])

  E6(["session/disposed(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:98"])
  E6 --> P10{"!this.adopted.delete(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:100"}
  P10 -- "false (was adopted)" --> B08["B08 shutdown ops record, session retired"]
  P10 -- "true (never adopted)" --> N3(["return: no marker"])

  E7(["fiber dispose → ctx.effect teardown<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:125"])
  E7 --> P11{"for (const session of this.adopted)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:128"}
  P11 -- "each survivor" --> B09["B09 shutdown ops record before backend.shutdown()"]

  E8(["session/flush(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:111"])
  E8 --> P12{"this.adopted.has(session)<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:217"}
  P12 -- "yes" --> B10["B10 backend.flush?() hint"]
  P12 -- "no" --> N4(["no hint forwarded"])

  E9(["ctx.emit('agent/error', { agent, turn, step, error })<br/>vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:116"])
  E9 --> B14["B14 agent-error ops record, severity error"]
```

## Invariants and traps

- Redaction runs once, at capture, after the deep copy: `body: structuredClone(data)` (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:191`) then the waterfall (`.../coordinator.ts:206`). A listener that mutates `record.body` in place therefore edits only the exported copy — the canonical log is never appended to from this package, and the mutation is not undone for later listeners on the same record.
- The handoff cursor advances only after the backend accepts the record (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:211-212`). A throwing `emit` leaves the cursor unadvanced, so that event is re-handed on the next capture: delivery is at-least-once, and receivers dedupe on `(session.id, session.format_version, event.seq)`.
- `handoffCursor` is a module-scope `WeakMap<Session, SessionSeqCursor>` (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:58`) keyed by the `Session` object, not by session id. A fresh `Session` object for the same id has no entry and re-hands its whole window; keying by id instead would silently suppress a legitimate replay.
- Every listener body runs inside `contain` (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:246-252`) because cordis `emit` is stop-on-throw: a throwing backend or waterfall must not starve subscribers registered after this plugin. The cost is that such a record is lost after one `logger.warn`.
- A `session/disposed` marker exists only for sessions this fiber adopted (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:100`). A session whose `session/created` was vetoed by an earlier listener still gets the store's paired disposal, and the coordinator correctly emits nothing.
- The `session/flush` relay returns `void` and does not await the backend (`vendor/dsh-harness/packages/session/session-telemetry/src/coordinator.ts:111-115`, `:217`): the loop awaits that parallel at turn end, so awaiting SDK work here would put backend latency on the turn.
- The capture window starts at `session.firstLifecycleSeq` / `session.inheritedEventCount`, both owned by `dsh-session` (`vendor/dsh-harness/packages/core/session/src/index.ts:604`, `:724`) — cross: a change to how a fork or restore cuts its lifecycle moves this package's replay boundary without any edit here.
- One backend per context is a cordis `Service` property, not a check in this code: `super(ctx, 'sessionTelemetry')` (`vendor/dsh-harness/packages/session/session-telemetry/src/index.ts:150`) makes a duplicate load throw.
- `sharing` is a deployment mode, not a delivery receipt (`vendor/dsh-harness/packages/session/session-telemetry/src/index.ts:140`), and `emit` is a non-blocking enqueue by contract (`.../src/index.ts:108`) — neither is enforced here; a backend that blocks or lies is invisible to the coordinator.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/session/session-telemetry/tests
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling provider `packages/session/session-telemetry-otel` composes this coordinator and owns only delivery.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-telemetry`
<!-- study:end -->
