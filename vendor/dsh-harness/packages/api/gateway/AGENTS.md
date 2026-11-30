# @deepseek-ai/dsh-api-gateway

<!-- study:begin -->
## Scope

The two-sided Typert Remote endpoint. The Host face (`ctx.typertGateway`, `vendor/dsh-harness/packages/api/gateway/src/index.ts`) resolves one generated `InvocationDescriptor` (or an SRC fallback) for an endpoint, validates the named wire arguments, decides non-owner access, resolves lookup and Context identities, then calls the business method and encodes either a unary result or a logical stream of items over Connection's `/api` RPC or the Gateway-owned `/api/remote.mux` WebSocket. The same Host service owns the Gateway-internal `$events` stream that forwards Host Cordis notifications and answers Agent-scoped waterfalls from the page, and the stream carrier that bounds, compresses, and heartbeats that WebSocket. The Client face (`ctx.remote`, `vendor/dsh-harness/packages/api/gateway/src/client/`) does the mirror job: it mounts generated namespace services, sends typed unary calls and logical streams through whatever carrier Connection supplies, and layers reconnecting `RemoteStream`, `RemoteSnapshotStream`, and `RemoteJournalStream` consumers on top. Every failure that this package decides is a `gateway/*` code from `vendor/dsh-harness/packages/api/gateway/src/remote-error-codes.ts`; business errors keep their own identity.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host service `invoke` | `ctx.typertGateway.invoke({ namespace, method, args, peer })` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:424` |
| Host service `stream` | `ctx.typertGateway.stream({ namespace, method, args, peer, uplink, signal })` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:453` |
| Host carrier adapter | `ctx.typertGateway.wireStream.open(endpoint, payload, uplink, peer, signal)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:225` |
| Connection `/api` interceptor | `POST /api/<namespace>/<method>` (also `$events/result`) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:249` |
| WebSocket mux route | `GET /api/remote.mux` upgrade, any number of logical streams per socket | `vendor/dsh-harness/packages/api/gateway/src/index.ts:309` |
| Forwarded-event source registration | `ctx.typertGateway.registerRemoteEvents(source, { home })` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:352` |
| Gateway-internal event stream | open logical stream `$events` with `{ args: {} }` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:534` |
| Live-client probe | `ctx.typertGateway.hasLiveClient()` / `getPendingRemoteEvents()` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:331` |
| Client plugin | `import '@deepseek-ai/dsh-api-gateway/client'` → `apply(ctx)` installs `ctx.remote` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:141` |
| Client mount | `ctx.remote.$mount(contribution)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:214` |
| Client subscribe | `ctx.remote.$on(event, listener)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:224` |
| Client stream factory | `ctx.remote.$stream(options)`, `new RemoteSnapshotStream(...)`, `new RemoteJournalStream(...)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:196` |
| Wire protocol parsers (`./stream-protocol`) | `parseRemoteStreamClientMessage(text)`, `parseRemoteStreamServerMessage(text)`, `parseRemoteEventResult(value)` | `vendor/dsh-harness/packages/api/gateway/src/stream-protocol.ts:264` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unary result returned | `{ ok: true, value }` envelope; `attachments` only when a strict codec's `encode` wrote bytes (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1129`) | default of the unary spine: no predicate below matches, `return encodeRpcResult(value, prepared.descriptor.result)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:786` | `invoke({ namespace: 'session', method: 'list', args: {}, peer })` from an owner Peer | default |
| `B02` | stream items flow | one downlink frame per yielded business item until the iterable ends | default of the stream spine, `yield next.value` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1344` | a stream method yielding 3 items delivers 3 frames | default |
| `B03` | disposed Peer refused | `gateway/peer-disposed`; no descriptor read, no business call | `if (peer.signal.aborted)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1307` | a call arrives after the Client's Peer scope was disposed | also checked at `vendor/dsh-harness/packages/api/gateway/src/index.ts:798` and `vendor/dsh-harness/packages/api/gateway/src/index.ts:1268` |
| `B04` | strict descriptor selected | dispatch uses the generated descriptor: generated codecs, lookup keys, cancellation slot | `if (strict !== undefined) return strict` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:880` | endpoint compiled into `ctx.typert.local` | default for compiled endpoints; continues into `B09` |
| `B05` | withdrawn definition refused | `gateway/definition-unavailable`; SRC fallback is forbidden for an endpoint that once had a strict definition | `if (this.ctx.typert.local.hasSeen(endpoint))` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:881` | a plugin registering the endpoint unloads and the endpoint is never re-registered | |
| `B06` | SRC: no exporter | `gateway/invocation-unavailable` | `if (candidates.length === 0)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:906` | marker-bearing Service removed and no strict definition was ever seen | |
| `B07` | SRC: ambiguous endpoint | `gateway/ambiguous-endpoint` listing the sorted competing service keys | `if (candidates.length > 1)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:909` | two active Services export the same `namespace/method` | |
| `B08` | SRC descriptor derived | parameter names parsed from the JavaScript signature, JSON-safe values only, no generated codec | fall-through `return candidates[0] as InvocationDescriptor` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:916` | a development endpoint that was never compiled strict | default of the SRC arm; signature rules at `vendor/dsh-harness/packages/api/gateway/src/index.ts:927`, `vendor/dsh-harness/packages/api/gateway/src/index.ts:962`, `vendor/dsh-harness/packages/api/gateway/src/index.ts:984`, `vendor/dsh-harness/packages/api/gateway/src/index.ts:1616` |
| `B09` | argument fields rejected | `gateway/arguments-invalid` naming the missing and unexpected fields; nothing is resolved or activated | `if (extra.length === 0 && missing.length === 0) return` (no-arm) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1651` | `invoke({ namespace: 'session', method: 'list', args: { limit: 5 } })` where the descriptor wants `cursor` | plain-object pre-check at `vendor/dsh-harness/packages/api/gateway/src/index.ts:1635` |
| `B10` | owner skips access | dispatch proceeds with no `remoteAccess.decide` call | `if (request.peer.principal.kind !== 'owner')` (no-arm) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:804` | Host-local Peer whose principal is the owner | default |
| `B11` | non-owner asks access | resources resolved from validated arguments, then `decide({ principal, action, resources, args })` | `if (request.peer.principal.kind !== 'owner')` (yes-arm) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:804` | browser Peer calls a session method | resource rules in `vendor/dsh-harness/packages/api/gateway/src/access.ts:40` |
| `B12` | invalid resources denied | `remote-access/denied` with `details.reason === 'resource-invalid'`, without asking the policy | `resources === undefined ? { kind: 'deny', reason: 'resource-invalid' }` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:812` | a method reader returns an empty list (`vendor/dsh-harness/packages/api/gateway/src/access.ts:150`) | |
| `B13` | access denied | `remote-access/denied` with `details { action, reason }`; no Service is resolved and no Session activated | `if (decision.kind === 'deny')` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:820` | the policy refuses the lookup identity the call names | |
| `B14` | access permitted | dispatch continues to receiver resolution after a permit decision | `if (decision.kind === 'deny')` (no-arm) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:820` | a permit rule for the same call | continues into `B15` |
| `B15` | broken Service wiring | `gateway/service-unavailable` when the receiver is gone, `gateway/binding-invalid` when `typertRemote` is absent or inconsistent | `if (!isObject(receiver))` or `if (value === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:829` | the Service unloads between access and receiver resolution | binding consistency at `vendor/dsh-harness/packages/api/gateway/src/index.ts:1567` |
| `B16` | direct receiver | the method runs on a Context view of the Gateway root, so `this.ctx` is that view | `if (descriptor.invocation.kind === 'direct') return this.ctx` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1019` | a generated direct descriptor | default |
| `B17` | scoped receiver unresolvable | one of `gateway/context-unavailable` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1022`), `gateway/provider-mismatch` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1029`), `gateway/context-failed` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1043`), `gateway/context-not-found` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1051`) | `if (provider === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1022` | a `@RemoteScope` method called for an Agent id the Host adapter cannot resolve | collapse: three sibling predicates share this decision |
| `B18` | lookup unresolvable | one of `gateway/lookup-unavailable` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1082`), `gateway/provider-mismatch` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1090`), `gateway/lookup-failed` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1103`), `gateway/lookup-not-found` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1111`) | `if (provider === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1082` | a lookup id naming a deleted session | collapse: three sibling predicates share this decision |
| `B19` | carrier/descriptor mode mismatch | `gateway/signature-invalid`: a stream method opened through `invoke()`, or a unary method opened through the stream carrier | `if (prepared.descriptor.mode !== undefined)` and `if (prepared.descriptor.mode === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:429` | `stream()` on a method with no `@Remote({ mode: 'stream' })` | second direction at `vendor/dsh-harness/packages/api/gateway/src/index.ts:463` |
| `B20` | non-iterable stream result | `gateway/result-invalid` with `field: 'result'`; the stream never opens | `if (!isIterable(source))` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:479` | a stream method returns a plain object | |
| `B21` | method not callable | `gateway/method-unavailable` | `if (typeof method !== 'function')` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:861` | a marker names a method the Service does not implement | |
| `B22` | aborted business call | `gateway/cancelled` carrying the original throw as `cause` | `if (prepared.invocation.signal.aborted)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:440` | the Client disconnects while the method runs | reached from the catch at `vendor/dsh-harness/packages/api/gateway/src/index.ts:439` |
| `B23` | failure mapped | a Remote failure keeps its code and details; anything else becomes `gateway/internal` with its message | `if (remote !== undefined)` (both arms) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1518` | a method throws a plain `TypeError` | both arms of the mapping are one row |
| `B24` | uplink item rejected | the whole logical stream fails with `gateway/input-invalid`, `field: 'uplink'` | catch arm of the uplink decode, `} catch (failure) {` (no `if`: the decode at `vendor/dsh-harness/packages/api/gateway/src/index.ts:1424` threw) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1427` | an uplink item outside the method's `In` type | |
| `B25` | waterfall reply routed | `$events/result` bypasses ordinary dispatch: peer/owner checks, then event settlement | `if (endpoint === REMOTE_EVENT_RESULT_ENDPOINT)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:497` | the page posts `{ args: { clientId, eventId, outcome: { kind: 'next' } } }` | ordinary endpoints take the fall-through at `vendor/dsh-harness/packages/api/gateway/src/index.ts:522` |
| `B26` | upgrade admission rejected | HTTP 401/403/409 written to the socket and the socket ends; no WebSocket is created | `if ('rejection' in admission)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:277` | an unauthenticated `/api/remote.mux` upgrade | status body chosen at `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:487` |
| `B27` | socket frame refused | binary message closes 1003; an unparseable request closes 1008 | `if (isBinary)` and the receive `catch` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:189` | the browser sends an `ArrayBuffer` frame | second arm at `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:195` |
| `B28` | duplicate `open` closes the socket | close 1008 through the receive catch; every logical stream on the socket dies | `if (this.streams.has(message.streamId))` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:240` | the Client reuses a live `streamId` | the only protocol violation that closes the socket |
| `B29` | stale stream frame dropped | `item`/`end`/`cancel` for a stream id this connection no longer owns is ignored silently | `this.streams.get(message.streamId)?.inbox.push(message.value, Buffer.byteLength(text, 'utf8'))` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:220` | an in-flight item arriving after the stream finished | also `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:224` and `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:228` |
| `B30` | uplink item after `end` | error frame `gateway/protocol`; the socket stays open | `if (this.ended)` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:379` | the Client sends an item after its half-close | |
| `B31` | uplink inbox overflow | error frame `gateway/uplink-overflow`; the socket stays open | `if (this.bytes + frameBytes > this.maxBytes)` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:387` | more than 262144 buffered bytes of item frames under the default `streamInboxBytes` | bound comes from `streamInboxBytes` |
| `B32` | abort classification | a Remote failure as abort reason sends an `error` frame; any other abort sends no terminal frame | `if (remoteErrorOf(reason) !== undefined)` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:290` | a `cancel` frame versus an uplink codec failure aborting the stream | |
| `B33` | stream failure | error frame built by the Gateway failure mapper | `if (outcome.failed)` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:293` | the business method throws mid-stream | |
| `B34` | stream completed | `{ type: 'end', streamId }` frame | `await this.send({ type: 'end', streamId })` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:298` | the method's iterable finishes | default |
| `B35` | heartbeat enforcement | the socket is terminated after two missed Ping intervals | `if (missed >= MAX_MISSED_HEARTBEATS)` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:137` | a suspended tab misses two `websocketHeartbeatIntervalMs` intervals | `MAX_MISSED_HEARTBEATS = 2` at `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:42` |
| `B36` | per-frame compression | an outbound frame whose JSON text reaches 1024 characters is deflated when `websocketCompression` is `'deflate'` | `compress: this.compression && text.length >= 1024` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:329` | a 5 KiB `item` frame | default `websocketCompression='deflate'` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:220`) |
| `B37` | Peer disposal closes the socket | close 1001 `peer left` | `() => () => { websocket.close(1001, 'peer left') }` | `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:466` | the Peer scope that admitted the socket is disposed | already-disposed Peer closes at `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:470` |
| `B38` | upgrade route waits for readiness | with `ctx.appReady` the route appears only after `onReady`; without it the route registers at once | `if (ready === undefined) listen()` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:315` | the launcher supplies `appReady` and a page reconnects during boot | both arms are one row; blocked attempts stay carrier failures |
| `B39` | `$events` payload must be empty | `gateway/arguments-invalid` | `Reflect.ownKeys(payload.args).length !== 0` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:558` | open `$events` with `{ args: { x: 1 } }` | guard chain starts at `vendor/dsh-harness/packages/api/gateway/src/index.ts:552` |
| `B40` | no event source | `gateway/service-unavailable` | `if (registration === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:566` | `$events` opened before `registerRemoteEvents` | |
| `B41` | interactions must be `answer` | `gateway/interactions-forbidden` for `$events` and `$events/result` | `if (peer.interactions !== 'answer')` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:1243` | a passive Client opens `$events` | |
| `B42` | non-owner cannot answer | `gateway/invocation-unavailable` | `if (peer.principal.kind !== 'owner')` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:502` | a non-owner Peer posts `$events/result` | |
| `B43` | unknown event stream | `gateway/internal` (a plain `Error` folded at `vendor/dsh-harness/packages/api/gateway/src/index.ts:1521`) | `if (client === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:507` | a reply naming a `clientId` from a previous generation | |
| `B44` | reply from another Peer | `gateway/interactions-forbidden` | `if (client.peer !== peer)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:510` | Peer B answers a waterfall delivered to Peer A | reuses the interactions code; no dedicated code exists |
| `B45` | non-owner notification withheld | a broadcast emit reaches no non-owner stream when its resources are invalid or access denies; whole frame or nothing | `if (resources === undefined) continue` and `...kind === 'deny') continue` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:632` | an emit touching a resource that Peer may not see | second arm at `vendor/dsh-harness/packages/api/gateway/src/index.ts:633`; resources resolved once per frame |
| `B46` | owner stream receives everything | every broadcast emit and every scoped waterfall is queued to the owner stream | `if (!client.answers)` (no-arm) | `vendor/dsh-harness/packages/api/gateway/src/index.ts:625` | the page's owner `$events` stream | default |
| `B47` | stale reply ignored | no settlement, no error | `if (pending === undefined \|\| !pending.deliveries.has(client)) return` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:715` | two replies for one `eventId` | |
| `B48` | reply settles the waterfall | `result` resumes the Host chain with the value; `rejected` rejects it with the restored `Error`; `next` with no deliveries left lets the Host chain continue | `if (result.outcome.kind === 'result')`, `else if (result.outcome.kind === 'rejected')`, `else if (pending.deliveries.size === 0)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:717` | a Client listener returns a value | other arms at `vendor/dsh-harness/packages/api/gateway/src/index.ts:722` and `vendor/dsh-harness/packages/api/gateway/src/index.ts:724` |
| `B49` | second event source refused | `registerRemoteEvents` throws | `if (this.remoteEvents !== undefined)` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:356` | two assemblies each register a source | |
| `B50` | live-client probe | `hasLiveClient()` is true only while an owner answering stream is uncancelled | `if (client.answers && !client.signal.aborted) return true` | `vendor/dsh-harness/packages/api/gateway/src/index.ts:333` | the Remote assembly asks whether a page can answer a waterfall | `getPendingRemoteEvents()` has no branch |
| `B51` | `interactions === 'none'` | `$stream()` and `$on()` throw; generated stream methods still open logical streams on the mux, which never waits for a replacement socket, so a stream opened after a socket loss rejects at once | `if (this.connection.interactions === 'none')` and `if (this.events === undefined)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:197` | a passive API Client calls `$stream()` | second guard at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:228`; the mux is built in every mode and started when `connection.rpc.open` is undefined (`vendor/dsh-harness/packages/api/gateway/src/client/index.ts:172`); verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md |
| `B52` | carrier selection | an in-process `connection.rpc.open` serves the stream; otherwise the shared WebSocket mux does | `return local === undefined ? this.streams.open(endpoint, payload, signal, uplink) : normalizeConnectionStream(local)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:243` | Electron worker with an in-process carrier versus a browser page | |
| `B53` | transport start gate | transport starts after `loader.await()` resolves; without a Loader it starts at once | `if (loader === undefined) start()` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:186` | the Client plugin activates before the Loader settles | |
| `B54` | contribution refused | `$mount` throws before any generated method becomes callable | `if (methods.has(descriptor.method))` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:291` | two packages contribute `session/list` | also `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:297` already mounted, `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:310` and `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:315` namespace conflict, `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:815` non-strict codec; verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md |
| `B55` | method variant precedence | bound scoped variant, else direct, else unbound scoped variant | `if (scoped !== undefined)` … `if (direct !== undefined)` … `if (scoped !== undefined)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:407` | an Agent-scoped method called outside an Agent Context falls through to its direct variant | precedence at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:421` and `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:424` |
| `B56` | withdrawn variant | `gateway/internal` "no longer mounted" at the pre-call check and again after the wire reply, before the abort and result checks, so a contribution disposed in flight still reports it when the Host answered; the stream form throws | `if (!token.active) return withdrawn(endpoint)` and `if (!mountActive(token)) return withdrawn(endpoint)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:453` | a handle retained after the contribution was disposed | re-check at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:459`; stream form throws at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:486`; verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md |
| `B57` | wire failure passed through | `{ ok: false, error }` carrying the Host code verbatim | `if (!result.ok) return { ok: false, error: rebuiltFailure(result.error) }` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:461` | the Host answers `gateway/arguments-invalid` | |
| `B58` | caller abort | `gateway/cancelled`, even when the local throw wins the race with the wire reply | `if (prepared.signal.aborted) return cancelledFailure(endpoint, error)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:471` | the caller aborts an in-flight unary call | |
| `B59` | carrier throw | `gateway/internal` naming the endpoint and the thrown message | `return carrierFailure(endpoint, error)` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:472` | the socket closes mid-call | |
| `B60` | unary success | `{ ok: true, value }` after the optional strict `decode` | `return { ok: true, value }` | `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:465` | a generated unary call | default |
| `B61` | stream retry policy | one immediate reopen while the Host stays reachable; a second consecutive loss is terminal | `if (attempt === 1) return` (else `throw error`) | `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:168` | one dropped generation on a live socket | terminal arm at `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:169` |
| `B62` | wait for a Host generation | while no connected generation exists, waits for the next one instead of failing | `if (connection.generation.getSnapshot() !== undefined)` (no-arm) | `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:167` | the page reconnects while the Host restarts | |
| `B63` | non-carrier error is terminal | the failure leaves as a marked `RemoteError` (`gateway/internal` when unmarked); no retry | `if (!(error instanceof RemoteStreamCarrierError)) throw terminalStreamFailure(error)` | `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:132` | a business error thrown inside a generation | |
| `B64` | snapshot protocol violation | `failed()` with `gateway/internal`: two opening snapshots, or a delta before the snapshot | `if (snapshotSeen)` and `if (!snapshotSeen)` | `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:77` | the Host replays two snapshots in one generation | second guard at `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:85` |
| `B65` | journal gap repair | publishes a `replace` page instead of appending across a gap | `if (!this.options.follows(last, first))` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:316` | a live entry starts after an entry the page skipped | |
| `B66` | journal entry dedupe | an entry whose cursor is at or behind the last applied cursor is dropped silently | `if (this.options.compare(cursor, last) <= 0) return` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:312` | a reconnect replays the last delivered entry | |
| `B67` | journal protocol violation | `gateway/internal`: a discontinuous `prepend` page publishes `{ type: 'prepend', entries: [], hasMore: false }` then rejects the `prepend` call; a duplicate opening cursor or a resumed cursor behind the last applied entry reaches `failed()` | `if (tail !== undefined && before !== undefined && !this.options.follows(this.options.last(tail), before))` | `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:199` | a resumed generation whose opening cursor precedes the published window | condition spans `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:199-200`; the empty page is published and the violation thrown at `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:201-202`; siblings at `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:247`, `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:277`, `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:558`, `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:568`; verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md |

### Excluded, because the outcome is not a caller decision

- `hasLiveClient`/`getPendingRemoteEvents` map iteration (`vendor/dsh-harness/packages/api/gateway/src/index.ts:332`, `vendor/dsh-harness/packages/api/gateway/src/index.ts:343`) — one projection, no branch.
- heartbeat timer creation and its `unref()` (`vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:132`, `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:149`) — idempotence of one timer.
- `send()` / `sendFailure()` socket-ready checks (`vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:305`, `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:323`) — carrier teardown; the stream already has its failure.
- `RemoteEventQueue` and `StreamInbox` waiter/closed bookkeeping (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1195`, `vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:401`) — internal mailbox mechanics; the observable end is `B34`/`B46`.
- `ClientUplinkQueue.push` throws after `end`/`close` (`vendor/dsh-harness/packages/api/gateway/src/client/stream-client.ts:446`) — client misuse assertion, no data decision.
- `RemoteStream.restart()` revision bump (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:63`) — one effect (reopen), covered by `B61`.
- `$host` reference-stability cache (`vendor/dsh-harness/packages/api/gateway/src/client/index.ts:208`) — same values, identity only.
- `RemoteJournalStream.open` double-open and `prepend` before open guards (`vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:167`, `vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:189`) — assembly-order misuse assertions.
- `UplinkInbox` one-pending-read guards (`vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:432`) and `UplinkDecoder.return` (`vendor/dsh-harness/packages/api/gateway/src/index.ts:1436`) — concurrency assertions, not selection.
- `UplinkInbox.taken` / `ClientStreamHandle.consumed` single-consumer guards (`vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:417`, `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:598`) — misuse assertions.
- Wire validators (`isPlainObject`, `exactKeys`, `hasOnlyKeys`, `validId`, `isRemoteJsonValue`) — their failure is already the row that calls them (`B09`, `B27`, `B39`).
- `console.error` reports in the mux, event delivery, and Peer release — logging.

## Selection paths

Convention: each `B` id appears once; a `B` node with a single outgoing `then` edge names a mode the call continues past (the default-path and mode rows), and every other `B` node is a leaf. Collapsed predicate nodes are named in the row `notes`.

```mermaid
flowchart TD
  E1(["ctx.typertGateway.invoke(request)"])
  E2(["ctx.typertGateway.stream(request)"])
  E3(["POST /api/<namespace>/<method>"])
  P0{"endpoint === REMOTE_EVENT_RESULT_ENDPOINT<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:497"}
  B25["B25 waterfall reply routed"]
  P1{"peer.signal.aborted<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1307"}
  B03["B03 gateway/peer-disposed"]
  P2{"strict !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:880"}
  B04["B04 strict descriptor path"]
  P3{"this.ctx.typert.local.hasSeen(endpoint)<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:881"}
  B05["B05 gateway/definition-unavailable"]
  P4{"candidates.length === 0<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:906"}
  B06["B06 gateway/invocation-unavailable"]
  P5{"candidates.length > 1<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:909"}
  B07["B07 gateway/ambiguous-endpoint"]
  B08["B08 SRC descriptor path"]
  P6{"extra.length === 0 && missing.length === 0<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1651"}
  B09["B09 gateway/arguments-invalid"]
  P7{"request.peer.principal.kind !== 'owner'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:804"}
  B10["B10 owner: no access decision"]
  B11["B11 non-owner: access decision asked"]
  P8{"resources === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:812"}
  B12["B12 denied: resource-invalid"]
  P9{"decision.kind === 'deny'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:820"}
  B13["B13 remote-access/denied"]
  B14["B14 access permitted"]
  P10{"!isObject(receiver)<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:829"}
  B15["B15 service/binding invalid"]
  P11{"descriptor.invocation.kind === 'direct'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1019"}
  B16["B16 direct receiver"]
  P12{"Context provider unresolvable<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1022"}
  B17["B17 gateway/context-*"]
  P13{"Lookup provider unresolvable<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1082"}
  B18["B18 gateway/lookup-*"]
  P14{"typeof method !== 'function'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:861"}
  B21["B21 gateway/method-unavailable"]
  P15{"carrier and descriptor mode disagree<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:429"}
  B19["B19 gateway/signature-invalid"]
  P16{"prepared.invocation.signal.aborted<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:440"}
  B22["B22 gateway/cancelled"]
  P17{"remoteErrorOf(error) !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1518"}
  B23["B23 Remote code kept, else gateway/internal"]
  P18{"isIterable(source)<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:479"}
  B20["B20 gateway/result-invalid"]
  P19{"uplink decode threw<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1427"}
  B24["B24 gateway/input-invalid (uplink)"]
  B01["B01 unary result returned"]
  B02["B02 stream items flow"]

  E1 --> P1
  E2 --> P1
  E3 --> P0
  P0 -- "yes" --> B25
  P0 -- "no" --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  B04 -- "then" --> P6
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> B08
  B08 -- "then" --> P6
  P6 -- "no" --> B09
  P6 -- "yes" --> P7
  P7 -- "no" --> B10
  P7 -- "yes: non-owner principal" --> B11
  B10 -- "then" --> P10
  B11 -- "then" --> P8
  P8 -- "yes" --> B12
  P8 -- "no" --> P9
  P9 -- "yes" --> B13
  P9 -- "no" --> B14
  B14 -- "then" --> P10
  P10 -- "yes" --> B15
  P10 -- "no" --> P11
  P11 -- "yes" --> B16
  P11 -- "no" --> P12
  B16 -- "then" --> P13
  P12 -- "yes" --> B17
  P12 -- "no" --> P13
  P13 -- "yes" --> B18
  P13 -- "no" --> P14
  P14 -- "yes" --> B21
  P14 -- "no" --> P15
  P15 -- "yes" --> B19
  P15 -- "no, invoke()" --> P16
  P15 -- "no, stream()" --> P18
  P16 -- "yes" --> B22
  P16 -- "no" --> P17
  P17 -- "yes: code kept" --> B23
  P17 -- "no: gateway/internal" --> B23
  P18 -- "no" --> B20
  P18 -- "yes" --> P19
  P19 -- "yes" --> B24
  P19 -- "no" --> B02
  E1 -- "method returned" --> B01
```

```mermaid
flowchart TD
  E4(["launch: register GET /api/remote.mux"])
  E5(["open logical stream $events"])
  E6(["POST /api/$events/result"])
  P38{"ready === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:315"}
  B38["B38 route now, or after appReady"]
  P26{"'rejection' in admission<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:277"}
  B26["B26 HTTP 401/403/409"]
  P27{"isBinary<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:189"}
  P28{"parseRemoteStreamClientMessage threw<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:195"}
  B27["B27 socket closed 1003 / 1008"]
  P29{"this.streams.has(message.streamId)<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:240"}
  B28["B28 duplicate open: socket closed"]
  P33{"this.ended<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:379"}
  B30["B30 error frame gateway/protocol"]
  P34{"this.bytes + frameBytes > this.maxBytes<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:387"}
  B31["B31 error frame gateway/uplink-overflow"]
  B29["B29 stale frame dropped"]
  N1["logical stream running"]
  P32{"remoteErrorOf(reason) !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:290"}
  B32["B32 error frame, else silent cancel"]
  P33b{"outcome.failed<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:293"}
  B33["B33 error frame from mapper"]
  B34["B34 end frame"]
  P35{"missed >= MAX_MISSED_HEARTBEATS<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:137"}
  B35["B35 socket terminated"]
  P36{"this.compression && text.length >= 1024<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:329"}
  B36["B36 frame deflated"]
  P37{"peer scope disposed<br/>vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:466"}
  B37["B37 socket closed 1001"]
  P41{"peer.interactions !== 'answer'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:1243"}
  B41["B41 gateway/interactions-forbidden"]
  P39{"Reflect.ownKeys(payload.args).length !== 0<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:558"}
  B39["B39 gateway/arguments-invalid"]
  P40{"registration === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:566"}
  B40["B40 gateway/service-unavailable"]
  P42{"peer.principal.kind !== 'owner'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:502"}
  B42["B42 gateway/invocation-unavailable"]
  P43{"client === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:507"}
  B43["B43 gateway/internal"]
  P44{"client.peer !== peer<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:510"}
  B44["B44 gateway/interactions-forbidden"]
  P47{"pending === undefined || !pending.deliveries.has(client)<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:715"}
  B47["B47 late reply ignored"]
  P48{"result.outcome.kind<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:717"}
  B48["B48 waterfall settled"]
  P45{"resources === undefined || decide(...).kind === 'deny'<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:632"}
  B45["B45 non-owner emit withheld"]
  B46["B46 owner stream gets every frame"]
  N2["event source dispatches one frame"]
  E49(["registerRemoteEvents(source, host)"])
  P49{"this.remoteEvents !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:356"}
  B49["B49 second source refused"]
  E50(["hasLiveClient()"])
  P50{"client.answers && !client.signal.aborted<br/>vendor/dsh-harness/packages/api/gateway/src/index.ts:333"}
  B50["B50 live owner stream found"]

  E4 --> P38
  P38 -- "yes: no appReady" --> B38
  P38 -- "no: wait for onReady" --> B38
  B38 -- "then" --> P26
  P26 -- "yes" --> B26
  P26 -- "no" --> P27
  P27 -- "yes" --> B27
  P27 -- "no" --> P28
  P28 -- "yes" --> B27
  P28 -- "no" --> P29
  P29 -- "yes" --> B28
  P29 -- "no: open" --> N1
  N1 -- "item" --> P33
  N1 -- "end / cancel, unknown id" --> B29
  P33 -- "yes" --> B30
  P33 -- "no" --> P34
  P34 -- "yes" --> B31
  P34 -- "no" --> N1
  N1 -- "Remote failure abort" --> P32
  N1 -- "plain abort" --> P32
  P32 -- "yes" --> B32
  P32 -- "no" --> B32
  N1 -- "throw" --> P33b
  P33b -- "yes" --> B33
  P33b -- "no" --> B34
  N1 -- "downlink item" --> P36
  P36 -- "yes" --> B36
  E4 --> P35
  P35 -- "yes" --> B35
  E4 --> P37
  P37 -- "yes" --> B37
  E5 --> P41
  P41 -- "yes" --> B41
  P41 -- "no" --> P39
  P39 -- "yes" --> B39
  P39 -- "no" --> P40
  P40 -- "yes" --> B40
  P40 -- "no" --> N2
  N2 -- "emit" --> P45
  N2 -- "scoped waterfall" --> B46
  P45 -- "withheld" --> B45
  P45 -- "delivered" --> B46
  E6 --> P41
  P41 -- "no, owner path" --> P42
  P42 -- "yes" --> B42
  P42 -- "no" --> P43
  P43 -- "yes" --> B43
  P43 -- "no" --> P44
  P44 -- "yes" --> B44
  P44 -- "no" --> P47
  P47 -- "yes" --> B47
  P47 -- "no" --> P48
  P48 -- "result, rejected, or no deliveries left" --> B48
  E49 --> P49
  P49 -- "yes" --> B49
  E50 --> P50
  P50 -- "yes" --> B50
  P50 -- "no: next stream" --> E50
```

```mermaid
flowchart TD
  E7(["apply(ctx) installs ctx.remote"])
  E8(["ctx.remote.$mount(contribution)"])
  E9(["generated method call / ctx.remote.$stream()"])
  E10(["ctx.remote.$stream(options) to RemoteStream"])
  E11(["new RemoteSnapshotStream / new RemoteJournalStream"])
  P53{"loader === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:186"}
  B53["B53 transport starts after loader readiness"]
  P52{"local === undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:243"}
  B52["B52 in-process carrier, else mux socket"]
  P51{"this.connection.interactions === 'none'<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:197"}
  B51["B51 $stream and $on throw"]
  P54{"methods.has(descriptor.method)<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:291"}
  B54["B54 $mount throws"]
  P55{"scoped !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:407"}
  B55["B55 scoped, direct, else unbound scoped"]
  P56{"!token.active<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:453"}
  B56["B56 gateway/internal: no longer mounted"]
  P57{"!result.ok<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:461"}
  B57["B57 Host code passed through"]
  P58{"prepared.signal.aborted<br/>vendor/dsh-harness/packages/api/gateway/src/client/index.ts:471"}
  B58["B58 gateway/cancelled"]
  B59["B59 gateway/internal from carrier"]
  B60["B60 unary result"]
  P61{"attempt === 1<br/>vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:168"}
  B61["B61 reopen once, then terminal"]
  P62{"connection.generation.getSnapshot() !== undefined<br/>vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:167"}
  B62["B62 wait for the next generation"]
  P63{"error instanceof RemoteStreamCarrierError<br/>vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:132"}
  B63["B63 terminal RemoteError"]
  P64{"snapshotSeen<br/>vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:77"}
  B64["B64 protocol violation via failed()"]
  P65{"!this.options.follows(last, first)<br/>vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:316"}
  B65["B65 gap repair page"]
  P66{"this.options.compare(cursor, last) <= 0<br/>vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:312"}
  B66["B66 duplicate entry dropped"]
  P67{"tail, before and follows disagree<br/>vendor/dsh-harness/packages/api/gateway/src/client/journal-stream.ts:199"}
  B67["B67 protocol violation via failed()"]

  E7 --> P53
  P53 -- "yes" --> B53
  P53 -- "no: after await" --> B53
  B53 -- "then" --> P52
  P52 -- "yes" --> B52
  P52 -- "no" --> B52
  B52 -- "then" --> P51
  P51 -- "yes" --> B51
  P51 -- "no: answer" --> P54
  E8 --> P54
  P54 -- "yes" --> B54
  P54 -- "no" --> E9
  E9 --> P55
  P55 -- "selected" --> B55
  B55 -- "then" --> P56
  P56 -- "yes" --> B56
  P56 -- "no" --> P57
  P57 -- "yes" --> B57
  P57 -- "no" --> P58
  P58 -- "yes" --> B58
  P58 -- "no" --> B59
  E9 -- "carrier returned value" --> B60
  E10 --> P61
  P61 -- "yes" --> B61
  P61 -- "no" --> B61
  B61 -- "then" --> P62
  P62 -- "no" --> B62
  P62 -- "yes" --> P63
  P63 -- "no" --> B63
  E11 --> P64
  P64 -- "yes" --> B64
  P64 -- "no" --> P65
  P65 -- "gap" --> B65
  P65 -- "follows" --> P66
  P66 -- "yes" --> B66
  P66 -- "no" --> P67
  P67 -- "yes" --> B67
```

## Invariants and traps

- Access is decided before lookup and Context resolution, so a refused call activates no Session — enforced by the order in `vendor/dsh-harness/packages/api/gateway/src/index.ts:801-826`.
- A stream's `signal` joins the Peer signal (`AbortSignal.any(stream ? [...joined, request.peer.signal] : joined)`), so a stream ends with its Peer while a unary call already running is not cancelled — `vendor/dsh-harness/packages/api/gateway/src/index.ts:1297`.
- `wireStream.open()` releases a `$events` uplink immediately so Client items are dropped rather than buffered — `vendor/dsh-harness/packages/api/gateway/src/index.ts:536`.
- `answers` is captured from the Peer principal when the event stream opens; a later principal change does not reclassify an open stream — `vendor/dsh-harness/packages/api/gateway/src/index.ts:584`.
- Broadcast resources are resolved once per frame and reused for every non-owner stream, and a notification with invalid resources reaches no non-owner — `vendor/dsh-harness/packages/api/gateway/src/index.ts:628-633`.
- Unary dispatch hands `invokePrepared` a fresh `AbortController`, so an uplink rejection cannot cancel an already-returned unary call — `vendor/dsh-harness/packages/api/gateway/src/index.ts:780`.
- Only a duplicate `open` closes the socket; overflow and item-after-end fail the logical stream only — compare `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:240` with `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:379` and `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:387`.
- The heartbeat timer is created once per server and `unref()`d, so it spans empty-client periods without holding the process open — `vendor/dsh-harness/packages/api/gateway/src/stream-server.ts:149`.
- One `RemoteStream` is single-consumer; it does not require a generation's opening item to be accepted before the next generation starts — `accept()` only resets the retry counter and decides the value passed to `ended(accepted)`, so the acceptance discipline belongs to the domain consumer — `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:87-93`, `:119-123`, `:128`. verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md
- `$mount` installs a fresh namespace's whole descriptor group synchronously inside the namespace fiber's apply, so a dependent unparked by the service never observes a namespace without its methods — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:367-379`.
- A generated stream handle primes the first downlink read in the constructor, so the `open` frame reaches the wire before any `send()` — `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:574`.
- Client unary calls never reject for a carrier problem: a carrier throw folds into a `{ ok: false }` envelope at `vendor/dsh-harness/packages/api/gateway/src/client/index.ts:466-473`, while only assembly faults throw — a missing `connection` (`:456`), an arity mismatch (`:510`), and a missing Client Context adapter or identity (`:523`, `:529`), all outside the carrier `try` opened at `:457`; an unmounted unary method returns the `gateway/internal` envelope instead of throwing. verified by round 2: vendor/dsh-harness/packages/api/gateway/src/client/AGENTS.md
- `RemoteStreamCarrierError` is the only retryable class; every other stream failure is marked and terminal (`terminalStreamFailure`) — `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:206-213`.
- `gateway/binding-invalid` is checked against `Reflect.get(value, 'service') !== original`, so a copied or proxied Service fails dispatch even with the right namespace — `vendor/dsh-harness/packages/api/gateway/src/index.ts:1567-1571`.

## Verify

```sh
# from vendor/dsh-harness
pnpm vitest run packages/api/gateway/tests/gateway.host.spec.ts   # cheapest Host dispatch suite
pnpm vitest run packages/api/gateway/tests                        # whole member
pnpm run typecheck
```

This study ran none of them (read-only unit).

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/api/gateway/src/client/` | owns the second published entry point `@deepseek-ai/dsh-api-gateway/client` (`apply` → `ctx.remote`) and its own Client compiler face `tsconfig.client.json`, while the package root compiles the Host face (`tsconfig.host.json`) | 2 |

The Client face is still inside this workspace member, so its rows are in the table above; round 2 would own them separately only if the face grows its own package manifest.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/gateway`
<!-- study:end -->
