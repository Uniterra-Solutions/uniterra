# @deepseek-ai/dsh-client-test-runtime (src/assembly — whole-client tier)

<!-- study:begin -->
## Scope

The deep-import whole-client tier. `TestClient.start` turns an `AssemblyPlan` (a `ClientRoster` plus optional `provide` replacements) and a `RemoteMock` into a booted production client: every row's `/client` module is loaded in process, the real `bootClient` boots the Loader over a pre-resolved module table, the roster's Connection row is bound to the mock's carrier, and the generated-Remote rows are replaced by `remote.<ns>` proxies over that same Connection plus an access stand-in. The caller gets a booted `TestClient` whose `connection` reaches `connected`, an optional jsdom mount, and a `dispose()` that tears the tree down while failing the test on any mock call it never answered. The roster files compose the browser rows of a `dsh --profile` from its bundle patch files (or an inline list) and narrow them to a dependency cone. Every decision here is fail-loud where the caller can observe it: unknown or duplicate names, unresolvable rows and bundles, a mount without a DOM or a renderer.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `TestClient.start(plan, mock, options?)` | `await TestClient.start({ roster: webApp }, mock, { mount: true })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:221` |
| `ClientRoster.of(rows)` / `.pick(names)` / `.closure(names)` / `.without(names)` | `webApp.closure(['@deepseek-ai/dsh-api-gateway'])` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:64`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:84`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:97`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:119` |
| `bundleRoster(bundles, anchor?, disabledContext?)` / `webApp` | `bundleRoster(WEB_PROFILE_BUNDLES, undefined, { get })`; `webApp` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:52`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:165` |
| `createClientTest(plan, options?)` | `const test = createClientTest({ roster: webApp })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:26` |
| `TestClient.dispose()` | `await client.dispose()` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:348` |

`remoteDefaultResponses` is exported data, not an entry point: a spec or the `mock` fixture loads it into a `RemoteMock` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-default-responses.ts:12`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plan provide outside the roster | `start` rejects before boot with `client-test-runtime: provide names rows outside the roster: …; roster: …`; no module is imported | `unknown.length > 0` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:158`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:158` | `start({ roster: webApp, provide: { '@deepseek-ai/dsh-not-a-row': fake } }, mock)` | called at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:226`, i.e. before the generated-Remote `provide` gate the parent records at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:228` |
| `B02` | `/client` module import failure | `start` rejects `client-test-runtime: cannot import <name>/client: <cause>`; no mount element is created | `catch (error) {` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:45`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:45` | `start({ roster: ClientRoster.of([{ name: '@deepseek-ai/dsh-client-test-runtime-missing', inject: [], immediately: true }]) }, mock)` | called from `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:245`, before `resolveMountPoint` at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:259`, `bootClient` at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:267` and the `if (options.allowInactiveEntries !== true) {` gate at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:268`, so an import failure never reaches the activation audit; the `allowInactiveEntries` option JSDoc (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:48-50`) says such a failure rejects `start` with its audit reason — it does not, it throws here first |
| `B03` | Connection row bound to the mock | the roster's Connection answers through the mock: `client.connection.state` reaches `connected` and every RPC is logged; a `provide`d Connection row keeps its own `apply` | `connection !== undefined && plan.provide?.[CONNECTION_PACKAGE] === undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:247`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:247` | `start({ roster: webApp.closure(['@deepseek-ai/dsh-api-gateway']) }, mock)` | spreads the row and swaps only `apply` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:248-257`), which calls `installConnection` with `transport: { rpc: mock.rpc }` and the hostname captured once at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:235-237`; a roster with no Connection row throws `the roster provides no \`connection\` service` from `awaitConnected`/`connection` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:138-140`) |
| `B04` | no mount (default) | `start` resolves with `container === undefined`; no DOM is required and nothing is appended to `document.body` | `mount === undefined \|\| mount === false` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:151`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:151` | `await TestClient.start({ roster: API_ROSTER }, mock)` under the node environment | default of `TestClientOptions.mount` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:39`); the mount point is resolved at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:259`, after every module import (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:245`) and before the shims (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:260`) |
| `B05` | mount without a DOM | `start` rejects `client-test-runtime: mount requires a DOM; add \`// @vitest-environment jsdom\` to the spec` | `typeof document === 'undefined'` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:152`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:152` | `start({ roster: API_ROSTER }, mock, { mount: true })` in a node-env spec | checked at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:259`, so a bad roster reports its import error first; `settle()` degrades to a plain await without a DOM (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:164-170`) |
| `B06` | mount without a renderer | after boot, `start` rejects `client-test-runtime: mount requested, but the roster provides no \`uiRenderer\``; the tree is disposed and an owned mount removed | `ctx.get('uiRenderer') === undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:274`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:274` | `start({ roster: webApp.closure(['@deepseek-ai/dsh-api-gateway']) }, mock, { mount: true })` — the api cone provides no renderer | the check runs only when a mount point exists (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:273`); failure cleanup is `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:282-291` |
| `B07` | owned mount element | `mount: true` creates a fresh `div`, appends it to `document.body`, exposes it as `container`, and `dispose()` removes it; a caller-supplied element is mounted in place and left in the document | `mount === true` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:155`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:155` | `start({ roster: webApp }, mock, { mount: true })`; `{ mount: host }` leaves `host` in the body after dispose | `owned` is set at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:158` and read by `restore()` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:241-243`); the element arm returns `{ element: mount, owned: false }` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:160`); the renderer check at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:274` applies to both targets |
| `B08` | readiness wait (default) | with no option, `start` resolves only once the Connection snapshot is `connected`; `awaitConnected: false` returns before it settles; a wait that exhausts the budget rejects with the state, unmatched endpoints and open streams | `options.awaitConnected !== false` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:279`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:279` | `start({ roster: API_ROSTER }, mock)` vs `{ awaitConnected: false }`, and `{ connectTimeoutMs: 300 }` against a mock that never sends ready | budget `options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS` = 5000 (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:85`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:280`); an already-connected snapshot returns at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:174`; the rejection text is built at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:176-184` |
| `B09` | duplicate roster rows | `ClientRoster.of` throws `client-test-runtime: duplicate roster rows: <names>`, listing each duplicate once; no roster is returned | `duplicates.size > 0` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:71`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:71` | `ClientRoster.of([{ name: 'a', inject: [], immediately: false }, { name: 'a', inject: [], immediately: false }])` | the surviving roster is a frozen copy (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:74`); `graphFromRoster` leaves duplicate and empty-roster rejection to the production `parseBootManifest` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:29-31`) |
| `B10` | unknown name in a sub-roster | `pick`/`closure`/`without` throw `<operation>() names outside the roster: <names>; roster: <names>` | `unknown.length > 0` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:127`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:127` | `webApp.pick(['@deepseek-ai/dsh-not-a-row'])` | `known()` runs first in each selector (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:85`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:98`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:120`) and its message names the operation |
| `B11` | closure walk | `closure(names)` keeps the named rows and their transitive `inject` cone in roster order; an injected name outside the roster throws `<from> injects <name>, which is outside the roster` | `row === undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:104`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:104` | `ClientRoster.of([{ name: 'a', inject: ['b'], immediately: false }]).closure(['a'])` | a `PLATFORM_MODULES` name ends the walk without a row (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:102`, set at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:55`); the result keeps roster order (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:111`) |
| `B12` | browser-row filter | an entry whose package does not declare `dsh.client.platform === 'web'` contributes no row; a kept row carries its declaration's `inject` and `immediately` | `declaration === undefined \|\| declaration.platform !== 'web'` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:79`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:79` | `webApp` — `bundleRoster(WEB_PROFILE_BUNDLES, undefined, { get })` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:165`): Host-only, disabled and subpath rows are absent | earlier skip `name === undefined \|\| disabled.includes(true) \|\| seen.has(name)` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:66`) makes the first occurrence win; a `!!js` `disabled` is evaluated against `disabledContext` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:67-68`) and an unevaluatable one throws (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:80-82`); resolution and manifest-name failures throw at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:71-76`; `webApp` is composed at import time |
| `B13` | proxy: stream or unary | a registered stream endpoint returns the Connection's stream (items and failures pass through unchanged); any other endpoint is a unary call that resolves with the mock's value, or with the generated client's failure envelope — `gateway/cancelled` once the caller's signal aborted, else `gateway/internal` — instead of rejecting | `mock.modeOf(endpoint) === 'stream'` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:76`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:76` | unary `remote.session.rename({ sessionId: 's1', title: 't' })`; stream `remote.session.follow(…)`; an aborted `remote.session.cancel(…, signal)` folds to `{ ok: false, error: { code: 'gateway/cancelled' } }` | namespaces come from injected `remote.*` services (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:36`) plus non-`$` endpoint prefixes (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:40`); a trailing `AbortSignal` is consumed as the call signal (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:75`); the fold delegates to `cancelledFailure`/`carrierFailure` (`@deepseek-ai/dsh-api-gateway/client`, imported `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:16`) at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:83`; `then` and symbols are never proxied (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:71`) |
| `B14` | dispose and teardown | the first `dispose()` tears down, restores the mount and shims, and runs the mock's unmatched check; a later call awaits that same teardown and resolves even when the first rejected; a teardown failure is rethrown, and unmatched rows plus a failed teardown arrive in one error | `this.disposing !== undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:349`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:349` | `const a = client.dispose(); const b = client.dispose(); await b` — `b` resolves even if `a` rejects | `teardown()` at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:357-376`: `restore()` in `finally` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:364`), clean arm (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:366-368`), combined error (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:372-374`), bare failure (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:375`); `reload`/`unload` resolve entries by name and throw `no Loader entry named …; entries: …` for an unknown or unloaded one (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:381-384`) |
| `B15` | fixture start is lazy and shared | repeated `start()` calls in one test return the same client promise and boot once; a test that never calls `start` boots nothing; every test gets a fresh mock preloaded with `remoteDefaultResponses` | `pending === undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:44`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:44` | `const a = await start(); const b = await start(); a === b` | the mock fixture loads `remoteDefaultResponses` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:32`) and asserts no unmatched rows at teardown (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:36`); `start` after the fixture closed rejects (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:43`), and teardown awaits and disposes the one client (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:54-56`) |

## Selection paths

```mermaid
flowchart TD
  E1(["TestClient.start(plan, mock, options)"])
  E2(["ClientRoster.of / pick / closure / without"])
  E3(["bundleRoster(bundles) / webApp"])
  E4(["createClientTest(plan).start()"])
  E5(["client.dispose()"])
  E6(["client.ctx.remote.ns.method(...)"])
  P1{"unknown.length > 0<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:158"}
  P2{"catch (error) {<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:45"}
  P3{"connection !== undefined && plan.provide?.[CONNECTION_PACKAGE] === undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:247"}
  P4{"mount === undefined || mount === false<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:151"}
  P5{"typeof document === 'undefined'<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:152"}
  P6{"ctx.get('uiRenderer') === undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:274"}
  P7{"mount === true<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:155"}
  P8{"options.awaitConnected !== false<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:279"}
  P9{"duplicates.size > 0<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:71"}
  P10{"unknown.length > 0<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:127"}
  P11{"row === undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:104"}
  P12{"declaration === undefined || declaration.platform !== 'web'<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:79"}
  P13{"mock.modeOf(endpoint) === 'stream'<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:76"}
  P14{"pending === undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/vitest.ts:44"}
  P15{"this.disposing !== undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:349"}
  B01["B01 plan provide outside roster"]
  B02["B02 /client import failure"]
  B03["B03 Connection bound to mock"]
  B04["B04 no mount (default)"]
  B05["B05 mount without a DOM"]
  B06["B06 mount without a renderer"]
  B07["B07 owned mount element"]
  B08["B08 readiness wait (default)"]
  B09["B09 duplicate roster rows"]
  B10["B10 unknown sub-roster name"]
  B11["B11 closure walk"]
  B12["B12 browser-row filter"]
  B13["B13 proxy: stream or unary"]
  B14["B14 dispose and teardown"]
  B15["B15 fixture start lazy and shared"]
  OK2["closure keeps the named rows and their inject cone"]
  OK5["teardown, restore, assertNoUnmatched"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "rejects" --> B02
  P2 -- "resolves" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "element" --> P8
  P8 -- "yes: waits" --> B08
  P8 -- "no: returns early" --> B08
  E2 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> OK2
  E3 --> P12
  P12 -- "yes: skipped" --> B12
  P12 -- "no: kept" --> B12
  E6 --> P13
  P13 -- "yes: stream" --> B13
  P13 -- "no: unary" --> B13
  E4 --> P14
  P14 -- "yes: boots once" --> B15
  P14 -- "no: reuses" --> B15
  E5 --> P15
  P15 -- "yes: waits" --> B14
  P15 -- "no: first call" --> OK5
```

## Invariants and traps

- `start`'s failure path is uniform: `assertPlan`, the generated-Remote refusal, module loading, mount resolution, boot, the audit, mount and readiness all sit in one `try` whose `catch` disposes the tree, releases the shims and removes an owned mount before rethrowing the original error (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:244-291`); a dispose failure during that cleanup is swallowed because the boot error is the one to report (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:283-287`).
- The bootstrap row is never imported: `loadPluginModules` pins `@deepseek-ai/dsh-client-modules` to the static `modulesClient` namespace and refuses a `provide` entry for it (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:29-34`); every other row is `plan.provide[name] ?? await import('<name>/client')` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:36`).
- The module table cannot fetch: `createInProcessModules` queues one factory per loaded namespace and its `loadBundle` always rejects (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/modules.ts:71-79`), so a graph row without a loaded module fails loudly instead of reaching a bundle URL.
- The access stand-in is roster-conditioned: `options.access` is read only when the dropped `@deepseek-ai/dsh-api-remote-access` row was in the original roster (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:264-265`); on a roster without that row the option is silently ignored and no `remoteAccess` service is provided.
- The jsdom shims are worker-scoped: the first live client installs only the globals that are absent and adds an inert `document.fonts` when missing; the last release removes exactly those (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:66-77`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:109-125`). Clients started concurrently share them, and disposing one leaves them in place.
- `remoteDefaultResponses` is data, not a fallback: the table answers the endpoints the web assembly calls at boot, and `$events` is built into `RemoteMock` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-default-responses.ts:6`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-default-responses.ts:12-63`); an endpoint absent from the table stays unmatched and fails at `dispose()` — or at `start` when readiness never reaches `connected`.
- A bundle patch that matches nothing throws here where the launcher warns (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:58-60`), and a bundle without a `dsh.bundle.patch` list or with a non-list patch file throws (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:94-95`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:100`); `webApp` is composed at module import (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:165`), so importing the assembly entry point reads and parses the installed bundles.
- `graphFromRoster` stamps `rev: 'local'` and one `application` batch with placeholder `plugins/<name>/client.js` URLs (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/roster.ts:34-52`); it never fetches, and duplicate/empty validation belongs to the production `parseBootManifest` inside the module system.

Excluded, because the caller cannot tell the difference or the value is fixed: the already-connected fast path (`state.getSnapshot() === 'connected'` at `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:174` — both arms resolve only after `connected`); `settle()`'s DOM check (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:165` — a timing helper); the `pageLocation` capture (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:235-237` — fixed per start and recorded in `B03`); the `then`/symbol guard and `AbortSignal` pop in the proxy (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:71`, `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:75` — recorded in `B13`'s notes); and the `exactPackageSpecifier`/`disabled.includes(true)`/`seen` skip in `bundleRoster` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/bundle-roster.ts:66` — recorded in `B12`'s notes).

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/test-support/client-runtime/tests/assembly-plan.client.spec.ts
pnpm exec vitest run assembly-        # the eight assembly specs: jsdom + node TestClient, roster, bundle-roster, plan, modules, remote-proxies, vitest fixtures
```

## Nested package roots

None — this directory is a leaf; its eight `.ts` files have no `package.json` and no deeper entry point of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/test-support/client-runtime` (nested root)
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/test-support/client-runtime/src/assembly`
<!-- study:end -->
