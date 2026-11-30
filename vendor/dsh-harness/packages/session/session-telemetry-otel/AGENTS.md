# @deepseek-ai/dsh-session-telemetry-otel

<!-- study:begin -->
## Scope

This backend turns the `sessionTelemetry` capability seam into OTel log records: it registers `ctx.sessionTelemetry`,
decides whether an upload pipeline exists at all (`FEEDBACK_ONLY` or `DISABLED`), authorizes capture only from
new own feedback, and bounds shutdown. A deployment that loads it gets one `sharing` disclosure, a
feedback-authorized OTLP export of the Session prefix (when enabled), fail-loud config errors at load, and a
`shutdown()` whose deadline abandons queued requests. Redaction and byte-bounded batching are owned one level
down (`dsh-session-telemetry` / `dsh-otel`); this directory owns authorization, identity, config, and the deadline.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin load (cordis Loader) | `ctx.plugin(OpenTelemetrySessionBackend, { mode?, exporter.url, processor?, shutdownTimeoutMillis?, maxRequestBytes? })` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:152` |
| Service `ctx.sessionTelemetry.emit(record)` | direct call by any seam consumer | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:251` |
| Service `ctx.sessionTelemetry.shutdown()` | deployment shutdown / coordinator dispose | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:259` |
| Event `session/event` | `ctx.emit('session/event', session, event)` for a live feedback event | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:223` |
| Event `feedback/committed` | cold write commits an inspection snapshot | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:233` |
| Named export `Config` | schema check run by the Loader before construction | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:116` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default mode | reporter + on-demand coordinator are constructed and `sharing` reports `feedback-only` | `mode ?? DEFAULT_TELEMETRY_MODE` + schema default `mode: z.union(Object.values(SessionTelemetryMode)).default(DEFAULT_TELEMETRY_MODE)` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:117`) | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:55` | load with `exporter: { url }` and no `mode` | default; `DEFAULT_TELEMETRY_MODE = SessionTelemetryMode.FEEDBACK_ONLY` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:37`) |
| `B02` | DISABLED mode | `sharing` reports `disabled`; no reporter, processor, or exporter exists; each live own feedback logs `OpenTelemetry session upload is DISABLED; this feedback is not uploaded through OpenTelemetry` and nothing leaves the process | `mode === SessionTelemetryMode.DISABLED` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:156` | `{ mode: SessionTelemetryMode.DISABLED, exporter: { url } }` — the url is never read | early `return` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:162` precedes endpoint validation; `shutdownTimeoutMillis` pinned to `DEFAULT_SHUTDOWN_TIMEOUT_MILLIS` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:158` |
| `B03` | unknown mode | plugin load fails (Loader rejects the config; direct construction throws `session-telemetry-otel: unsupported mode "FULL"`) | `default:` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:60` | `mode: 'FULL'` | throw at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:67`; not an alias of `FEEDBACK_ONLY`; the schema union at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:117` rejects it before the constructor |
| `B04` | endpoint missing | load throws `session-telemetry-otel: exporter.url is required (the full OTLP logs endpoint)` | `url === undefined \|\| url.length === 0` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:166` | `FEEDBACK_ONLY` with `exporter: {}` | an unparseable string also fails load, via `catch` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:172`, message `is not a valid URL` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:174` |
| `B05` | non-http endpoint | load throws `session-telemetry-otel: exporter.url must be http(s), got <protocol>` | `parsed.protocol !== 'http:' && parsed.protocol !== 'https:'` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:176` | `url: 'grpc://collector.example.com/v1/logs'` | credentials are not inherited from the environment; only `exporter` fields reach the SDK |
| `B06` | invalid batch size | load throws `session-telemetry-otel: processor.maxExportBatchSize must be a positive integer, got 0` | `batchSize !== undefined && (!Number.isInteger(batchSize) \|\| batchSize < 1)` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:181` | `processor: { maxExportBatchSize: 0 }` | the reporter re-validates `maxExportBatchSize > maxQueueSize` at `vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:67` |
| `B07` | redacted record withheld | that record is never posted and `Session log record withheld: redaction removed sourceEvent` is warned; the rest of the same prefix still exports | `record.sourceEvent === undefined` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:204` | a redact rule removes the canonical envelope from one event | sink closure defined at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:203`; fail-closed per event |
| `B08` | non-canonical event | warning `session telemetry ignored an event absent from the canonical session log`; no capture | `session.eventAt(event.seq) !== event` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:227` | `ctx.emit('session/event', session, { ...envelope, type: 'feedback/record', ... })` with a copied envelope | identity check, not an equality of contents; tested in `vendor/dsh-harness/packages/session/session-telemetry-otel/tests/otel.spec.ts:358` |
| `B09` | inherited feedback | no capture; a forked child exports nothing until its own feedback arrives | `event.seq < session.inheritedEventCount` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:44` | child session restored with `inheritedEventCount > 0`, then a parent-originated feedback event is observed | same guard serves the cold path through `isFeedback` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:242` |
| `B10` | text feedback authorizes | the complete unhanded prefix up to that event is exported (inherited context included) | `case 'feedback/record': return true` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:46` | `recordFeedback(session, { text: 'first report' })` then `dispose()` | coordinator built with `includeHistory: true` and `capture: 'on-demand'` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:219` |
| `B11` | own rating/note/withdrawal | the prefix is captured; feedback whose payload names another session is ignored | `event.data.sessionId === session.id` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:48` | a rating created on this session, then a `feedback/message-put` recorded on a team peer session | same arm as `case 'feedback/message-put':` at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:47`; the canonical check at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:227` still applies |
| `B12` | ignored live event (default) | nothing exported, nothing warned | `default: return false` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:49` | ordinary `turn/start`, `request/header`, `session/created`, restore, or HMR | default path of `session/event`; also the landing arm for foreign-session message feedback |
| `B13` | cold committed snapshot | the prefix through the committed feedback event is exported after restart or a cold write | `isFeedback(session, committed)` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:242` | restart a stored session and commit a new text feedback | default is silence: an empty snapshot returns at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:236`; the reconstructed Session is `'detached'` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:237`) and `fromRestore` appends a lifecycle marker the submission did not commit (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:241`), which is why the type check is re-run |
| `B14` | shutdown without provider | `shutdown()` resolves immediately; no flush, no error | `this.provider === undefined` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:260` | `DISABLED` deployment calling `ctx.sessionTelemetry.shutdown()` | default path of `shutdown()` |
| `B15` | shutdown deadline | queued sends are abandoned (`stopPending()`) and the promise rejects with `session-telemetry-otel: provider shutdown exceeded {ms}ms`; an already-active request may still settle | `Promise.race([providerShutdown, deadline])` | `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:270` | `shutdownTimeoutMillis: 3000` with a collector that never answers | default when the provider settles first: resolve; timer armed at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:264`, cleared at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:273` |

Excluded from the table, because each is a fail-loud config guard with the same caller outcome as `B04`/`B05`
(load throws) rather than a behaviour a caller selects: the `shutdownTimeoutMillis` default and range guard
(`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:184`, `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:185`) — invalid values are
listed in Invariants; the `maxRequestBytes` schema bounds
(`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:121`) — the Loader rejects it before the
constructor, and the reporter enforces the same ceiling at
`vendor/dsh-harness/packages/telemetry/otel/src/session-log.ts:55`. Also excluded: the optional passthrough of
`processor` and `maxRequestBytes` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:193`,
`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:194`), which only selects the reporter's documented defaults, and the `timer !== undefined` cleanup guard
(`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:272`), which is unobservable.

## Selection paths

Load, mode resolution, and config validation:

```mermaid
flowchart TD
  E1(["loader: ctx.plugin(OpenTelemetrySessionBackend, config)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:152"])
  M{"mode ?? DEFAULT_TELEMETRY_MODE<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:55"}
  S(["transport setup<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:165"])
  U1{"url === undefined || url.length === 0<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:166"}
  U2{"parsed.protocol !== 'http:' && parsed.protocol !== 'https:'<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:176"}
  U3{"batchSize !== undefined && (!Number.isInteger(batchSize) || batchSize < 1)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:181"}
  OK(["reporter created, ctx.sessionTelemetry registered<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:190"])
  B01["B01 default: FEEDBACK_ONLY"]
  B02["B02 DISABLED: no SDK state"]
  B03["B03 unknown mode: load fails"]
  B04["B04 endpoint missing: load fails"]
  B05["B05 non-http endpoint: load fails"]
  B06["B06 invalid batch size: load fails"]
  E1 --> M
  M -- "omitted" --> B01
  M -- "mode === SessionTelemetryMode.DISABLED (vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:156)" --> B02
  M -- "default: (vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:60)" --> B03
  M -- "resolved FEEDBACK_ONLY" --> S
  S --> U1
  U1 -- "yes" --> B04
  U1 -- "no" --> U2
  U2 -- "yes" --> B05
  U2 -- "no" --> U3
  U3 -- "yes" --> B06
  U3 -- "no" --> OK
```

Capture authorization and shutdown:

```mermaid
flowchart TD
  E2(["session/event (live feedback)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:223"])
  R(["sink emit(record) from SessionTelemetryCoordinator<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:203"])
  E3(["feedback/committed (cold snapshot)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:233"])
  E4(["ctx.sessionTelemetry.shutdown()<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:259"])
  F{"event.seq < session.inheritedEventCount<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:44"}
  T{"switch (event.type)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:45"}
  C1{"session.eventAt(event.seq) !== event<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:227"}
  C2{"session.eventAt(event.seq) !== event<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:227"}
  OW{"event.data.sessionId === session.id<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:48"}
  Q{"record.sourceEvent === undefined<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:204"}
  K{"isFeedback(session, committed)<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:242"}
  Z{"this.provider === undefined<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:260"}
  W{"Promise.race([providerShutdown, deadline])<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:270"}
  B07["B07 withheld: redaction removed envelope"]
  B08["B08 non-canonical event: warn, no capture"]
  B09["B09 inherited feedback: no capture"]
  B10["B10 text feedback authorizes prefix"]
  B11["B11 own rating/note/withdrawal captured"]
  B12["B12 ignored live event (default)"]
  B13["B13 cold snapshot prefix captured"]
  B14["B14 shutdown resolves immediately"]
  B15["B15 shutdown rejects at deadline"]
  OUT(["reporter.reportSessionLog, OTLP HTTP<br/>vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:208"])
  SIL(["no export"])
  DONE(["shutdown resolves"])
  E2 --> F
  F -- "yes" --> B09
  F -- "no" --> T
  T -- "case 'feedback/record'" --> C1
  T -- "case 'feedback/message-put' / 'feedback/message-delete'" --> OW
  T -- "default:" --> B12
  C1 -- "yes" --> B08
  C1 -- "no" --> B10
  OW -- "yes" --> C2
  OW -- "no" --> B12
  C2 -- "yes" --> B08
  C2 -- "no" --> B11
  R --> Q
  Q -- "yes" --> B07
  Q -- "no" --> OUT
  E3 --> K
  K -- "yes" --> B13
  K -- "no" --> SIL
  E4 --> Z
  Z -- "yes" --> B14
  Z -- "no" --> W
  W -- "provider shutdown first" --> DONE
  W -- "deadline first: stopPending(), reject" --> B15
```

## Invariants and traps

- `emit()` is an unconditional no-op (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:251`):
  direct seam consumers can never authorize an upload, and every record that leaves originates in the private
  coordinator sink. Do not turn it into an enqueue.
- `DISABLED` returns before the first transport read
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:162`): the endpoint is not validated in
  that mode, so a bogus `exporter.url` loads successfully. Moving the `return` below the `url` check changes
  DISABLED into a load failure.
- Authorization is object identity, not payload equality: `session.eventAt(event.seq) !== event`
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:227`). A locally built event with the
  same `seq`/`type` never authorizes a prefix.
- The cold path clones the inspection, rebuilds a `'detached'` Session, and re-runs `isFeedback`
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:233-242`) because `fromRestore`
  appends a lifecycle marker the submission did not commit (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:241`). Skipping the re-check authorizes a
  non-feedback commit.
- One capture request covers the whole unhanded prefix, not the feedback payload: `includeHistory: true` with
  `capture: 'on-demand'` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:219`) replays a
  restored session from seq 0, and `isFeedback` gates the prefix by event sequence
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:44`).
- `shutdownTimeoutMillis` is capped at `MAX_TIMER_DELAY_MILLIS = 2_147_483_647`
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:129`, enforced at `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:185`) because Node
  clamps larger `setTimeout` delays to one millisecond; invalid, non-positive, or infinite values fail at load.
- The deadline fires `stopPending()` before rejecting
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:265`): queued records are dropped, but
  an in-flight HTTP request is not aborted and may still settle. This is why large prefixes can be partially sent
  at CLI exit.
- `shutdown()` is reachable twice — deployment shutdown and coordinator dispose both call the backend — and no
  local guard makes it idempotent; the reporter must tolerate a second `shutdown()`. Not enforced here.
- Resource identity is fixed at construction: scope version read via `createRequire('../package.json')`
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:189`), `user.id` from
  `getOrCreateAnonymousUserId()`
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:198`), `service.name`/`service.version`
  from `APP_IDENTITY` (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:196-197`).
- `isFeedback` recognizes exactly three event types
  (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:45-50`); any new authorizing type is a
  deliberate widening of what leaves the machine, and nothing else in the tree checks that list.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/session/session-telemetry-otel/tests/otel.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/session/session-telemetry-otel/tests/egress.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/session/session-telemetry-otel/tests/loader-composition.e2e.ts
```

`vendor/dsh-harness/packages/session/session-telemetry-otel/tests/egress.spec.ts` is the only suite asserting what actually reaches a collector; `vendor/dsh-harness/packages/session/session-telemetry-otel/tests/otel.spec.ts` pins modes, config
rejection, redaction withholding, and the shutdown deadline; `vendor/dsh-harness/packages/session/session-telemetry-otel/tests/loader-composition.e2e.ts` pins the Loader-visible
config path (including the `FULL` rejection and the DISABLED warning). The e2e file runs the shipped headless
Loader profile in `src` mode through `runLoaderSmoke` with a mock model and a real shell, so it needs no API key
and no prior `build:artifacts`; its collector is a loopback server the fixture starts.

## Nested package roots

None — this directory is a leaf; `vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts` is the only source file and no deeper unit owns an entry point.
`locale/*.json` are translation resources, not packages.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <recorded-commit> HEAD -- vendor/dsh-harness/packages/session/session-telemetry-otel`
<!-- study:end -->
