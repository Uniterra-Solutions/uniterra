# @deepseek-ai/dsh-host-product-telemetry-otel

<!-- study:begin -->
## Scope

Callers get one injectable service, `ctx.productTelemetry`, whose only operation is `emit(record)`: it enqueues a caller-selected product usage event and returns before any network work. This directory owns the analytics configuration surface (collector URL, `x-channel` routing header, application identity, batch/queue/timeout budgets), the activation-time rejection of invalid transport configuration, and the bounded drain that lets a fiber unload without waiting forever on an OTLP/HTTP collector. Transport, retry and SDK batching belong to the sibling `@deepseek-ai/dsh-otel` service, which this plugin consumes through `ctx.otel.createEventReporter()`; nothing is collected on mount and delivery is best effort.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (default export) | `ctx.plugin(ProductTelemetry, config)` or a `cordis.yml` entry `- name: '@deepseek-ai/dsh-host-product-telemetry-otel'` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:61` |
| Config schema (`static Config`) | Loader validation of the `config` mapping; also callable as `Config({ serviceName, serviceVersion })` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:46` |
| Service method `emit` | `ctx.productTelemetry.emit({ eventName, body, timestamp, attributes })` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:118` |
| Fiber dispose (drain) | `ctx.fiber.dispose()` or unloading the `otel` dependency | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:99` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | endpoint unparseable | activation throws `product-telemetry-otel: endpoint must be a valid HTTP(S) URL`; nothing is registered | `new URL(config.endpoint)` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:69` | `endpoint: 'broken'` | the catch at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:71` rethrows; runs before `super()` |
| `B02` | channel not a header value | activation throws `product-telemetry-otel: channel must be a valid HTTP header value` | `validateHeaderValue('x-channel', config.channel)` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:74` | `channel: 'bad\nchannel'`, or `channel: '中文'` | rethrow at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:76`; the schema only enforces non-empty (`:48`) |
| `B03` | non-HTTP scheme | activation throws `product-telemetry-otel: endpoint must use HTTP or HTTPS` | `!['http:', 'https:'].includes(endpoint.protocol)` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:78` | `endpoint: 'ftp://collector.test/logs'` | checked after a successful URL parse, still before `super()` |
| `B04` | batch larger than queue | activation throws `product-telemetry-otel: maxExportBatchSize must not exceed maxQueueSize` | `config.maxExportBatchSize > config.maxQueueSize` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:81` | `{ maxExportBatchSize: 2, maxQueueSize: 1 }` | the only cross-field check; the schema (`:46`) accepts the pair |
| `B05` | config rejected by schema | plugin never mounts: no service, no exporter, no collector traffic | `z.string().required()` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:49` | omit `serviceName` (or `serviceVersion`) | `positiveInteger()` = `z.number().step(1).min(1).max(2_147_483_647)` (`:43`) rejects `timeoutMillis: 0` and `shutdownTimeoutMillis: 2147483648`; `compression` is `z.union(['none', 'gzip'])` (`:51`) |
| `B06` | compression left to the SDK | body compression follows `OTEL_EXPORTER_OTLP_LOGS_COMPRESSION` / `OTEL_EXPORTER_OTLP_COMPRESSION`; no `content-encoding` when neither is set | `config.compression === undefined` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:88` | config omits `compression`, env sets `OTEL_EXPORTER_OTLP_COMPRESSION=gzip` → POST carries `content-encoding: gzip` | default; the whole option key is omitted, and the env is read in the sibling at `vendor/dsh-harness/packages/telemetry/otel/src/transport.ts:48` |
| `B07` | gzip | every POST is gzipped with `content-encoding: gzip` | `config.compression === 'gzip'` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:88` | `compression: gzip` in the composition | maps to `CompressionAlgorithm.GZIP` |
| `B08` | none | POST body uncompressed and no `content-encoding`, even when the environment asks for gzip | `CompressionAlgorithm.NONE` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:88` | `compression: none` with `OTEL_EXPORTER_OTLP_COMPRESSION=gzip` | else arm of the `:88` ternary, reached only for the literal `'none'`; the explicit value beats the environment that `B06` honors |
| `B09` | batched export | events reach the collector as one POST per batch of at most `maxExportBatchSize`, the tail only after `scheduledDelayMillis` or on dispose | `maxExportBatchSize: config.maxExportBatchSize` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:93` | defaults with 512 emits → one POST; one emit → POST only after 30 s or on `dispose()` | cross: the SDK `BatchLogRecordProcessor` is constructed by the sibling (`vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:52`) from the options at `:93`–`:94`; the count threshold, interval and the silent drop at a full 2048-record queue live in `@opentelemetry/sdk-logs`, which is not vendored |
| `B10` | export failure | local `warn('Product telemetry export failed', error)`; `emit()` has already returned, so the caller sees nothing | `result.code !== ExportResultCode.SUCCESS` | `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:57` | collector answers `400` to the drained batch | cross: unlike `B09`, the predicate is in the sibling; this package supplies the `onFailure` callback at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:96` |
| `B11` | drain deadline exceeded | disposer warns `Product telemetry shutdown deadline exceeded; pending events may be lost`, aborts in-flight exports and retry waits, then still completes disposal | `config.shutdownTimeoutMillis` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:104` | collector accepts the request but never ends the response body, `shutdownTimeoutMillis: 50` | default `21000` (`:57`); the abort reason is at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:103` |
| `B12` | drain within deadline | queued events flushed, no warning, disposer resolves | `await reporter.shutdown(cancellation.signal)` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:106` | one emitted event, responsive collector, `ctx.fiber.dispose()` | default drain path; the deadline timer is cleared in the `finally` at `:108` |
| `B13` | emit enqueued | returns `void` immediately; caller observes nothing until an export; no throw when the queue is full | `this.reporter.emit(record)` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:119` | `emit({ eventName: 'telemetry.synthetic', body: 'Synthetic test', timestamp: 1_800_000_000_000 })` | default for the method; observed time and `INFO` severity are assigned in the sibling at `vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:74` |
| `B14` | plugin waits for `otel` | without an `otel` service `ctx.productTelemetry` is never registered; unloading `otel` unloads this plugin too | `static inject = ['otel']` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:62` | mount on a `Context` that never loads `@deepseek-ai/dsh-otel` | dependency order, the cascade tested at `vendor/dsh-harness/packages/host/product-telemetry-otel/tests/telemetry.spec.ts:222` |
| `B15` | activation succeeds | `ctx.productTelemetry` resolves to the service; mount itself sends nothing | `super(ctx, 'productTelemetry')` | `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:84` | mount with only `{ serviceName, serviceVersion }`: endpoint defaults to the production collector (`:47`), channel to `dsh_otel_report` (`:48`) | default path of the plugin entry point |

## Selection paths

```mermaid
flowchart TD
  E1(["loader mounts '@deepseek-ai/dsh-host-product-telemetry-otel'<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:61"])
  P0{"static inject = ['otel']<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:62"}
  P1{"z.string().required()<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:49"}
  P2{"new URL(config.endpoint)<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:69"}
  P3{"validateHeaderValue('x-channel', config.channel)<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:74"}
  P4{"!['http:', 'https:'].includes(endpoint.protocol)<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:78"}
  P5{"config.maxExportBatchSize > config.maxQueueSize<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:81"}
  B14["B14 plugin waits for otel"]
  B05["B05 config rejected by schema"]
  B01["B01 endpoint unparseable"]
  B02["B02 channel not a header value"]
  B03["B03 non-HTTP scheme"]
  B04["B04 batch larger than queue"]
  B15["B15 activation succeeds"]
  E1 --> P0
  P0 -- "absent" --> B14
  P0 -- "present" --> P1
  P1 -- "rejects" --> B05
  P1 -- "accepts" --> P2
  P2 -- "throws" --> B01
  P2 -- "parses" --> P3
  P3 -- "throws" --> B02
  P3 -- "valid" --> P4
  P4 -- "true" --> B03
  P4 -- "false" --> P5
  P5 -- "true" --> B04
  P5 -- "false" --> B15
```

```mermaid
flowchart TD
  E2(["ctx.otel.createEventReporter(...)<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:85"])
  E3(["ctx.productTelemetry.emit(record)<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:118"])
  E4(["ctx.fiber.dispose()<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:99"])
  P6{"config.compression === undefined<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:88"}
  P7{"config.compression === 'gzip'<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:88"}
  P9{"maxExportBatchSize: config.maxExportBatchSize<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:93"}
  P10{"result.code !== ExportResultCode.SUCCESS<br/>vendor/dsh-harness/packages/telemetry/otel/src/event-log.ts:57"}
  P11{"config.shutdownTimeoutMillis<br/>vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:104"}
  B06["B06 compression left to the SDK"]
  B07["B07 gzip"]
  B08["B08 none"]
  B13["B13 emit enqueued"]
  B09["B09 batched export"]
  B10["B10 export failure"]
  B11["B11 drain deadline exceeded"]
  B12["B12 drain within deadline"]
  S1["export acknowledged; nothing reaches the caller"]
  E2 --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no, 'none'" --> B08
  E3 --> P9
  P9 -- "batch full first" --> B09
  P9 -- "interval or dispose" --> B09
  E3 --> B13
  E4 --> P10
  P10 -- "true" --> B10
  P10 -- "false" --> S1
  E4 --> P11
  P11 -- "expires" --> B11
  P11 -- "drain completes first" --> B12
```

## Invariants and traps

- Every constructor check runs before `super(ctx, 'productTelemetry')`, so a rejected config never leaves a half-registered service — the throws are at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:71`, `:76`, `:79`, `:82`, with registration at `:84`. Reordering the validation after `super()` would expose a service that cannot export.
- The three budgets nest by default: `timeoutMillis=15000` (`:55`), `exportTimeoutMillis=20000` (`:56`), `shutdownTimeoutMillis=21000` (`:57`). Nothing validates that ordering — only `maxExportBatchSize` vs `maxQueueSize` is checked (`:81`) — so a composition that sets `shutdownTimeoutMillis` below `exportTimeoutMillis` aborts each batch export mid-flight instead of draining it.
- The drain timer must be cleared on every path, including a rejected `shutdown()`: `clearTimeout(timer)` sits in the `finally` at `vendor/dsh-harness/packages/host/product-telemetry-otel/src/index.ts:108`. Removing it keeps the process alive for up to the full deadline after disposal.
- Header and compression inheritance are asymmetric. Passing literal `headers: { 'x-channel': config.channel }` (`:87`) replaces the SDK's environment headers, so `OTEL_EXPORTER_OTLP_HEADERS` / `OTEL_EXPORTER_OTLP_LOGS_HEADERS` (including an ambient `Authorization`) never reach the collector; but omitting `compression` (`:88`) hands the decision back to `OTEL_EXPORTER_OTLP_LOGS_COMPRESSION` / `OTEL_EXPORTER_OTLP_COMPRESSION`. An explicit `compression: none` is the only way to defeat a gzip-enforcing environment.
- The service object outlives its disposal. A reference captured before `await ctx.fiber.dispose()` keeps calling `emit()` (`:119`), which now feeds a shut-down pipeline: no throw, no delivery. The drain test relies on this at `vendor/dsh-harness/packages/host/product-telemetry-otel/tests/telemetry.spec.ts:79` — not enforced, and no API reports the state.
- Disposal is registered as a Cordis effect (`ctx.effect` at `:99`), so destroying the `otel` fiber disposes this plugin in dependency order rather than leaving an orphan reporter; the cascade is asserted at `vendor/dsh-harness/packages/host/product-telemetry-otel/tests/telemetry.spec.ts:222`.
- `channel` must satisfy `validateHeaderValue` (`:74`), i.e. a Latin-1 HTTP header value; the schema's `z.string().min(1)` (`:48`) is not enough, and a non-ASCII routing label is rejected at activation rather than exported as mojibake.
- Batch limits are record counts, not bytes: `maxExportBatchSize`/`maxQueueSize` (`:52`–`:53`) are never compared against encoded size, so a caller sending large attribute strings can exceed the collector's body limit while staying under the batch count. Not enforced.

## Verify

```
pnpm vitest run packages/host/product-telemetry-otel/tests/telemetry.spec.ts
pnpm vitest run packages/host/product-telemetry-otel/tests/loader-composition.e2e.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The exporter and batch processor it configures live in the sibling member `vendor/dsh-harness/packages/telemetry/otel/`, which owns its own rows; this file records only the boundary rows `B09` and `B10`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/host/product-telemetry-otel/`
<!-- study:end -->
