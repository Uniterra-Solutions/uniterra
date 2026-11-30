# @deepseek-ai/dsh-llm-deepseek-account

<!-- study:begin -->
## Scope

Registers the `deepseek-account` model route on `ctx.llm`: it authenticates Messages and listing requests with the account service's token (`x-dsh-auth-token`), derives the selectable catalog from the account's `GET /models` listing with this build's own model knowledge and configuration overrides, gates listed models this build cannot serve, and classifies account failures (`ACCOUNT_SIGN_IN_REQUIRED`, `ACCOUNT_TOKEN_INVALID`, `ACCOUNT_QUOTA`) so callers see account-specific codes instead of the shared transport's. There is no API-key fallback: without an account token there is no route traffic and discovery is empty.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin (`name`/`inject`/`Config`/`apply`) | `ctx.plugin(Account, { baseURL, modelOverrides, modelsTimeoutMs })` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:29` |
| Provider route hooks consumed by `ctx.llm` (`connect`, `options`, `resolveAuth`, `admit`, `discoverModels`) | `ctx.llm.listModels('deepseek-account')`, `ctx.llm.resolveModelInfo('deepseek-account', id)`, `ctx.llm.prepareCall({ provider: 'deepseek-account', model })`, `ctx.llm.stream(...)` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:86` |
| `resolveAccountOptions(options, environment?)` | `resolveAccountOptions({ baseURL, modelOverrides })` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:84` |
| `plainAccountOptions(config)` | `plainAccountOptions(Config({ modelOverrides: { … } }))` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:54` |
| `Config` schema | `Config({})`, Loader validation of the entry's `config` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | sign-in required | the request fails with `LlmError` code `ACCOUNT_SIGN_IN_REQUIRED`; no request reaches the endpoint | `token === undefined` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:36` | `ctx.llm.stream({ provider: 'deepseek-account', model: 'deepseek-flash' })` while `deepseekAccount.resolveToken` answers `undefined` | the route never falls back to an API key; `resolveAuth` is the only credential source |
| `B02` | account quota rewrite | the failure code becomes `ACCOUNT_QUOTA` (original error kept as `cause`) instead of `QUOTA` | `error.code === QUOTA_EXCEEDED_CODE` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:41` | HTTP 402 `{"error":{"code":"insufficient_balance"}}`, or an in-band SSE `error` event on a 200 stream | checked before `B03`/`B04`, so a 401 that carries the quota code still reports quota; `deepseek-official` keeps `QUOTA` |
| `B03` | 401 clears the account token | failure code `ACCOUNT_TOKEN_INVALID`; the account service is asked to reject the exact token the request sent | `error.failure.status !== 401` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:44` | expired login answered `401 Unauthorized` | false arm of the guard; the token is the one captured at `:35`, so an older request cannot clear a newer sign-in |
| `B04` | non-401 failure passes through | the caller receives the same code and status, and the stored login is untouched | `error.failure.status !== 401` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:44` | HTTP 403 from the Messages endpoint | true arm of the guard at `:44`; `QUOTA` is only reachable here after `B02` declines |
| `B05` | signed-out discovery is empty | `ctx.llm.listModels('deepseek-account')` resolves `[]` and no `/models` request is issued | `!view.authenticated` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:94` | token cleared after sign-out, then `listModels` | `authenticated` means a credential exists for the endpoint (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:70`) |
| `B06` | bundled catalog fallback | models come from this build's catalog (`deepseek-flash`, `deepseek-v4-pro`) instead of the listing | `input.listing === undefined` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:119` | first access while the listing endpoint answers 503 | delegated to `dsh-llm-deepseek`; local call site `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:60` passes `view.listing?.entries` |
| `B07` | override diagnostic published | the configurable-provider entry gains an `error` string naming the override, and loses it once the override resolves | `connection.catalog.overrideErrors.length === 0 ? undefined : connection.catalog.overrideErrors.join('; ')` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:79` | `modelOverrides: { 'deepseek-v5': { contextWindow: 9 } }` before the listing knows `deepseek-v5` | repeats are suppressed by `reportedError` (`:80`); the Models page has no editor for this route |
| `B08` | retired `models` setting rejected | plugin mount rejects with `models is no longer configurable; … adjust single models with modelOverrides.<model id>`; no route is registered | `Object.hasOwn(options, 'models')` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:85` | `ctx.plugin(Account, { models: [] })` | fires at load because `settings()` runs once at `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:32` |
| `B09` | malformed override key rejected | plugin mount rejects naming the empty key, or the `id` field the override sets | `id.length === 0` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:60` | `modelOverrides: { '': {} }` | sibling guard `Object.hasOwn(override, 'id')` at `:61` rejects `{ id: 'other' }` with the same load failure |
| `B10` | override fails cross-field checks | plugin mount rejects with `modelOverrides.<id> is invalid: …` | `} catch (error) {` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:71` | `modelOverrides: { 'deepseek-flash': { contextWindow: 0 } }` | validated against an image-capable stand-in (`:70`); overrides that only clash with a loaded listing are reported later as `B07` |
| `B11` | unset override fields inherit | the field stays absent from the override, so the listing or bundled value survives | `value === undefined \|\| (Array.isArray(value) && value.length === 0)` | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:64` | `modelOverrides: { 'deepseek-flash': { inputModalities: [] } }` — the empty list is dropped, not applied | `inputModalities` has no schema default on purpose (`:24-25`) |
| `B12` | listing timing bounds rejected | plugin mount rejects with `modelsTimeoutMs must be a positive finite number …` or `modelsMaxAgeMs must be a non-negative safe integer` | `!Number.isFinite(modelsTimeoutMs) \|\| modelsTimeoutMs <= 0 \|\| modelsTimeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-config.ts:57` | `modelsTimeoutMs: 0` | delegated to `dsh-llm-deepseek`; local call site `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:90`; the `maxAgeMs` bound is `:60`, defaults `5_000`/`600_000` at `:7-9` |
| `B13` | refused listed model | `prepareCall` rejects before any network I/O with `CLIENT_UPGRADE_REQUIRED` (naming required and current version) or `MODEL_UNSUPPORTED` | `refusal === undefined` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:173` | `{ id: 'deepseek-v5-next', client_requirements: { 'deepseek-harness': { min_version: '99.0.0-alpha.1' } } }` | false arm of the guard; delegated to `dsh-llm-deepseek`, local call site `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:91`; the refusal itself comes from `gateOf` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:76`) |
| `B14` | default: request admitted | the model id reaches the transport unchanged, with or without a listing that names it | `refusal === undefined` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:173` | `ctx.llm.prepareCall({ provider: 'deepseek-account', model: 'unlisted-pass-through' })` | default; true arm of the same guard as `B13` |
| `B15` | default: route mounted | route `deepseek-account` registered with display name `DeepSeek Account` and `settingsNs` = entry id or plugin name; no directory error, bundled catalog until a listing loads | none of the above load predicates fire (`settings()` at `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:32` returns) | `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:32` | `ctx.plugin(Account, {})` | default; registration site `:73-74`, `:86` |

Excluded, because they are not caller-observable: `if (!(error instanceof LlmError)) return error` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:40`) returns the thrown value to the transport unmodified with no code mapping and no credential change; `if (view.listing !== loggedListing)` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:67`) only de-duplicates stderr diagnostics; `if (error !== reportedError)` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:80`) only suppresses a repeat directory replacement already covered by `B07`; the cache's generation, `closed`, and single-flight checks (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:82-99`, `:137-160`) are lifecycle and latency, not catalog content.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(Account, config) — vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:29"])
  P1{"Object.hasOwn(options, 'models')<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:85"}
  B08["B08 retired models setting rejected"]
  P2{"!Number.isFinite(modelsTimeoutMs) || modelsTimeoutMs <= 0 || modelsTimeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-config.ts:57"}
  B12["B12 listing timing bounds rejected"]
  P3{"id.length === 0<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:60"}
  B09["B09 malformed override key rejected"]
  P4{"value === undefined || (Array.isArray(value) && value.length === 0)<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:64"}
  B11["B11 unset override fields inherit"]
  P5["} catch (error) {<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:71"]
  B10["B10 override fails cross-field checks"]
  B15["B15 default: route mounted"]
  E1 --> P1
  P1 -- "yes" --> B08
  P1 -- "no" --> P2
  P2 -- "yes" --> B12
  P2 -- "no" --> P3
  P3 -- "yes" --> B09
  P3 -- "no" --> P4
  P4 -- "yes" --> B11
  P4 -- "no" --> P5
  P5 -- "throws" --> B10
  P5 -- "passes" --> B15

  E2(["ctx.llm.stream / prepareCall('deepseek-account') — vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:34"])
  P6{"token === undefined<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:36"}
  B01["B01 sign-in required"]
  P7{"error.code === QUOTA_EXCEEDED_CODE<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:41"}
  B02["B02 account quota rewrite"]
  P8{"error.failure.status !== 401<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:44"}
  B04["B04 non-401 failure passes through"]
  B03["B03 401 clears the account token"]
  E2 --> P6
  P6 -- "yes" --> B01
  P6 -- "no" --> P7
  P7 -- "yes" --> B02
  P7 -- "no" --> P8
  P8 -- "yes" --> B04
  P8 -- "no" --> B03

  E3(["ctx.llm.listModels('deepseek-account') — vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:92"])
  P9{"!view.authenticated<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:94"}
  B05["B05 signed-out discovery is empty"]
  P10{"connection.catalog.overrideErrors.length === 0<br/>vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:79"}
  B07["B07 override diagnostic published"]
  P11{"input.listing === undefined<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:119"}
  B06["B06 bundled catalog fallback"]
  P12{"refusal === undefined<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:173"}
  B13["B13 refused listed model"]
  B14["B14 default: request admitted"]
  E3 --> P9
  P9 -- "yes" --> B05
  P9 -- "no" --> P10
  P10 -- "no" --> B07
  P10 -- "yes" --> P11
  P11 -- "yes" --> B06
  P11 -- "no" --> P12
  P12 -- "no" --> B13
  P12 -- "yes" --> B14
```

## Invariants and traps

- Configuration is resolved once at mount so a bad entry fails the plugin, not the first request — `settings()` is called eagerly at `vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:32`. Removing that call turns every load-time rejection (`B08`–`B12`) into a lazily-failing request.
- Every later read re-resolves the same `settings()` closure (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:31`), so a `cordis.patch.yml` edit applies to the next request; nothing is captured at mount except `supported`.
- `Config` deliberately omits `models` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:20`); the resolver guard (`B08`) is the *only* enforcement, so re-adding the field silently restores the retired key.
- `resolveAuth` closes over the exact `token` it returned (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:35`) and `onRequestError` hands that same value to `rejectDeepSeekAccountToken` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:46`); rejection failures are contained at `vendor/dsh-harness/packages/llm/llm-deepseek/src/credential.ts:57` so a storage error cannot replace the request failure.
- Quota classification precedes the 401 branch (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:41` before `:44`); swapping the order loses `ACCOUNT_QUOTA` on a 401 that carries the quota code.
- `supported = resolveAdapterOptions({}).models` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:33`) is the bundled catalog, read once per mount; it decides which listed ids without `min_version` survive, so a new bundled model changes the account catalog without touching this package.
- `admit` must stay a refusal gate over `connection.catalog.refusals` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:91`); re-deriving gating there would disagree with `discoverModels`, which lists exactly what the same catalog offers (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:95-96`).
- `options()` reads `catalog.current()` with no I/O (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:88`) while `connect()` awaits `catalog.view(...)` (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/index.ts:89`). Making `options()` await would put a network round trip (bounded by `modelsTimeoutMs`) on every model-resolution call.
- One `ModelListingCache` per mount owns refreshes and the `llm/models-updated` emit (`vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:32-34`); it is disposed with the plugin and aborts an in-flight listing request, so no row here needs its own teardown.
- `modelOverride.inputModalities` intentionally has no schema default (`vendor/dsh-harness/packages/llm/llm-deepseek-account/src/config.ts:24-25`): an absent list must stay absent so `resolveOverride` drops it (`B11`) instead of materializing `[]`.

## Verify

Run from the `vendor/dsh-harness` checkout root.

```sh
pnpm exec vitest run packages/llm/llm-deepseek-account/tests
pnpm run typecheck
```

`tests/config.spec.ts` covers `B08`–`B12`; `tests/provider.spec.ts` covers `B05`/`B06`/`B07`/`B13`/`B14`; `tests/account-quota.spec.ts` covers `B02`/`B03`. `B01` is exercised through the same route from the shared transport's composition suite at `vendor/dsh-harness/packages/llm/llm-deepseek/tests/account-routing.spec.ts:66`; `B04` and `B15` have no dedicated test.

## Nested package roots

None — this directory is a leaf; `src/` holds only `index.ts` and `config.ts`, and every other decision cited here belongs to the sibling `packages/llm/llm-deepseek`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/llm-deepseek-account`
<!-- study:end -->
