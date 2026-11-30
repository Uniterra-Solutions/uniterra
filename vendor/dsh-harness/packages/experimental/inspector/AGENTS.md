# experimental-inspector

<!-- study:begin -->
## Scope

Cross-realm CDP inspector. The Host plugin starts a `worker_threads` Worker that binds a loopback HTTP/WebSocket endpoint exposing one CDP target (`/json/list` discovery, `ws://…/devtools/page/<targetId>`), so a browser-driven DevTools frontend can inspect the Host Cordis tree, Host `fetch` traffic and — through the authenticated client-ingest socket — a browser Client realm. Callers are (a) a profile's `cordis.yml` instantiating the plugin `experimental-inspector`, (b) packages reading `ctx.inspector` / `ctx.get('inspector')`, and (c) the two browser surfaces: the proxied DevTools app under `/inspector/devtools` and the bottom panel registered by the client face. Every memory, queue, timeout and reconnect bound is a validated config field; nothing here is defaulted inside a handler.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host Cordis plugin `experimental-inspector` | `cordis.yml` plugin entry with `Config` (`port`, `captureFetch`, `clientOrigins`, bounds) | `vendor/dsh-harness/packages/experimental/inspector/src/index.ts:106` |
| `startInspector(options)` exported fn | `import { startInspector } from '@deepseek-ai/dsh-experimental-inspector'` | `vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:189` |
| Bootstrap route | `GET /api/experimental-inspector/bootstrap` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:65` |
| DevTools frontend route | `GET` or `HEAD /inspector/devtools/…` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:94` |
| DevTools CDP WebSocket | `WS /inspector/devtools/cdp?clientSourceId=<id>` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:130` |
| Worker loopback endpoint | `GET /json`, `/json/list`, `/json/version`; `WS /ingest`; `WS /devtools/page/<targetId>` | `vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:259` |
| Client Cordis plugin `experimental-inspector` | package subpath `@deepseek-ai/dsh-experimental-inspector/client` | `vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:51` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host plugin stays degraded | plugin stays active with only the bootstrap route, which answers 503; no DevTools frontend, no CDP proxy, no `ctx.inspector`, one `logger.warn` | `error.code === FEATURE_UNAVAILABLE_ON_PLATFORM` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:194` | a Host realm where `worker_threads` is unavailable | arm at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:70` rethrows every other startup failure; this is the only tolerated one |
| `B02` | Host plugin full start (default) | bootstrap route, `ctx.inspector`, `/inspector/devtools` frontend and CDP upgrade proxy all registered; `dsh inspector: <url>` printed to stdout; `--inspect` also opens Chrome | `startInspector(spec)` resolved a handle (no platform-unavailable rejection) | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:78` | `experimental-inspector: {port: 9230}` in `cordis.yml` | default; Chrome launch at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:171` |
| `B03` | bootstrap answer | 503 with `cache-control: no-store` when the Client bootstrap is undefined (startup failed, platform unavailable, or the request aborted); 200 JSON with `endpoint`/`protocol`/bounds otherwise | `client === undefined` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:212` | `fetch('/api/experimental-inspector/bootstrap')` issued before the Worker is ready | the route exists before the Worker, so a waiting request is the normal start-up path |
| `B04` | DevTools frontend authorization | `authorizeIndex` writes 401/403 and no asset is served; otherwise `/inspector/devtools` and `/inspector/devtools/` 302 to `devtools_app.html` (search preserved) and every other path is served from the installed `lib/devtools/` tree, asset error → 500 or 404 | `if (!ctx.connection.authorizeIndex(req, res)) return` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:101` | a page without the Host auth session opens `/inspector/devtools/devtools_app.html` | cross: `dsh-client-connection` owns the status; redirect at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:103`, 500-vs-404 at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:110` |
| `B05` | CDP upgrade rejected | raw `HTTP/1.1 401 Unauthorized` or `403 Forbidden` on the socket and no proxy; otherwise the upgrade is replayed to the Worker endpoint carrying the `clientSourceId` selector | `if (rejection !== undefined) {` | `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:134` | DevTools opened against `/inspector/devtools/cdp` from an unauthenticated origin | cross: `dsh-client-connection` owns `requestRejection` |
| `B06` | invalid Client selector | `HTTP/1.1 400 Bad Request` on the socket and the CDP connection is never opened, so malformed input cannot yield an unfiltered session | `if (values.length !== 1) throw new Error('Inspector Client selection must occur once')` | `vendor/dsh-harness/packages/experimental/inspector/src/shared/web.ts:24` | `/inspector/devtools/cdp?clientSourceId=a&clientSourceId=b` | also fires on a non-source-id value (`vendor/dsh-harness/packages/experimental/inspector/src/shared/web.ts:25`); the Host catches the throw at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:145` |
| `B07` | Client ingest refused | `HTTP/1.1 403 Forbidden` and the socket closes before any source frame; otherwise the socket is accepted as a Client source | `if (!protocols.includes(this.config.clientToken)) return false` | `vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:223` | a browser opening `ws://127.0.0.1:<port>/ingest` without the per-start `dsh-inspector-v<n>-<32B>` protocol token | token is checked before origin; origin then admits the allowlist or a loopback hostname (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:226`, `vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:229`) |
| `B08` | Host fetch capture | on installs a wrapper over `globalThis.fetch` that publishes `fetch/*` observations into the journal DevTools reads; off leaves `globalThis.fetch` untouched and the Network panel shows no Host requests | `fetchObserver = spec.captureFetch` | `vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:256` | `experimental-inspector: {captureFetch: false}` | default `true` (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:141`, `vendor/dsh-harness/packages/experimental/inspector/src/index.ts:78`); an accessor-valued or non-function `fetch` throws and rolls the start back (`vendor/dsh-harness/packages/experimental/inspector/src/host/inspection/network.ts:50`) |
| `B09` | Client uses injected bootstrap | with `globalThis.__DSH_INSPECTOR__` present the Client connects to that endpoint with no HTTP round-trip and no bootstrap-route dependency; absent, it fetches the bootstrap route | `if (injected !== undefined)` | `vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:60` | the shell injects `__DSH_INSPECTOR__` from the `webserver/index-inject` global (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:86`) | default is the fetch path, `vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:61` |
| `B10` | Client bootstrap fetch failed | one `logger.warn`; no `ctx.inspector` service and no bottom panel registered — the inspector control is simply absent and the user must reload | `if (!response.ok)` | `vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:93` | page load while the Host is in `B01` (bootstrap answers 503) | default is the 2xx path: JSON parsed, source mounted, panel registered at `vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:137` |

Excluded, because the caller cannot tell the two ways apart: the `GET`/`HEAD` method gate returning 405 (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:97`) — browsers only issue `GET`; the Worker `/json`-family 404 fallback (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:114`) — the CDP discovery convention defines it as the not-found answer; `publish()` after `close()` silently dropping the record (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/publisher.ts:25`); the microtask-coalesced flush and its in-flight-sequence acknowledgement (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/publisher.ts:45`), which only change internal batching; the `natural()` option throws (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:350`) — one failure mode, "misconfiguration fails loud", recorded under Invariants.

## Selection paths

```mermaid
flowchart TD
  E1["cordis plugin `experimental-inspector`<br/>vendor/dsh-harness/packages/experimental/inspector/src/index.ts:106"]
  P1{"error.code === FEATURE_UNAVAILABLE_ON_PLATFORM<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:194"}
  B01["B01 platform unavailable: 503-only"]
  B02["B02 full start: routes + ctx.inspector"]
  E2["GET /api/experimental-inspector/bootstrap"]
  P2{"client === undefined<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:212"}
  B03["B03 bootstrap: 503 or 200 JSON"]
  E3["GET /inspector/devtools/*"]
  P3{"if (!ctx.connection.authorizeIndex(req, res)) return<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:101"}
  B04["B04 frontend: 401/403 or 302/asset"]
  E4["WS /inspector/devtools/cdp"]
  P4{"if (rejection !== undefined) {<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:134"}
  B05["B05 upgrade: 401/403 or proxy"]
  P5{"if (values.length !== 1) throw ...<br/>vendor/dsh-harness/packages/experimental/inspector/src/shared/web.ts:24"}
  B06["B06 selector: 400, socket closed"]
  E5["WS /ingest on the Worker loopback"]
  P6{"if (!protocols.includes(this.config.clientToken)) return false<br/>vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:223"}
  B07["B07 ingest: 403 or accepted source"]
  E6["startInspector(options)<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:189"]
  P7{"fetchObserver = spec.captureFetch<br/>vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:256"}
  B08["B08 host fetch capture: on or off"]
  E7["client plugin `experimental-inspector`<br/>vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:51"]
  P8{"if (injected !== undefined)<br/>vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:60"}
  B09["B09 injected bootstrap or HTTP fetch"]
  P9{"if (!response.ok) {<br/>vendor/dsh-harness/packages/experimental/inspector/src/client/plugin.ts:93"}
  B10["B10 fetch failed: hidden, no service"]

  E1 --> P1
  P1 -- "fires" --> B01
  P1 -- "otherwise" --> B02
  E2 --> P2
  P2 -- "fires: 503" --> B03
  P2 -- "otherwise: 200 JSON" --> B03
  E3 --> P3
  P3 -- "fires: 401/403" --> B04
  P3 -- "otherwise: 302 or asset" --> B04
  E4 --> P4
  P4 -- "fires: 401/403" --> B05
  P4 -- "otherwise: proxy" --> B05
  E4 --> P5
  P5 -- "fires: throw, Host answers 400" --> B06
  E5 --> P6
  P6 -- "fires: 403" --> B07
  P6 -- "otherwise: ingest accepted" --> B07
  E6 --> P7
  P7 -- "false" --> B08
  P7 -- "true, default" --> B08
  E7 --> P8
  P8 -- "fires" --> B09
  P8 -- "otherwise: HTTP fetch" --> P9
  P9 -- "fires" --> B10
  P9 -- "otherwise: mount source + panel" --> B10
```

## Invariants and traps

- Loopback only: `host` is a `z.const('127.0.0.1')` (`vendor/dsh-harness/packages/experimental/inspector/src/index.ts:75`) and `InspectorSpec.host` is the literal type `'127.0.0.1'` (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:89`), so no config value widens the bind address.
- The bootstrap route is registered before `startInspector` is awaited (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:65` versus the await at `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:69`), so a Client publishing during start-up waits instead of failing; registering it after the await turns start-up into a 503 race.
- Only `ERR_FEATURE_UNAVAILABLE_ON_PLATFORM` degrades the plugin; every other startup rejection disposes and rethrows (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:70`, `vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:177`) — catching more error classes silently removes Host inspection without failing a fiber.
- Invalid selectors must never open a connection: the throw is converted to 400 on both the Host proxy (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:145`) and the Worker endpoint (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:132`); a `catch` that falls through yields an unfiltered CDP session.
- Token before origin on `/ingest`: the per-start protocol token is checked first (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:223`), then the origin allowlist or a loopback hostname (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:226`, `vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:229`); an unparsable origin fails closed (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:231`).
- The configured port is a start port: `EADDRINUSE` advances the candidate up to 65535 (`vendor/dsh-harness/packages/experimental/inspector/src/worker/bridge/endpoint.ts:66`), and the published endpoint URLs use the bound `ready.port`, not `spec.port` (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:233`). A caller that reuses `spec.port` as the endpoint gets the wrong port.
- The frontend is served from the installed package's `lib/devtools/` via `import.meta.resolve(.../package.json)` (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:89`), and the route prefix is stripped from `req.url` before `serve-static` (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:108`); the resolved directory is build output, so a source-only run serves no assets.
- The CDP upgrade proxy forwards only `sec-websocket-*` request headers upstream (`vendor/dsh-harness/packages/experimental/inspector/src/host/plugin.ts:154`): credentials carried on other headers never reach the Worker endpoint.
- Bounds are validated before any Worker spawn — positive safe integers (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:350`), `port` at most 65535 (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:167`), one base64 body chunk must fit `maxSourceFrameBytes` (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:170`), and that frame must still leave a Cordis snapshot budget (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:172`). A `maxSourceFrameBytes` below roughly 5 KiB fails at load, not at capture time.
- `InspectorHandle.close()` memoizes its promise (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:286`) and aggregates fetch, source and lifecycle failures into one `AggregateError` after all three settle (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:346`); closing twice is safe, and a second caller after the first rejection receives the same rejection.
- An unexpected Worker exit after readiness is reported through one contained callback that closes the source and stops capture (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:269`); the plugin fiber stays up, so a dead inspector shows in logs rather than as a failed plugin — not enforced by any probe.
- The Host source subscribes `'*'` plus every entry of `NETWORK_TOPICS` (`vendor/dsh-harness/packages/experimental/inspector/src/host/bridge/controller.ts:215`), so adding a network topic widens what the Host publishes without editing this file.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/experimental/inspector/tests/plugin-routes.host.spec.ts
pnpm vitest run packages/experimental/inspector/tests/plugin.host.spec.ts packages/experimental/inspector/tests/bootstrap-route.host.spec.ts
pnpm vitest run --config vitest.e2e.config.ts packages/experimental/inspector/tests/built-lib.e2e.ts
```

The `*.host.spec.ts` files cover routes, port selection, lifecycle, the fetch observer and the source buffer; the `*.e2e.ts` file additionally needs a built `lib/devtools/` and a Chrome binary.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/inspector/src/worker/` | own thread entry (`src/worker/entry.ts`), own HTTP/WS endpoint and CDP session set; the Host only message-passes to it | 2 |
| `vendor/dsh-harness/packages/experimental/inspector/src/client/` | exported subpath `./client`, own browser plugin `apply` and bottom-panel/shortcut registration | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/inspector`
<!-- study:end -->
