# llm-deepseek-api-key

<!-- study:begin -->
## Scope

Registers the `deepseek-official` LLM route for API-key authentication: it resolves one credential reference
(`apiKeyEnv`, default `DEEPSEEK_API_KEY`) per configuration generation, optionally replaces the route's catalog
with the official `GET https://api.deepseek.com/models` listing, and refuses listed models this build cannot
serve before any inference request. Callers see three things from this directory: the `x-api-key` header the
route sends, the model list and badges `ctx.llm.listModels('deepseek-official')` returns (empty when no key is
configured), and the `MISSING_CREDENTIAL` / `CLIENT_UPGRADE_REQUIRED` / `MODEL_UNSUPPORTED` failures of
`ctx.llm.prepareCall`. The Messages transport, the listing fetch, and catalog resolution are owned by the
sibling `packages/llm/llm-deepseek` package; this package supplies the route's hooks into them.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin (`name` / `inject` / `Config` / `apply`) | `ctx.plugin(ApiKey, { apiKeyEnv, models, baseURL, modelsTimeoutMs, modelsMaxAgeMs })` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:34` |
| `deepseek-official` provider hooks (`options`, `connect`, `resolveAuth`, `admit`, `discoverModels`) | `ctx.llm.listModels('deepseek-official')`, `ctx.llm.prepareCall({ provider: 'deepseek-official', model })` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:80` |
| Exported configuration API | `import { Config, plainOptions, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek-api-key'` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:51` |
| Settings namespace | Models page writes under the entry id, or `llm-deepseek-api-key` without an entry | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:77` |
| `loader/volatile-update` listener | Loader applies a settings customization reload | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:116` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | follows the official listing | discovery and connect serve the listed catalog merged with this build's entries, with listed badges; one `GET https://api.deepseek.com/models` per load, API key in `x-api-key` | `new URL(connection.baseURL).origin === OFFICIAL_ORIGIN && isBuiltInCatalog(connection.models)` (config `models` = built-in catalog) | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:55` | config `{}` with `DEEPSEEK_API_KEY=fixture-api-key` → ids `deepseek-flash`, `deepseek-v5`, `deepseek-v4-pro`; badge `{text:'1017',tone:'info'}` surfaces on the flash row | `isBuiltInCatalog` and `modelListingURL` are `cross: dsh-llm-deepseek`; `listing` is attached at `config.ts:59` |
| `B02` | default: own catalog, no network | `ctx.llm.listModels('deepseek-official')` returns `connection.models` (built-in or a customized list) and no `/models` request is made; connection carries no refusals and no badges | absence of the `listed` predicate (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:55`); served at the `view === undefined` arm | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:63` | `{ baseURL: 'http://127.0.0.1:9/anthropic' }` → ids `deepseek-flash`, `deepseek-v4-pro`, zero fetches | default; a `models` list differing from the built-in catalog also lands here |
| `B03` | listing timing rejected | plugin load or a settings update throws `llm-deepseek-api-key: modelsTimeoutMs must be a positive finite number …` (or the `modelsMaxAgeMs` counterpart); the route is not registered | `!Number.isFinite(modelsTimeoutMs) \|\| modelsTimeoutMs <= 0 \|\| modelsTimeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-config.ts:57` | `{ modelsTimeoutMs: 0 }` | `cross: dsh-llm-deepseek`; local call site `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:53` |
| `B04` | credential reference default | the route reads the credential named `DEEPSEEK_API_KEY` unless `apiKeyEnv` names another ref; the ref is captured per configuration generation | `.default('DEEPSEEK_API_KEY')` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:25` | `{}` → key looked up as `DEEPSEEK_API_KEY`; `{ apiKeyEnv: 'MALFORMED_DEEPSEEK_API_KEY' }` switches the ref | `volatile()`; read per resolution at `config.ts:44`, re-defaulted at `config.ts:58` |
| `B05` | no configured credential | no key exists: discovery returns `[]` (route hidden from model selectors, settings entry kept) and a model request fails `MISSING_CREDENTIAL` without being sent | `ambient === undefined \|\| ambient.value.length === 0` (launch-environment fallback; the credentials-service path is `hit === undefined` at `credential.ts:19`) | `vendor/dsh-harness/packages/llm/llm-deepseek/src/credential.ts:22` | `DEEPSEEK_API_KEY=''` with `{}` → `listModels` `[]`, no `/models` fetch | `cross: dsh-llm-deepseek` + `dsh-credentials`; local call site `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:39`, failure raised at `index.ts:41` |
| `B06` | missing-credential classified as absent | the probe used by discovery and the listing cache yields `undefined` instead of throwing; other credential failures still reach the caller (e.g. `INVALID_CREDENTIAL`) | `error instanceof LlmError && error.code === 'MISSING_CREDENTIAL'` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:51` | `DEEPSEEK_API_KEY='invalid\nheader'` → `listModels` rejects `INVALID_CREDENTIAL`; an absent key → `[]` | the request path bypasses this wrapper and throws (`index.ts:99`) |
| `B07` | discovery without a followed listing | `ctx.llm.listModels('deepseek-official')` returns `connection.models` as `LlmModelInfo` rows (provider `deepseek-official`), no listing request | `if (connection.listing === undefined) {` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:103` | `{ models: [{ id: 'configured-model' }] }` with a key → one row `configured-model` | key-gated by `B08` |
| `B08` | discovery without a key | `ctx.llm.listModels('deepseek-official')` returns `[]` and requests nothing, for both the followed-listing and configured-catalog configurations | `if (await presentApiKey(connection) === undefined) return []` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:104` | `DEEPSEEK_API_KEY=''` with `{}` and with `{ models: [{ id: 'custom' }] }` → `[]`, zero fetches | pairs with `B05`; the route stays registered so its settings entry remains |
| `B09` | list follows but is unauthenticated | discovery returns `[]` with no error once the listing cache holds no credential scope | `if (!view.authenticated) return []` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:108` | follow the listing, then reload the route with `DEEPSEEK_API_KEY=''` → `[]` | `authenticated` is the cache's credential-scope fact (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:70`) |
| `B10` | refusal before network I/O | `ctx.llm.prepareCall` rejects `CLIENT_UPGRADE_REQUIRED` (listing requires a newer harness) or `MODEL_UNSUPPORTED` (listing entry unusable) before any inference request; ids the listing does not name pass through | `switch (refusal.kind) {` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:174` | listing row with `client_requirements['deepseek-harness'].min_version = '99.0.0-alpha.1'` → `CLIENT_UPGRADE_REQUIRED`; `deepseek-v4-pro` without `api_capabilities.anthropic_messages` → `MODEL_UNSUPPORTED`; `unlisted-pass-through` resolves | `cross: dsh-llm-deepseek`; local call site `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:100`; the admit arm is `refusal === undefined` at `listed-catalog.ts:173` |
| `B11` | caller abandons the first listing wait | the caller's own abort reason rejects `resolveModelInfo` / `prepareCall`; the built-in catalog is not substituted | `if (signal?.aborted === true) throw error` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:92` | `resolveModelInfo('deepseek-official', 'deepseek-flash', signal)` then `signal.abort(new Error('caller left'))` → rejects `caller left` | precedence: this check wins over `B12` inside the same `catch` |
| `B12` | listing load failure falls back | the route serves the built-in catalog and the prompt proceeds; a warning `[llm-deepseek-api-key] … using the bundled catalog` goes to stderr | `catch (error) {` (arm entered whenever `listings.view` rejects and the signal is not aborted) | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:91` | listing answered `503` → ids `deepseek-flash`, `deepseek-v4-pro` | fallback is deliberately ungated: `resolveAuth` reports the credential failure later (`index.ts:99`) |
| `B13` | following toggled invalidates the cache | starting or stopping to follow the listing discards the cached listing, so the next access issues a fresh `/models` request; restoring the built-in catalog reloads it even when the cached copy is fresh | `if (next !== following) listings.invalidate()` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:121` | `live.update({ models: [{ id: 'custom' }] })` then `live.replace({})` → discovery returns built-in ids plus `deepseek-v5`, 2 fetches total | `next` is recomputed at `index.ts:119`; cache is `cross: dsh-llm-deepseek` |
| `B14` | rejected update keeps the following state | an update the adapter rejects keeps the previous following decision, so no invalidation happens; the rejected configuration surfaces on the next call instead (`listModels` rejects with the validation message) | `catch (_rejectedConfiguration) { return }` | `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:120` | `live.update({ thinking: 'disabled', reasoningEffort: 'high' })` → `listModels` rejects `/only reasoningEffort "off"/`, catalog still built-in, 1 fetch | the transport's own listener reports the rejection |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(ApiKey, config)"])
  E3(["ctx.on('loader/volatile-update')"])
  D3{"!Number.isFinite(modelsTimeoutMs) || modelsTimeoutMs <= 0 || modelsTimeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-config.ts:57"}
  D1{"new URL(connection.baseURL).origin === OFFICIAL_ORIGIN && isBuiltInCatalog(connection.models)<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:55"}
  D2{".default('DEEPSEEK_API_KEY')<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:25"}
  D14{"catch (_rejectedConfiguration)<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:120"}
  D13{"if (next !== following) listings.invalidate()<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:121"}
  B02["B02 default: own catalog, no network"]
  B03["B03 listing timing rejected"]
  B04["B04 credential reference default"]
  B13["B13 following toggled invalidates"]
  B14["B14 rejected update keeps following"]
  N1["listing followed; connect and discovery rows in the next graph"]
  N2["cached listing kept"]
  E1 --> D3
  D3 -- "invalid" --> B03
  D3 -- "valid" --> D1
  D1 -- "false" --> B02
  D1 -- "true" --> N1
  E1 --> D2
  D2 -- "apiKeyEnv unset" --> B04
  E3 --> D14
  D14 -- "options() throws" --> B14
  D14 -- "resolved" --> D13
  D13 -- "changed" --> B13
  D13 -- "unchanged" --> N2
```

```mermaid
flowchart TD
  E2(["ctx.llm.listModels('deepseek-official')"])
  E4(["ctx.llm.prepareCall({ provider, model })"])
  E5(["connect during the first listing wait"])
  E6(["presentApiKey probe inside discovery and the listing cache"])
  D5{"if (connection.listing === undefined)<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:103"}
  D6{"if (await presentApiKey(connection) === undefined) return []<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:104"}
  D7{"if (!view.authenticated) return []<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:108"}
  D8{"ambient === undefined || ambient.value.length === 0<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/credential.ts:22"}
  D9{"switch (refusal.kind)<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:174"}
  D12{"catch (error)<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:91"}
  D11{"if (signal?.aborted === true) throw error<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:92"}
  D61{"if (error instanceof LlmError && error.code === 'MISSING_CREDENTIAL')<br/>vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:51"}
  B01["B01 follows the official listing"]
  B07["B07 discovery without a followed listing"]
  B08["B08 discovery without a key"]
  B09["B09 list unauthenticated"]
  B05["B05 no configured credential"]
  B06["B06 MISSING_CREDENTIAL classified absent"]
  B10["B10 refusal before network I/O"]
  B11["B11 caller abandons the first wait"]
  B12["B12 listing failure falls back"]
  N3["model admitted; request proceeds"]
  N4["listing resolved"]
  N5["other credential failures propagate"]
  N6["key resolved: x-api-key sent"]
  E2 --> D5
  D5 -- "no listing" --> D6
  D6 -- "no key" --> B08
  D6 -- "key" --> B07
  D5 -- "listing" --> D7
  D7 -- "unauthenticated" --> B09
  D7 -- "authenticated" --> B01
  E4 --> D9
  D9 -- "refusal kind" --> B10
  D9 -- "no refusal" --> N3
  E5 --> D12
  D12 -- "rejects" --> D11
  D11 -- "aborted" --> B11
  D11 -- "not aborted" --> B12
  D12 -- "resolves" --> N4
  E6 --> D8
  D8 -- "no key" --> B05
  D8 -- "key" --> N6
  B05 --> D61
  D61 -- "MISSING_CREDENTIAL" --> B06
  D61 -- "other code" --> N5
```

## Invariants and traps

- One configuration resolution per operation: `const options = () => resolveAdapterOptions(plainOptions(config), launchEnvironmentOf(ctx))` at `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:35` is re-invoked by each hook, so an in-flight request keeps its endpoint/key-ref snapshot while later calls see the update. Reading `options()` twice inside one hook would break that pairing.
- `apiKeyEnv` is `volatile()` (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:25`) and is read through `config.apiKeyEnv.get()` at `config.ts:44`; a plain settings diff does not carry it, so a key-ref change arrives as a volatile update.
- The listing may only follow the official origin: `const OFFICIAL_ORIGIN = new URL(PUBLIC_BASE_URL).origin` at `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:15`, compared at `config.ts:55`. Any `baseURL` rewrite (including `$DEEPSEEK_BASE_URL`) silently switches the route to its own `models` catalog.
- Cache invalidation must happen on a following-state change and only then (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:121`); removing it serves the previous listing after **Restore defaults**, because the cache keeps a fresh listing across the toggle.
- A rejected settings update must not flip `following` (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:120`): the transport's own listener owns reporting that failure.
- Listing-load failure must not gate or block the request (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:95`): the cache keeps the previous credential's listing, so refusing by it would judge a new key by an old key's listing; `resolveAuth` reports the real credential failure later at `index.ts:99`.
- Model admission happens before network I/O and only over `connection.refusals` (`vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:100`); unlisted ids stay admitted by design (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:173`).
- Catalog diagnostics dedupe by listing object identity (`reportedListing`, `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/index.ts:71`) and go to stderr via `console.warn` with `LOG_TAG` (`index.ts:22`), not `ctx.logger`, because product profiles mount no console exporter for it — not enforced.

## Verify

The tree is a read-only vendored snapshot here; these are the upstream commands, run from the harness root.

```
pnpm vitest run packages/llm/llm-deepseek-api-key/tests/config.spec.ts packages/llm/llm-deepseek-api-key/tests/discovery.spec.ts packages/llm/llm-deepseek-api-key/tests/listing.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The transport, listing cache, and catalog
resolution it calls live in the sibling `packages/llm/llm-deepseek`, which owns their branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/llm-deepseek-api-key`
<!-- study:end -->
