# @deepseek-ai/dsh-client-connection

<!-- study:begin -->
## Scope

This package is the wire between the browser GUI and its Host. It admits a browser request (Host/Origin fence, launch token, signed cookie), carries Remote calls as JSON or multipart `client-request`/`server-response` envelopes over `POST /api/<endpoint>`, dispatches exact Fetch routes and logical RPC channels that other packages register, and hand out one `PeerScope` per caller identity. On the Client side it publishes the `ctx.connection` service, converts the Host's `$events` stream into a numbered connection generation, and runs the retry loop that decides when the GUI may treat itself as connected. Callers get: an HTTP status and body, a `ConnectionRpcResult`, a `PeerScope`, or a connection state/generation — nothing else.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host Cordis plugin (`"."` export) | Loader mounts `@deepseek-ai/dsh-client-connection` with `connection: { recovery, trustedHosts, cookieMaxAgeDays, maxRequestBodyBytes }` | `vendor/dsh-harness/packages/client/connection/src/index.ts:126` |
| HTTP `/api` prefix route | `POST /api/<endpoint>`, or `GET`/`HEAD`/`POST` on an exact route's path | `vendor/dsh-harness/packages/client/connection/src/index.ts:150` |
| HTTP `/connect` exact route | `GET /connect?token=<launch token>&interactions=answer\|none` | `vendor/dsh-harness/packages/client/connection/src/index.ts:161` |
| Service `admit` | `ctx.connection.admit(request)` from the Gateway WebSocket upgrade | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:129` |
| Service `admitConnection` | `ctx.connection.admitConnection(request)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:145` |
| Service `requestRejection` | `ctx.connection.requestRejection(request)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:123` |
| Service `authorizeIndex` | `ctx.connection.authorizeIndex(req, res)` from `dsh-host-frontend-static` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:193` |
| Service `authenticatedUrl` | `ctx.connection.authenticatedUrl(baseUrl)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:198` |
| Service `createSharedFetchHandler` | `ctx.connection.createSharedFetchHandler('/api')` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:207` |
| Service `rpc.handle` | `ctx.connection.rpc.handle(channel, handler)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:107` |
| Service `rpc.intercept` | `ctx.connection.rpc.intercept('/api', matches, handler)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:109` |
| Service `fetch.register` | `ctx.connection.fetch.register({ path, methods, requestBody, fetch })` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:118` |
| Service `createPeer` / class `Peer` | `ctx.connection.createPeer({ principal, interactions })`, `new Peer(owner, options)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:140` |
| Client Cordis plugin (`"./client"`: `lib/client.browser.js` / `lib/client.node.js`) | Loader mounts the browser plugin; `apply(ctx)` reads `location`, `__DSH_TRANSPORT__`, `__DSH_CONNECTION_RECOVERY__` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:343` |
| Client installer | `installConnection(ctx, { interactions, transport, recovery, location })` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:228` |
| Service `start` | `ctx.connection.start(sinks, config)` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:305` |
| Service `rpc.call` / `rpc.open` | `ctx.connection.rpc.call(channel, endpoint, payload, signal)` | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:37` |
| Service `openWebSocket` | `ctx.connection.openWebSocket('/api/remote.mux')` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:273` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `trustedHosts` entry rejected | plugin load throws `client-connection: trustedHosts entry "…" is not a bare host[:port] authority`; no route mounts | `if (entryUrl !== undefined && canonicalAuthority(entry, entryUrl) === entry.toLowerCase()) return` — arm: `return` not taken | `vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:55` | `trustedHosts: ['harness.internal/path']` | config `trustedHosts=[]` (`vendor/dsh-harness/packages/client/connection/src/index.ts:114`); a path, userinfo, dangling colon, zero-padded port or non-canonical host all fall through |
| `B02` | body cap below image capacity | load throws `client-connection maxRequestBodyBytes (…) must be at least … for the configured aggregate image limit` | `if (maxRequestBodyBytes < requiredImageBodyBytes) {` | `vendor/dsh-harness/packages/client/connection/src/index.ts:84` | `maxRequestBodyBytes: 1_000_000` with the default aggregate image limit | `requiredImageBodyBytes` = `ceil(imageLimits.maxMessageImageBytes * 4 / 3) + 1 MiB` (`vendor/dsh-harness/packages/client/connection/src/index.ts:81`); cross: `@deepseek-ai/dsh-attachment` owns `imageLimits.maxMessageImageBytes`; re-checked when `attachments` arrives (`vendor/dsh-harness/packages/client/connection/src/index.ts:166`); config `maxRequestBodyBytes=300 MiB` (`vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:15`) |
| `B03` | credential record malformed | load throws `client-connection: browser-session credential record has an unsupported format`, or `… has an invalid secret` | `if (record.kind !== 'grant' \|\| !isRecord(record.payload) \|\| record.payload.version !== STORED_SECRET_VERSION) {` (split over `:99`–`:100`) | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:99` | the `client-connection/browser-session` grant edited to `kind: 'token'` | cross: `@deepseek-ai/dsh-credentials` owns the record store; key `credentialKey('client-connection', 'browser-session')` (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:14`) |
| `B04` | cookie lifetime over range | load throws `client-connection: cookieMaxAgeDays exceeds the safe timestamp range` | `if (!Number.isSafeInteger(this.maxAgeMilliseconds)` (continues `\|\| !Number.isSafeInteger(Date.now() + this.maxAgeMilliseconds))` at `:218`) | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:217` | `cookieMaxAgeDays: 1e12` | config `cookieMaxAgeDays=30` (`vendor/dsh-harness/packages/client/connection/src/index.ts:115`) |
| `B05` | recovery timing invalid | throws `RangeError: connection recovery backoffFactor must be finite` | `if (!Number.isFinite(resolved.backoffFactor)) {` | `vendor/dsh-harness/packages/client/connection/src/recovery-config.ts:40` | `recovery: { backoffFactor: Number.POSITIVE_INFINITY }` | keys/defaults `backoffBaseMs=500`, `backoffFactor=2`, `backoffMaxMs=10000`, `generationReadyWarnMs=3000`, `generationReadyTimeoutMs=15000` (`vendor/dsh-harness/packages/client/connection/src/recovery-config.ts:26`–`:30`) |
| `B06` | Web carrier present | `/api` prefix route, `/connect` exact route and the `__DSH_CONNECTION_RECOVERY__` page global mount; disposers belong to the plugin fiber | `ctx.inject(['webServer'], (webCtx) => {` — arm: service provided | `vendor/dsh-harness/packages/client/connection/src/index.ts:141` | `dsh web` with `dsh-host-webserver` loaded | the recovery global is pushed at `vendor/dsh-harness/packages/client/connection/src/index.ts:143`; both routes register through `webCtx.effect` (`:160`, `:161`) |
| `B07` | no Web carrier (default) | no `/api`, no `/connect`, no recovery global; only the service registries and `createSharedFetchHandler` exist and the carrier dispatches Fetch itself | same line — arm: service never provided | `vendor/dsh-harness/packages/client/connection/src/index.ts:141` | the worker preview Host calls `connection.createSharedFetchHandler('/api')` | default for a Host-only composition; the page then keeps the `resolveConnectionConfig` defaults (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:349`) |
| `B08` | untrusted authority | 403 `forbidden`: plain text on `/api`, `{ rejection: 403 }` from `admit` | `if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts, protocol) && !isBindAddressAuthority(hostUrl, bindHost)) return false` | `vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:138` | `Host: evil.example` reaching a loopback listener (DNS rebinding) | accepted instead when loopback (`vendor/dsh-harness/packages/client/connection/src/loopback-hostname.ts:12`), the listener's bind IP (`vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:105`), or a `trustedHosts` entry matches (`:77`); a missing Host fails at `:135` |
| `B09` | cross-site marker | 403 `forbidden` | `if (header(request.headers, 'sec-fetch-site') === 'cross-site') return false` | `vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:143` | a fetch from another origin carrying `Sec-Fetch-Site: cross-site` | refused regardless of Origin, even on a trusted Host |
| `B10` | foreign Origin | 403 `forbidden` | `return hostUrl !== undefined && originUrl.host === hostUrl.host` — arm: false | `vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:175` | `Origin: http://localhost:5173` against `Host: 127.0.0.1:3092` | a non-http(s) or opaque `null` Origin fails earlier at `:173`; an absent Origin is accepted at `:149` because the Host fence already bound the request |
| `B11` | browser identity | admitted as the shared `browserPeer` (`principal { kind: 'owner' }`, `interactions 'answer'`); exact routes then treat the call as the owner | `if (this.browserAuth.isAuthenticated(request, secure)) return { peer: this.browserPeer }` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:133` | the `dsh-auth-…` cookie minted by the index exchange | `browserPeer` created at `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:94`; only a v1 payload satisfies `isAuthenticated` (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:357`); `secure` from `webServer.protocol` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:132`) |
| `B12` | API identity | admitted as that API Peer, with the `interactions` it declared at `/connect` | `return record === undefined ? { rejection: 401 } : { peer: record.peer }` — arm: `record` found | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:136` | `/connect?token=…&interactions=none` cookie replayed on `/api/...` while its socket is attached | only a v2 payload yields an id (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:368`) |
| `B13` | no live Peer | 401 `unauthorized` | same line — arm: `record === undefined` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:136` | a v2 cookie replayed after its WebSocket closed or after the Host restarted | the record is deleted by the upgrade's `release` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:157`); an unusable cookie resolves no id and reaches the same 401 at this line, after the gate in `B15` |
| `B14` | carrier disposed | 401 `unauthorized` | `if (this.disposed) return { rejection: 401 }` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:131` | a request in flight while the plugin fiber unloads | checked after trust (`B08`) and before any cookie |
| `B15` | cookie fails verification | 401 — no identity; the request is treated as unauthenticated | `if (payload === undefined \|\| payload.authority !== authority) return undefined` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:378` | a cookie copied to another `host:port`, or one byte of the signature flipped | the same `undefined` for a missing cookie or authority (`:374`), a bad signature or version (`:151`–`:180`), and an out-of-window cookie (`:380`); the 401 body depends on the surface (`B13`, `B23`, `B30`) |
| `B16` | `connection/request` listener short-circuits | the listener owns the response; `bridge` never runs and the request body is never read | `await webCtx.waterfall('connection/request', req, res, () => bridge(req, res, fetchHandler, admission.peer, maxRequestBodyBytes))` — arm: a listener returns without `next()` | `vendor/dsh-harness/packages/client/connection/src/index.ts:157` | desktop refusing new API work during an approved installation | cross: `@deepseek-ai/cordis` owns waterfall short-circuit semantics |
| `B17` | buffered body forwarded (default) | the handler receives a `Request` with the whole body buffered, under the byte cap | `if (bodyMode === 'buffered') {` | `vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:61` | a `POST /api/session/list` JSON envelope under the cap | `requestBodyMode` answers `'buffered'` when no exact route claims the method (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:213`) |
| `B18` | body over cap | 413 with `connection: close`; the request is destroyed and the handler never runs | `if (declaredLength !== undefined && Number(declaredLength) > maxRequestBodyBytes) {` | `vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:63` | 301 MiB `Content-Length` with the default 300 MiB cap | the same 413 mid-body at `vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:74`; the cap comes from the Host route (`vendor/dsh-harness/packages/client/connection/src/index.ts:157`) or `DEFAULT_MAX_REQUEST_BODY_BYTES` (`vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:42`) |
| `B19` | streaming body | backpressured chunks reach the handler with no aggregate cap; the response carries `connection: close` while the request is unread | `return route?.methods.has(method) === true ? route.requestBody : 'buffered'` — arm: `'streaming'` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:213` | a raw file-upload route registered with `requestBody: 'streaming'` | bridge arm `vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:88`; the route owns persistence, cancellation and quota |
| `B20` | duplicate API socket | 409 from `admitConnection`; the second upgrade is refused | `if (record.ownsSocket) return { rejection: 409 }` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:150` | two `/api/remote.mux` upgrades with the same API cookie | `ownsSocket` is set at `:151` and cleared only by `release` |
| `B21` | browser Peer at upgrade | admitted with a no-op `release`: a socket never disposes the shared browser Peer | `if (record === undefined) return { ...admission, release: () => Promise.resolve() }` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:149` | a browser WebSocket upgrade with the v1 cookie | the browser Peer outlives every socket |
| `B22` | API Peer claims its socket | the upgrade owns one Peer; `release` deletes the record and disposes the Peer, so later HTTP with that cookie is 401 | `record.ownsSocket = true` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:151` | an API upgrade with a v2 cookie | release body `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:155`–`:159`; idempotent through the `released` cache |
| `B23` | `/connect` untrusted or disposed | 403 `forbidden`, or 401 `unauthorized` when disposed, before any token work | `if (!this.isTrusted(request) \|\| this.disposed) {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:181` | `/connect` reached with a rebound Host | status chosen at `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:182` |
| `B24` | invalid interactions declaration | 400 `interactions must be declared once as answer or none` | `if (declarations.length > 1 \|\| (interactions !== 'answer' && interactions !== 'none')) {` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:323` | `GET /connect?token=…&interactions=answer&interactions=none` | the default `'none'` is applied first (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:322`) |
| `B25` | `/connect` token check fails | 401 authentication-required page | `if (req.method !== 'GET' \|\| url.pathname !== CONNECT_PATH \|\| tokens.length !== 1` (continues `\|\| authority === undefined \|\| !tokenMatches(tokens.join(''), this.launchToken))` at `:331`) | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:330` | `/connect` without `token`, or with a token from a previous process | tokens are per process (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:61`–`:67`) |
| `B26` | `/connect` exchange succeeds | 302 to `./api/remote.mux` with a v2 API cookie; the Peer was published before the redirect | `res.writeHead(302, {` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:339` | `GET /connect?token=<printed token>` | Peer published first at `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:337` |
| `B27` | index token exchange | 303 to `./` with the signed v1 cookie; the token leaves the URL | `if (req.method === 'GET' && url.pathname === '/' && tokens.length === 1` (continues `&& authority !== undefined && tokenMatches(tokens.join(''), this.launchToken)) {` at `:270`) | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:269` | `GET /?token=<printed token>` | only `GET /`; cookie attributes come from `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:138` |
| `B28` | index redirect for a valid cookie | 303 to `./` without a new `Set-Cookie` | `if (req.method === 'GET' && url.pathname === '/' && this.isAuthenticated(req, secure)) {` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:290` | reopening a bookmarked `/?token=<stale token>` after the cookie was minted | this arm does not re-validate the token |
| `B29` | index served | the caller may serve `index.html` (`true`) | `if (this.isAuthenticated(req, secure)) return true` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:302` | `GET /` with a valid cookie and no query token | default path of the index entry point |
| `B30` | index unauthenticated | 401 `dsh web authentication required; reopen the URL printed by dsh web.` (empty body for `HEAD`) | `this.writeUnauthorized(req, res)` | `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:303` | `GET /` with no cookie and no token | the token arm reaches the same 401 at `vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:299`; body written at `:385`–`:393` |
| `B31` | exact route, owner Peer | that route's `fetch` answers; the RPC interceptor is not consulted | `if (route?.methods.has(request.method) === true) {` — owner arm | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:218` | `GET /api/deliverables/…` registered by `dsh-client-ui-deliverables` | exact routes bypass Gateway access checks, so the owner test below is the only gate |
| `B32` | exact route, non-owner Peer | 403 `forbidden` | `if (peer.principal.kind !== 'owner') return Promise.resolve(new Response('forbidden', { status: 403 }))` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:221` | an in-process Peer created with a non-owner principal calls an exact route | browser and API Peers both carry `{ kind: 'owner' }` today, so only a future principal reaches this |
| `B33` | unclaimed request (default) | 404 `not found` | `if (endpoint === undefined \|\| interceptor === undefined \|\| !interceptor.matches(endpoint)) {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:226` | `POST /api/unknown` with no interceptor registered | the fallback when neither an exact route nor the interceptor claims the request |
| `B34` | interceptor claims the endpoint | the interceptor handler answers with the admitted Peer | `return interceptor.fetchHandler.fetch(request, peer)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:229` | the Typert Gateway interceptor owning `POST /api/remote.mux…` | a shared channel's interceptor is limited to `/api` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:285`) |
| `B35` | wrong method or endpoint | 404 `not found` | `if (request.method !== 'POST' \|\| endpoint === undefined) {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:312` | `GET /api/session/list` on an interceptor channel | the endpoint must be non-empty URL-safe path segments (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:361`) |
| `B36` | wrong media type | 415 `content type must be application/json` | `if (mediaType !== 'application/json') {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:317` | `POST` with `content-type: text/plain` | parameters are stripped and the value lowercased first (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:316`) |
| `B37` | body not JSON | 400 `body is not JSON` | `return new Response('body is not JSON', { status: 400 })` — arm: `body = await request.json()` rejected (`:323`) | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:325` | body `not-json` | |
| `B38` | envelope invalid or method mismatch | HTTP 200 with a `server-response` envelope carrying `gateway/bad-request`; `rpcId` echoed when it is a string, else `invalid-request` | `if (!envelope.success) {` (and `if (message.method !== endpoint) {` at `:333`) | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:329` | `{"type":"client-request","rpcId":"a","method":"other","payload":{}}` | the 200 comes from `Response.json` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:379`); fallback id at `:353`; the path validator is `clientRequestSchema` (`vendor/dsh-harness/packages/client/connection/src/rpc-schema.ts:35`) |
| `B39` | handler rejects | 500 plain text `handler failure: <error>`; no envelope, so a client throws instead of receiving `{ ok: false }` | `} catch (error) {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:344` | a handler that throws `new Error('db down')` | a business failure must be a `{ ok: false, error }` result (`B40`) |
| `B40` | handler result, no attachments | 200 `application/json` `server-response` envelope with `ok`/`value`/`error` | `if (attachments === undefined \|\| attachments.length === 0) return Response.json(body)` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:383` | a handler returning `{ ok: true, value: { … } }` | `attachments` is destructured out of the body (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:381`) |
| `B41` | handler result with attachments | 200 `multipart/form-data`: one JSON `metadata` part plus one `bytes-<n>` part per attachment, placeholders left as `null` | same line — arm: false | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:383` | a handler returning bytes at `value.bytes` | parts built at `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:384`–`:392`; the client restores them (`B62`) |
| `B42` | `rpc.handle` channel rejected | registration throws `connection: invalid or reserved RPC channel "…"`; no route mounts | `if (!CHANNEL_PATTERN.test(channel) \|\| channel === '/api') {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:396` | `rpc.handle('/api/x', handler)` or `rpc.handle('/api', …)` | `/api` is reserved for `intercept`; the channel must be a non-empty URL-safe leaf (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:37`) |
| `B43` | `rpc.intercept` rejected | registration throws for a non-`/api` channel, or for a second interceptor on it | `if (channel !== API_PATH) {` (duplicate at `:293`) | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:285` | two packages calling `intercept('/api', …)` | one interceptor per shared channel |
| `B44` | `fetch.register` rejected | registration throws for a path outside `/api`, an empty method list, a repeated method, or a duplicate path | `if (endpointFromPath(API_PATH, route.path) === undefined) {` | `vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:402` | `fetch.register({ path: '/api/bad//path', methods: ['GET'], … })` | also `:406` (no methods), `:410` (repeated method), duplicate path at `:245` |
| `B45` | Peer interaction default | a Peer created without `interactions` participates in forwarded events as `answer` | `this.interactions = options.interactions ?? 'answer'` | `vendor/dsh-harness/packages/client/connection/src/peer.ts:40` | `new Peer(ctx, { principal: { kind: 'owner' } })` | `createPeer` passes the option through (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:141`) |
| `B46` | transport error mapping | a rejected transport operation becomes `{ ok: false, error: { code: 'gateway/internal', message } }`, using `String(error)` when it is not an `Error` | `message: error instanceof Error ? error.message : String(error),` | `vendor/dsh-harness/packages/client/connection/src/rpc.ts:61` | `transportError('boom')` → message `boom` | code fixed at `vendor/dsh-harness/packages/client/connection/src/rpc.ts:60` |
| `B47` | loopback classification | true for `localhost`, `[::1]`, and any `127.0.0.0/8` literal; false for every other hostname | `if (hostname === 'localhost' \|\| hostname === '[::1]') return true` | `vendor/dsh-harness/packages/client/connection/src/loopback-hostname.ts:13` | `127.0.0.1` → true, `10.0.0.5` → false | the 127/8 shape is at `vendor/dsh-harness/packages/client/connection/src/loopback-hostname.ts:15`–`:17`; consumed by `B08` and the client's `isLoopback` (`B50`) |
| `B48` | client interaction default | `interactions` is `'answer'` for a page composition and `'none'` for a non-page one, unless supplied | `const interactions = options.interactions ?? (pageLocation === undefined ? 'none' : 'answer')` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:232` | `installConnection(ctx, { location })` → `answer`; `installConnection(ctx)` → `none` | forwarded-event participation only |
| `B49` | logical carrier replaces HTTP | `ctx.connection.rpc` is `transport.rpc` itself: no envelopes, no `fetch`, no `openStream` | `const rpc = transport?.rpc ?? createWebConnectionRpc(transport?.fetch, transport?.openStream)` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:233` | the whole-client test tier and the worker tunnel pass `rpc` | the HTTP caller is built at `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:34` |
| `B50` | privileged surface | `isLoopback` is true when the transport declares `ownsHost`, when there is no page location, or when the page hostname is loopback | `isLoopback: transport?.ownsHost === true \|\| pageLocation === undefined \|\| isLoopbackHostname(pageLocation.hostname),` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:274` | served page on `127.0.0.1` → true, on a LAN address → false | a non-page composition always reports true |
| `B51` | second generation source | registration throws `connection: a generation source is already registered` | `if (generationSource !== undefined) {` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:294` | two consumers registering `$events` | the disposer withdraws only its own source (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:299`) |
| `B52` | `start` rejected | throws when a loop is already owned, or when no source is registered | `if (owner !== undefined) throw new Error('connection: the stream loop is already owned by another consumer')` (and `if (source === undefined)` at `:308`) | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:306` | calling `ctx.connection.start(sinks)` twice | `stop()` releases ownership (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:332`) |
| `B53` | offline | state `disconnected`; automatic attempts suspend until `online` resets the sequence | `if (!this.networkAvailable && !this.immediateRetry) {` | `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:167` | the browser fires `offline` | state emitted at `:170`, and on the `setNetworkAvailable(false)` transition at `:133` |
| `B54` | retry after loss | the attempt counter increments, a jittered `cap / 2 + rand · cap / 2` delay is awaited, then `onReconnectRequested()` runs once and a fresh source opens | `if (!immediate) {` | `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:188` | a second consecutive loss → cap `backoffBaseMs · backoffFactor` = 1 s, delay 500–1000 ms | cap formula `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:141`, jitter `:146`, sink call `:197`; a manual reconnect skips this arm (`B59`) |
| `B55` | readiness | state `connected`, `onConnected(host)` fires, and a numbered generation is published only after the source's `ready` item | `const host = await Promise.race([` — arm: `waitForReady` resolved with a host | `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:248` | the `$events` stream sends `{ type: 'ready', clientId, host: { home } }` | `attempt` reset at `:253`; the sink call is guarded by `isGenerationActive` (`:256`) |
| `B56` | never ready | the generation is cancelled and the loop retries | `} catch (error) {` | `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:259` | a Host that never answers the handshake | deadline `generationReadyTimeoutMs=15000` (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:298`), warning `generationReadyWarnMs=3000` (`:296`), early end at `:231` |
| `B57` | generation withdrawn | any state other than `connected` publishes `generation: undefined` | `if (state !== 'connected') {` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:320` | the first `connecting` after a manual reconnect | consumers see `getSnapshot()` undefined while reconnecting |
| `B58` | no network watch | outside a browser, or with no `navigator.onLine`, no `online`/`offline` listener is installed and retries never suspend | `if (browser === undefined \|\| initiallyAvailable === undefined) return () => {}` | `vendor/dsh-harness/packages/client/connection/src/client/index.ts:211` | `lib/client.node.js` in a Node process | the disposer removes both listeners (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:217`–`:220`) |
| `B59` | manual reconnect | from a running loop: state `connecting`, the retry sequence resets, and the current generation or delay is aborted so retry 1 starts immediately; from a stopped loop it does nothing | `if (!this.running) return` — arms: running / not running | `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:114` | `ctx.connection.reconnect()` while offline | `immediateRetry` set at `:116`; the loop then skips the sleep at `:188` |
| `B60` | invalid target | `call` throws `connection: invalid RPC target "…"` without sending | `if (!CHANNEL_PATTERN.test(channel)` (continues `\|\| segments.some(…)` at `:179`) | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:178` | `rpc.call('/api', '../x', …)` | the channel and endpoint share the Host's patterns (`vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:11`–`:12`) |
| `B61` | transport failure | throws `transport failure for /channel/endpoint: HTTP <status>` | `if (!response.ok) {` | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:58` | a 500 from `B39`, or a 413 from `B18` | the status is the only information preserved |
| `B62` | multipart success | attachments are restored as `Uint8Array` at their `null` placeholders; the caller receives `{ ok: true, value }` | `const full = mediaType === 'multipart/form-data'` — arm: true | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:62` | a file-read RPC returning bytes | the parser walks the attachment table at `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:83`–`:139` |
| `B63` | JSON success | the envelope is parsed and its `result` returned — `{ ok: true }` or the endpoint's `{ ok: false, error }` | same line — arm: false | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:64` | any ordinary RPC | `parseConnectionResponse` (`vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:141`) |
| `B64` | correlation mismatch | throws `rpcId mismatch for <endpoint>: sent <id>, got <id>` | `if (full.rpcId !== rpcId) {` | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:66` | a proxy or handler that re-mints `rpcId` | the id is minted per call (`vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:39`) |
| `B65` | malformed response | `TypeError` `connection: invalid server-response …`, or `connection: invalid binary response …` | `if (!isRecord(value) \|\| value.type !== 'server-response' \|\| typeof value.rpcId !== 'string') {` | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:145` | a JSON body that is not a `server-response` envelope | the same class for the binary table (`:93`, `:97`, `:102`, `:119`, `:125`, `:129`, `:134`) and a malformed `ok: false` error (`:156`, `:160`) |
| `B66` | in-process stream | `open` exists only when the carrier supplied `openStream`; on `/api` it returns the decoded stream | `...openStream === undefined ? {} : {` — arm: supplied | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:71` | the worker tunnel's Gateway stream | the browser carrier has no `open` member at all |
| `B67` | stream on another channel | throws `connection: worker-local streams require the /api channel, got "…"` | `if (channel !== '/api') {` | `vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:74` | `rpc.open('/rpc', 'session/follow', …)` | target validation runs first (`B60`) |
| `B68` | no stream base | `openWebSocket` throws `connection: WebSocket carrier requires streamBaseUrl outside a document` | `if (base === undefined) throw new Error('connection: WebSocket carrier requires streamBaseUrl outside a document')` | `vendor/dsh-harness/packages/client/connection/src/client/socket.ts:62` | `openWebSocket` from a Node process without `transport.streamBaseUrl` | the base defaults to `document.baseURI` (`vendor/dsh-harness/packages/client/connection/src/client/socket.ts:61`) |
| `B69` | TLS upgrade | the socket protocol is `wss:` for an `https:` base and `ws:` otherwise | `url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'` | `vendor/dsh-harness/packages/client/connection/src/client/socket.ts:64` | `openWebSocket('/api/remote.mux')` on an HTTPS page | the default factory is `new WebSocket(url)` (`vendor/dsh-harness/packages/client/connection/src/client/socket.ts:58`) |

Excluded, with the reason each fails the observability test:

- `publishGeneration` / `publishState` early return on an equal value (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:242`, `:253`) — an equal snapshot is invisible to subscribers.
- the deduplicated state emission `if (this.lastState === state) return` (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:272`) — re-emitting the same state changes no caller-visible value.
- listener and sink exception isolation (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:247`, `vendor/dsh-harness/packages/client/connection/src/client/connection.ts:278`) — the only outcome is a console line.
- `if (this.running) return` in `ConnectionController.start` (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:98`) — starting twice equals starting once.
- `releaseOwner`'s stale-owner guard (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:264`) — a superseded loop's `stop()` has nothing left to release.
- the late-readiness guard `if (!ownsGeneration() || !Object.is(generation, nextGeneration)) return` (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:316`) — a sink call after cancellation produces nothing.
- `if (this.retryDelay === retryDelay) this.retryDelay = null` and the `isRunning()` re-reads after an await (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:172`, `:193`, `:151`) — teardown liveness bookkeeping with no output of its own.
- the bridge's disconnect and backpressure arms (`vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:109`, `:113`, `:98`, `:101`) — flow control plus a header already implied by the body mode in `B19`.
- `if (attachments === undefined) return` in the capacity check (`vendor/dsh-harness/packages/client/connection/src/index.ts:80`) — the same check re-runs when `attachments` arrives (`:166`), so the load outcome does not change.
- `if (secret === undefined) throw` after `modifyRecord` (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:195`) — the provider's contract always returns the record it was asked to create.
- `if (!res.writableEnded) abort.abort()` in the bridge's close handler (`vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:51`) — abort bookkeeping whose only effect appears through `B19`.
- `processLaunchToken`'s cached token lookup (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:62`) — an internal cache; the token is one per process either way.
- `if (header(...) === undefined) return false` / `if (hostUrl === undefined) return false` (`vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:135`, `:137`) — the same 403 as `B08` and Node always supplies `Host`.
- `if (origin === undefined) return true` (`vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:149`) — the accept arm of `B10`'s gate, not a separate outcome.
- the locale files (`locale/*.json`) — a package title for the plugin registry, no decision.

## Selection paths

```mermaid
flowchart TD
  E1(["Loader mounts the Host plugin apply(ctx, config)"])
  F1{"entryUrl !== undefined && canonicalAuthority(entry, entryUrl) === entry.toLowerCase()<br/>vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:55"}
  B01["B01 load fails: trustedHosts entry is not a bare host[:port] authority"]
  F2{"maxRequestBodyBytes < requiredImageBodyBytes<br/>vendor/dsh-harness/packages/client/connection/src/index.ts:84"}
  B02["B02 load fails: maxRequestBodyBytes below the aggregate image capacity"]
  F3{"record.kind !== 'grant' || !isRecord(record.payload) || record.payload.version !== STORED_SECRET_VERSION<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:99"}
  B03["B03 load fails: browser-session credential record malformed"]
  F4{"!Number.isSafeInteger(maxAgeMilliseconds) || !Number.isSafeInteger(Date.now() + maxAgeMilliseconds)<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:217"}
  B04["B04 load fails: cookieMaxAgeDays exceeds the safe timestamp range"]
  F5{"!Number.isFinite(resolved.backoffFactor)<br/>vendor/dsh-harness/packages/client/connection/src/recovery-config.ts:40"}
  B05["B05 throws RangeError: recovery backoffFactor is not finite"]
  P1{"ctx.inject(['webServer'], (webCtx) => …)<br/>vendor/dsh-harness/packages/client/connection/src/index.ts:141"}
  B06["B06 /api and /connect routes plus the recovery page global mount"]
  B07["B07 no Web carrier: registries and the shared fetch handler only"]
  E1 --> F1
  F1 -- "no" --> B01
  F1 -- "yes" --> F2
  F2 -- "no" --> B02
  F2 -- "yes" --> F3
  F3 -- "no" --> B03
  F3 -- "yes" --> F4
  F4 -- "no" --> B04
  F4 -- "yes" --> F5
  F5 -- "no" --> B05
  F5 -- "yes" --> P1
  P1 -- "provided" --> B06
  P1 -- "never provided" --> B07
  E2(["POST /api/endpoint on the Web carrier"])
  G1{"!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(...) && !isBindAddressAuthority(...)<br/>vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:138"}
  B08["B08 403 forbidden: Host is not loopback, the bind IP, or a trustedHosts entry"]
  G2{"header(request.headers, 'sec-fetch-site') === 'cross-site'<br/>vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:143"}
  B09["B09 403 forbidden: the request is marked cross-site"]
  G3{"originUrl.host !== hostUrl.host, or the Origin scheme is not http(s)<br/>vendor/dsh-harness/packages/client/connection/src/api-request-trust.ts:175"}
  B10["B10 403 forbidden: Origin names another authority"]
  D0{"this.disposed<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:131"}
  B14["B14 401 unauthorized: the carrier is disposed"]
  A1{"this.browserAuth.isAuthenticated(request, secure)<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:133"}
  B11["B11 admitted as the shared browserPeer"]
  A2{"browserAuth.authenticateApi(request, secure) resolves a live record<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:136"}
  B12["B12 admitted as that API Peer"]
  B13["B13 401 unauthorized: no live Peer for this request"]
  B15["B15 401: the cookie fails verification"]
  W1{"webCtx.waterfall('connection/request', req, res, next)<br/>vendor/dsh-harness/packages/client/connection/src/index.ts:157"}
  B16["B16 a listener owns the response: bridge never runs"]
  T0{"route?.methods.has(method) === true ? route.requestBody : 'buffered'<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:213"}
  CAP1{"declared content-length or received bytes > maxRequestBodyBytes<br/>vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:63"}
  B17["B17 buffered body forwarded to the handler"]
  B18["B18 413 and the request is destroyed"]
  B19["B19 streaming body: backpressured chunks, no aggregate cap"]
  E2 --> G1
  G1 -- "yes" --> B08
  G1 -- "no" --> G2
  G2 -- "yes" --> B09
  G2 -- "no" --> G3
  G3 -- "mismatch" --> B10
  G3 -- "no Origin, or same authority" --> D0
  D0 -- "yes" --> B14
  D0 -- "no" --> A1
  A1 -- "yes" --> B11
  A1 -- "no" --> A2
  A2 -- "id and live record" --> B12
  A2 -- "id but no record" --> B13
  A2 -- "no id" --> B15
  B11 --> W1
  B12 --> W1
  W1 -- "a listener returns without next()" --> B16
  W1 -- "next() reached" --> T0
  T0 -- "buffered" --> CAP1
  CAP1 -- "no" --> B17
  CAP1 -- "yes" --> B18
  T0 -- "streaming" --> B19
  E3(["Gateway WebSocket upgrade claims a Peer"])
  U0{"record.ownsSocket<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:150"}
  B20["B20 409: the API socket is already owned"]
  U1{"record === undefined<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:149"}
  B21["B21 browser Peer: admitted with a no-op release"]
  B22["B22 API Peer claims its socket; release disposes it"]
  E3 --> U1
  U1 -- "yes" --> B21
  U1 -- "no" --> U0
  U0 -- "yes" --> B20
  U0 -- "no" --> B22
```

```mermaid
flowchart TD
  E4(["GET /connect?token=…&interactions=answer|none"])
  K1{"!this.isTrusted(request) || this.disposed<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:181"}
  B23["B23 403 forbidden, or 401 when disposed"]
  K2{"declarations.length > 1 || (interactions !== 'answer' && interactions !== 'none')<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:323"}
  B24["B24 400: interactions must be declared once as answer or none"]
  K3{"req.method !== 'GET' || pathname !== CONNECT_PATH || tokens.length !== 1 || authority undefined || !tokenMatches(...)<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:330"}
  B25["B25 401 authentication-required page"]
  B26["B26 302 to ./api/remote.mux with a v2 API cookie"]
  E4 --> K1
  K1 -- "yes" --> B23
  K1 -- "no" --> K2
  K2 -- "yes" --> B24
  K2 -- "no" --> K3
  K3 -- "yes" --> B25
  K3 -- "no" --> B26
  E5(["GET / index request from frontend-static"])
  I1{"tokens.length > 0<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:267"}
  I2{"GET && pathname === '/' && tokens.length === 1 && authority !== undefined && tokenMatches(...)<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:269"}
  B27["B27 303 to ./ with the signed v1 cookie"]
  I3{"GET && pathname === '/' && this.isAuthenticated(req, secure)<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:290"}
  B28["B28 303 to ./ without a new cookie"]
  I4{"this.isAuthenticated(req, secure)<br/>vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:302"}
  B29["B29 index.html may be served"]
  B30["B30 401 authentication-required page"]
  E5 --> I1
  I1 -- "yes" --> I2
  I2 -- "yes" --> B27
  I2 -- "no" --> I3
  I3 -- "yes" --> B28
  I3 -- "no" --> B30
  I1 -- "no" --> I4
  I4 -- "yes" --> B29
  I4 -- "no" --> B30
  E6(["createSharedFetchHandler('/api').fetch(request, peer)"])
  S1{"route?.methods.has(request.method) === true<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:218"}
  S2{"peer.principal.kind !== 'owner'<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:221"}
  B31["B31 the exact route's fetch answers"]
  B32["B32 403 forbidden: a non-owner Peer on an exact route"]
  S3{"endpoint === undefined || interceptor === undefined || !interceptor.matches(endpoint)<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:226"}
  B33["B33 404 not found"]
  B34["B34 the interceptor handler answers"]
  E6 --> S1
  S1 -- "yes" --> S2
  S2 -- "no" --> B31
  S2 -- "yes" --> B32
  S1 -- "no" --> S3
  S3 -- "yes" --> B33
  S3 -- "no" --> B34
  E7(["POST channel/endpoint on a registered logical channel or the interceptor"])
  R1{"request.method !== 'POST' || endpoint === undefined<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:312"}
  B35["B35 404 not found"]
  R2{"mediaType !== 'application/json'<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:317"}
  B36["B36 415: content type must be application/json"]
  R3{"body = await request.json() rejects<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:323"}
  B37["B37 400: body is not JSON"]
  R4{"!envelope.success || message.method !== endpoint<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:329"}
  B38["B38 200 with a gateway/bad-request envelope"]
  R5{"the handler rejects<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:344"}
  B39["B39 500 plain text: handler failure"]
  R6{"attachments === undefined || attachments.length === 0<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:383"}
  B40["B40 200 JSON server-response envelope"]
  B41["B41 200 multipart/form-data with a metadata part"]
  E7 --> R1
  R1 -- "yes" --> B35
  R1 -- "no" --> R2
  R2 -- "yes" --> B36
  R2 -- "no" --> R3
  R3 -- "rejects" --> B37
  R3 -- "parses" --> R4
  R4 -- "yes" --> B38
  R4 -- "no" --> R5
  R5 -- "rejects" --> B39
  R5 -- "returns a result" --> R6
  R6 -- "yes" --> B40
  R6 -- "no" --> B41
  E8(["ctx.connection.rpc.handle(channel, handler)"])
  RG1{"!CHANNEL_PATTERN.test(channel) || channel === '/api'<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:396"}
  B42["B42 registration throws: invalid or reserved channel"]
  E9(["ctx.connection.rpc.intercept('/api', matches, handler)"])
  RG2{"channel !== API_PATH || this.interceptors.has(channel)<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:285"}
  B43["B43 registration throws: wrong channel or a second interceptor"]
  E10(["ctx.connection.fetch.register(route)"])
  RG3{"endpointFromPath(API_PATH, route.path) === undefined, empty or repeated methods, duplicate path<br/>vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:402"}
  B44["B44 registration throws: invalid or duplicate exact route"]
  E8 --> RG1
  RG1 -- "yes" --> B42
  RG1 -- "no" --> E7
  E9 --> RG2
  RG2 -- "yes" --> B43
  RG2 -- "no" --> E6
  E10 --> RG3
  RG3 -- "yes" --> B44
  RG3 -- "no" --> E6
  E11(["new Peer(owner, options) / ctx.connection.createPeer(...)"])
  PE1{"options.interactions === undefined<br/>vendor/dsh-harness/packages/client/connection/src/peer.ts:40"}
  B45["B45 interactions default to answer"]
  E11 --> PE1
  PE1 -- "yes" --> B45
  PE1 -- "no" --> B45
  E12(["transportError(error)"])
  TE1{"error instanceof Error<br/>vendor/dsh-harness/packages/client/connection/src/rpc.ts:61"}
  B46["B46 gateway/internal with error.message, or String(error)"]
  E12 --> TE1
  TE1 -- "yes" --> B46
  TE1 -- "no" --> B46
  E13(["isLoopbackHostname(hostname)"])
  LP1{"hostname === 'localhost' || hostname === '[::1]'<br/>vendor/dsh-harness/packages/client/connection/src/loopback-hostname.ts:13"}
  B47["B47 loopback true for localhost, [::1] and 127/8; false otherwise"]
  E13 --> LP1
  LP1 -- "yes" --> B47
  LP1 -- "no" --> B47
```

```mermaid
flowchart TD
  E14(["Loader mounts the ./client plugin; apply(ctx) reads location, __DSH_TRANSPORT__ and __DSH_CONNECTION_RECOVERY__"])
  CI1{"pageLocation === undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:232"}
  B48["B48 interactions default to answer for a page, none otherwise"]
  N1{"browser === undefined || initiallyAvailable === undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:211"}
  B58["B58 no online/offline watching outside a browser"]
  CI2{"transport?.ownsHost === true || pageLocation === undefined || isLoopbackHostname(pageLocation.hostname)<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:274"}
  B50["B50 isLoopback reports whether the privileged surface is reachable"]
  CI3{"transport?.rpc !== undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:233"}
  B49["B49 transport.rpc replaces the HTTP caller"]
  CI4{"generationSource !== undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:294"}
  B51["B51 registerGenerationSource throws"]
  E14 --> CI1
  CI1 -- "page" --> B48
  CI1 -- "no page" --> B48
  CI1 -- "either" --> N1
  N1 -- "yes" --> B58
  N1 -- "no" --> CI2
  CI2 -- "true" --> B50
  CI2 -- "false" --> B50
  CI2 -- "either" --> CI3
  CI3 -- "yes" --> B49
  CI3 -- "no" --> CI4
  CI4 -- "yes" --> B51
  CI4 -- "no" --> E15
  E15(["ctx.connection.start(sinks, config)"])
  SR1{"owner !== undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:306"}
  SR2{"source === undefined<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:308"}
  B52["B52 start throws: loop already owned, or no generation source"]
  E15 --> SR1
  SR1 -- "yes" --> B52
  SR1 -- "no" --> SR2
  SR2 -- "yes" --> B52
  SR2 -- "no" --> L0
  L0{"!this.networkAvailable && !this.immediateRetry<br/>vendor/dsh-harness/packages/client/connection/src/client/connection.ts:167"}
  B53["B53 disconnected: automatic attempts suspend until online"]
  L1{"retry && !immediate && !isRetryInterrupted(immediate)<br/>vendor/dsh-harness/packages/client/connection/src/client/connection.ts:187"}
  B54["B54 retry: jittered backoff, then onReconnectRequested and a fresh source"]
  L4{"Promise.race([waitForReady(...), sourceLost])<br/>vendor/dsh-harness/packages/client/connection/src/client/connection.ts:248"}
  B55["B55 connected: generation published and onConnected fires"]
  B56["B56 never ready: generation cancelled and the loop retries"]
  L0 -- "offline" --> B53
  L0 -- "online" --> L1
  L1 -- "yes" --> B54
  L1 -- "no" --> L4
  L4 -- "ready wins" --> B55
  L4 -- "source ends, fails, or the deadline expires" --> B56
  E16(["controller emits a state to the onStateChange sink"])
  ST1{"state !== 'connected'<br/>vendor/dsh-harness/packages/client/connection/src/client/index.ts:320"}
  B57["B57 generation published as undefined"]
  E16 --> ST1
  ST1 -- "yes" --> B57
  ST1 -- "no, connected" --> B55
  E17(["ctx.connection.reconnect()"])
  RC1{"!this.running<br/>vendor/dsh-harness/packages/client/connection/src/client/connection.ts:114"}
  B59["B59 connecting and an immediate replacement, or a no-op before start"]
  E17 --> RC1
  RC1 -- "running" --> B59
  RC1 -- "not running" --> B59
  E18(["ctx.connection.rpc.call(channel, endpoint, payload, signal)"])
  C0{"!CHANNEL_PATTERN.test(channel) || a segment is empty, '.', '..' or invalid<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:178"}
  B60["B60 throws: invalid RPC target"]
  C1{"!response.ok<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:58"}
  B61["B61 throws: transport failure with the HTTP status"]
  C2{"mediaType === 'multipart/form-data'<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:62"}
  MB1{"attachment table, parts and placeholders valid<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:97"}
  JB1{"value.type === 'server-response' && result is an envelope<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:145"}
  B65["B65 throws TypeError: malformed response"]
  CM1{"full.rpcId !== rpcId<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:66"}
  B64["B64 throws: rpcId mismatch"]
  B62["B62 attachments restored, result returned"]
  B63["B63 result returned from the JSON envelope"]
  E18 --> C0
  C0 -- "yes" --> B60
  C0 -- "no" --> C1
  C1 -- "yes" --> B61
  C1 -- "no" --> C2
  C2 -- "yes" --> MB1
  MB1 -- "invalid" --> B65
  MB1 -- "valid" --> CM1
  C2 -- "no" --> JB1
  JB1 -- "invalid" --> B65
  JB1 -- "valid" --> CM1
  CM1 -- "yes" --> B64
  CM1 -- "no, multipart" --> B62
  CM1 -- "no, JSON" --> B63
  E19(["ctx.connection.rpc.open(channel, endpoint, payload, signal, uplink)"])
  OP1{"channel !== '/api'<br/>vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:74"}
  B67["B67 throws: worker-local streams require the /api channel"]
  B66["B66 the carrier's decoded stream is returned"]
  E19 --> OP1
  OP1 -- "yes" --> B67
  OP1 -- "no or openStream absent" --> B66
  E20(["ctx.connection.openWebSocket(path)"])
  WS1{"baseUrl undefined and no document<br/>vendor/dsh-harness/packages/client/connection/src/client/socket.ts:62"}
  B68["B68 throws: WebSocket carrier requires streamBaseUrl"]
  WS2{"url.protocol === 'https:'<br/>vendor/dsh-harness/packages/client/connection/src/client/socket.ts:64"}
  B69["B69 wss: for a TLS base, ws: otherwise"]
  E20 --> WS1
  WS1 -- "yes" --> B68
  WS1 -- "no" --> WS2
  WS2 -- "https" --> B69
  WS2 -- "http" --> B69
```

## Invariants and traps

- **`rpcId` is minted by the caller and echoed verbatim.** The Host copies `message.rpcId` into the response envelope (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:334`, `:378`) and the caller throws on any other value (`vendor/dsh-harness/packages/client/connection/src/client/rpc.ts:66`). A handler, proxy or retry that re-mints it turns a successful call into an exception.
- **A thrown handler is not a business failure.** `handler` rejection becomes a 500 text response (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:345`), which the caller sees as a thrown `transport failure` (`B61`) rather than `{ ok: false }`. Business failures must be returned as a result.
- **A bad request is HTTP 200.** An invalid envelope or a method/endpoint mismatch answers `Response.json` with a `gateway/bad-request` envelope (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:329`, `:379`), so a caller cannot key retries on the status code.
- **`admit` order is trust → disposal → browser cookie → API cookie** (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:130`–`:136`). An untrusted authority is 403; a trusted but unauthenticated request is 401; the response body is chosen at the route (`vendor/dsh-harness/packages/client/connection/src/index.ts:154`).
- **The browser Peer is the owner principal.** `browserPeer` is constructed with `{ kind: 'owner' }` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:94`) and `publishPeer` does the same for API Peers (`:170`), so the exact-route owner check (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:221`) admits every browser and API request; it is not an authorization decision for those principals.
- **Cookie identity is version-typed.** Only a v1 payload satisfies `isAuthenticated` (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:357`) and only a v2 payload yields a Peer id (`:368`); an API cookie therefore cannot load the index, and a browser cookie is admitted on `/api` as the shared browser Peer.
- **Cookie audience and `Secure` follow the listener, never a header.** The audience is `url.host` over HTTP and `url.origin` over HTTPS (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:79`–`:88`); `Secure` comes from `webServer.protocol` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:194`). A `publicUrl` or forwarded proto changes neither.
- **The signing secret is read once per activation** (`vendor/dsh-harness/packages/client/connection/src/browser-auth.ts:187`); replacing the credential record takes effect only on the next Connection activation, and request authentication is synchronous against that in-memory secret.
- **The body mode is decided before any byte is read.** `requestBodyMode` is answered from the registered route (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:211`) and only then does the bridge read (`vendor/dsh-harness/packages/client/connection/src/index.ts:157`); a route declaring `streaming` bypasses `maxRequestBodyBytes` entirely (`B19`), so it owns persistence, cancellation and quota.
- **The byte cap is the Host route's, not the bridge's.** Only the `/api` route passes `maxRequestBodyBytes` (`vendor/dsh-harness/packages/client/connection/src/index.ts:157`); every other `bridge(...)` caller gets `DEFAULT_MAX_REQUEST_BODY_BYTES` (`vendor/dsh-harness/packages/client/connection/src/http-bridge.ts:42`).
- **`maxRequestBodyBytes` must cover the aggregate image limit** — `ceil(maxMessageImageBytes * 4 / 3) + 1 MiB` (`vendor/dsh-harness/packages/client/connection/src/index.ts:76`–`:83`); the check runs at load and again when `attachments` arrives (`:166`), so a raised image limit can fail an already-loaded composition.
- **A generation is published only by `ready` and withdrawn by any other state.** `onConnected` runs after the ready item (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:248`–`:257`); the generation source must attach its listeners before calling `ready`, and any state other than `connected` publishes `undefined` (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:320`). Late readiness from a cancelled source cannot publish.
- **Explicit `start()` timing wins over the installed recovery.** The controller is built with `{ ...recovery, ...config }` (`vendor/dsh-harness/packages/client/connection/src/client/index.ts:327`), and the backoff is `Math.min(backoffMaxMs, backoffBaseMs * backoffFactor ** Math.max(0, attempt - 1))` jittered to 50–100% (`vendor/dsh-harness/packages/client/connection/src/client/connection.ts:141`–`:147`).
- **`rpc.handle` needs the Web carrier.** It registers a prefix route through `owner.webServer` (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:274`), so a non-Web composition must use `fetch.register` plus `createSharedFetchHandler` instead (the worker host does).
- **Exact routes are matched on pathname only** (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:212`, `:217`) and claim their listed methods; every other method falls through to the interceptor dispatch, so `/api/<route>` with an unlisted method is a 404 or an interceptor call, never the route.
- **One interceptor per shared channel** (`vendor/dsh-harness/packages/client/connection/src/rpc-host.ts:293`): the Typert Gateway owns it (`packages/api/gateway/src/index.ts` calls `rpc.intercept`), so a second package must use `fetch.register` or its own `rpc.handle` channel.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/connection
pnpm run test:gui
pnpm run test:coverage   # per-file 100% gate covers this package's src
```

The package ships no `scripts` of its own; the root `vitest.config.ts` discovers `tests/*.host.spec.ts` and `tests/*.client.spec.ts`. Not run for this study: the tree is a read-only vendored snapshot.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/client/connection/src/client/` | its own `"./client"` export (`lib/client.browser.js` / `lib/client.node.js`), its own compiler face (`tsconfig.client.json`), and its own entry points `apply` and `installConnection` | — |

`src/client/` is deliberately studied here rather than in a round 2: it shares this member's `package.json`, `Config` schema and `resolveConnectionConfig` parser, and its rows (`B48`–`B69`) would be re-derived without a new branch. `tests/` and `locale/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/connection`
<!-- study:end -->
