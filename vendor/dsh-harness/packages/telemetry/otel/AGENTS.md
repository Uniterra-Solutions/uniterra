<!-- study:begin -->
# @deepseek-ai/dsh-otel

## Scope

The `otel` Cordis service builds **two independent OTLP log channels per consumer**: an ordinary-event channel (SDK count batching) and a byte-bounded Session-log channel (one complete event per record, never truncated). Callers get back a channel object they own and must dispose; the package itself mounts no provider, opens no socket, and applies no collection, authorization, redaction, or identity policy — those belong to the adapters `packages/session/session-telemetry-otel` and `packages/host/product-telemetry-otel`. What callers observe: accepted records leave as OTLP JSON over HTTP; rejected records are reported through `onFailure` and dropped; `shutdown()` settles the transport.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `otel` | `ctx.plugin(OTel)` (base bundle mounts it), then `ctx.otel` | `vendor/dsh-harness/packages/telemetry/otel/src/index.ts:13` |
| Ordinary-event channel factory | `ctx.otel.createEventReporter(options)` | `vendor/dsh-harness/packages/telemetry/otel/src/index.ts:22` |
| Session-log channel factory | `ctx.otel.createSessionLogReporter(options)` | `vendor/dsh-harness/packages/telemetry/otel/src/index.ts:30` |
| Ordinary event emit | `reporter.emit({ eventName, body, timestamp })` | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:73` |
| Ordinary channel shutdown | `reporter.shutdown(signal?)` | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:83` |
| Session event report | `reporter.reportSessionLog({ sessionId, event })` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:210` |
| Session queue stop | `reporter.stopPending()` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:221` |
| Session channel shutdown | `reporter.shutdown()` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:227` |
| Session limit resolver (exported) | `resolveSessionLogLimits({ maxRequestBytes, processor })` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:54` |
| SDK exporter factory (exported via `./src/*`) | `createLogExporter({ url, headers, ... })` | `vendor/dsh-harness/packages/telemetry/otel/src/transport.ts:26` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default Session byte ceiling | channel built with a 4,000,000-byte request ceiling; accepted events up to that size ship whole | `options.maxRequestBytes ?? SESSION_LOG_MAX_REQUEST_BYTES` (`SESSION_LOG_MAX_REQUEST_BYTES = 4_000_000`) | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:55` | `createSessionLogReporter({ ... , processor: {} })` on a 1 MB event → one request | default for `createSessionLogReporter`; the constant is the collector ceiling (`session-log.ts:12`) |
| `B02` | invalid `maxRequestBytes` | `createSessionLogReporter` throws before any channel exists: `session log maxRequestBytes must be an integer between 1 and 4000000` | `!Number.isSafeInteger(limit) \|\| limit < 1 \|\| limit > SESSION_LOG_MAX_REQUEST_BYTES` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:56` | `maxRequestBytes: 5_000_000` | also rejects `0`, `1.5`, `NaN`; `resolveSessionLogLimits` throws too |
| `B03` | invalid processor numeric option | construction throws: `session log processor.{key} must be a positive integer no greater than 2147483647` | `value !== undefined && (!Number.isSafeInteger(value) \|\| value < 1 \|\| value > 2_147_483_647)` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:61` | `processor: { maxQueueSize: 0 }` | applies to `maxQueueSize`, `maxExportBatchSize`, `scheduledDelayMillis`, `exportTimeoutMillis` |
| `B04` | batch larger than queue | construction throws: `session log maxExportBatchSize must not exceed maxQueueSize` | `batch > queue` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:67` | `processor: { maxQueueSize: 10, maxExportBatchSize: 11 }` | compared after defaults (`2048`/`512`) are applied at `session-log.ts:65` |
| `B05` | queue full | record dropped, `onFailure('Session log queue is full; record rejected')`, no request change | `this.queue.length >= this.config.maxQueueSize` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:89` | collector stalled, 2049th `reportSessionLog` with default `maxQueueSize: 2048` | checked before serialization, so a full queue masks `B07` |
| `B06` | serialization failure | record dropped, `onFailure('Session log serialization failed; record rejected', error)` | `serialized === undefined` (a throw from `JsonLogsSerializer.serializeRequest` is caught by the same arm at `session-log.ts:98`) | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:96` | attribute value the JSON serializer cannot encode | last-resort arm; normal attribute limits are `Infinity` (`session-log.ts:199`) |
| `B07` | record over the ceiling | record dropped with **no truncation**, `onFailure('Session log record rejected; content was not truncated', Error(...>...))` | `bytes > this.limit` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:102` | one 4.5 MB event against the 4,000,000 default | measured per record including resource/scope envelope (`session-log.ts:95`) |
| `B08` | threshold flush vs scheduled delay | request sent now when the count or byte threshold is hit; otherwise armed for `scheduledDelayMillis` (default `1000`) | `this.queue.length >= this.config.maxExportBatchSize \|\| this.bytes >= this.limit` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:109` | 512th enqueued event (default batch) ships immediately; a lone event waits 1 s | suppressed while a drain is in flight by `this.active !== undefined` (`session-log.ts:108`) |
| `B09` | request packing | the request carries records until the batch count or the next record would cross the byte ceiling; that record stays queued and goes in a later request | `count === this.config.maxExportBatchSize \|\| bytes + entry.bytes > this.limit` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:132` | queue `[3 MB, 2 MB]` with a 4 MB limit → first request is the 3 MB record only | no record is ever split, which is why the request fits `B01` |
| `B10` | Session export failure | batch dropped, `onFailure('Session log export failed', error)`, drain continues with the next batch | `result.code === ExportResultCode.SUCCESS` (falsy arm at `session-log.ts:160`) | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:160` | collector answers 500 after SDK retries | rejection never propagates to the caller; `send` always resolves (`session-log.ts:153`) |
| `B11` | stopped queue | `reportSessionLog` returns with no warning and no request; the event is lost silently | `this.stopped` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:88` | `stopPending()` then `reportSessionLog(...)` during shutdown | `stopPending` also clears the queue, byte counter, and timer (`session-log.ts:169`) |
| `B12` | shutdown drains once | first `shutdown()` drains queued records then shuts the transport down; repeat calls resolve with the same promise | `this.shutdownPromise ??= this.forceFlush().then(() => this.exporter.shutdown())` | `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:178` | `shutdown()` twice → one drain, one exporter shutdown | default path of `SessionLogReporter.shutdown`; call `stopPending()` first to bound it |
| `B13` | default severity | `severityNumber` omitted → record emitted at `SeverityNumber.INFO` with `severityText: 'INFO'` on the wire | `record.severityNumber ?? SeverityNumber.INFO` | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:74` | `emit({ eventName: 'x', body: 'y', timestamp: Date.now() })` | same default for `reportSessionLog` at `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:211` |
| `B14` | ordinary export failure | batch dropped, `onFailure('Product telemetry export failed', error)`; the returned callback still reports the SDK result | `result.code !== ExportResultCode.SUCCESS` | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:57` | collector rejects with 401 | `onFailure` is shared with the Session channel type (`event-log.ts:36`) |
| `B15` | ordinary shutdown cancellation | an already-aborted or later-aborted signal cancels in-flight requests and retry waits; no signal means wait for the full drain | `signal === undefined ? undefined : addAbortListener(signal, abort)` (plus `signal?.aborted` at `event-log.ts:86`) | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:85` | `shutdown(AbortSignal.timeout(2000))` on a stalled collector resolves after cancellation, destroying the agent (`event-transport.ts:52`) | cancellation is transport-only; `provider.shutdown()` is still awaited (`event-log.ts:87`) |

Excluded, because the caller cannot tell which way they went: `if (this.active !== undefined) return` (`session-log.ts:108`, only decides which drain loop picks the record — both deliver); the `while (!this.stopped && this.queue.length > 0)` exit check (`session-log.ts:128`); lazy `agent ??=` (`event-transport.ts:22`) and `shutdown ??=` (`event-transport.ts:50`); `signal.throwIfAborted()` guards (`event-transport.ts:21`, `event-transport.ts:25`) — abort surfaces through the same failed-export callback as `B15`; the `options.userAgent === undefined` header spreads (`transport.ts:59`, `event-transport.ts:30`) — wire header presence only.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.otel.createSessionLogReporter(options)<br/>vendor/dsh-harness/packages/telemetry/otel/src/index.ts:30"])
  Q0{"options.maxRequestBytes ?? SESSION_LOG_MAX_REQUEST_BYTES<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:55"}
  B01["B01 default 4,000,000-byte ceiling"]
  Q1{"!Number.isSafeInteger(limit) || limit < 1 || limit > SESSION_LOG_MAX_REQUEST_BYTES<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:56"}
  B02["B02 construction throws: invalid maxRequestBytes"]
  Q2{"value !== undefined && (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647)<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:61"}
  B03["B03 construction throws: invalid processor numeric option"]
  Q3{"batch > queue<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:67"}
  B04["B04 construction throws: batch exceeds queue"]
  J1(["channel constructed"])
  E1 --> Q0
  Q0 -- "undefined" --> B01
  Q0 -- "explicit value" --> Q1
  Q1 -- "yes" --> B02
  Q1 -- "no" --> Q2
  Q2 -- "yes" --> B03
  Q2 -- "no" --> Q3
  Q3 -- "yes" --> B04
  Q3 -- "no" --> J1
  E2(["reporter.reportSessionLog(record)<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:210"])
  Q5{"this.stopped<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:88"}
  B11["B11 silent drop after stopPending"]
  Q6{"this.queue.length >= this.config.maxQueueSize<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:89"}
  B05["B05 queue full; rejected and warned"]
  Q7{"serialized === undefined<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:96"}
  B06["B06 serialization failed; rejected and warned"]
  Q8{"bytes > this.limit<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:102"}
  B07["B07 record over ceiling; rejected, never truncated"]
  Q10{"this.queue.length >= this.config.maxExportBatchSize || this.bytes >= this.limit<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:109"}
  B08["B08 threshold flush now"]
  J3["enqueue; arm setTimeout scheduledDelayMillis<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:111"]
  Q11{"count === this.config.maxExportBatchSize || bytes + entry.bytes > this.limit<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:132"}
  B09["B09 packing stops at the count or byte ceiling; that record waits"]
  E7(["drain()<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:126"])
  J4["exporter.export(records)<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:159"]
  Q12{"result.code === ExportResultCode.SUCCESS<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:160"}
  B10["B10 export failed; onFailure, batch dropped"]
  J6["await exporter.forceFlush(); next batch<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:142"]
  E2 --> Q5
  Q5 -- "yes" --> B11
  Q5 -- "no" --> Q6
  Q6 -- "yes" --> B05
  Q6 -- "no" --> Q7
  Q7 -- "yes" --> B06
  Q7 -- "no" --> Q8
  Q8 -- "yes" --> B07
  Q8 -- "no" --> Q10
  Q10 -- "yes" --> B08
  Q10 -- "no" --> J3
  J3 --> Q11
  E7 --> J4
  Q11 -- "yes: stop before overflow" --> B09
  Q11 -- "no: append this record" --> Q11
  J4 --> Q12
  Q12 -- "no" --> B10
  Q12 -- "yes" --> J6
  J6 --> Q11
  E3(["reporter.shutdown()<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:227"])
  Q13{"this.shutdownPromise ??= this.forceFlush().then(() => this.exporter.shutdown())<br/>vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:178"}
  B12["B12 drain then transport shutdown, once"]
  E3 --> Q13
  Q13 -- "unset (first call)" --> B12
  Q13 -- "already set" --> B12
  E4(["reporter.emit(record)<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:73"])
  Q20{"record.severityNumber ?? SeverityNumber.INFO<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:74"}
  B13["B13 emitted at INFO"]
  E4 --> Q20
  Q20 -- "omitted" --> B13
  Q20 -- "explicit" --> J8(["emitted at caller severity"])
  E5(["BatchLogRecordProcessor export callback<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:55"])
  Q21{"result.code !== ExportResultCode.SUCCESS<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:57"}
  B14["B14 export failed; onFailure called"]
  E5 --> Q21
  Q21 -- "yes" --> B14
  Q21 -- "no" --> J9(["delivery accepted; caller not notified"])
  E6(["reporter.shutdown(signal?)<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:83"])
  Q22{"signal === undefined ? undefined : addAbortListener(signal, abort)<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:85"}
  B15["B15 aborted signal cancels requests and retry waits"]
  E6 --> Q22
  Q22 -- "signal present" --> B15
  Q22 -- "no signal" --> J10(["wait for the full drain"])
```

## Invariants and traps

- **One request in flight per channel.** `if (this.active !== undefined) return` (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:108`) plus `await this.exporter.forceFlush()` after every export callback (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:142`) mean a record emitted mid-drain never starts a second request; it waits for the next drain turn.
- **No record is split or truncated.** Size is measured before enqueue (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:95`–`102`) and packing breaks before crossing the ceiling (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:132`). Consequence: an over-ceiling event is dropped, not shortened.
- **The export watchdog does not cancel.** At `exportTimeoutMillis` (default `30000`) the processor warns `Session log request exceeded exportTimeoutMillis; waiting for transport settlement` and keeps waiting for the export callback (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:149`–`165`); `shutdown()` therefore outlives its configured timeout unless the caller calls `stopPending()` first.
- **`stopPending()` cannot recall an in-flight request.** It clears queue, byte counter, and timer (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:169`–`175`); the drain exits at its next `while` check (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:128`), but the request already sent may still land at the collector.
- **Ordinary transport policy is fixed in code, not config:** retries `429, 502, 503, 504` for `POST` up to 5 times with a 5000 ms backoff cap, never follows redirects, and treats any status ≥ 300 as a failure (`vendor/dsh-harness/packages/telemetry/otel/src/event-transport.ts:34`, `vendor/dsh-harness/packages/telemetry/otel/src/event-transport.ts:33`, `vendor/dsh-harness/packages/telemetry/otel/src/event-transport.ts:40`). A 3xx is therefore a lost batch, not a redirect.
- **Ordinary request body/response bounds:** `compression === 'gzip'` sends `gzipSync` with `content-encoding: gzip` (`vendor/dsh-harness/packages/telemetry/otel/src/event-transport.ts:26`); the response body is cancelled past 4 MiB (`vendor/dsh-harness/packages/telemetry/otel/src/event-transport.ts:38`).
- **Session transport does no truncation of its own:** `attributeValueLengthLimit: Infinity, attributeCountLimit: Infinity` (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:199`) — redaction and field selection are the adapter's job, and the byte ceiling is the only bound this package enforces.
- **`content` is `JSON.stringify(record.event)` at report time** (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:216`); a non-serializable event (e.g. `bigint`) throws out of `reportSessionLog` synchronously — not enforced, and the type permits `data: unknown`.
- **Channels are independent.** Each factory builds its own `LoggerProvider`, resource, scope, queue, and exporter (`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:198`, `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:50`); mounting the service alone creates no queue, identity, or connection (`vendor/dsh-harness/packages/telemetry/otel/src/index.ts:12`–`14`).

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/telemetry/otel/tests/session-log.spec.ts   # byte/count queue, watchdog, oversized record, serial slot
pnpm vitest run packages/telemetry/otel/tests/event-log.spec.ts     # agent lifecycle, cancellation, redirects, response cap
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The authorization/redaction/policy layers live in sibling packages `packages/session/session-telemetry-otel` and `packages/host/product-telemetry-otel`, which call `createSessionLogReporter` / `createEventReporter` and own their own branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/telemetry/otel`
<!-- study:end -->
