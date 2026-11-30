# @deepseek-ai/dsh-plugin-market

<!-- study:begin -->
## Scope

Host reader of the plugin indexes a user configures. A caller gets the configured source list with the refusal that makes a source unusable, one page of a configured index's plugins annotated with the profile's installation status, the running DSH's compatibility verdict and the exact install target, one plugin's long description (locale file, package README, or repository README) with a document id for its images, or a typed `plugin-market/*` Remote error. Index fetching, index-format validation, matching and ordering live here; the index format itself, the detail-document order, the npm file CDNs and the Git single-file APIs belong to `@deepseek-ai/dsh-plugin-market-index` and `@deepseek-ai/dsh-plugin-detail`, and installation facts come from `pluginManager`. Every entry point is off unless the optional `plugin-market` bundle is mounted and a profile exists.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `pluginMarket` service, default export: `@Remote` `listIndexes`, `setIndexes`, `search`, `readEntryDetail`; local `entry` | `ctx.pluginMarket.<method>(…)`, transported by Typert (`./remote` / `./typert` builds) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:108` |
| service mount and config schema (`indexes`, `fetchTimeoutMs`, `maxBytes`, `cacheTtlMs`, `detail*`) | profile row `@deepseek-ai/dsh-plugin-market` with `config` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:134` |
| detail image Fetch route | `GET /api/plugin-market/detail-file?document=<id>&path=<destination>` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:155` |
| Cordis event `plugin-market/changed` | `ctx.on('plugin-market/changed', …)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:167` |
| `plugin_market` agent tool (`./tools`) | tool call `plugin_market { action, target?, name?, query?, offset?, limit? }` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:66` |
| index parse Worker (build entry `lib/worker.cjs`) | `new Worker(entry, { workerData: { body, url } })` from `parseIndexInWorker` | `vendor/dsh-harness/packages/boot/plugin-market/src/worker.ts:5` |

Config defaults, all in the schema at `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:111`: `indexes` `[]` (volatile), `fetchTimeoutMs` 15000, `maxBytes` 134217728, `cacheTtlMs` 600000, `detailMaxBytes` 1048576, `detailImageMaxBytes` 5242880, `detailRepositoryMaxBytes` 52428800, `detailCacheMaxBytes` 524288000, `detailCacheDir` unset, `detailGitTimeoutMs` 60000, `detailNpmFileSources` the plugin-detail CDN list, `detailGitlabHosts` `['gitlab.com']`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount refused | mounting throws `plugin-market: detailCacheDir must be an absolute path when the service runs without a dsh profile`; `pluginMarket` never appears | `if (cacheDir === undefined \|\| !isAbsolute(cacheDir))` + `detailCacheDir` unset (`:120`) and no `profileContext` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:141` | `new PluginMarket(ctx, {})` on a Host that provides no `profileContext` | with a profile the directory defaults to `<profile>/.plugin-market/repositories` (`:140`); the shipped bundle disables the row without a profile (`vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:11`) |
| `B02` | detail-file route registered | `GET /api/plugin-market/detail-file` answers; detail images are servable | `ctx.inject(['connection'], (scope) => {` — the `connection` service is present | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:154` | Web Host with `dsh-client-connection` mounted | path `:86`, `methods: ['GET'], requestBody: 'buffered'` (`:156`) |
| `B03` | mounted without the detail-file route (default mount without `connection`) | every image request is unregistered; documents still read | `ctx.inject(['connection'], (scope) => {` — the service is absent, so the callback never runs | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:154` | a Host assembled without the connection plugin | the Remote methods are registered either way |
| `B04` | duplicate source counted once | a repeated configured URL appears once in `listIndexes` | `if (seen.has(url)) return []` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:389` | `indexes: ['https://a/i.json', 'https://a/i.json']` | dedupe is on the raw string, so two spellings of one URL stay two rows (`B06`) |
| `B05` | usable source listed, nothing fetched (default of `listIndexes`) | `{ url }`, plus `title`/`description` of the last successful read | `normalizeIndexUrl(url) === url` true arm (the entry with no error) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:392` | `indexes: ['https://m.example/index.json']`, never read | `listIndexes` never fetches (`:180`); the fields come from the cache at `:182` |
| `B06` | non-canonical source listed with its canonical spelling | listed with `error: Index URL is not in canonical form; use <href>`; `search` and `readEntryDetail` refuse it (`B26`) | `normalizeIndexUrl(url) === url` false arm (the canonical-form error listing) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:392` | `https://Market.example/index.json` | a parseable URL can still be unusable; a refusal wins over a stored fetch error (`:183`) |
| `B07` | unusable source listed with its refusal | listed with `error` = the refusal message; never fetched | `} catch (error) {` around `normalizeIndexUrl` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:393` | `https://user:pw@m.example/i.json` → `Index URLs carry no credentials or fragment: …` | the refusal is `B08`–`B10` |
| `B08` | index URL not absolute | `setIndexes` rejects `plugin-market/invalid-index-url` with `reason: 'not-absolute'`; nothing saved | `} catch {` — `new URL(text.trim())` at `:14` threw | `vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:15` | `setIndexes(['not a url'])` | the thrown message is `Not an absolute URL: <text>` (`:17`) |
| `B09` | index URL not http(s) | rejects `plugin-market/invalid-index-url` with `reason: 'scheme'` | `if (url.protocol !== 'https:' && url.protocol !== 'http:')` | `vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:19` | `setIndexes(['ftp://example.com/i.json'])` | message `Index URLs use http or https: …` (`:20`) |
| `B10` | index URL with credentials or fragment | rejects `plugin-market/invalid-index-url` with `reason: 'credentials-or-fragment'` | `if (url.username !== '' \|\| url.password !== '' \|\| url.href.includes('#'))` | `vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:22` | `https://u:p@host/i.json`, or `https://host/i.json#top` | message at `:23` |
| `B11` | configured URL kept as written | `setIndexes` accepts a URL that `listIndexes` reports as unusable, byte for byte, without re-validating it | true arm of `configured.has(url) ? url : normalizeIndexUrl(url)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:203` | resubmitting `https://Market.example/index.json` keeps the non-canonical spelling | `configured` reads the raw config (`:202`), so an unusable spelling still counts as configured |
| `B12` | new URL normalized and saved (default of `setIndexes`) | the list is written through `settings.update(entryId, { indexes })`, then `plugin-market/changed` is emitted once | false arm of `configured.has(url) ? url : normalizeIndexUrl(url)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:203` | `setIndexes([' https://Market.example/index.json'])` saves `https://market.example/index.json` | write at `:214`; announced through `loader/volatile-update` (`:159`) without remounting the service |
| `B13` | repeated URL refused | rejects `plugin-market/invalid-index-url` `reason: 'duplicate'`; nothing saved | `if (repeated !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:207` | `['https://a/i.json', 'https://a/i.json']`, or a new spelling of a kept URL | compared in canonical form (`:205`); checked before the settings check (`B14`) |
| `B14` | save without Settings refused | rejects `plugin-market/settings-unavailable`; nothing saved | `if (settings === undefined \|\| this.entryId === undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:211` | a Host without the `settings` service | `entryId` is the mount's entry id (`:136`) |
| `B15` | removed source pruned | the removed URL's cached document and last error are dropped, and `plugin-market/changed` is emitted | `if (!configured.has(url))` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:162` | `setIndexes([])` after a successful read → `listIndexes()` is empty | the kept set counts only usable sources (`:160`), so a source edited into a non-canonical form is pruned too; the emit at `:167` is unconditional |
| `B16` | remaining source state kept (default of the event) | the kept URL keeps its `title`/`description`/`error`; the event is still emitted | false arm of `if (!configured.has(url))` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:162` | a `loader/volatile-update` for an unrelated config key | |
| `B17` | tool absent without the service | no `plugin_market` tool is registered; the preset row loads and waits forever | `ctx.inject(['pluginMarket'], (scope) => { registerTool(scope) })` — the service is absent | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:67` | a profile without the plugin-market bundle | the shipped presets ship the row `disabled: true` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:138`) |
| `B18` | tool `list_indexes` | JSON with each configured URL, its English title, and its `error` when unusable | `case 'list_indexes':` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:90` | `{ "action": "list_indexes" }` | `listIndexes` is `B04`–`B07`; text is truncated by `:26` (`MAX_TEXT` 300 at `:21`); the title falls back to `null` (`:93`) |
| `B19` | tool `list_plugins` | JSON with the index title, one page of bundles with each default version's install target, `total` and `nextOffset`; a query ranks by relevance, no query keeps index order | `case 'list_plugins':` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:96` | `{ "action": "list_plugins", "target": "https://m.example/i.json", "query": "git" }` | sort choice at `:102` (`text.trim() === '' ? 'index' : 'relevance'`); `defaultVersion` is `null` when none (`:117`) |
| `B20` | tool `list_versions` | JSON with every version of one bundle, each with `published`, `compatibility`, and `install.target`/`install.registry` | `case 'list_versions':` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:123` | `{ "action": "list_versions", "target": …, "name": "dsh-a" }` | reads `entry` (`B42`, `B43`–`B47`) |
| `B21` | tool argument error | the tool call fails with the documented message; no index read for a missing parameter | `if (args.target === undefined)` (also `if (args.name === undefined)` at `:125`) | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:97` | `{ "action": "list_versions" }` | page bounds are refused at `:48` with `offset must be a non-negative integer and limit must be an integer from 1 to 100`; defaults 0 and 25 at `:47` |
| `B22` | tool name not listed | the tool call fails with `<name> is not listed in <url>` | `if (entry === undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:128` | `{ "action": "list_versions", "target": …, "name": "nope" }` | reaches `B42`'s `undefined` arm |
| `B23` | offset refused | `plugin-market/invalid-query` with `field: 'offset'`, `reason: 'range'`; no fetch | `if (!Number.isSafeInteger(query.offset) \|\| query.offset < 0)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:230` | `search(url, { offset: -1, … })` | |
| `B24` | limit refused | `plugin-market/invalid-query` with `field: 'limit'`, `reason: 'range'`; no fetch | `if (!Number.isInteger(query.limit) \|\| query.limit < 1 \|\| query.limit > MAX_LIMIT)` (`MAX_LIMIT` 100 at `:92`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:233` | `limit: 101` | |
| `B25` | unconfigured index refused | `plugin-market/unknown-index`; no request is sent | `if (source === undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:365` | `search('https://other/i.json', …)` | shared by `search`, `entry`, `readEntryDetail` |
| `B26` | configured but unusable index refused | `plugin-market/invalid-index-url` with `reason: 'configured'`; no request is sent | `if (source.error !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:366` | `search('https://Market.example/index.json', …)` | the message is `B06`'s or `B08`–`B10`'s |
| `B27` | cached index document reused | the page is answered from the stored document: `fetchedAt` unchanged, no request | `cached !== undefined && (cached.expiresAt > Date.now() \|\| cached.document.fetchedAt === fetchedAt)` and `!refresh` at `:371` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:370` | a second `search` within `cacheTtlMs` 600000 (`:115`) | a pinned `fetchedAt` keeps answering from that document after expiry (`vendor/dsh-harness/packages/boot/plugin-market/src/types.ts:125`) |
| `B28` | document fetched (default of `document()`) | a request is made, a new `fetchedAt` is assigned, and concurrent readers of the URL share it | false arm of `return !refresh && usable ? cached.document : await this.fetchShared(url)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:371` | `search(url, { refresh: true, … })`, or the first read | `fetchedAt` is forced past the previous one (`:408`); sharing at `:405` |
| `B29` | transport failure | `plugin-market/fetch-failed` with `reason` = the message chain: causes followed to `MAX_CAUSES` 4 (`:76`), a non-Error by `String(error)` (`:71`) | `} catch (error) {` around `fetch` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:431` | DNS failure, offline, or any redirect (`redirect: 'error'` at `:430`) under `fetchTimeoutMs` 15000 (`:113`) | the throw is `:432`; a parse-Worker failure is refused as `fetch-failed` too (`:439`); recorded for `listIndexes` at `:416` |
| `B30` | non-2xx refused | `plugin-market/fetch-failed` with `reason: 'HTTP <status>'`; the body is cancelled | `if (!response.ok)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:434` | `404` from the index host | listed as that URL's `error` through `B16`'s arm |
| `B31` | body over `maxBytes` refused | `plugin-market/fetch-failed` with `reason: 'body exceeds <maxBytes> bytes'` | `if (Number(response.headers.get('content-length') ?? 0) > limit)` (streamed guard `if (size > limit)` at `:459`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:450` | `content-length: 11` under `maxBytes: 10`, or a 10-byte overflow mid-stream | `maxBytes` default 134217728 (`:114`); a body-stream error is the same class (`:462`) |
| `B32` | invalid index document refused | `plugin-market/invalid-index` with the parser's `path` and `reason` | `if (result.ok) return result.index` false arm → `throw new RemoteError('plugin-market/invalid-index', …)` (`:443`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:442` | a body of `{`; malformed UTF-8 | the violations are `must be UTF-8` (`vendor/dsh-harness/packages/boot/plugin-market/src/parse.ts:27`), `must be JSON:` (`vendor/dsh-harness/packages/boot/plugin-market/src/parse.ts:33`) and a format-1 path (`vendor/dsh-harness/packages/boot/plugin-market/src/parse.ts:41`); parsing runs in a Worker (`vendor/dsh-harness/packages/boot/plugin-market/src/parse-thread.ts:36`) |
| `B33` | late document or error not kept | a read that finishes after its URL left the config answers the caller but is not cached and not recorded as an error | `if (this.configured(url))` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:410` | `setIndexes([])` while the first read is in flight, then adding the URL back: it lists without a title | the failure arm is `:416` |
| `B34` | text query narrows the candidates | only plugins matching every word are candidates; with `sort: relevance` the page is ordered by score | `if (searchTerms(text).length === 0)` false arm → MiniSearch search (`:77`) | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:74` | `{ text: 'git' }` | fields and boosts `:97`/`:102`; NFKC + CJK pairs at `:24`; `combineWith: 'AND'` at `:107` |
| `B35` | query without letters or digits matches every plugin (default of `select`) | every plugin is a candidate, in index order before ordering | `if (searchTerms(text).length === 0)` true arm | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:74` | `{ text: '!!' }`, or no `text` at all (`:71`) | |
| `B36` | category filter drops | plugins of another category are absent from the page and from `total` | `selection.category === undefined \|\| metadata.category === selection.category` false arm | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:83` | `{ category: 'tools' }` | an undeclared category id matches no plugin |
| `B37` | label filter drops | a plugin missing any requested label is absent | `labels.every(label => metadata.labels.includes(label))` false arm | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:84` | `{ labels: ['official', 'free'] }` | all labels must be present |
| `B38` | `sort: index` page (default ordering; the tool's empty-query choice) | the page keeps publisher order, ties intact | `case 'index': return positions` | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:134` | `{ sort: { kind: 'index' } }` | `nextOffset` is `offset + page.length`, `null` on the last page (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:250`) |
| `B39` | `sort: relevance` page | highest text score first; without text it is index order | `case 'relevance':` | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:135` | `{ text: 'git', sort: { kind: 'relevance' } }` | equal scores keep index order (`:135`); the tool passes this kind for a non-empty query (`vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:102`) |
| `B40` | `sort: published` page | newest `publishTimestamp` first, or oldest when `direction: 'asc'` | `case 'published':` | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:136` | `{ sort: { kind: 'published', direction: 'desc' } }` | the value is the plugin's latest publish time (`:140`) |
| `B41` | `sort: key` page | ordered by the declared key value; plugins without a value follow all others in either direction | `case 'key': {` (value read at `:141`) | `vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:137` | `{ sort: { kind: 'key', id: 'downloads', direction: 'desc' } }` | a value-less plugin sorts last in both directions (`:145`); unknown `id` leaves index order (`:141`) |
| `B42` | `entry` finds nothing | resolves `undefined` | `plugin === undefined` true arm | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:265` | `entry(url, 'nope')` | `entry` is not a Remote method; the tool reads it (`vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:127`) |
| `B43` | plugin listed as not installed | `installation: { status: 'not-installed' }` | `if (bundle === undefined \|\| (!bundle.installed && bundle.availability !== 'installation'))` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:504` | a market plugin the profile never installed | cross: `packages/boot/plugin-manager` owns `listBundles`; an on-demand catalog entry is `availability: 'installation'` |
| `B44` | plugin listed as provided | `status: 'provided'`, plus `installedVersion` when the bundle reports one | `if (!bundle.installed)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:505` | a bundle the DSH installation ships | |
| `B45` | installed version unknown | `status: 'different-version'`, no `installedVersion` | `if (bundle.version === undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:506` | a bundle whose installed version the profile cannot read | |
| `B46` | listed as installed | `status: 'installed'` with `installedVersion` | `if (installedVersion === version)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:508` | installed `dsh-a@2.0.0`, market default `2.0.0` | `version` is the measured default (`:493`), or the highest when none is compatible |
| `B47` | newer market version | `status: 'update-available'`; `'different-version'` for an older or non-SemVer installed version | `return { status: newer ? 'update-available' : 'different-version', installedVersion }` (`newer` at `:509`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:510` | installed `1.0.0`, market `2.0.0` | a non-SemVer installed version is always `different-version` (`:509`) |
| `B48` | version marked `update` for a Git copy | `update: true` on that version | `origin !== undefined && installedVersion !== undefined && semver.gt(version.version, installedVersion)` plus the same-origin check | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:485` | a profile pinning `github:o/r#<sha>&path:pkg`, market listing `github:o/r#<newsha>&path:pkg` | `origin` from `pinnedGitOrigin` (`:481`) — cross: `packages/boot/plugin-manager`; `pluginManager.updateBundle` accepts only such a version (`vendor/dsh-harness/packages/boot/plugin-market/src/types.ts:79`) |
| `B49` | default version chosen | `defaultVersion` is the highest compatible version without a prerelease, or the highest compatible prerelease when the plugin lists no stable version; absent when nothing is compatible | `compatible.find(version => !stable \|\| semver.prerelease(version.version) === null)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:491` | versions `1.0.0` and `2.0.0-beta.1` → `defaultVersion: '1.0.0'` | `stable` at `:490`; the field is omitted at `:497` |
| `B50` | version incompatible with the running DSH | `compatibility: { compatible: false, runtimeVersion, requirements, exempted }`; a compatible version gets `{ compatible: true }` (`:518`) | `if (issue === undefined) return { compatible: true }` false arm (`:519`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:518` | `engines.dsh: ">=0.3"` under DSH 0.2.2 | cross: `packages/boot/app-boot` computes the issue; exemptions come from `pluginManager.listVersionExemptions` (`:376`) |
| `B51` | invalid display language | `plugin-market/invalid-query` with `field: 'language'`, `reason: 'format'` | `} catch (error) {` around `languageChain(language)` (`:318`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:319` | `readEntryDetail(url, 'dsh-a', '1.0.0', 'not a language')` | cross: `packages/util/plugin-detail` owns `languageChain`; the chain ends at English |
| `B52` | unlisted plugin or version | `plugin-market/unknown-plugin` with `{ name, version }` | `if (plugin === undefined \|\| listed === undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:292` | `readEntryDetail(url, 'nope', '1.0.0', 'en')` | the index document is read through `B27`/`B28` |
| `B53` | Git source location | sources are the version's package files at its pinned commit and `path`, then the entry repository | `if (source.type === 'git')` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:300` | `source: { type: 'git', url: 'https://github.com/o/r', commit: '<sha>', path: 'pkg' }` | `dir` defaults to `''` (`:304`) |
| `B54` | Git source URL unparseable | resolves `{ status: 'none' }` | `if (ref === undefined) return { status: 'none' }` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:303` | a Git source URL with fewer than two path segments | `unreachable`: `parseMarketIndex` admits only https Git URLs with an owner and a project (comment at `:302`) — finding, not a live path |
| `B55` | repository step skipped | the entry repository is not read when it is the version's own repository directory | `if (repository?.url === ref.url && repository.directory === dir)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:306` | a Git entry whose `repository` is `github:o/r` and whose version pins `o/r#<sha>&path:pkg` | avoids reading the same README twice |
| `B56` | npm source on the public CDNs | sources are the npm file CDNs for that package and version, then the entry repository | `source.registry === undefined \|\| PUBLIC_REGISTRIES.has(new URL(source.registry).host)` (`PUBLIC_REGISTRIES` at `:89`) | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:308` | `source: { type: 'npm' }`, or `registry: 'https://registry.npmjs.org/'` | preferred CDNs from `options.npmFileSources` (`:309`); cross: `packages/util/plugin-detail` owns `npmFiles`/`npmFileSourceOrder`; `detailNpmFileSources` at `:122` |
| `B57` | third-party registry: repository only | package files are not read; only the entry repository is | `} else {` → `location = { dir: '', repository }` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:310` | `source: { type: 'npm', registry: 'https://r.example/' }` | `registry` is validated as http(s) by the index parser (`vendor/dsh-harness/packages/util/plugin-market-index/src/index.ts:198`), so `new URL` cannot throw here |
| `B58` | cached detail read reused | the same `PluginDetail` is returned without a read; a cached lasting failure is re-thrown | `if (!refresh && cached !== undefined && cached.expiresAt > now)` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:132` | a second `readEntryDetail` for the same URL/name/version/language within `cacheTtlMs` | the key is files + dir + repository + languages (`:129`); a found document id is re-used (`:134`) |
| `B59` | lasting failure cached | `too-large`, `denied` and `invalid` are re-thrown without a new read for `cacheTtlMs` | `if (error instanceof DetailFailure && LASTING_FAILURES.has(error.reason))` (`LASTING_FAILURES` at `:42`) | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:143` | a locale file over `detailMaxBytes` 1048576 (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:116`) | `network` and `git-unavailable` are not cached |
| `B60` | detail failure surfaced | rejects `plugin-market/detail-unavailable` with the failure's `reason`; an error that is not a `DetailFailure` (a local Git failure, a full disk) propagates unchanged and is not cached | `if (!(error instanceof DetailFailure)) throw error` false arm → `throw new RemoteError('plugin-market/detail-unavailable', …)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:342` | a repository Git cannot fetch → `reason: 'denied'` | cross: `packages/util/plugin-detail` classifies `DetailFailure`; the `reason` mapping to an HTTP status is `B83` |
| `B61` | package document found | `{ status: 'found', origin: 'locale' \| 'readme', markdown, document }` | `if (document !== undefined)` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:195` | an npm version whose package has a README | cross: `packages/util/plugin-detail` owns `readPackageDocument` and the locale-before-README order; a malformed locale file fails the read instead of falling through |
| `B62` | repository read from the package manifest | the repository comes from the package's `package.json` `repository` | `if (location.repository === 'manifest')` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:196` | an npm version with no index-level `repository` | only reached when the package files were readable (`:193`) |
| `B63` | no repository source → none | resolves `{ status: 'none' }` | `if (repository === undefined) return { status: 'none' }` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:198` | an npm version without an index `repository` whose `package.json` names none | default of the source chain; a missing or unreadable `package.json` leaves the repository undefined (`:206`, `:209`) |
| `B64` | repository README found | `{ status: 'found', origin: 'repository', … }` | `readme === undefined` false arm (the repository-found result) | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:201` | an entry whose `repository` is `https://github.com/o/r` with a root README | read at the default branch (`:199`) |
| `B65` | repository has no README → none | resolves `{ status: 'none' }` | `readme === undefined` true arm | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:201` | a repository whose directory holds no `README*` | |
| `B66` | repository URL unusable → no repository step | the repository step is skipped, so only the package files are read | `if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') \|\| parsed.username !== '' \|\| parsed.password !== '' \|\| project.split('/').length < 2)` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:63` | `repository: 'git@github.com:o/r.git'`, or `https://gist.github.com/o/<id>` (a gist is refused at `:55`) | `directory` comes from the index (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:297`) |
| `B67` | single-file API chosen by host | `github.com` reads `raw.githubusercontent.com`; a host in `detailGitlabHosts` reads the GitLab files API; any other host clones | `repository.host === 'github.com' ? 'github' : options.gitlabHosts.includes(repository.host) ? 'gitlab' : undefined` (`detailGitlabHosts` default `['gitlab.com']` at `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:123`) | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:48` | a repository on `gitlab.example.com` with that host configured | cross: `packages/util/plugin-detail` builds both URLs and owns `fetchBody` |
| `B68` | API answer that is not 401/403/404 | `DetailFailure('network')` with `HTTP <status>` | `if (body.status !== 404 && body.status !== 401 && body.status !== 403)` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:54` | a 500 from the raw file host | a 404/401/403 answer is ambiguous and passes to `B69` |
| `B69` | API miss on a public repository | the file is reported missing: `undefined`, or the next README name is asked | `if (bytes !== undefined \|\| await options.cache.isPublic(repository.url)) return bytes` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:64` | a public repository with no `README.md` | `isPublic` is `B76` |
| `B70` | partial clone answers the files | the file is read from the cached clone | `if (api !== undefined)` false arm, or a miss that is not authoritative → `options.cache.read(…)` (`:66`) | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:62` | a private repository, or a host without a single-file API | `RepositoryCache` below, `B75`–`B81` |
| `B71` | README fallback names only for a public repository | the first README name is asked; the others only when the repository is public | `if (await options.cache.isPublic(repository.url))` — reached when `if (found !== undefined) return found` at `:73` did not return | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:74` | a public repository whose README is `README.markdown` | `README_NAMES` and the name order are cross: `packages/util/plugin-detail` |
| `B72` | clone answers the README | the clone's README is returned | `return await options.cache.readme(repository.url, commit, dir, maxBytes, signal)` | `vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:76` | a private repository with `readme.md` in the package directory | name match is case-insensitive (`vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:200`) |
| `B73` | directory has no README | `undefined`, which `B65` turns into `{ status: 'none' }` | `if (name === undefined) return undefined` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:201` | a repository directory holding only source files | `readmeName` is cross: `packages/util/plugin-detail` |
| `B74` | symlink or submodule is never a file | a README or image that is a symbolic link (mode `120000`) or a submodule (`160000`) is reported missing | `const fields = /^100(?:644\|755) blob ([0-9a-f]+)\t(.+)$/su.exec(line)` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:376` | a repository whose `README.md` is a symlink | only regular `100644`/`100755` blobs are listed |
| `B75` | Git unavailable | `DetailFailure('git-unavailable')` before any clone exists | `if (!this.gitStarts)` → the `git --version` catch at `:250` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:248` | a Host with no `git` on `PATH` | checked once per cache (`:253`); a stalled version check reports the same |
| `B76` | anonymous accessibility answer | `true` for 2xx; `false` for 401, 403, 404 and any 3xx; `DetailFailure('network')` for another status | `if (!response.ok && status !== 401 && status !== 403 && status !== 404 && (status < 300 \|\| status > 399))` → throw; `return response.ok` at `:164` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:160` | a private GitHub repository answering 404 | the answer is cached for `cacheTtlMs` (`:163`); the request carries no credentials and does not follow redirects (`:154`) |
| `B77` | SSH retry after a refused https fetch | the clone's remote switches to `ssh://git@<host>/<path>` and the fetch runs again; later reads keep it | `if (ssh === undefined \|\| !(error instanceof DetailFailure) \|\| error.reason !== 'denied') throw error` false arm | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:295` | an https URL refused for credentials on a host where SSH works | the retry's failure is reported as `network` or `denied` carrying both messages (`:297`); ssh runs in batch mode (`:108`) |
| `B78` | other fetch failures not retried (default) | the first failure is reported as it is | `if (ssh === undefined \|\| !(error instanceof DetailFailure) \|\| error.reason !== 'denied') throw error` true arm — not retried | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:295` | a network failure on the https URL | |
| `B79` | one fetch over `detailRepositoryMaxBytes` | `DetailFailure('too-large')` and the repository is deleted | `if (oversized.signal.aborted \|\| (!result.failed && await sizeOf(repository) - before > limit))` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:328` | a repository whose depth-1 fetch adds more than 50 MiB (default `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:118`) | the limit applies to what one command adds (`:315`); size is polled every 200 ms (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:148`) |
| `B80` | failed Git command classified | `DetailFailure('network')` for a connection failure or timeout, `denied` otherwise | `if (result.failed && !result.overflowed) throw remoteFailureOf(result, label)` (`NETWORK_FAILURE` at `:44`) | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:331` | `Could not resolve host` → `network`; `Authentication failed` → `denied` | the classification is `:68` |
| `B81` | file over its read limit | `DetailFailure('too-large')` for that file; the clone survives | `if (result.overflowed) throw new FileTooLarge(path, maxBytes)` | `vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:388` | a README over `detailMaxBytes` 1048576, an image over `detailImageMaxBytes` 5242880 | `FileTooLarge` is excluded from the clone deletion at `:219` |
| `B82` | detail-file request missing a parameter | `detailImageResponse('invalid')`; failure responses are not cached | `if (document === null \|\| path === null)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:354` | `GET /api/plugin-market/detail-file?document=abc` | the cache header is `private, max-age=<cacheTtlMs/1000>` (`:353`) |
| `B83` | image read failure → reason-mapped status | `detailImageResponse(error.reason)` — 413/502/403/503/400 by `reason` | `if (!(error instanceof DetailFailure)) throw error` false arm → `return detailImageResponse(error.reason, cache)` | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:358` | an image over `detailImageMaxBytes` → 413 | cross: `packages/util/plugin-detail` maps the reason to the status |
| `B84` | image served (default of the route) | the bytes and media type with a private cache | `document` and `path` present and the read succeeds | `vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:356` | `…?document=<id>&path=docs/a.png` | cross: `packages/util/plugin-detail` owns `detailImage` path bounds and the media types |
| `B85` | no image → empty answer | `undefined` → an empty (404) response: unknown document id, path outside the root, unsupported type, or a missing file | `if (document === undefined \|\| image === undefined) return undefined` (also `bytes === undefined` at `:168`) | `vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:165` | an image id forgotten after `cacheTtlMs` (`:177`) | |
| `B86` | tool `list_plugins` without a query is index order | the page keeps publisher order instead of ranking by relevance | `sort: { kind: text.trim() === '' ? 'index' : 'relevance' }` | `vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:102` | `{ "action": "list_plugins", "target": … }` with no `query` | the relevance arm is `B39`; the ordering rows are `B38`–`B41` |

Excluded, because the caller cannot tell which way they went: the `ctx.effect` disposal abort (`index.ts:169`–`172`, lifecycle only — pending reads reject with `Plugin market disposed`); the shared-fetch map (`index.ts:405`, both concurrent callers get the same document); the `results`/`pending`/`documents` bookkeeping in `DetailReader` (`detail.ts:137`, `detail.ts:177`, `detail.ts:186`, latency and cache lifetime); `isResult`'s shape test (`parse-thread.ts:19`, its only input is the Worker it started) and the Worker's malformed-request guard (`worker.ts:6`, the only spawner builds a well-formed request at `parse-thread.ts:39`); `workerSpawn`'s `.ts`-vs-built choice (`parse-thread.ts:7`, dev plumbing with the same outcome); `readBody`'s non-Error stream message (`index.ts:462`, same `fetch-failed` class as `B29`–`B31`); the clone's `rm` on failure (`repository-cache.ts:219`, the caller sees the same error — see Invariants); `serialized`'s in-process lock (`repository-cache.ts:228`–`244`, ordering and latency); `commit`'s existing-repository check and ref reuse (`repository-cache.ts:255`, `repository-cache.ts:273`, `repository-cache.ts:277`, clone bookkeeping); `evict` (`repository-cache.ts:340`–`365`, disk state only); `git()`'s `throwIfAborted` calls (`repository-cache.ts:423`, disposal); the `assertNever` defaults (`search.ts:152`, `tools.ts:136`, closed unions the Gateway and the tool schema reject earlier); `listingOf`'s `measured` fallback (`index.ts:493`, unreachable — the parser guarantees a non-empty version list); `parseIndexBody`'s non-`MarketIndexError` rethrow (`parse.ts:40`, defensive); the config schema's bounds (`index.ts:111`, Schemastery rejects an out-of-range value before the constructor runs).

## Selection paths

A pipeline stage whose two arms both continue (text matching, annotation, the detail source) is drawn as a converging predicate or as a parallel branch from its entry point, because a stage that never ends the request has no terminal of its own; the rows below carry the per-stage detail, and `nextOffset` is `offset + page.length`, `null` on the last page (`vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:250`), independent of the order.

```mermaid
flowchart TD
  E1(["mount @deepseek-ai/dsh-plugin-market"])
  E2(["RPC pluginMarket.listIndexes()"])
  E3(["RPC pluginMarket.setIndexes(urls)"])
  E4(["event loader/volatile-update"])
  E5(["tool plugin_market { action }"])

  P1{"if (cacheDir === undefined &#124;&#124; !isAbsolute(cacheDir))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:141"}
  P2{"ctx.inject(['connection'], (scope) =&gt;<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:154"}
  P3{"if (seen.has(url)) return []<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:389"}
  P4{"return normalizeIndexUrl(url) === url ? ...<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:392"}
  P5{"configured.has(url) ? url : normalizeIndexUrl(url)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:203"}
  P6{"new URL(text.trim())<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:14"}
  P7{"if (url.protocol !== 'https:' &amp;&amp; url.protocol !== 'http:')<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:19"}
  P8{"if (url.username !== '' &#124;&#124; url.password !== '' &#124;&#124; url.href.includes('#'))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index-url.ts:22"}
  P9{"if (repeated !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:207"}
  P10{"if (settings === undefined &#124;&#124; this.entryId === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:211"}
  P11{"if (!configured.has(url))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:162"}
  P12{"ctx.inject(['pluginMarket'], (scope) =&gt;<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:67"}
  P13{"switch (args.action)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:89"}
  P14{"if (args.target === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:97"}
  P15{"if (!Number.isInteger(page.offset) &#124;&#124; ... page.limit &lt; 1 &#124;&#124; page.limit &gt; 100)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:48"}
  P16{"text.trim() === ''<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:102"}
  P17{"if (entry === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/tools.ts:128"}

  B01["B01 mount refused"]
  B02["B02 detail-file route registered"]
  B03["B03 mounted without the route"]
  B04["B04 duplicate source counted once"]
  B05["B05 usable source listed"]
  B06["B06 non-canonical source listed"]
  B07["B07 unusable source listed"]
  B08["B08 URL not absolute"]
  B09["B09 URL not http(s)"]
  B10["B10 URL with credentials or fragment"]
  B11["B11 configured URL kept as written"]
  B12["B12 new URL normalized and saved"]
  B13["B13 repeated URL refused"]
  B14["B14 save without Settings refused"]
  B15["B15 removed source pruned"]
  B16["B16 remaining source state kept"]
  B17["B17 tool absent"]
  B18["B18 tool list_indexes"]
  B19["B19 tool list_plugins"]
  B20["B20 tool list_versions"]
  B21["B21 tool argument error"]
  B22["B22 tool name not listed"]
  B86["B86 list_plugins without a query keeps index order"]

  E1 --&gt; P1
  P1 -- "yes" --&gt; B01
  P1 -- "no" --&gt; P2
  P2 -- "yes: connection present" --&gt; B02
  P2 -- "no: absent" --&gt; B03

  E2 --&gt; P3
  P3 -- "yes: repeated" --&gt; B04
  P3 -- "no" --&gt; P4
  P4 -- "yes: canonical" --&gt; B05
  P4 -- "no: not canonical" --&gt; B06
  P4 -- "normalizeIndexUrl throws" --&gt; B07

  E3 --&gt; P5
  P5 -- "yes: already configured" --&gt; B11
  P5 -- "no: new URL" --&gt; P6
  P6 -- "throws" --&gt; B08
  P6 -- "parses" --&gt; P7
  P7 -- "yes" --&gt; B09
  P7 -- "no" --&gt; P8
  P8 -- "yes" --&gt; B10
  P8 -- "no" --&gt; P9
  P9 -- "yes: repeated" --&gt; B13
  P9 -- "no" --&gt; P10
  P10 -- "yes" --&gt; B14
  P10 -- "no" --&gt; B12

  E4 --&gt; P11
  P11 -- "yes: removed" --&gt; B15
  P11 -- "no: kept" --&gt; B16

  E5 --&gt; P12
  P12 -- "no: service absent" --&gt; B17
  P12 -- "yes" --&gt; P13
  P13 -- "list_indexes" --&gt; B18
  P13 -- "list_plugins" --&gt; P14
  P14 -- "yes: target missing" --&gt; B21
  P14 -- "no" --&gt; P15
  P15 -- "yes: page out of bounds" --&gt; B21
  P15 -- "no" --&gt; P16
  P16 -- "yes: empty query" --&gt; B86
  P16 -- "no: text" --&gt; B19
  P13 -- "list_versions" --&gt; P17
  P17 -- "yes: not listed" --&gt; B22
  P17 -- "no" --&gt; B20
```

```mermaid
flowchart TD
  E6(["RPC pluginMarket.search(url, query)"])
  E7(["service method entry(url, name)"])

  P18{"if (!Number.isSafeInteger(query.offset) &#124;&#124; query.offset &lt; 0)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:230"}
  P19{"if (!Number.isInteger(query.limit) &#124;&#124; query.limit &lt; 1 &#124;&#124; query.limit &gt; MAX_LIMIT)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:233"}
  P20{"if (source === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:365"}
  P21{"if (source.error !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:366"}
  P22{"cached !== undefined &amp;&amp; (cached.expiresAt &gt; Date.now() &#124;&#124; cached.document.fetchedAt === fetchedAt)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:370"}
  P23{"await fetch(url, ...)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:430"}
  P24{"if (!response.ok)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:434"}
  P25{"if (Number(response.headers.get('content-length') ?? 0) &gt; limit)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:450"}
  P26{"if (result.ok) return result.index<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:442"}
  P27{"if (this.configured(url))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:410"}
  P28{"if (searchTerms(text).length === 0)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:74"}
  P29{"selection.category === undefined &#124;&#124; metadata.category === selection.category<br/>vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:83"}
  P30{"labels.every(label =&gt; metadata.labels.includes(label))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:84"}
  P31{"switch (sort.kind)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/search.ts:133"}
  P32{"plugin === undefined<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:265"}
  P33{"if (bundle === undefined &#124;&#124; (!bundle.installed &amp;&amp; bundle.availability !== 'installation'))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:504"}
  P34{"if (!bundle.installed)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:505"}
  P35{"if (bundle.version === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:506"}
  P36{"if (installedVersion === version)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:508"}
  P37{"if (issue === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:518"}
  P38{"origin !== undefined &amp;&amp; installedVersion !== undefined &amp;&amp; semver.gt(version.version, installedVersion)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:485"}
  P39{"compatible.find(version =&gt; !stable &#124;&#124; semver.prerelease(version.version) === null)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:491"}

  B23["B23 offset refused"]
  B24["B24 limit refused"]
  B25["B25 unconfigured index refused"]
  B26["B26 unusable index refused"]
  B27["B27 cached document reused"]
  B28["B28 document fetched"]
  B29["B29 transport failure"]
  B30["B30 non-2xx refused"]
  B31["B31 body over maxBytes"]
  B32["B32 invalid index document"]
  B33["B33 late document not kept"]
  B34["B34 text query narrows candidates"]
  B35["B35 query without letters matches all"]
  B36["B36 category filter drops"]
  B37["B37 label filter drops"]
  B38["B38 sort index page"]
  B39["B39 sort relevance page"]
  B40["B40 sort published page"]
  B41["B41 sort key page"]
  B42["B42 entry finds nothing"]
  B43["B43 not-installed"]
  B44["B44 provided"]
  B45["B45 different-version, version unknown"]
  B46["B46 installed"]
  B47["B47 update-available or different-version"]
  B48["B48 git update flag"]
  B49["B49 defaultVersion"]
  B50["B50 incompatible version"]

  E6 --&gt; P18
  P18 -- "yes" --&gt; B23
  P18 -- "no" --&gt; P19
  P19 -- "yes" --&gt; B24
  P19 -- "no" --&gt; P20
  E7 --&gt; P20
  P20 -- "yes: not configured" --&gt; B25
  P20 -- "no" --&gt; P21
  P21 -- "yes: unusable" --&gt; B26
  P21 -- "no" --&gt; P22
  P22 -- "yes, and refresh !== true" --&gt; B27
  P22 -- "no, or refresh === true: one fetch starts" --&gt; B28
  P22 -- "that fetch's outcome" --&gt; P23
  P23 -- "yes" --&gt; B29
  P23 -- "no" --&gt; P24
  P24 -- "yes" --&gt; B30
  P24 -- "no" --&gt; P25
  P25 -- "yes" --&gt; B31
  P25 -- "no" --&gt; P26
  P26 -- "no" --&gt; B32
  P26 -- "yes" --&gt; P27
  P27 -- "no: removed meanwhile" --&gt; B33
  P27 -- "yes: candidates" --&gt; P28
  P27 -- "yes: filters" --&gt; P29
  P28 -- "yes: no letters or digits" --&gt; B35
  P28 -- "no: text terms" --&gt; B34
  P29 -- "no: category differs" --&gt; B36
  P29 -- "yes" --&gt; P30
  P30 -- "no: a label missing" --&gt; B37
  P30 -- "yes: all present" --&gt; P31
  P31 -- "index" --&gt; B38
  P31 -- "relevance" --&gt; B39
  P31 -- "published" --&gt; B40
  P31 -- "key" --&gt; B41

  E7 --&gt; P32
  P32 -- "yes" --&gt; B42
  P32 -- "no" --&gt; P33
  E6 --&gt; P33
  P33 -- "yes" --&gt; B43
  P33 -- "no" --&gt; P34
  P34 -- "yes" --&gt; B44
  P34 -- "no" --&gt; P35
  P35 -- "yes" --&gt; B45
  P35 -- "no" --&gt; P36
  P36 -- "yes" --&gt; B46
  P36 -- "no" --&gt; B47
  E6 --&gt; P38
  P38 -- "yes: newer, same repository and directory" --&gt; B48
  E6 --&gt; P39
  P39 -- "a compatible version found" --&gt; B49
  E6 --&gt; P37
  P37 -- "no: an issue is present (yes arm is compatible)" --&gt; B50
```

```mermaid
flowchart TD
  E8(["RPC pluginMarket.readEntryDetail(url, name, version, language, options)"])
  E9(["GET /api/plugin-market/detail-file?document=&path="])

  P40{"languageChain(language)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:318"}
  P41{"if (plugin === undefined &#124;&#124; listed === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:292"}
  P42{"if ((parsed.protocol !== 'https:' &amp;&amp; parsed.protocol !== 'http:') &#124;&#124; ... project.split('/').length &lt; 2)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:63"}
  P43{"if (source.type === 'git')<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:300"}
  P44{"if (ref === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:303"}
  P45{"if (repository?.url === ref.url &amp;&amp; repository.directory === dir)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:306"}
  P46{"source.registry === undefined &#124;&#124; PUBLIC_REGISTRIES.has(new URL(source.registry).host)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:308"}
  P47{"if (!refresh &amp;&amp; cached !== undefined &amp;&amp; cached.expiresAt &gt; now)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:132"}
  P48{"error instanceof DetailFailure &amp;&amp; LASTING_FAILURES.has(error.reason)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:143"}
  P49{"if (!(error instanceof DetailFailure)) throw error<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:342"}
  P50{"if (document !== undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:195"}
  P51{"if (location.repository === 'manifest')<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:196"}
  P52{"if (repository === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:198"}
  P53{"readme === undefined<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:201"}
  P54{"repository.host === 'github.com' ? 'github' : options.gitlabHosts.includes(repository.host) ? 'gitlab' : undefined<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:48"}
  P55{"if (body.status !== 404 &amp;&amp; body.status !== 401 &amp;&amp; body.status !== 403)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:54"}
  P56{"if (bytes !== undefined &#124;&#124; await options.cache.isPublic(repository.url)) return bytes<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:64"}
  P57{"if (found !== undefined) return found<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:73"}
  P58{"if (await options.cache.isPublic(repository.url))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail-files.ts:74"}
  P59{"const fields = /^100(?:644&#124;755) blob .../.exec(line)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:376"}
  P60{"if (name === undefined) return undefined<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:201"}
  P61{"if (!this.gitStarts)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:248"}
  P62{"if (!response.ok &amp;&amp; status !== 401 &amp;&amp; status !== 403 &amp;&amp; status !== 404 &amp;&amp; (status &lt; 300 &#124;&#124; status &gt; 399))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:160"}
  P63{"if (ssh === undefined &#124;&#124; !(error instanceof DetailFailure) &#124;&#124; error.reason !== 'denied') throw error<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:295"}
  P64{"if (oversized.signal.aborted &#124;&#124; (!result.failed &amp;&amp; await sizeOf(repository) - before &gt; limit))<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:328"}
  P65{"if (result.failed &amp;&amp; !result.overflowed)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:331"}
  P66{"if (result.overflowed)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/repository-cache.ts:388"}
  P67{"if (document === null &#124;&#124; path === null)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:354"}
  P68{"if (document === undefined &#124;&#124; image === undefined)<br/>vendor/dsh-harness/packages/boot/plugin-market/src/detail.ts:165"}
  P69{"if (!(error instanceof DetailFailure)) throw error<br/>vendor/dsh-harness/packages/boot/plugin-market/src/index.ts:358"}

  B51["B51 invalid language"]
  B52["B52 unlisted plugin or version"]
  B53["B53 git source location"]
  B54["B54 git source URL unparseable"]
  B55["B55 repository step skipped"]
  B56["B56 npm public source location"]
  B57["B57 third-party registry: repository only"]
  B58["B58 cached detail read reused"]
  B59["B59 lasting failure cached"]
  B60["B60 detail-unavailable"]
  B61["B61 package document found"]
  B62["B62 repository from the manifest"]
  B63["B63 no repository source becomes none"]
  B64["B64 repository README found"]
  B65["B65 repository has no README"]
  B66["B66 repository URL unusable"]
  B67["B67 single-file API by host"]
  B68["B68 API status becomes network"]
  B69["B69 API miss on a public repository"]
  B70["B70 partial clone answers the files"]
  B71["B71 README fallback names for a public repository"]
  B72["B72 clone answers the README"]
  B73["B73 directory has no README"]
  B74["B74 symlink or submodule is not a file"]
  B75["B75 Git unavailable"]
  B76["B76 anonymous accessibility answer"]
  B77["B77 SSH retry"]
  B78["B78 other fetch failures not retried"]
  B79["B79 fetch over detailRepositoryMaxBytes"]
  B80["B80 failed Git command classified"]
  B81["B81 file over its read limit"]
  B82["B82 detail-file missing parameter"]
  B83["B83 image failure reason status"]
  B84["B84 image served"]
  B85["B85 no image becomes an empty answer"]

  E8 --&gt; P40
  P40 -- "throws" --&gt; B51
  P40 -- "chain built" --&gt; P41
  P41 -- "yes" --&gt; B52
  P41 -- "no" --&gt; P42
  P42 -- "no repository" --&gt; B66
  P42 -- "repository" --&gt; P43
  P43 -- "git" --&gt; P44
  P44 -- "yes" --&gt; B54
  P44 -- "no" --&gt; P45
  P45 -- "yes: same repository and directory" --&gt; B55
  P45 -- "no" --&gt; B53
  P43 -- "npm" --&gt; P46
  P46 -- "yes: public registry" --&gt; B56
  P46 -- "no: another registry" --&gt; B57

  E8 -- "read the chosen location" --&gt; P47
  P47 -- "yes, and refresh !== true" --&gt; B58
  P47 -- "no" --&gt; P50
  P50 -- "yes" --&gt; B61
  P50 -- "no" --&gt; P51
  P51 -- "yes: manifest" --&gt; B62
  P51 -- "no" --&gt; P52
  P52 -- "yes" --&gt; B63
  P52 -- "no" --&gt; P53
  P53 -- "yes: undefined" --&gt; B65
  P53 -- "no" --&gt; B64

  E8 -- "any read step throws" --&gt; P48
  P48 -- "yes" --&gt; B59
  P48 -- "no" --&gt; P49
  P49 -- "no: DetailFailure becomes detail-unavailable (yes arm propagates unchanged)" --&gt; B60

  E8 -- "single-file API for the host" --&gt; P54
  P54 -- "github or gitlab host" --&gt; B67
  P54 -- "no single-file API" --&gt; B70
  P55 -- "yes: another status" --&gt; B68
  E8 -- "single-file API answer" --&gt; P55
  P55 -- "no: 401, 403, 404" --&gt; P56
  P56 -- "yes: public, a miss is authoritative" --&gt; B69
  P56 -- "no: not public" --&gt; B70

  E8 -- "clone read" --&gt; P61
  P61 -- "git cannot start" --&gt; B75
  P61 -- "git available" --&gt; P62
  P62 -- "yes: unexpected status" --&gt; B76
  P62 -- "no: 401, 403, 404 or 3xx" --&gt; P63
  P63 -- "yes: not retried" --&gt; B78
  P63 -- "no: refused as denied, retried over ssh" --&gt; B77

  E8 -- "fetch size watch" --&gt; P64
  P64 -- "yes" --&gt; B79
  P64 -- "no" --&gt; P65
  P65 -- "yes" --&gt; B80
  P65 -- "no" --&gt; P66
  P66 -- "yes: overflowed" --&gt; B81

  E8 -- "clone README" --&gt; P59
  P59 -- "no regular blob" --&gt; B74
  P59 -- "regular file" --&gt; P60
  P60 -- "yes: no README name" --&gt; B73
  P60 -- "no" --&gt; B72

  E8 -- "README lookup" --&gt; P57
  P57 -- "yes: the first name was found" --&gt; B71
  P57 -- "no" --&gt; P58
  P58 -- "yes: remaining names asked" --&gt; B71
  P58 -- "no: the clone answers" --&gt; B70

  E9 --&gt; P67
  P67 -- "yes" --&gt; B82
  P67 -- "no" --&gt; P68
  P68 -- "yes" --&gt; B85
  P68 -- "no" --&gt; B84
  E9 -- "the image read throws" --&gt; P69
  P69 -- "no: DetailFailure becomes the reason's status (yes arm propagates)" --&gt; B83
```

## Invariants and traps

- Index parsing runs in a Worker Thread (`vendor/dsh-harness/packages/boot/plugin-market/src/parse-thread.ts:36`) that is built as a separate CJS bundle (`vendor/dsh-harness/packages/boot/plugin-market/tsdown.config.ts:16`), and the body's `ArrayBuffer` is transferred (`parse-thread.ts:40`), so `readBody` must return a buffer that owns its whole memory (`index.ts:466`). A buffer that aliases a Node `Buffer` pool would be detached on transfer.
- A successful index document is stored only while its URL stays usable (`index.ts:410`); the kept set counts only sources without an error (`index.ts:160`), so editing a source into a non-canonical spelling silently drops its cached title and last error.
- `fetchedAt` is forced past the previous document's time (`index.ts:408`), so a client can tell two documents apart even when both were fetched in one millisecond. `nextOffset` is `offset + page.length`, `null` on the last page (`index.ts:250`), and does not depend on the sort.
- Installation status and compatibility are recomputed on every call from `pluginManager.listBundles()` and `listVersionExemptions()` (`index.ts:376`); nothing about them is cached with the document. `installation` is measured against `defaultVersion`, or the highest version when none is compatible (`index.ts:493`).
- `readEntryDetail` reads the index document through the same cache as `search` but always with `refresh === false` (`index.ts:290`), so a detail page cannot force a refetch.
- Text matching normalizes NFKC, lowercases, splits CJK runs into overlapping character pairs (`search.ts:24`), matches every field with AND semantics (`search.ts:107`), and enables fuzzy matching only from four characters (`search.ts:105`) — a three-letter query therefore matches prefixes and exact words only.
- The clone is deleted on any failed or cancelled operation except a file over its read limit (`repository-cache.ts:219`); `FileTooLarge` (`repository-cache.ts:59`) is the one failure that keeps a repository usable. Each repository's operations are serialized in-process and across processes by a file lock (`repository-cache.ts:234`), bounded by `OPERATION_COMMANDS * detailGitTimeoutMs` (`repository-cache.ts:233`).
- Git runs with `protocol.allow=never` and only the `https`, `http`, `ssh` transports enabled (`repository-cache.ts:414`, transports set at `index.ts:146`), with prompts disabled (`repository-cache.ts:110`), `core.hooksPath=/dev/null` and no gc or submodule recursion (`repository-cache.ts:413`), and with the parent's `GIT_*` variables stripped except `GIT_SSH`/`GIT_SSH_COMMAND` (`repository-cache.ts:106`). Opening a detail page can therefore make an ssh connection to the host an index entry names.
- `ls-tree` parsing admits only `100644`/`100755` blobs (`repository-cache.ts:376`), so a README or image that is a symbolic link or a submodule is reported missing rather than followed.
- A `DetailFailure` with `too-large`, `denied`, or `invalid` is cached for `cacheTtlMs` (`detail.ts:42`, `detail.ts:143`); `network` and `git-unavailable` are deliberately not cached, so a transient failure is retried by the next read. A document id is `sha256(files.key + path)` truncated to 32 hex characters (`detail.ts:216`) and stays valid while a read or an image request names it within `cacheTtlMs` (`detail.ts:177`).
- `PUBLIC_REGISTRIES` matches the registry host exactly (`index.ts:89`), so `https://registry.npmjs.org:443/` is treated as a third-party registry (`B57`) and its package files are not read.
- Not enforced: `serveDetailFile` performs no authentication of its own (`index.ts:348`); the route is private only because `connection.fetch.register` scopes it to authenticated owner connections (`index.ts:155`).

## Verify

```
pnpm vitest run packages/boot/plugin-market/tests/market.spec.ts
pnpm vitest run packages/boot/plugin-market/tests/detail-remote.spec.ts
pnpm vitest run packages/boot/plugin-market/tests
```

Run from `vendor/dsh-harness` (its own pnpm workspace and lockfile). The tree is a read-only vendored snapshot: `tests/built-worker.e2e.ts` skips itself until `lib/worker.cjs` has been built.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` is flat, `tests/` is package-level test code, `locale/` is JSON display metadata, and the parse Worker (`src/worker.ts`) is built from this same member (`tsdown.config.ts:16`), so none of them is a separate unit of behaviour.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/plugin-market`
<!-- study:end -->
