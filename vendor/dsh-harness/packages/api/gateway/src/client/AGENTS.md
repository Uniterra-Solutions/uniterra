# @deepseek-ai/dsh-api-gateway/client

<!-- study:begin -->
## Scope

The Client half of the Typert Remote endpoint, published as the `./client` subpath. `apply(ctx)` installs `ctx.remote`, which mounts each generated contribution as statically traced `remote.<namespace>` services (no Proxy in method lookup, invocation, or type exposure — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:1-5`), turns a generated method call into either one `/api` RPC or a logical stream on the shared `/api/remote.mux` WebSocket, and — when the Connection accepts answers — subscribes the page to forwarded Host events and answers Agent-scoped waterfalls back over `$events/result`. On top of that carrier the directory exports three reconnecting consumers: `RemoteStream` (single-consumer items annotated with their physical generation and an `accept()` acknowledgement), `RemoteSnapshotStream` (one opening snapshot then deltas), and the abstract `RemoteJournalStream` (opening page, ordered live entries, pagination and gap repair). `ClientStreamHandle` and `RemoteStreamMuxClient` are the two carriers those consumers and the generated stream methods sit on. Assembly faults (arity, missing Context adapter) throw plain `Error`; the outcomes the carrier decides are `RemoteError`s carrying the parent's `gateway/*` codes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin export `apply(ctx)` | `import '@deepseek-ai/dsh-api-gateway/client'` → `apply(ctx)` installs `ctx.remote` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:141` |
| Generated mount `$mount` | `await ctx.remote.$mount({ package, descriptors })` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:214` |
| Forwarded-event subscription `$on` | `ctx.remote.$on('session/event', listener)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:224` |
| Generated method call | `ctx.remote.namespace.method(...args)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:697` |
| Stream factory `$stream` | `ctx.remote.$stream({ name, open, ended })` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:196` |
| Snapshot consumer | `new RemoteSnapshotStream(stream, options).start()` | `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:46` |
| Journal consumer | `new MyJournal(remote, options).open(request)` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:166` |
| Forwarded-event generation | `connection.registerGenerationSource(…)` runs `pumpEvents` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:107` |
| Mux carrier `open` | `mux.open(endpoint, payload, signal, uplink)` | `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:113` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | passive Client install | `ctx.remote` exists on a root with `typert` + `connection`, but there is no forwarded-event client and the mux never waits for a replacement socket: `$on` throws, and a stream opened after a socket loss rejects at once | `new ClientRemoteService(ctx)` — default arm: `connection.interactions` is not `'answer'`, no guard in `apply` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:142` | a Node API client with `interactions: 'none'` | default; the answering arm is `B02`, and the two throw sites are the parent's `B51` |
| `B02` | answering Client install | the service also owns `ClientRemoteEvents` and builds the mux with reconnect-waiting on, so `$on` works and an in-flight stream survives a lost socket | `if (connection.interactions === 'answer') {` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:163` | the Web page's Client plugin | flag reaches the mux at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:161`; the event owner is `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:78` |
| `B03` | contribution mounted | every descriptor group lands as a `remote.<namespace>` service, the contribution is registered in `ctx.typert.remotes`, and the returned disposer unmounts the groups in reverse then unregisters | `callerCtx.typert.remotes.register(contribution)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:259` | `$mount({ package: 'dsh-session', descriptors: [listDescriptor, eventsDescriptor] })` | default; refusal arms are the parent's `B54` plus the strict-codec guard `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:815` and the namespace-conflict guards `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:310`, `:315` |
| `B04` | forwarded-event listener registered | the listener is bound to `<per-instance eventPrefix><event>` in the caller's fiber and the disposer removes exactly that registration; two service instances cannot collide on an event name | `const dispose = privateEvents(callerCtx).on(` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:93` | `ctx.remote.$on('session/event', fn)` | default; the entry point is `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:224`; the prefix is a per-instance `randomUUID()` (`vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:64`); the no-event-client throw is the parent's `B51` |
| `B05` | unary call | exactly one `/api` RPC per call, and the promise resolves to the wire envelope the parent's `B57`–`B60` map | `const result = await connection.rpc.call('/api', endpoint, { args: prepared.args }, prepared.signal)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:458` | `ctx.remote.session.list({})` | default of `descriptor.mode === undefined`; assembly throws precede it (`vendor/dsh-harness/packages/api/gateway/src/client/index.ts:456`, `:510`) |
| `B06` | stream method | a `ClientStreamHandle` is returned synchronously: the first downlink read is primed, `send()` queues behind the `open` frame, and `dispose()` aborts the generation and emits `cancel` | `if (descriptor.mode !== undefined) {` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:438` | a `@Remote({ mode: 'stream' })` method | its carrier is the mux entry point; the handle is `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:556` |
| `B07` | reconnecting logical stream | a single-consumer `AsyncIterable` of `{ generation, value, signal, accept() }`; a second consumer throws, and each generation is paced by the Connection's generation source | `return new RemoteStream(this.connection, options)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:200` | `ctx.remote.$stream({ name: 'watch', open, ended })` | default; retry classification is the parent's `B61`–`B63`; the projection is `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:39` |
| `B08` | snapshot generation | within one generation exactly one snapshot replaces the domain model and every later frame updates it; a replacement generation needs its own snapshot again | `if (this.options.isSnapshot(item.value)) {` | `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:76` | a workspace-state stream whose first frame is the whole snapshot | default arm; the two violation arms are the parent's `B64`; acceptance happens at `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:82` |
| `B09` | journal opening page | the first frame's page is published once as `{ type: 'replace' }` and fixes the resume cursor; a resumed generation publishes another `replace` without a second Remote call | `this.replaceFromOpening(opening.page, opening.cursor)` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:266` | a journal whose Host-replayed page arrives as the opening frame | default after `open()`; the opening frame's own decision is `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:273` |
| `B10` | page read during generation replacement | a page read that rejects because its generation was aborted is not published as a failure: the stream waits for the replacement generation's frames; any other page failure is thrown to `failed()` | `if (!signal.aborted \|\| this.stream.signal.aborted) throw result.error` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:425` | the Host restarts while `prepend` reads a history page | delegated: `readPage` is domain-owned (`vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:147`), local call site `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:409`; the wait arm is `:426` |
| `B11` | opening ready frame | the generation's first value must be a `ready` frame carrying `clientId` and `host`; it is consumed by `ready(host)` and never dispatched, and every later value is validated as `cancel`/`emit`/`waterfall` | `if (clientId === undefined) {` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:141` | the Host's opening `{ type: 'ready', clientId, host: { home } }` | default; a first value that fails `parseRemoteEventReady` throws (`vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:265-279`) and ends the generation |
| `B12` | waterfall with no Agent Context | when `agentId` resolves to no Agent Context the reply is `{ kind: 'next' }`, so the Host's waterfall continues without any local listener | `if (target !== undefined) {` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:202` | a waterfall for an Agent this page has not materialized | a throwing `adapter.resolve` is contained and lands here too (`vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:195-196`) |
| `B13` | reply delivery | the outcome is POSTed to `$events/result`; a non-ok response throws, which aborts the whole forwarded-event generation | `if (!response.ok) throw new Error(response.error.message)` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:224` | the Host refuses the reply with `gateway/interactions-forbidden` | abort is `failed.abort(error)` at `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:161`, surfaced at `:178-180` |
| `B14` | mux logical stream | logical streams share one `/api/remote.mux` socket: each `open()` allocates a `streamId`, sends `open`, pumps the uplink, yields `item` values and returns on `end`; a stream that ends early sends `cancel` | `this.send(socket, { type: 'open', streamId, endpoint, payload })` | `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:133` | two concurrent generated stream calls on one socket | default; `cancel` at `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:153` |
| `B15` | socket loss by interaction mode | after a lost socket an answering Client's later `open()` waits for Connection to replace it, while a passive Client's later `open()` rejects at once with `api gateway: Remote stream WebSocket closed` | `if (!this.waitForReconnect) this.failure = error` | `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:354` | a Node API client versus a browser page after a Host restart | the flag comes from `connection.interactions === 'answer'` (`vendor/dsh-harness/packages/api/gateway/src/client/index.ts:161`); failed waiters are rejected at `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:356-358` |

The parent records this face's member-granularity rows at the handoff (`B51`–`B67` in `vendor/dsh-harness/packages/api/gateway/AGENTS.md`); they were re-checked against this directory and are not copied here. The rows above are the decisions those rows do not name.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx)"])
  E2(["ctx.remote.$mount(contribution)"])
  E3(["ctx.remote.$on(event, listener)"])
  E4(["ctx.remote.namespace.method(...args)"])
  E5(["ctx.remote.$stream(options)"])
  E6(["new RemoteSnapshotStream(stream, options).start()"])
  E7(["new RemoteJournalStream(remote, options).open(request)"])
  E8(["Client forwarded-event generation"])
  E9(["RemoteStreamMuxClient.open(endpoint, payload, signal, uplink)"])
  P2{"connection.interactions === 'answer'<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:163"}
  P5{"descriptor.mode !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:438"}
  P12{"target !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:202"}
  P15{"!this.waitForReconnect<br/>vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:354"}
  B01["B01 passive Client install"]
  B02["B02 answering Client install"]
  B03["B03 contribution mounted"]
  B04["B04 listener registered"]
  B05["B05 unary call"]
  B06["B06 stream method"]
  B07["B07 reconnecting logical stream"]
  B08["B08 snapshot generation"]
  B09["B09 journal opening page"]
  B10["B10 page read during generation replacement"]
  B11["B11 opening ready frame"]
  B12["B12 waterfall with no Agent Context"]
  B13["B13 reply delivery"]
  B14["B14 mux logical stream"]
  B15["B15 socket loss by interaction mode"]

  E1 --> P2
  P2 -- "no" --> B01
  P2 -- "yes" --> B02
  E2 --> B03
  E3 --> B04
  E4 --> P5
  P5 -- "no: unary (default)" --> B05
  P5 -- "yes: stream" --> B06
  E5 --> B07
  E6 --> B08
  E7 --> B09
  E7 --> B10
  E8 --> B11
  E8 --> P12
  P12 -- "no: delegate to the Host chain" --> B12
  P12 -- "yes: run listeners" --> B13
  E9 --> B14
  E9 --> P15
  P15 -- "no: answering waits" --> B14
  P15 -- "yes: passive fails" --> B15
```

## Invariants and traps

- `$mount` is serialized through one promise chain, and a refusal unwinds every group that same contribution installed before rethrowing, so a failed mount leaves nothing callable — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:248`, `:271-275`.
- A namespace service leaves the Context only when its method table is empty or its handle was replaced, so one contribution's unmount never removes another's methods — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:396`.
- The generated accessor captures the mounted variants when the property is read: `const call = ctx.remote.ns.method` keeps dispatching to the variants that existed then, and a later `$mount` is visible only to a fresh read — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:691-697`.
- Unary dispatch re-checks the mount token after the wire reply and before the abort and result checks, so a contribution disposed in flight reports `gateway/internal … no longer mounted` even when the Host answered successfully or the caller aborted — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:459` (pre-call check at `:453`).
- Some client failures are thrown, not returned as envelopes: a missing `connection` (`vendor/dsh-harness/packages/api/gateway/src/client/index.ts:456`), a wrong argument count (`:510`), and a missing Client Context adapter or identity (`:523`, `:529`) all throw outside the carrier `try` opened at `:457`.
- `descriptor.result.decode` runs inside that carrier `try`, so a strict decoder that throws is reported as `gateway/internal … failed: <message>` rather than as an invalid-result code — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:462-473`.
- `RemoteStream` ends quietly: dispose/abort resolves the iteration instead of throwing, and a normal generation end is classified by the consumer's `ended(accepted)` — the journal maps an accepted end to a retryable `RemoteStreamCarrierError` and an unaccepted one to a terminal `gateway/internal` — `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:126`, `:128`, `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:118-122`.
- A snapshot failure raised after `dispose()` is never published, and a replacement generation resets `snapshotSeen` so its snapshot is not a violation — `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:91`, `:72-75`.
- Journal notifications never overtake a gap repair: they are buffered while the replacement page is read and published after the `replace` page — `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:439-441`, `:391-393`.
- A discontinuous `prepend` publishes an empty page first and throws second, so the domain observes `{ type: 'prepend', entries: [], hasMore: false }` and then `failed()` — `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:201-202`.
- An unparseable or non-text server frame fails every open stream and closes the socket 4002 — `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:338-343`.
- Forwarded-event listener failures never fail the generation: `emit` listeners are fire-and-forget and a waterfall handler's throw becomes a `rejected` outcome — `vendor/dsh-harness/packages/api/gateway/src/client/remote-events.ts:117-119`, `:205-208`.
- `RemoteJournalStream` is abstract on purpose: `follow`, `readPage` and `repairRequest` belong to the domain subclass, so a cursor or page defect usually lives outside this directory — `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:135`, `:147`, `:154`.
- Nothing here requires a generation's opening item to be accepted before the next generation starts; `accept()` only resets the retry counter and classifies a normal end (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:119-123`) — the discipline is the domain consumer's, not enforced.

## Verify

```sh
# from vendor/dsh-harness
pnpm vitest run packages/api/gateway/tests/gateway.client.spec.ts        # Client API, carrier lifecycle, result decoders
pnpm vitest run packages/api/gateway/tests/journal-stream.client.spec.ts
pnpm vitest run packages/api/gateway/tests/control-retry.client.spec.ts # RemoteStream retry policy
pnpm run typecheck
```

This study ran none of them (read-only unit).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Two files the Client face compiles sit one level up and are shared with the Host face, so neither is a unit of its own: `vendor/dsh-harness/packages/api/gateway/src/stream-protocol.ts` and `vendor/dsh-harness/packages/api/gateway/src/remote-error-codes.ts` are listed by both `vendor/dsh-harness/packages/api/gateway/tsconfig.client.json` and `vendor/dsh-harness/packages/api/gateway/tsconfig.host.json`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/api/gateway`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/gateway/src/client`
<!-- study:end -->
