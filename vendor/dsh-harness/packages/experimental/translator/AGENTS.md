# translator (experimental)

<!-- study:begin -->
## Scope

`ctx.translator` turns one bounded text string into translated text through an anonymous browser endpoint (Bing by default, Google optional) or through one independent native `deepseek-flash` call. A caller gets three verbs — inspect routable providers, resolve a request into a complete spec, translate it — plus a plain translated string or a coded `TranslationError`. When the caller supplies an existing `sessionId`, the request and the successful result are written to that Session's durable log before the text is returned, and an identical later call reuses the stored result without contacting a provider. Anonymous calls without a Session stay stateless. Paid routes are explicit, require a Session, and are only listed when a live, fully configured native owner exists.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service `translator` (default export) | `ctx.plugin(Translator, Translator.Config({...}))` then `ctx.translator` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:53` |
| `Translator.Config` | Cordis `config:` block: `provider`, endpoints, `timeoutMs`, `maxTextChars`, `maxResponseBytes`, `deepseekTimeoutMs`, `deepseekMaxOutputTokens` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:54` |
| `translator.resolve(request)` | `ctx.translator.resolve({ text, targetLanguage, sourceLanguage?, provider?, sessionId? })` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:98` |
| `translator.translate(spec, signal?)` | `await ctx.translator.translate(spec, abortSignal)` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:124` |
| `translator.availableProviders(signal?)` | `await ctx.translator.availableProviders()` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:86` |
| `translator.maxTextChars` | `ctx.translator.maxTextChars` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:79` |
| `TranslationError` (re-exported) | `catch (error) { error.code }` | `vendor/dsh-harness/packages/experimental/translator/src/error.ts:5` |
| Session records | `plugin:translator/request` / `plugin:translator/result` read via `pluginRecordOf` | `vendor/dsh-harness/packages/experimental/translator/src/types.ts:80` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | provider default | `spec.provider` becomes the configured provider; the same call also defaults `sourceLanguage` to `auto` | `request.provider ?? this.config.provider` + config `provider='bing'` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:55`) | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:101` | `resolve({ text: 'hello', targetLanguage: 'de' })` → `provider: 'bing'`, `sourceLanguage: 'auto'` | default path of `resolve()`; `request.sourceLanguage ?? 'auto'` is on the next line |
| `B02` | text too large | throws `TRANSLATION_TEXT_LIMIT` before any provider call, from both `resolve()` and `translate()` | `text.length > this.config.maxTextChars` + config `maxTextChars=4000` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:59`) | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:183` | 4001 UTF-16 code units with default config → `TranslationError` code `TRANSLATION_TEXT_LIMIT` | limit is UTF-16 code units, not bytes; `translate()` re-checks at `:125` so a hand-built spec cannot bypass |
| `B03` | paid without Session | `resolve()` rejects with `TRANSLATION_SESSION_REQUIRED`; no spec is returned | `request.sessionId === undefined` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:108` | `resolve({ text: 'a', targetLanguage: 'zh', provider: 'deepseek-account' })` | paid arms are `deepseek-account` and `deepseek-official` |
| `B04` | stateless anonymous (default) | the selected endpoint is called directly; no Session record is written | `spec.sessionId === undefined` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:151` | `translate(resolve({ text: 'hi', targetLanguage: 'fr', provider: 'google' }))` | default path of `translate()`; the same line routes a supplied Session to `inSession` (`:130`), and the provider-call chain `B10`–`B15` applies to both |
| `B05` | paid native dispatch | exactly one `deepseek-flash` call with thinking off, one user text, no history; request record already flushed; translated text returned | `case 'deepseek-account':` | `vendor/dsh-harness/packages/experimental/translator/src/index.ts:152` | session-bound `translate()` with `provider: 'deepseek-official'` and an active official owner → one streamed translation | delegates to `translateWithDeepSeek` (`vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:144`); ineligible owner → `TRANSLATION_UNAVAILABLE` |
| `B06` | stored result reused | returns the saved text; no provider request and no new record, even when the route is unavailable | `cached !== undefined` | `vendor/dsh-harness/packages/experimental/translator/src/storage.ts:93` | second call with the same text, languages, provider and recipe in the same Session after a restart | identity is `provider`, exact text, `sourceLanguage`, `targetLanguage`, `recipe` (`vendor/dsh-harness/packages/experimental/translator/src/storage.ts:53`); anonymous recipe hashes the endpoint (`:19`), paid recipe includes the token cap (`deepseek.ts:39`) |
| `B07` | cache miss, Session inactive | rejects `TRANSLATION_SESSION_INACTIVE` before any provider dispatch | `sessions === undefined \|\| session === undefined` | `vendor/dsh-harness/packages/experimental/translator/src/storage.ts:95` | persisted Session not activated in this process, new fragment | consumers own activation; only a cache miss reaches this |
| `B08` | no durable Session storage | rejects `TRANSLATION_SESSION_REQUIRED` | `persistence === undefined` | `vendor/dsh-harness/packages/experimental/translator/src/storage.ts:82` | `sessionId` supplied while no `sessionPersistence` service is mounted | same code for an unknown Session id (`await persistence.stat(id, { signal }) === undefined`, `:89`) and for a persistence identity change (`:85`) |
| `B09` | native route eligibility | the paid id is omitted from `availableProviders()` (which still returns `bing`, `google`); selecting it anyway rejects `TRANSLATION_UNAVAILABLE` | `llm === undefined \|\| loader === undefined \|\| !llm.listProviders().some(row => row.id === provider)` | `vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:69` | no `llm` or Loader service → `availableProviders()` is exactly `['bing', 'google']` | further gates on the same path: `directory.settingsPath.length !== 0` (`:71`), `entry?.fiber?.state !== FiberState.ACTIVE` (`:73`), unconfigured credential (`:98`), `!catalog.some(model => model.id === MODEL)` (`:102`), owner/model-config/credential-ref change (`:104`) |
| `B10` | endpoint protocol | Google receives a form POST with `client=gtx`, `sl`, `tl`, `dt`, `q` and its segment array is joined; Bing receives a JSON text array plus `from`/`to`/`isEnterpriseClient` params and `translations[0].text` is returned | `case 'google':` | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:33` | `resolve({ text: 'hi', targetLanguage: 'zh-TW', provider: 'google' })` → `content-type: application/x-www-form-urlencoded`, `tl=zh-TW` | Bing omits `from` when the source is `auto` (`source !== 'auto'`, `:42`); `zh`/`zh-cn`/`zh-sg`/`zh-hans` map to `zh-CN` (Google) or `zh-Hans` (Bing), `zh-tw`/`zh-hk`/`zh-mo`/`zh-hant` to `zh-TW`/`zh-Hant` (`:24`) |
| `B11` | empty text | returns `''` with no network request; with a Session the request and result records are still written | `spec.text === ''` | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:125` | `translate(resolve({ text: '', targetLanguage: 'zh' }))` → `''`, zero HTTP requests | paid arm does the same after its own request/result writes (`vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:150`) |
| `B12` | HTTP failure | rejects `TRANSLATION_HTTP_ERROR` with the status; provider body is cancelled and never surfaced | `!response.ok` | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:128` | endpoint answers `500` → code `TRANSLATION_HTTP_ERROR`, message names the status only | fetch uses `redirect: 'error'` and `credentials: 'omit'` (`:127`), so a redirect surfaces as `TRANSLATION_REQUEST_FAILED` |
| `B13` | response body too large | rejects `TRANSLATION_RESPONSE_LIMIT` after cancelling the reader mid-body | `bytes > config.maxResponseBytes` + config `maxResponseBytes=1048576` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:60`) | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:97` | 1.5 MiB JSON body with default config | counts received bytes; paid route applies the same config key to assembled UTF-8 bytes (`deepseek.ts:198`) |
| `B14` | deadline vs caller abort | own deadline → `TRANSLATION_TIMEOUT`; caller abort → the caller's own reason is rethrown, not a timeout error | `expired !== undefined && expired !== signal.reason` + config `timeoutMs=10000` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:58`) | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:137` | endpoint hangs past `timeoutMs` → `TRANSLATION_TIMEOUT`; caller aborts with its own reason → that reason | paid arm mirrors it (`deepseek.ts:212`); discovery instead returns the choices found so far (`deepseek.ts:126`); `translate()` rejects with `combined.reason` (`index.ts:163`); disposal aborts with `'Translator service disposed'` (`index.ts:73`) |
| `B15` | invalid provider payload | rejects `TRANSLATION_INVALID_RESPONSE`; nothing is stored as a result | `!Array.isArray(payload)` | `vendor/dsh-harness/packages/experimental/translator/src/provider.ts:59` | Bing answers `{"error":{...}}` without `translations` → code `TRANSLATION_INVALID_RESPONSE` | unparseable JSON maps to the same code (`:110`), malformed segments/`translations[0].text` too (`:63`, `:73`); paid maps non-text chunks, non-`stop` finish and blank output to it (`deepseek.ts:190`, `:204`, `:206`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.translator.resolve(request)"])
  E1 --> P2{"`text.length > this.config.maxTextChars`<br/>vendor/dsh-harness/packages/experimental/translator/src/index.ts:183"}
  P2 -- "yes: TRANSLATION_TEXT_LIMIT" --> B02["B02 text too large"]
  P2 -- "no" --> P1{"`request.provider ?? this.config.provider`<br/>vendor/dsh-harness/packages/experimental/translator/src/index.ts:101"}
  P1 -- "omitted: configured provider, default bing (index.ts:55)" --> B01["B01 provider default"]
  P1 -- "supplied" --> P3{"`request.sessionId === undefined`<br/>vendor/dsh-harness/packages/experimental/translator/src/index.ts:108"}
  P3 -- "paid arm: TRANSLATION_SESSION_REQUIRED" --> B03["B03 paid without Session"]
  P3 -- "anonymous arm: spec returned" --> E2(["ctx.translator.translate(spec, signal?)"])
  E2 --> P4{"`spec.sessionId === undefined`<br/>vendor/dsh-harness/packages/experimental/translator/src/index.ts:151"}
  P4 -- "yes: direct endpoint call, no records" --> B04["B04 stateless anonymous (default)"]
  P4 -- "no: storage.run" --> P7{"`persistence === undefined`<br/>vendor/dsh-harness/packages/experimental/translator/src/storage.ts:82"}
  P7 -- "yes: TRANSLATION_SESSION_REQUIRED" --> B08["B08 no durable Session storage"]
  P7 -- "no" --> P5{"`cached !== undefined`<br/>vendor/dsh-harness/packages/experimental/translator/src/storage.ts:93"}
  P5 -- "yes: saved text, no provider call" --> B06["B06 stored result reused"]
  P5 -- "no" --> P6{"`sessions === undefined || session === undefined`<br/>vendor/dsh-harness/packages/experimental/translator/src/storage.ts:95"}
  P6 -- "yes: TRANSLATION_SESSION_INACTIVE" --> B07["B07 cache miss, Session inactive"]
  P6 -- "no: live writer pinned" --> P8{"`case 'deepseek-account':`<br/>vendor/dsh-harness/packages/experimental/translator/src/index.ts:152"}
  P8 -- "paid: one native Flash call" --> B05["B05 paid native dispatch"]
  P8 -- "anonymous: request, fetch, result records" --> W(["records flushed before return"])
```

```mermaid
flowchart TD
  E3(["ctx.translator.availableProviders(signal?)"])
  E3 --> P15{"`llm === undefined || loader === undefined || !llm.listProviders().some(row => row.id === provider)`<br/>vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:69"}
  P15 -- "gate fails: route omitted from list" --> B09["B09 native route eligibility"]
  P15 -- "gate passes: route listed and usable" --> B09
  E6(["translateText(spec, config, signal)"])
  E6 --> P9{"`case 'google':`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:33"}
  P9 -- "google: gtx form POST, segments joined" --> B10["B10 endpoint protocol"]
  P9 -- "bing: JSON text array, translations[0].text" --> B10
  E6 --> P10{"`spec.text === ''`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:125"}
  P10 -- "yes: no network request" --> B11["B11 empty text"]
  P10 -- "no" --> P11{"`!response.ok`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:128"}
  P11 -- "yes: TRANSLATION_HTTP_ERROR" --> B12["B12 HTTP failure"]
  P11 -- "no" --> P12{"`bytes > config.maxResponseBytes`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:97"}
  P12 -- "yes: TRANSLATION_RESPONSE_LIMIT" --> B13["B13 response body too large"]
  P12 -- "no" --> P13{"`expired !== undefined && expired !== signal.reason`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:137"}
  P13 -- "yes: TRANSLATION_TIMEOUT" --> B14["B14 deadline vs caller abort"]
  P13 -- "no, caller reason preserved" --> P14{"`!Array.isArray(payload)`<br/>vendor/dsh-harness/packages/experimental/translator/src/provider.ts:59"}
  P14 -- "yes: TRANSLATION_INVALID_RESPONSE" --> B15["B15 invalid provider payload"]
  P14 -- "no: translated text returned" --> OK(["translated text"])
```

## Invariants and traps

- A Session record exists before dispatch, not after: the request is appended (`vendor/dsh-harness/packages/experimental/translator/src/storage.ts:108`), the Session flushed and the stored bytes re-read and compared (`vendor/dsh-harness/packages/experimental/translator/src/storage.ts:113`) before the provider is called, and the result is flushed before `translate()` returns (`vendor/dsh-harness/packages/experimental/translator/src/storage.ts:124`). Paid requests store `modelRequest: { config, system, messages }` in the request record (`vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:179`).
- Cancellation reason, not task error, wins: the returned promise rejects with `combined.reason` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:163`) while the accepted task stays tracked (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:158`) and the service waits for it at unload (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:72`).
- Identical concurrent calls share one admission: the per-key chain is `this.translations.get(key) ?? Promise.resolve()` (`vendor/dsh-harness/packages/experimental/translator/src/storage.ts:80`) and the key is deleted only when it is still the tail (`:133`), so a cancelled first attempt still settles its writes before a retry reuses the durable result.
- The cache key includes the recipe, so deployment config changes the cache: the anonymous recipe fingerprints the configured endpoint URL with credential/fragment-bearing params removed (`vendor/dsh-harness/packages/experimental/translator/src/provider.ts:19`), and the paid recipe includes `deepseekMaxOutputTokens` (`vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:39`). Editing `googleEndpoint` or `deepseekMaxOutputTokens` silently invalidates every stored result.
- Two independent limits with different units: `maxTextChars` is UTF-16 code units (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:183`), `maxResponseBytes` is bytes (`vendor/dsh-harness/packages/experimental/translator/src/provider.ts:97`, and assembled UTF-8 bytes for paid at `vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:198`). Do not compare one against the other.
- Endpoint config fails at load, not at first call: a non-HTTP(S) URL, credentials or a fragment makes `Translator.Config` throw while mounting (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:46`).
- Paid eligibility is re-checked after the request record is durable (`vendor/dsh-harness/packages/experimental/translator/src/deepseek.ts:182`), so an owner withdrawn mid-flush yields `TRANSLATION_UNAVAILABLE`, never a record without a result.
- Diagnostics never carry source text or provider bodies (`vendor/dsh-harness/packages/experimental/translator/src/error.ts:1`); keep it that way when adding error paths.
- Excluded, because not caller-observable: the `assertNever` defaults are unreachable on the closed unions and marked `v8 ignore` (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:111`); `track()` settlement bookkeeping (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:176`) only affects disposal timing already covered by `B14`; the write-tail cleanup at `storage.ts:131` is the serialization invariant above; `TranslationStorage` is not part of the barrel export (`vendor/dsh-harness/packages/experimental/translator/src/index.ts:14`) and its calls all arrive through `B04`/`B05`.

## Verify

```
pnpm vitest run packages/experimental/translator/tests/translator.spec.ts
pnpm vitest run packages/experimental/translator/tests
pnpm run test:e2e -- packages/experimental/translator/tests/upstream.e2e.ts
pnpm run test:e2e -- packages/experimental/translator/tests/deepseek.e2e.ts
pnpm run typecheck
```

The two `e2e` files self-skip without `DEEPSEEK_API_KEY`. This directory is under the repo-wide per-file coverage gate (`pnpm run test:coverage`), so any new arm needs a test.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds five modules of one package, `locale/` holds eight locale JSON files, and `tests/` holds the suites.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/translator`
<!-- study:end -->
