# @deepseek-ai/dsh-client-modules

<!-- study:begin -->
## Scope

The client module system of the web GUI, in two faces that meet on one wire. The Host face scans the Cordis
Loader's entries for packages declaring `dsh.client`, composes `window.__DSH_BOOT__` from their built bundles in
module-graph order, serves those bundles, their source maps, package-local chunks and `./assets/*` files under
`/plugins`, and contributes the registration facade, the preloads and the graph itself to the webserver's index.
The browser face is the lazy CommonJS module table the vendored Loader consumes as `loader.internal` (published
as `ctx.modules`): executing a bundle only registers a factory, and every module body runs at first import. A
caller gets `ctx.clientModules` (the Host registry with `graph()`, `clientPath()`, `artifactBaseline()`,
`rebuilt()`, `onRebuilt()`, `onGraphChanged()`, `fetchBundle()`), the pure `orderByModuleGraph()` and
`bootInjections()`, and on the page `createClientModuleSystem()`, the `ClientModuleSystem` methods
`import`/`prefetch`/`invalidate`/`importError`, and `ctx.modules.entries` (`sync`, `reload`, `retry`, `state`,
`releaseChange`, `dismissRelease`). It does not own plugin activation, slots or transport: the Cordis Loader
owns entry lifecycle, `@deepseek-ai/dsh-client-hmr` delivers the graph and rebuilt frames, and the shell installs
the module system as `loader.internal`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `clientModules` | `ctx.plugin(ClientModuleRegistry)` — the modules row of the web bundle; construction runs the activation scan synchronously and throws on failure | `vendor/dsh-harness/packages/client/modules/src/index.ts:671` |
| `/plugins` HTTP route | `GET\|HEAD /plugins/…` while a `webServer` service is injected (prefix route, effect-scoped) | `vendor/dsh-harness/packages/client/modules/src/index.ts:705` |
| `fetchBundle(request)` | shell-carrier call for the same responses without a Web server | `vendor/dsh-harness/packages/client/modules/src/index.ts:745` |
| `graph()` / `clientPath()` / `artifactBaseline()` | read by `@deepseek-ai/dsh-client-hmr` when it installs a watch and on every frame | `vendor/dsh-harness/packages/client/modules/src/index.ts:719` |
| `rebuilt(id)` | `ctx.clientModules.rebuilt(id)` from the client HMR watch (`vendor/dsh-harness/packages/client/hmr/src/index.ts:77`) | `vendor/dsh-harness/packages/client/modules/src/index.ts:775` |
| `onRebuilt` / `onGraphChanged` | subscriptions returning their unsubscriber | `vendor/dsh-harness/packages/client/modules/src/index.ts:805` |
| `orderByModuleGraph(entries)` | exported; called by `compose()` and by importers | `vendor/dsh-harness/packages/client/modules/src/index.ts:551` |
| `bootInjections(graph)` | exported; called from the `webserver/index-inject` handler | `vendor/dsh-harness/packages/client/modules/src/index.ts:602` |
| `window.__DSH_BOOT__` | the graph global injected into `<head>` before the shell runs | `vendor/dsh-harness/packages/client/modules/src/index.ts:635` |
| browser boot | `window.__ModuleLoader__.create({ boot, staticModules })` → `createClientModuleSystem(target, { id, exports }, options)` | `vendor/dsh-harness/packages/client/modules/src/client/index.ts:40` |
| `apply(ctx)` | the `./client` row mount; rejects without a client module system and publishes `ctx.modules` | `vendor/dsh-harness/packages/client/modules/src/client/index.ts:62` |
| `ctx.modules.import(specifier)` | the Loader's `EntryTree.import`, and every bundle's `require` for the synchronous variant | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:383` |
| `ctx.modules.prefetch(id)` | stage-one arrival before an entry mounts | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:402` |
| `ctx.modules.invalidate(id, rev?)` | the HMR reload chain | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:472` |
| `ctx.modules.entries.sync/reload/retry/dismissRelease` | HMR graph and rebuilt frames (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:53-54`) | `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:111` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unsupported method | `405` with no body; no lookup and no file is touched | `if (method !== 'GET' && method !== 'HEAD') return { status: 405 }` (true arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:1272` | `POST /plugins/??pkg/client.js&rev=abc` | the guard runs before the path is parsed |
| `B02` | package asset served | `200`: media type from the extension, `cache-control: public, max-age=31536000, immutable`, `etag: "<requested path>"`, `x-content-type-options: nosniff`; an SVG also carries `content-security-policy: script-src 'none'`; the body streams from disk on every request | `if (asset !== null) {` (true arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:1275` | `GET /plugins/@deepseek-ai/dsh-client-ui-renderer/assets/icon-3f2a9c11b004.svg` | the file is resolved as `<pkg>/assets/<decoded path>` through the package's own manifest (`vendor/dsh-harness/packages/client/modules/src/index.ts:1240-1241`); `HEAD` answers the same headers and opens no file (`vendor/dsh-harness/packages/client/modules/src/index.ts:1258`); the query selects nothing |
| `B03` | asset not modified | `304` with the same headers and no body; the file is never opened | `if (ifNoneMatch === headers.etag) return { status: 304, headers }` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1257` | repeat the `B02` request with `If-None-Match: "<requested path>"` | the entity tag is the requested path, not a hash (`vendor/dsh-harness/packages/client/modules/src/index.ts:1252`) |
| `B04` | unknown asset | `404` | `if (record === undefined \|\| assetPath === '') return { status: 404 }` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1237` | `GET /plugins/<package with no active row>/assets/x.png` | the same `404` answers a path that does not resolve or a malformed escape (`vendor/dsh-harness/packages/client/modules/src/index.ts:1242`) and an extension outside `.svg`/`.png`/`.webp`/`.jpg`/`.jpeg` (`vendor/dsh-harness/packages/client/modules/src/index.ts:1248`, table at `vendor/dsh-harness/packages/client/modules/src/assets.ts:17`) |
| `B05` | advertised combo, map or chunk | `200` with `content-type` and the immutable cache; a script or map body is built once, on its first `GET` | `if (response !== undefined) {` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1283` | `GET /plugins/??@deepseek-ai/dsh-client-ui-renderer/client.js&rev=<rev>` | lookup order is `responses` → `previousBatchResponses` → `chunkResponse` (`vendor/dsh-harness/packages/client/modules/src/index.ts:1280-1282`); `HEAD` builds neither body (`vendor/dsh-harness/packages/client/modules/src/index.ts:1287`) |
| `B06` | unknown `/plugins` resource (default) | `404` | `return { status: 404 }`, the fall-through of `if (response !== undefined)` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1292` | `GET /plugins/events` when the HMR row is absent, or a stale `rev` | default of the route; a chunk URL whose `rev` is not the row's current one lands here (`vendor/dsh-harness/packages/client/modules/src/index.ts:1178`) |
| `B07` | not a resolvable package root (default of the scan) | the Loader entry contributes no graph row, no combo and no route entry; no error | `if (located === undefined) {` (true arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:893` | a `cordis:include` row, or a subpath row `…/gateway` | `cross: @deepseek-ai/cordis-plugin-loader` owns the entry list and resolution; the same `null` covers a `cordis:` name (`vendor/dsh-harness/packages/client/modules/src/index.ts:932`), a path-less non-package specifier (`:935`) and a Loader resolution failure (`:960`) |
| `B08` | declared, but not a web client | no row, no error | `if (decl === undefined \|\| decl.platform !== 'web') return null` | `vendor/dsh-harness/packages/client/modules/src/index.ts:905` | a package with no `dsh.client`, or `dsh.client.platform: "node"` | an absent `dsh.client` is `undefined` (`vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:174`); a present `platform` must be a string (`vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:179`) |
| `B09` | `dsh.client` without a `./client` bundle | activation throws `… declares dsh.client but exports no "./client" bundle`; the fiber fails | `if (clientRel === undefined) {` | `vendor/dsh-harness/packages/client/modules/src/index.ts:907` | `dsh.client` declared while `exports` has no `./client` entry | an `exports["./client"]` that is neither a string nor an object with a string `default` throws at `vendor/dsh-harness/packages/client/modules/src/index.ts:213` instead |
| `B10` | declared bundle not built | one `ClientPackageCompositionError` lists `client bundles not found; run \`pnpm run build\` before launch` with every package and path; activation fails | `if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error` (false arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:1021` | `dsh.client` declared, `lib/client.js` never built | a non-`ENOENT` filesystem error is rethrown unchanged (`vendor/dsh-harness/packages/client/modules/src/index.ts:1021` true arm); steady state reports the same failure through the warn channel (`vendor/dsh-harness/packages/client/modules/src/index.ts:1142`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:655` |
| `B11` | one package from two active sources | activation throws naming each `"<loaderName>" from <baseUrl>` pair; steady state warns and keeps the published graph | `if (sources.length > 1) {` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1088` | the same package mounted in two config trees | `cross: @deepseek-ai/cordis-plugin-loader` owns the entries; removing one source promotes the other without restarting its fiber (`vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:593`) |
| `B12` | last active source removed | the row is deleted from the table; the next recomposition drops it from `entries` and its combo answers `404` | `if (source === undefined) return this.table.delete(packageName)` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1097` | disable a plugin's only Loader entry | tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:363` |
| `B13` | unchanged package (default of steady-state reconcile) | nothing is published, no bundle byte is read and no `onGraphChanged` fires; the browser keeps the loaded plugin | `if (unchanged) return false` (true arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:1106` | restart an entry whose `package.json` and `lib/client.js` metadata did not move | `unchanged` is the same `sourceKey` plus deep-equal `meta` and `entry` (`vendor/dsh-harness/packages/client/modules/src/index.ts:1104-1105`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:1403` |
| `B14` | new or changed package | the row is replaced with its new `rev`, `meta` and bundle bytes; the graph is recomposed and `onGraphChanged` listeners run | `if (unchanged) return false` (false arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:1106` | reinstall the package, rebuild `lib/client.js`, or restart the entry after moving its client export | bundle bytes are read at `vendor/dsh-harness/packages/client/modules/src/index.ts:1112`; tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:1427` |
| `B15` | module-graph cycle | throws `client-modules: module graph cycle a -> b -> a …`; during activation it aggregates into `ClientPackageCompositionError`, in steady state the last orderable graph stays served | `if (cycleStart !== -1) {` | `vendor/dsh-harness/packages/client/modules/src/index.ts:560` | `A` declares `external: ["B"]` and `B` declares `external: ["A"]` | the steady-state containment is the `compose()` catch (`vendor/dsh-harness/packages/client/modules/src/index.ts:1149-1155`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:1364` |
| `B16` | row requests its own package | throws `"<id>" requests module "<name>" that it answers itself` | `if (dependency === entry) {` | `vendor/dsh-harness/packages/client/modules/src/index.ts:569` | `@scope/pkg` declares `external: ["@scope/pkg/client"]` | reachable because `<id>/client` normalizes onto the row (`vendor/dsh-harness/packages/client/modules/src/index.ts:218-220`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:1371` |
| `B17` | combo URL over the limit | throws `… exceeds the 3072-byte combo URL limit`; the graph is never published | `if (projectedComboUrlBytes(candidate) <= MAX_COMBO_URL_BYTES) {` (false arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:321` | enough long scoped package names in one phase to project past 3072 bytes | `MAX_COMBO_URL_BYTES = 3 * 1024` (`vendor/dsh-harness/packages/client/modules/src/index.ts:192`); the projection uses the map-form URL and a 12-char placeholder rev (`vendor/dsh-harness/packages/client/modules/src/index.ts:307-313`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:970` |
| `B18` | no build commit recorded | `graph().release` carries only `version` | `commit === undefined` (true arm of `commit === undefined ? { version } : { version, commit }`) | `vendor/dsh-harness/packages/client/modules/src/index.ts:676` | a Host source launch that never ran `pnpm run dev:web` | the only config is `process.env.DSH_CLIENT_COMMIT_HASH` (`vendor/dsh-harness/packages/client/modules/src/index.ts:675`); two releases compare `version` and `commit` (`vendor/dsh-harness/packages/client/modules/src/client/release-change.ts:17-19`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:115` |
| `B19` | flush that reconciled nothing (default of the flush) | the published graph and its listeners are untouched | `if (!changed) return` | `vendor/dsh-harness/packages/client/modules/src/index.ts:1145` | an `internal/plugin` emission for a name whose package state is unchanged | an empty dirty set returns earlier (`vendor/dsh-harness/packages/client/modules/src/index.ts:1119`); a failed Loader enumeration keeps the graph and reports (`vendor/dsh-harness/packages/client/modules/src/index.ts:1131`) |
| `B20` | `rebuilt()` with an unchanged artifact | returns the current rev; no recomposition and no listener runs | `if (rev === record.entry.rev) return rev` (true arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:780` | touch nothing, then call `ctx.clientModules.rebuilt(id)` | the rev hashes `mtimeMs:ctimeMs:size` (`vendor/dsh-harness/packages/client/modules/src/index.ts:229-231`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:888` |
| `B21` | `rebuilt()` with a changed artifact | a new row rev is published, `onRebuilt` listeners run, then `onGraphChanged`; the browser HMR reloads that row | `if (rev === record.entry.rev) return rev` (false arm) | `vendor/dsh-harness/packages/client/modules/src/index.ts:780` | run `pnpm --filter <pkg> bundle` while the page is open | the HMR driver's call is `vendor/dsh-harness/packages/client/hmr/src/index.ts:77`; a throwing subscriber is contained (`vendor/dsh-harness/packages/client/modules/src/index.ts:792`); tested at `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts:948` |
| `B22` | bootstrap batch | one parser-blocking `script-src` row in `<head>` after the inline queue script, ahead of the shell | `graph.batches.filter(batch => batch.phase === 'bootstrap')` | `vendor/dsh-harness/packages/client/modules/src/index.ts:626` | the `@deepseek-ai/dsh-client-modules` row itself | the rows are pushed as `script-src` (`vendor/dsh-harness/packages/client/modules/src/index.ts:632-634`); `PARSER_PRELOAD_IDS` pins the bootstrap batch to this package (`vendor/dsh-harness/packages/client/modules/src/index.ts:589`) |
| `B23` | application batch | a `script-preload` row per combo, in graph order | `graph.batches.filter(batch => batch.phase === 'application')` | `vendor/dsh-harness/packages/client/modules/src/index.ts:627` | every other client package | the rows are pushed as `script-preload` (`vendor/dsh-harness/packages/client/modules/src/index.ts:629-631`); advisory only: a failed preload is re-requested by arrival (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:209`) |
| `B24` | malformed boot wire | page boot throws `client-modules: …` before Cordis starts; nothing materializes | `if (typeof wire !== 'object' \|\| wire === null) {` | `vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:230` | `window.__DSH_BOOT__` missing, or a JSON string | the same failure class covers a non-string `rev` (`vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:234`), a malformed `release` (`:238`), non-array `entries`/`batches` (`:241`, `:244`), duplicate entry ids (`:259`), a bad batch phase (`:290`), a duplicate batch URL (`:296`), empty entries (`:301`), an unknown entry id (`:306`), an entry in two batches (`:309`), and an entry in no batch (`:317`) |
| `B25` | second `create()` | throws `…create called after module-system boot`; the live facade and system are untouched | `if (target.mode !== 'queue') {` (true arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:154` | `window.__ModuleLoader__.create(options)` called twice | tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:671` |
| `B26` | first construction (default of boot) | `create()` returns the live `ClientModuleSystem`; the facade switches to `live` and replays every queued registration | `if (target.mode !== 'queue') {` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:154` | the HTML facade materializes the modules bundle once | the mode is switched before the drain (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:157-162`); the bootstrap exports are cached under the stripped id first (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:144-151`); tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:164` |
| `B27` | Loader without a client module system | `apply` throws `client-modules: the Loader has no client module system`; `ctx.modules` is never provided | `if (modules?.version !== 'client') {` | `vendor/dsh-harness/packages/client/modules/src/client/index.ts:65` | mounting the `./client` row on a Node-style Loader | `cross: @deepseek-ai/dsh-client-web` installs the module system as `loader.internal`; tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:154` |
| `B28` | platform seed word | the shell's instance is returned; nothing is loaded or materialized | `if (this.seed.has(specifier)) return this.seed.get(specifier)` | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:384` | `import('react')` from a bundle | the seed is `ClientModuleCreateOptions.staticModules` (`vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:381`); tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:518` |
| `B29` | already materialized | the memoized `exports` are returned; the factory does not run again | `if (existing !== undefined) return existing.exports` | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:387` | a second `import` of the same plugin | tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:185` |
| `B30` | boot-graph row (default of `import`) | declared `external` and `inject` factories register first, then this row's script runs, then the factory materializes; a failure is recorded per row for the boot audit | `if (row === undefined) {` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:389` | `import('@deepseek-ai/dsh-client-ui-renderer')` | arrival retries a transport failure once and falls back to the row's one-resource URL (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:209-251`); tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:196` |
| `B31` | registered factory with no graph row | the factory materializes directly | `if (this.factories.has(id)) return this.materialize(id).exports` | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:390` | a page-local module registered through `window.__ModuleLoader__.load` | reachable only inside the `row === undefined` arm; such an owner is also what `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:618` rejects for a chunk request |
| `B32` | unknown specifier | throws `cannot resolve "…" — not a seed word, not a materialized module, and not a row in the boot graph` | `if (this.factories.has(id)) return this.materialize(id).exports` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:390` | `import('@scope/missing')` | the throw is at `vendor/dsh-harness/packages/client/modules/src/client/system.ts:391`; tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:649` |
| `B33` | synchronous `require` miss | the factory throws `require("…") missed the module table …`; the entry's import fails | `if (this.factories.has(id)) return this.materialize(id).exports` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:334` | a bundle requiring a path its package never declared as `dsh.client.external` | the message names build-time externals drift; tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:541` |
| `B34` | package-local chunk request | `require.async('./client.<name>.js')` loads, registers and materializes that chunk once | `if (!spec.startsWith('./')) return await this.import(spec)` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:343` | a tsdown `import()` split, e.g. `require.async('./client.chart.js')` | a name outside `CLIENT_CHUNK` throws (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:345-347`); a chunk arriving after its owner's generation moved is dropped and re-requested (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:371-375`); tested at `vendor/dsh-harness/packages/client/modules/tests/loader.client.spec.ts:264` |
| `B35` | bootstrap module invalidation | silent no-op: the bootstrap factories and records stay; only a page reload replaces them | `if (this.bootstrapIds.has(normalized)) return` | `vendor/dsh-harness/packages/client/modules/src/client/system.ts:474` | HMR invalidates `@deepseek-ai/dsh-client-modules` | the same policy blocks removal from a graph update (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:433-437`) and replacement through `entries` (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:131`) |
| `B36` | graph from another Host release | not applied; one `console.warn` and `entries.releaseChange` publishes `{ page, previous, host }`; the page keeps running its boot release | `if (!this.release.observe(readRelease(graph))) return Promise.resolve()` (true arm) | `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:112` | the Host restarts with a new build while the page is open | `cross: @deepseek-ai/dsh-client-hmr` delivers the frame (`vendor/dsh-harness/packages/client/hmr/src/client/index.ts:53`); a dismissed release stays quiet (`vendor/dsh-harness/packages/client/modules/src/client/release-change.ts:67`) and `dismissRelease()` withdraws the prompt (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:74`) |
| `B37` | graph of the boot release (default of `sync`) | queued: missing rows are prefetched, imported and created, changed or fiber-less rows replaced, `FAILED` rows retried; per-package failures land in `entries.state` | `if (!this.release.observe(readRelease(graph))) return Promise.resolve()` (false arm) | `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:112` | an HMR graph frame after enabling a plugin | the generation advances only when `entryTargets` changes (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:31-33`, `:114`); tested at `vendor/dsh-harness/packages/client/modules/tests/entries.client.spec.ts:84` |
| `B38` | failed entry retried in place | `fiber.update(config, true)` re-activates the same entry without replacing its code | `} else if (entry.fiber.state === FAILED) {` | `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:240` | Plugins page retry after an activation throw | a still-inactive entry is reported as `is waiting for activation` (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:255`); tested at `vendor/dsh-harness/packages/client/modules/tests/entries.client.spec.ts:157` |
| `B39` | reload of an already-applied revision | ignored: no teardown, no prefetch, no refresh | `if (this.revisions.get(id) === rev) return` | `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:153` | an HMR frame for a package whose rev the page already mounted | a `reload` for an entry the page never mounted falls into the missing-entry arm instead (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:147-152`); tested at `vendor/dsh-harness/packages/client/modules/tests/entries.client.spec.ts:177` |

**Excluded, because the caller cannot tell the arms apart.** `if (entryName === undefined) return` at
`vendor/dsh-harness/packages/client/modules/src/index.ts:682` drops an entry-less fiber (a child plugin or a
manual mount), which never had a Loader row to reconcile; `if (this.flushQueued) return` at
`vendor/dsh-harness/packages/client/modules/src/index.ts:684` only coalesces flushes into one microtask; the
subscriber containment at `vendor/dsh-harness/packages/client/modules/src/index.ts:792` and
`vendor/dsh-harness/packages/client/modules/src/index.ts:885` changes only which logger sees the error; the
malformed-source-map catch at `vendor/dsh-harness/packages/client/modules/src/index.ts:1030` still answers a
valid identity map for the same URL; `if (registration.chunk !== undefined && !CLIENT_CHUNK.test(...))` and
`if (this.bootstrapIds.has(id) || this.factories.has(id))` at
`vendor/dsh-harness/packages/client/modules/src/client/system.ts:168` and `:172` are only reachable when one
bundle script executes twice, and surface as the arrival failure of `B30`; the require-cycle guard at
`vendor/dsh-harness/packages/client/modules/src/client/system.ts:306` is fatal by contract and reaches the caller
as the same import failure as `B33`; `if (this.loader !== undefined) throw` at
`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:87` and
`if (loader === undefined) throw` at `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:210` are
caller-ordering errors the HMR driver never makes; `if (this.release.matches) return` for rebuilt frames
(`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:138`) is the same gate as `B36`; the style
claim helper's `typeof document === 'undefined'` arms (`vendor/dsh-harness/packages/client/modules/src/client/
system.ts:68`, `:77`, and `vendor/dsh-harness/packages/client/modules/src/client/entry-lifecycle.ts:24`) only
skip CSS bookkeeping in a Worker.

## Selection paths

A `continues` edge starts from a branch that is a state the flow passes through rather than an exit; a
predicate drawn with one outgoing edge has its other arm stated in the row's `notes`. Every `B` id in the table
is a terminal here exactly once.

### The `/plugins` route (`B01`–`B06`)

```mermaid
flowchart TD
  E1(["GET|HEAD /plugins/…"])
  P01{"method !== 'GET' && method !== 'HEAD'<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1272"}
  P02{"asset !== null<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1275"}
  P03{"record === undefined || assetPath === ''<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1237"}
  P04{"packageAssetMediaType(file) === undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1248"}
  P05{"ifNoneMatch === headers.etag<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1257"}
  P06{"response !== undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1283"}
  B01["B01 405 method not allowed"]
  B02["B02 package asset 200, streamed"]
  B03["B03 package asset 304"]
  B04["B04 unknown asset 404"]
  B05["B05 combo, map or chunk 200"]
  B06["B06 unknown /plugins resource 404 (default)"]
  E1 --> P01
  P01 -- "yes" --> B01
  P01 -- "no, GET or HEAD" --> P02
  P02 -- "yes, asset path" --> P03
  P02 -- "no" --> P06
  P03 -- "yes" --> B04
  P03 -- "no" --> P04
  P04 -- "yes, unsupported extension" --> B04
  P04 -- "no" --> P05
  P05 -- "yes" --> B03
  P05 -- "no" --> B02
  P06 -- "yes" --> B05
  P06 -- "no" --> B06
```

### Host composition and serving (`B07`–`B23`)

```mermaid
flowchart TD
  E1(["mount ClientModuleRegistry (activation scan)"])
  E2(["compose() from activation, flush or rebuilt"])
  E3(["bootInjections(graph) on webserver/index-inject"])
  E4(["rebuilt(id) from the client HMR watch"])
  E5(["flush() microtask after internal/plugin"])
  P07{"located === undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:893"}
  P08{"decl === undefined || decl.platform !== 'web'<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:905"}
  P09{"clientRel === undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:907"}
  P10{"(error as NodeJS.ErrnoException).code !== 'ENOENT'<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1021"}
  P11{"sources.length > 1<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1088"}
  P12{"source === undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1097"}
  P13{"unchanged<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1106"}
  P15{"cycleStart !== -1<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:560"}
  P16{"dependency === entry<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:569"}
  P17{"projectedComboUrlBytes(candidate) <= MAX_COMBO_URL_BYTES<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:321"}
  P18{"commit === undefined<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:676"}
  P19{"!changed<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:1145"}
  P20{"rev === record.entry.rev<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:780"}
  P22{"batch.phase === 'bootstrap'<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:626"}
  P23{"batch.phase === 'application'<br/>vendor/dsh-harness/packages/client/modules/src/index.ts:627"}
  B07["B07 not a resolvable package root: absent (default)"]
  B08["B08 not a web client: absent"]
  B09["B09 no ./client export: activation throws"]
  B10["B10 missing built bundle: grouped build failure"]
  B11["B11 two active sources: composition throws"]
  B12["B12 last source removed: row deleted"]
  B13["B13 unchanged package: nothing published"]
  B14["B14 changed package: republished and notified"]
  B15["B15 module-graph cycle throws"]
  B16["B16 self-request throws"]
  B17["B17 combo URL over 3072 bytes throws"]
  B18["B18 release without commit"]
  B19["B19 flush changed nothing: graph untouched"]
  B20["B20 rebuilt: unchanged artifact, no republication"]
  B21["B21 rebuilt: new rev published and notified"]
  B22["B22 bootstrap batch: parser-blocking head script"]
  B23["B23 application batch: preload row"]
  E1 --> P07
  P07 -- "yes" --> B07
  P07 -- "no" --> P08
  P08 -- "yes" --> B08
  P08 -- "no" --> P09
  P09 -- "yes" --> B09
  P09 -- "no" --> P11
  E1 -- "artifact read throws" --> P10
  P10 -- "no, ENOENT" --> B10
  P11 -- "yes" --> B11
  P11 -- "no" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> B14
  E1 -- "constructor: release identity" --> P18
  P18 -- "yes, no build commit" --> B18
  E2 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> P16
  P16 -- "yes" --> B16
  P16 -- "no" --> P17
  P17 -- "no, over the limit" --> B17
  E3 --> P22
  P22 -- "yes" --> B22
  P22 -- "no" --> P23
  P23 -- "yes" --> B23
  E4 --> P20
  P20 -- "yes" --> B20
  P20 -- "no" --> B21
  E5 --> P19
  P19 -- "yes" --> B19
  P19 -- "no" --> E2
```

### The browser module table and page entries (`B24`–`B39`)

```mermaid
flowchart TD
  E6(["window.__ModuleLoader__.create(options)"])
  E7(["mount @deepseek-ai/dsh-client-modules/client"])
  E8(["ctx.modules.import(specifier)"])
  E9(["require(spec) inside a factory"])
  E10(["require.async(spec)"])
  E11(["ctx.modules.invalidate(id, rev?)"])
  E12(["ctx.modules.entries.sync(graph)"])
  E13(["ctx.modules.entries.reload(id, rev)"])
  E14(["page entry reconciliation"])
  P24{"typeof wire !== 'object' || wire === null<br/>vendor/dsh-harness/packages/client/modules/src/client/manifest.ts:230"}
  P25{"target.mode !== 'queue'<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:154"}
  P27{"modules?.version !== 'client'<br/>vendor/dsh-harness/packages/client/modules/src/client/index.ts:65"}
  P28{"this.seed.has(specifier)<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:384"}
  P29{"existing !== undefined<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:387"}
  P30{"row === undefined<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:389"}
  P31{"this.factories.has(id)<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:390"}
  P33{"this.factories.has(id)<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:334"}
  P34{"!spec.startsWith('./')<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:343"}
  P35{"this.bootstrapIds.has(normalized)<br/>vendor/dsh-harness/packages/client/modules/src/client/system.ts:474"}
  P36{"!this.release.observe(readRelease(graph))<br/>vendor/dsh-harness/packages/client/modules/src/client/entries.ts:112"}
  P38{"entry.fiber.state === FAILED<br/>vendor/dsh-harness/packages/client/modules/src/client/entries.ts:240"}
  P39{"this.revisions.get(id) === rev<br/>vendor/dsh-harness/packages/client/modules/src/client/entries.ts:153"}
  B24["B24 malformed boot wire: boot throws"]
  B25["B25 second create() throws"]
  B26["B26 first construction: live module system (default)"]
  B27["B27 Loader without a client module system: apply throws"]
  B28["B28 platform seed word returned"]
  B29["B29 already materialized: cached exports"]
  B30["B30 boot-graph row: arrive then materialize (default)"]
  B31["B31 registered factory without a graph row"]
  B32["B32 unknown specifier throws"]
  B33["B33 synchronous require miss throws"]
  B34["B34 package-local chunk loaded"]
  B35["B35 bootstrap invalidation is a no-op"]
  B36["B36 foreign-release graph blocked and announced"]
  B37["B37 boot-release graph applied (default)"]
  B38["B38 FAILED fiber retried in place"]
  B39["B39 already-applied rev: reload ignored"]
  E6 --> P24
  P24 -- "yes" --> B24
  P24 -- "no" --> P25
  P25 -- "yes" --> B25
  P25 -- "no" --> B26
  E7 --> P27
  P27 -- "yes" --> B27
  E8 --> P28
  P28 -- "yes" --> B28
  P28 -- "no" --> P29
  P29 -- "yes" --> B29
  P29 -- "no" --> P30
  P30 -- "yes, no row" --> P31
  P30 -- "no" --> B30
  P31 -- "yes" --> B31
  P31 -- "no" --> B32
  E9 --> P33
  P33 -- "no" --> B33
  E10 --> P34
  P34 -- "no, relative" --> B34
  E11 --> P35
  P35 -- "yes" --> B35
  E12 --> P36
  P36 -- "yes" --> B36
  P36 -- "no" --> B37
  E13 --> P39
  P39 -- "yes" --> B39
  E14 --> P38
  P38 -- "yes" --> B38
```

## Invariants and traps

- The response table is keyed by the **absolute** route (`/plugins/…`), while every browser-facing reference is
  **document-relative**: `comboReference()` strips the leading slash
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:288-290`) and `compose()` keys responses with
  `artifact.url` (`vendor/dsh-harness/packages/client/modules/src/index.ts:843`). Serving by the relative key,
  or putting a relative URL in the response table, answers `B06` for a page that loaded correctly.
- `compose()` reuses every already-materialized response body (`this.responses.get(artifact.url) ?? …`,
  `vendor/dsh-harness/packages/client/modules/src/index.ts:843-866`) and keeps exactly **one** prior startup
  generation (`previousBatchResponses`, `vendor/dsh-harness/packages/client/modules/src/index.ts:867`). Dropping
  either 404s a request that was already in flight when the graph recomposed.
- Artifact revisions are **metadata only**: `mtimeMs:ctimeMs:size` (`artifactRevision`,
  `vendor/dsh-harness/packages/client/modules/src/index.ts:229-231`), never a content hash. A rewrite that
  preserves all three cannot be seen, which is why the shared preset re-stamps `client.js` after every package
  output is written.
- The combo partition is measured on the **map-form** URL with a 12-char placeholder revision
  (`projectedComboUrlBytes`, `vendor/dsh-harness/packages/client/modules/src/index.ts:307-313`). The real
  revision has the same length because `HASH_REVISION_LENGTH` is 12
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:193`, also used for asset revisions in
  `vendor/dsh-harness/packages/client/modules/src/assets.ts:35`); changing one length without the other makes
  the partition optimistic.
- The `/plugins` route is an **effect on the injected `webServer`**, not a constructor side effect:
  `ctx.inject(['webServer'], registerWebCarrier)` at
  `vendor/dsh-harness/packages/client/modules/src/index.ts:709` registers inside `webCtx.effect()`
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:703-708`), so replacing the service removes and
  re-registers the route while `compose()` and `fetchBundle()` keep working without any Web server.
- The bootstrap row is **pinned**: `PARSER_PRELOAD_IDS` is this package's own id
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:589`), a graph update may not drop it
  (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:433-437`), `invalidate()` returns early for
  it (`B35`) and `entries` refuses to replace it (`vendor/dsh-harness/packages/client/modules/src/client/
  system.ts:131`). Only a page reload replaces the module system.
- One script transport per URL (`loadShared`, `vendor/dsh-harness/packages/client/modules/src/client/
  system.ts:183-192`), and a batch that executed once is **never re-executed**
  (`executedBundleUrls`, `vendor/dsh-harness/packages/client/modules/src/client/system.ts:230-236`): a replay
  would stop at the first duplicate registration. That is what bounds a broken batch at three requests per
  missing row and keeps the rows it did register working.
- `<id>/client` and `<id>` are the same module identity: `stripClientSuffix` is applied at every boundary —
  `register` (`vendor/dsh-harness/packages/client/modules/src/client/system.ts:167`), `require`
  (`:331`), `import` (`:385`), `importError` (`:411`), `invalidate` (`:473`) and the node half's graph ordering
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:568`). A lookup that skips the normalization creates
  a second identity for one package.
- Activation and steady state have **different failure policies** for the same errors: the constructor
  aggregates them and throws `ClientPackageCompositionError`
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:697-701`), while every later flush only warns
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:688`, `:1142`). A broken client composition must
  fail boot, but must not take down a running page.
- A served bundle body is the **held buffer itself** (`heldBody`,
  `vendor/dsh-harness/packages/client/modules/src/index.ts:262-269`), not a copy: handlers must not mutate the
  bytes. Package assets are the opposite — read and streamed from disk on every request
  (`vendor/dsh-harness/packages/client/modules/src/index.ts:1258`).
- `ClientEntries` serializes every graph update, retry and code replacement on one queue that **survives a
  rejection** (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:165-175`); a failure is
  published into `state.failures` and the next operation still runs. Bypassing the queue lets an older download
  mount after its desired entry changed.
- A failed materialization removes the styles it claimed (`claimStyles` then `removeOwnedStyles`,
  `vendor/dsh-harness/packages/client/modules/src/client/system.ts:317-320`) so a retry does not accumulate CSS;
  `entries.replace()` repeats the cleanup before re-importing
  (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:196-198`).
- The release gate is **page-wide**: while the Host serves another `release`, graphs (`B36`) and rebuilt frames
  (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:138`) are ignored, and `retry()` reconciles
  the last applied graph rather than the foreign one
  (`vendor/dsh-harness/packages/client/modules/src/client/entries.ts:124-127`). There is no upgrade path inside
  a page — only a reload.
- `entries.sync` compares `[id, rev, inject, external]` per row, not URLs
  (`entryTargets`, `vendor/dsh-harness/packages/client/modules/src/client/entries.ts:31-33`): a graph that only
  changes a row's URL does not advance the generation, so it cannot supersede an in-flight older arrival.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/client/modules/tests
cd vendor/dsh-harness && pnpm exec vitest run packages/client/modules/tests/node-half.client.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/client/modules/tests/loader.client.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/client/modules/tests/entries.client.spec.ts
cd vendor/dsh-harness && pnpm run build:check
```

The suites split by surface: `vendor/dsh-harness/packages/client/modules/tests/node-half.client.spec.ts` holds
scan, composition, route, index-row and package-asset cases; `…/tests/loader.client.spec.ts` the browser module
table (arrival, resolution, chunks, required errors, wire validation); `…/tests/entries.client.spec.ts` the page
reconciliation and release gate; `…/tests/assets.client.spec.ts` and `…/tests/package-assets.client.spec.ts` the
asset naming, media types and route responses. The route and graph cases drive a real `ClientModuleRegistry`
through a temporary package tree, so none of them needs a browser or a running Web server.

## Nested package roots

None — this directory is a leaf. `vendor/dsh-harness/packages/client/modules/src/client/` is a module directory,
not a package root: it has no manifest of its own, and every file is reached either from `src/index.ts` (the
Node entry) or from the `./client` export (`vendor/dsh-harness/packages/client/modules/src/client/index.ts`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/modules`
<!-- study:end -->
