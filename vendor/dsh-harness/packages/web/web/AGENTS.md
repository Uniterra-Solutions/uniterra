# @deepseek-ai/dsh-web

<!-- study:begin -->
## Scope

Owns the web access capability seam (`ctx.web`): the provider registries, execution-time provider selection, the request/result vocabulary, the `web/providers-changed` event, and the `WebError` code taxonomy. Callers get one provider-independent `search()` / `fetch()` that resolves a usable backend per call, a `searchReady()` / `fetchReady()` answer used to admit those tools per model route, a `listProviders()` projection for provider pickers, and structured failures (`WEB_PROVIDER_CONFIGURED_MISSING`, `_CONFIGURED_UNAVAILABLE`, `_UNAVAILABLE`, `_AMBIGUOUS`, `WEB_DUPLICATE_PROVIDER`) instead of an arbitrary backend. The service makes no network request itself; every outcome depends on which providers a composition registered and whether their `available()` check passes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin default export `WebRuntime` | cordis row `- name: '@deepseek-ai/dsh-web'` | `vendor/dsh-harness/packages/web/web/src/index.ts:337` |
| exported fn `search` | `ctx.web.search({ query, maxResults?, llmProvider? }, signal?)` | `vendor/dsh-harness/packages/web/web/src/index.ts:207` |
| exported fn `fetch` | `ctx.web.fetch({ url }, signal?)` | `vendor/dsh-harness/packages/web/web/src/index.ts:249` |
| exported fn `searchReady` | `ctx.web.searchReady('deepseek-official')` | `vendor/dsh-harness/packages/web/web/src/index.ts:220` |
| exported fn `fetchReady` | `ctx.web.fetchReady(llmProvider?)` | `vendor/dsh-harness/packages/web/web/src/index.ts:261` |
| exported fn `registerSearchProvider` | `ctx.web.registerSearchProvider({ id, available, search })` → disposer | `vendor/dsh-harness/packages/web/web/src/index.ts:135` |
| exported fn `registerFetchProvider` | `ctx.web.registerFetchProvider({ id, available, fetch })` → disposer | `vendor/dsh-harness/packages/web/web/src/index.ts:146` |
| Remote `web/listProviders` | `ctx.remote.web.listProviders()` → `{ ok, value: { search, fetch } }` | `vendor/dsh-harness/packages/web/web/src/index.ts:174` |
| event `web/providers-changed` | `ctx.on('web/providers-changed', () => …)`; declared payload-free | `vendor/dsh-harness/packages/web/web/src/types.ts:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | configured pin wins | the provider whose id is pinned runs, ignoring the route preference and every other usable provider | `if (configuredId !== undefined) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:307` | `{ searchProvider: 'deepseek-search-api' }` with `llmProvider: 'deepseek-official'` → Search API runs | throws only through B02/B03; precedence over the route preference (`vendor/dsh-harness/packages/web/web/src/index.ts:231`) and over `usable.length > 1` (`vendor/dsh-harness/packages/web/web/src/index.ts:324`) |
| `B02` | configured id missing | `WebError` `WEB_PROVIDER_CONFIGURED_MISSING`, message quoting the id; no provider runs | `if (!provider) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:309` | `{ fetchProvider: 'http' }` with no fetch provider registered | the picker shows the stored id as "(not loaded)" while this fires |
| `B03` | configured id unavailable | `WebError` `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`; the provider is registered but its `available()` answered false | `if (!provider.available()) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:312` | configured `deepseek-search-api` whose API key is absent | `available()` must be a local check (`vendor/dsh-harness/packages/web/web/src/types.ts:136`), so this is decided without a request |
| `B04` | DeepSeek-route search preference | an unpinned search whose `llmProvider` is a DeepSeek model route prefers `deepseek-official` (Messages search, no per-search charge) | `llmProvider !== undefined && DEEPSEEK_MODEL_ROUTES.has(llmProvider)` | `vendor/dsh-harness/packages/web/web/src/index.ts:231` | `search({ query: 'q', llmProvider: 'deepseek-account' })` with both DeepSeek providers registered → Messages search | routes are fixed: `'deepseek-official'`, `'deepseek-account'` (`vendor/dsh-harness/packages/web/web/src/index.ts:58`); preference only, so an unusable `deepseek-official` falls through to B08 |
| `B05` | other-route search preference | an unpinned search prefers `deepseek-search-api`: every non-DeepSeek route and a search with no `llmProvider` | `if (preferred !== undefined) return preferred` | `vendor/dsh-harness/packages/web/web/src/index.ts:319` | `search({ query: 'q', llmProvider: 'openai' })` with both DeepSeek providers registered → Search API | the ternary else arm fixes the id (`vendor/dsh-harness/packages/web/web/src/index.ts:233`, `vendor/dsh-harness/packages/web/web/src/index.ts:67`); search only — `fetch()` passes no `preferredId` (`vendor/dsh-harness/packages/web/web/src/index.ts:268`) |
| `B06` | no usable provider | `WebError` `WEB_PROVIDER_UNAVAILABLE`, no per-provider reason | `if (single === undefined) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:321` | fresh context, nothing registered (or every `available()` false) → `search()` and `fetch()` both reject | a search whose preferred provider is unusable and no other is registered lands here, not at B04 |
| `B07` | ambiguous auto-selection | `WebError` `WEB_PROVIDER_AMBIGUOUS` whose message lists the usable ids; registration order never decides | `if (usable.length > 1) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:324` | `exa` + `perplexity` registered, no pin, `search({ query: 'q' })` | also reached when the route-preferred provider is not registered |
| `B08` | single usable provider (default) | exactly one usable provider runs; no configuration needed | `return single` | `vendor/dsh-harness/packages/web/web/src/index.ts:328` | one `exa` search provider mounted, `search({ query: 'q' })` resolves with its result | default path: no configured id (`vendor/dsh-harness/packages/web/web/src/index.ts:307` skipped), no preferred match (`vendor/dsh-harness/packages/web/web/src/index.ts:319`), exactly one usable provider, so neither `vendor/dsh-harness/packages/web/web/src/index.ts:321` nor `vendor/dsh-harness/packages/web/web/src/index.ts:324` fires; default for `search()` and `fetch()`, and disposing the other provider re-enters here |
| `B09` | duplicate id rejected | `WebError` `WEB_DUPLICATE_PROVIDER` thrown synchronously; registry unchanged and no `web/providers-changed` emitted | `if (store.has(provider.id)) {` | `vendor/dsh-harness/packages/web/web/src/index.ts:151` | `registerSearchProvider` twice with `id: 'exa'` | ids are per capability kind — separate maps (`vendor/dsh-harness/packages/web/web/src/index.ts:115`, `vendor/dsh-harness/packages/web/web/src/index.ts:116`), so `'x'` may be a search and a fetch provider at once |
| `B10` | registry event | each committed registration and each disposal emits payload-free `web/providers-changed` once; observers re-read `listProviders()` | `store.set(provider.id, provider)` | `vendor/dsh-harness/packages/web/web/src/index.ts:156` | register a second provider → one event; dispose it → one more | emits at `vendor/dsh-harness/packages/web/web/src/index.ts:157` and `vendor/dsh-harness/packages/web/web/src/index.ts:160`; dispatch at `vendor/dsh-harness/packages/web/web/src/index.ts:183`; a throwing listener is contained at `vendor/dsh-harness/packages/web/web/src/index.ts:186`, so it cannot veto the mutation or later listeners |
| `B11` | env fallback | `$DSH_WEB_SEARCH_PROVIDER` / `$DSH_WEB_FETCH_PROVIDER` supply the configured id when the config field is unset, and are not a separate priority chain | `this.config.searchProvider.get() ?? this.searchProviderEnv` | `vendor/dsh-harness/packages/web/web/src/index.ts:230` | `DSH_WEB_SEARCH_PROVIDER=exa` with `searchProvider` unset → B01 pinned to `exa` | config field wins over env (`??` order); env is captured once in the constructor (`vendor/dsh-harness/packages/web/web/src/index.ts:122`), so a later `process.env` change does not apply; fetch reads the same pair at `vendor/dsh-harness/packages/web/web/src/index.ts:267` |
| `B12` | maxResults enforced | an over-returning provider's `sources[]` is cut to `maxResults` and `truncated` becomes `true`; within the bound or with `maxResults` omitted the provider result passes through unchanged | `if (maxResults === undefined \|\| result.sources.length <= maxResults) return result` | `vendor/dsh-harness/packages/web/web/src/index.ts:333` | provider returns 20 sources, request `maxResults: 8` → 8 sources, `truncated: true` | the cut is applied by the seam (`vendor/dsh-harness/packages/web/web/src/index.ts:334`), not trusted from the provider, so a provider counting differently cannot leak more sources |
| `B13` | readiness on selection failure | `searchReady()` / `fetchReady()` answer `true` when no provider qualifies, leaving the operation to report the failure | `catch (_selectionFailure) { return true /* The operation surfaces the same failure when called. */ }` | `vendor/dsh-harness/packages/web/web/src/index.ts:300` | `{ searchProvider: 'missing' }` → `searchReady()` true while `search()` throws `WEB_PROVIDER_CONFIGURED_MISSING` | keeps the tool visible so the caller sees a structured `WebError` rather than a silently missing tool |
| `B14` | readiness from provider | the selected provider's `ready(llmProvider)` answer is returned; a provider without `ready()` counts as ready and `true` means the operation is admitted to that model step | `return await provider.ready?.(llmProvider) ?? true` | `vendor/dsh-harness/packages/web/web/src/index.ts:301` | provider whose `ready()` resolves false on `'deepseek-official'` → `searchReady('deepseek-official')` false, so `dsh-tool-web` omits `web_search` | only the provider the operation would select is asked (`vendor/dsh-harness/packages/web/web/src/index.ts:221`, `vendor/dsh-harness/packages/web/web/src/index.ts:262`); reading readiness never changes selection |
| `B15` | picker entry projection | a provider entry omits `title` / `description` rather than emitting them as `undefined`; `id` is always present and unavailable providers are still listed | `...provider.title === undefined ? {} : { title: provider.title }` | `vendor/dsh-harness/packages/web/web/src/index.ts:279` | provider registered with `id` only → `{ id: 'acme' }` in `listProviders().search` | description spread at `vendor/dsh-harness/packages/web/web/src/index.ts:280`; lists are registration-ordered (`vendor/dsh-harness/packages/web/web/src/index.ts:176`, `vendor/dsh-harness/packages/web/web/src/index.ts:177`) and unfiltered by availability |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.web.search({ query, maxResults?, llmProvider? }, signal?)"])
  E2(["ctx.web.fetch({ url }, signal?)"])
  S0{"this.config.searchProvider.get() ?? this.searchProviderEnv<br/>vendor/dsh-harness/packages/web/web/src/index.ts:230"}
  E1 --> S0
  E2 --> R1
  S0 -- "config field unset" --> B11["B11 env fallback"]
  S0 -- "configuredId" --> R1{"if (configuredId !== undefined) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:307"}
  R1 -- "yes" --> R2{"if (!provider) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:309"}
  R2 -- "yes" --> B02["B02 configured id missing"]
  R2 -- "no" --> R3{"if (!provider.available()) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:312"}
  R3 -- "yes" --> B03["B03 configured id unavailable"]
  R3 -- "no" --> B01["B01 configured pin wins"]
  R1 -- "no" --> P2{"llmProvider !== undefined && DEEPSEEK_MODEL_ROUTES.has(llmProvider)<br/>vendor/dsh-harness/packages/web/web/src/index.ts:231"}
  P2 -- "DeepSeek route" --> B04["B04 deepseek-official preferred"]
  P2 -- "other route / no request" --> P3{"if (preferred !== undefined) return preferred<br/>vendor/dsh-harness/packages/web/web/src/index.ts:319"}
  P3 -- "yes" --> B05["B05 deepseek-search-api preferred"]
  P3 -- "no" --> P4{"if (single === undefined) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:321"}
  P4 -- "yes" --> B06["B06 no usable provider"]
  P4 -- "no" --> P5{"if (usable.length > 1) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:324"}
  P5 -- "yes" --> B07["B07 ambiguous auto-selection"]
  P5 -- "no" --> B08["B08 single usable provider"]
```

```mermaid
flowchart TD
  E3(["ctx.web.registerSearchProvider / registerFetchProvider"])
  E4(["ctx.remote.web.listProviders()"])
  E5(["ctx.web.search() result"])
  E6(["ctx.web.searchReady / ctx.web.fetchReady"])
  E3 --> G0{"if (store.has(provider.id)) {<br/>vendor/dsh-harness/packages/web/web/src/index.ts:151"}
  G0 -- "yes" --> B09["B09 duplicate id rejected"]
  G0 -- "no" --> B10["B10 registry event"]
  E4 --> L0{"...provider.title === undefined ? {} : { title: provider.title }<br/>vendor/dsh-harness/packages/web/web/src/index.ts:279"}
  L0 --> B15["B15 picker entry projection"]
  E5 --> B12["B12 maxResults enforced: if (maxResults === undefined || result.sources.length <= maxResults) return result<br/>vendor/dsh-harness/packages/web/web/src/index.ts:333"]
  E6 --> Q1{"catch (_selectionFailure) { return true }<br/>vendor/dsh-harness/packages/web/web/src/index.ts:300"}
  Q1 -- "selection throws" --> B13["B13 readiness on selection failure"]
  Q1 -- "selection resolves" --> Q2{"provider.ready?.(llmProvider) ?? true<br/>vendor/dsh-harness/packages/web/web/src/index.ts:301"}
  Q2 --> B14["B14 readiness from provider"]
```

## Invariants and traps

- Selection is re-evaluated on every call, never at mount: `search()` and `fetch()` read the volatile config inside their select helpers (`vendor/dsh-harness/packages/web/web/src/index.ts:230`, `vendor/dsh-harness/packages/web/web/src/index.ts:267`), so a settings change applies to the next operation without remounting the service.
- Config beats environment, and environment is read once: the constructor captures `process.env.DSH_WEB_SEARCH_PROVIDER` (`vendor/dsh-harness/packages/web/web/src/index.ts:122`) and the `??` chain prefers the config field (`vendor/dsh-harness/packages/web/web/src/index.ts:230`, `vendor/dsh-harness/packages/web/web/src/index.ts:267`). Changing the environment after boot changes nothing — enforced by capture, not by a re-read.
- The DeepSeek route and provider ids are constants of this package (`vendor/dsh-harness/packages/web/web/src/index.ts:58`, `vendor/dsh-harness/packages/web/web/src/index.ts:64`, `vendor/dsh-harness/packages/web/web/src/index.ts:67`), not configuration; a deployment changes the outcome only by pinning `searchProvider`.
- Provider ids are unique per capability kind, not globally: two maps (`vendor/dsh-harness/packages/web/web/src/index.ts:115`, `vendor/dsh-harness/packages/web/web/src/index.ts:116`) and a duplicate check per map (`vendor/dsh-harness/packages/web/web/src/index.ts:151`).
- Registration is effect-based and disposal is part of the contract: the disposer removes the provider from the list and emits (`vendor/dsh-harness/packages/web/web/src/index.ts:155`–`vendor/dsh-harness/packages/web/web/src/index.ts:161`), and a fiber disposal does the same; the promise `ctx.effect` returns is discarded (`vendor/dsh-harness/packages/web/web/src/index.ts:165`).
- A `web/providers-changed` listener cannot veto a mutation: sync throws and rejected promises are caught per listener (`vendor/dsh-harness/packages/web/web/src/index.ts:186`–`vendor/dsh-harness/packages/web/web/src/index.ts:189`), so later listeners still run and the registration commits.
- `listProviders()` deliberately ignores availability (`vendor/dsh-harness/packages/web/web/src/index.ts:176`, `vendor/dsh-harness/packages/web/web/src/index.ts:177`) — the picker must show what can be pinned, so a registered-but-unusable provider appears; do not "fix" this into a filter.
- `fetch()` has no route preference: `fetchReady(llmProvider)` forwards the route only to the provider's `ready()` (`vendor/dsh-harness/packages/web/web/src/index.ts:262`, `vendor/dsh-harness/packages/web/web/src/index.ts:271`); only `search()` derives a preference (`vendor/dsh-harness/packages/web/web/src/index.ts:231`).
- A non-2xx fetch is a result, not a throw (`vendor/dsh-harness/packages/web/web/src/types.ts:92`–`vendor/dsh-harness/packages/web/web/src/types.ts:98`); `WebFetchBody` is a closed `html` | `text` union, so adding a kind breaks every consumer (`vendor/dsh-harness/packages/web/web/src/types.ts:118`). Neither is enforced locally — they are provider and consumer contracts.
- `available()` and `ready()` must not make network calls (`vendor/dsh-harness/packages/web/web/src/types.ts:136`, `vendor/dsh-harness/packages/web/web/src/types.ts:164`) — not enforced; a provider that performs I/O here makes selection slow and a readiness probe observable as traffic.
- Do not add a `maxResults` bound in a provider and rely on it: the seam applies the bound unconditionally (`vendor/dsh-harness/packages/web/web/src/index.ts:333`), and a provider that counts differently is corrected there.

## Verify

```
pnpm vitest run packages/web/web/tests/web.spec.ts     # registration, listing, selection precedence, readiness, maxResults, live config
pnpm run typecheck                                     # types.ts is types-only; the closed WebFetchBody union is a compile gate
pnpm run test:coverage                                 # CI gate is per-file 100% on packages/*/*/src, this package included
```

## Nested package roots

None — this directory is a leaf; `src/` holds only the service (`src/index.ts`) and its vocabulary (`src/types.ts`), and no deeper unit owns an entry point. The shipped backends and the model-facing tools live in sibling packages (`packages/web/*`, `packages/web/tool-web`), which own their own branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/web/web`
<!-- study:end -->
