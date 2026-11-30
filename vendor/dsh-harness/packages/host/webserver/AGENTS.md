# @deepseek-ai/dsh-host-webserver

<!-- study:begin -->
## Scope

The browser HTTP carrier of the web GUI. Callers compose this service to get a listening `node:http` server (or `node:https` once `tls` names a certificate and key), register named exact/prefix routes, exact-path upgrade routes, and one fallback seat for unmatched requests, and read the bound origin/protocol. It serves no files: the SPA dist, `/api` bridge, plugin bundles, and HMR stream are routes their own plugins register. It also owns index startup input: `renderIndex(html, peer)` renders Peer-scoped `webserver/index-inject` rows and then raw `tapIndex` transforms, and `readResource(request, peer)` answers a resource route in process without an HTTP exchange.

All citations below are project-root-relative.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| HTTP exchange (listener) | any request to `getOrigin()`; activation binds in `[Service.init]` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:528` (dispatch `:529`) |
| `register(route)` | `ctx.webServer.register({ kind, path, handler \| resource })` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:445` |
| `registerUpgrade(route)` | `ctx.webServer.registerUpgrade({ path, handler })` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:460` |
| `registerFallback(fallback)` | `ctx.webServer.registerFallback(handler)` or `registerFallback({ resource })` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:477` |
| `readResource(request, peer)` | `ctx.webServer.readResource(new Request(url), peer)` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:500` |
| `renderIndex(html, peer)` | `ctx.webServer.renderIndex(indexHtml, peer)` (fallback owner calls it per index response) | `vendor/dsh-harness/packages/host/webserver/src/index.ts:738` |
| `collectIndexInjections(peer)` | the `webserver/index-inject` event, one `ctx.emit` per call | `vendor/dsh-harness/packages/host/webserver/src/index.ts:725` (event declared `:44`, emitted `:727`) |
| `tapIndex(transform)` | `ctx.webServer.tapIndex(html => html)` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:519` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plain HTTP listener | plain `http:` listener on the configured address; `protocol` reads `'http:'`; every route is served over unencrypted HTTP | `tls === undefined` + config `tls` default `undefined` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:372`) | `vendor/dsh-harness/packages/host/webserver/src/index.ts:565` | `{ host: 127.0.0.1, port: 3000 }` | default; `protocol` getter reads the same field (`vendor/dsh-harness/packages/host/webserver/src/index.ts:421`) |
| `B02` | HTTPS listener | listener speaks TLS, `protocol` reads `'https:'`; unreadable or empty cert/key rejects activation before bind — never an HTTP fallback | `resolved.tls ?? undefined` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:401` | `tls: { certFile: /etc/dsh/tls/cert.pem, keyFile: /etc/dsh/tls/key.pem }` | `tls: null` stays no-TLS; empty file throws at `vendor/dsh-harness/packages/host/webserver/src/index.ts:285`, unreadable at `:283`; material read once, resolved against cwd (`:568`) |
| `B03` | gzip mode | eligible socket-backed responses carry `Content-Encoding: gzip` when the client accepts gzip; route APIs unchanged | `resolved.compression === 'gzip'` + config `compression='none'` default (`vendor/dsh-harness/packages/host/webserver/src/index.ts:373`), level 1, threshold 1024 (`:128`, `:129`) | `vendor/dsh-harness/packages/host/webserver/src/index.ts:402` | `compression: 'gzip'` + `GET` with `Accept-Encoding: gzip` | default `'none'` → `this.gzip` undefined → listener calls `next` directly (`vendor/dsh-harness/packages/host/webserver/src/index.ts:559`) |
| `B04` | SSE bypasses gzip | event stream flushes event by event with no `Content-Encoding`; only chunked framing | `typeof contentType === 'string' && contentType.toLowerCase().startsWith('text/event-stream')` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:248` | route setting `content-type: text/event-stream` while `compression: 'gzip'` | filter also forces `multipart/form-data` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:249`) and declines `content-range` (`:246`); socketless tunnel skips gzip entirely (`:256`) |
| `B05` | exact route answers first | the exact-table entry answers; prefix routes are never considered, even a longer one | `exact !== undefined` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:657` | register exact `/probe` and prefix `/probe`; `GET /probe` → exact handler | exact table keyed by pathname (`vendor/dsh-harness/packages/host/webserver/src/index.ts:378`), filled by `route.kind === 'exact'` (`:446`) |
| `B06` | longest prefix wins | the matching prefix route with the longest registered path answers; match is path-segment bounded | `best === undefined \|\| prefix.length > best.path.length` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:661` | prefix `/api` and `/api/deep`; `GET /api/deep/leaf` → `/api/deep` | candidate filter ``pathname !== prefix && !pathname.startsWith(`${prefix}/`)`` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:660`): `/apix` never matches `/api`; `match` returns `best` (`:663`) |
| `B07` | fallback answers unmatched | the single fallback owner answers any path no named route matched | `this.match(pathname) ?? this.fallback` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:651` | SPA dist fallback serving `GET /settings` with index.html | responder kind decided at `vendor/dsh-harness/packages/host/webserver/src/index.ts:539`-`:541` (function handler, `'resource' in responder`, else `.handler`); seat accepts handler or `{ resource }` (`:477`) |
| `B08` | unmatched request 404 | `404` with empty body; no handler runs; the seat's release restores it | `responder === undefined` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:534` | `GET /nope` with the fallback seat unclaimed | default when nothing matches and no seat is claimed (`vendor/dsh-harness/packages/host/webserver/src/index.ts:482` releases the seat) |
| `B09` | resource route refuses non-GET/HEAD | `405` with `Allow: GET, HEAD`, empty body, request body never read | `req.method !== 'GET' && req.method !== 'HEAD'` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:676` | `POST /posted` with a body to a resource route | reached only for a responder holding `resource` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:540`); header constant at `:292` |
| `B10` | readResource method policy | non-`GET`/`HEAD` read → `405` + `allow: GET, HEAD` before matching; `HEAD` read keeps status/headers and cancels the body | `request.method !== 'GET' && request.method !== 'HEAD'` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:501` | `readResource(new Request('http://reader.invalid/assets/x', { method: 'POST' }), peer)` | `HEAD` body strip at `vendor/dsh-harness/packages/host/webserver/src/index.ts:507`-`:509` |
| `B11` | readResource needs a resource responder | `404` when the path belongs to a handler route, or reaches an unclaimed fallback or a handler fallback; never falls through to a shorter prefix | `typeof responder !== 'object' \|\| !('resource' in responder)` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:505` | prefix `/assets` resource + exact `/assets/special` handler → `readResource('/assets/special')` is `404` while HTTP serves `SPECIAL` | checks no cookie, `Host`, or `Origin` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:490`-`:491`); a throwing resource rejects the read (`:506`) where HTTP answers 400 (`B12`) |
| `B12` | throwing handler or resource | `400` empty body when nothing was written; otherwise the socket is destroyed; warning logged, server keeps serving | `res.headersSent` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:551` | fallback handler running `decodeURIComponent` on `/%zz` → `400` | guard wraps `handle` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:549`); no process exit path |
| `B13` | duplicate registration throws | second registration of the same `(kind, path)` throws `webserver: duplicate …`; boot fails; the disposer restores registrability | `table.has(route.path)` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:447` | register exact `/probe` twice → throw | same rule at the upgrade table `this.upgrades.has(route.path)` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:461`) and the fallback seat `this.fallback !== undefined` (`:478`); disposer deletes by path, not identity (`:451`) |
| `B14` | unmatched upgrade closes socket | connection closed with no response; no handler runs | `route === undefined` | `vendor/dsh-harness/packages/host/webserver/src/index.ts:603` | `Upgrade: dsh-test` to `/nope` with only `/events` registered | upgrade paths match exactly by Map lookup (`vendor/dsh-harness/packages/host/webserver/src/index.ts:597`); handler rejection destroys the socket (`:609`-`:612`) |
| `B15` | index row placement | head rows spliced after the opening `<head>`, body rows after `<body>`, each in table order; boot-ready tail always ends the body; a page without `<head>` gets rows prepended, without `<body>` appended | `rendered.placement === 'head'` | `vendor/dsh-harness/packages/host/webserver/src/injections.ts:101` | `{ kind: 'script-preload', src: 'plugins/x.js' }` lands in head; `{ kind: 'script-src', placement: 'body', … }` after `<body>` | non-`head` rows land in the body (`vendor/dsh-harness/packages/host/webserver/src/injections.ts:102`); no-tag fallbacks `:110`, `:116`; `renderIndex` runs rows then taps (`vendor/dsh-harness/packages/host/webserver/src/index.ts:739`) |

Excluded, with reasons: `isIP(host) === 0` and the wildcard rejection (`vendor/dsh-harness/packages/host/webserver/src/index.ts:170`, `:361`, `:362`) are load-time fail-loud guards recorded under Invariants; `bindUrlHost`'s `undefined` for a non-loopback zone (`:234`) and `getOrigin()`'s throw (`:432`) are recorded under Invariants; the gzip filter's `content-range` and multipart arms (`:246`, `:249`) are noted in `B04`; `withHexTail`/zone stripping (`:155`, `:171`) are address canonicalization documented in the README; `if (at !== -1)` on tap removal (`:523`) is an unobservable idempotent guard; the socketless-carrier `socket === undefined` guards (`:256`, `:317`) adapt the Web Worker tunnel and are noted in `B03`/`B12`; `assertNever` (`vendor/dsh-harness/packages/host/webserver/src/injections.ts:42`, `:69`) is unreachable for the closed row union; the empty-TLS check is noted in `B02`.

## Selection paths

```mermaid
flowchart TD
  E0(["activation: WebServer [Service.init] — vendor/dsh-harness/packages/host/webserver/src/index.ts:528"])
  P_TLS{"`tls === undefined`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:565"}
  B01["B01 plain HTTP listener (default)"]
  B02["B02 HTTPS listener"]
  E0 --> P_TLS
  P_TLS -- "yes: createServer" --> B01
  P_TLS -- "no: read cert/key, createSecureServer" --> B02
```

```mermaid
flowchart TD
  E1(["request on the bound listener"])
  P_GZIP{"`resolved.compression === 'gzip'`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:402"}
  P_SSE{"`typeof contentType === 'string' && contentType.toLowerCase().startsWith('text/event-stream')`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:248"}
  P_EXACT{"`exact !== undefined`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:657"}
  P_PREFIX{"`best === undefined || prefix.length > best.path.length`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:661"}
  P_SEAT{"`this.match(pathname) ?? this.fallback`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:651"}
  P_404{"`responder === undefined`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:534"}
  B03["B03 gzip mode"]
  B04["B04 SSE bypasses gzip"]
  B05["B05 exact route answers first"]
  B06["B06 longest prefix wins"]
  B07["B07 fallback answers unmatched"]
  B08["B08 unmatched request 404 (default)"]
  E1 --> P_GZIP
  P_GZIP -- "yes" --> P_SSE
  P_SSE -- "yes: streaming media type" --> B04
  P_SSE -- "no: eligible" --> B03
  P_GZIP -- "no: plain pass-through" --> P_EXACT
  P_EXACT -- "yes" --> B05
  P_EXACT -- "no" --> P_PREFIX
  P_PREFIX -- "yes: longest candidate" --> B06
  P_PREFIX -- "no candidate" --> P_SEAT
  P_SEAT -- "fallback seat answers" --> B07
  P_SEAT -- "no responder" --> P_404
  P_404 -- "yes" --> B08

  E_RES(["HTTP resource route reached"])
  P_METHOD{"`req.method !== 'GET' && req.method !== 'HEAD'`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:676"}
  B09["B09 resource 405"]
  OK_RES["resource writes the Fetch response"]
  E_RES --> P_METHOD
  P_METHOD -- "yes" --> B09
  P_METHOD -- "no" --> OK_RES

  E_THROW(["handler or resource rejects"])
  P_SENT{"`res.headersSent`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:551"}
  B12["B12 400 or socket destroy"]
  E_THROW --> P_SENT
  P_SENT -- "yes: destroy socket" --> B12
  P_SENT -- "no: 400 empty body" --> B12

  E_UP(["HTTP upgrade request"])
  P_UP{"`route === undefined`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:603"}
  B14["B14 unmatched upgrade closed"]
  OK_UP["upgrade handler owns the socket"]
  E_UP --> P_UP
  P_UP -- "yes" --> B14
  P_UP -- "no" --> OK_UP

  E_REG(["plugin activation registers a route or seat"])
  P_DUP{"`table.has(route.path)`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:447"}
  B13["B13 duplicate registration throws"]
  OK_REG["registered; disposer returned"]
  E_REG --> P_DUP
  P_DUP -- "yes" --> B13
  P_DUP -- "no" --> OK_REG

  E_READ(["readResource(request, peer)"])
  P_RM{"`request.method !== 'GET' && request.method !== 'HEAD'`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:501"}
  P_RR{"`typeof responder !== 'object' || !('resource' in responder)`<br/>vendor/dsh-harness/packages/host/webserver/src/index.ts:505"}
  B10["B10 read 405"]
  B11["B11 read 404 for handler or unclaimed seat"]
  OK_READ["resource response for the Peer"]
  E_READ --> P_RM
  P_RM -- "yes" --> B10
  P_RM -- "no" --> P_RR
  P_RR -- "yes" --> B11
  P_RR -- "no" --> OK_READ

  E_IDX(["renderIndex(html, peer)"])
  P_IX{"`rendered.placement === 'head'`<br/>vendor/dsh-harness/packages/host/webserver/src/injections.ts:101"}
  B15["B15 index row placement"]
  E_IDX --> P_IX
  P_IX -- "yes: after the opening head tag" --> B15
  P_IX -- "no: after the opening body tag" --> B15
```

## Invariants and traps

- A wildcard/unspecified `host` cannot be configured at all: the schema transform rejects the value by parsed address, including IPv4-mapped wildcards, so no config binds every interface — enforced at `vendor/dsh-harness/packages/host/webserver/src/index.ts:362` (non-literal at `:361`).
- `bindUrlHost` returns `undefined` for a non-loopback zoned literal (`vendor/dsh-harness/packages/host/webserver/src/index.ts:234`) and `getOrigin()` then throws (`:432`); a loopback zone is dropped rather than rejected (`:235`). Nothing else validates the host text.
- `register`'s disposer removes by path, not by registration (`vendor/dsh-harness/packages/host/webserver/src/index.ts:451`): after dispose and re-register of the same path, the stale disposer removes the newer route. No identity check exists.
- Collisions throw instead of replacing — named routes (`vendor/dsh-harness/packages/host/webserver/src/index.ts:447`), upgrades (`:461`), the fallback seat (`:478`). Boot fails loudly; there is no last-wins.
- Shutdown owns sockets Node does not: upgraded sockets (`vendor/dsh-harness/packages/host/webserver/src/index.ts:381`, added `:607`, destroyed `:637`) and raw TLS connections still handshaking (`:389`, `:579`-`:582`), because `closeAllConnections()` reaches a TLS connection only after its handshake (`:636`).
- Post-bind server errors are logged only (`vendor/dsh-harness/packages/host/webserver/src/index.ts:623`); init has already resolved and the listener keeps running. Only pre-bind errors reject the fiber (`:620`).
- `readResource` performs no cookie, `Host`, or `Origin` check (`vendor/dsh-harness/packages/host/webserver/src/index.ts:490`-`:491`): the caller must admit the reader, and the resource receives the Peer passed in, never an HTTP-derived one (`:506`).
- Injection rows are collected fresh per render, one emit per `renderIndex`/`collectIndexInjections` call (`vendor/dsh-harness/packages/host/webserver/src/index.ts:726`-`:728`); there is no cache, so a listener must read live state at emit time. Taps run after every row (`:739`).
- `writeResponse` never ends the response: the caller ends it only when the abort signal is still clear (`vendor/dsh-harness/packages/host/webserver/src/index.ts:308`, `:696`-`:699`), and a client `close` aborts the request signal (`:690`), whose abort listener cancels the body reader (`:323`-`:324`).
- The gzip decision is per response, socket-backed only: no socket means no middleware and no early flush (`vendor/dsh-harness/packages/host/webserver/src/index.ts:256`, `:317`).

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/host/webserver/tests/webserver.spec.ts
pnpm run typecheck
```

The suite covers the cited rows by name: `serves registered routes, index taps, and the fallback-seat semantics` (`vendor/dsh-harness/packages/host/webserver/tests/webserver.spec.ts:468`), `answers resource routes over HTTP with the Fetch response, streamed and cancelled with the client` (`:579`), `reads resources in process by the HTTP match order, for the given Peer` (`:763`), `serves HTTPS to a verifying client and reports the https protocol` (`:884`), `rejects unusable TLS material at activation, before the listener binds` (`:931`), and `fails the fiber when the port is already taken (fail-loud at activation)` (`:1073`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` and `injections.ts`; `locale/` is README translation JSON and `tests/` is the unit suite.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/host/webserver`
<!-- study:end -->
