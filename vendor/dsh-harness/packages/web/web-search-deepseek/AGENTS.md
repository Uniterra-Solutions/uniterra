# @deepseek-ai/dsh-web-search-deepseek

<!-- study:begin -->
## Scope

Registers one `ctx.web` search provider (`deepseek-official`) that performs a search by making an
Anthropic-compatible Messages call to DeepSeek with the native `web_search_20250305` server tool, and maps
the returned `web_search_tool_result` blocks into `sources[]`. Callers get three things: a synchronous
`available()` that decides whether the provider is selectable, an asynchronous `ready(route)` that decides
whether `dsh-tool-web` offers `web_search` on a model request, and `search()` which either returns deduped
sources or throws a `WebError` with a machine-routable code. Credentials are resolved per operation — the
DeepSeek account token for a Session on the `deepseek-account` route, an API key everywhere else — so a
rotated key or a new sign-in reaches the next search without a restart.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin | `- name: '@deepseek-ai/dsh-web-search-deepseek'` with optional `apiKey`/`apiKeyEnv`/`baseURL`/`model`/`apiVersion`/`maxTokens`/`maxUses` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:172` |
| `ctx.web` provider registration | `available()` / `ready(llmProvider)` / `search(request, signal)` after `ctx.web.registerSearchProvider(...)` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:178` |
| Exported class `DeepSeekSearchProvider` | `new DeepSeekSearchProvider(() => options)`; `available()`, `search(request, signal)` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:204` |
| Exported `mapAnthropicResponse` | `mapAnthropicResponse(body)` returns `{ sources, truncated: false }`, or throws `WEB_PROVIDER_ERROR` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:159` |
| Exported `citationSnippets` | `citationSnippets(blocks)` returns `url → cited_text` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:135` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default endpoint and config | a search with no `baseURL` POSTs to `https://api.deepseek.com/anthropic/v1/messages` with model `deepseek-v4-flash`, header `anthropic-version: 2023-06-01`, `max_tokens: 4096`, `max_uses: 5`, credential ref `DEEPSEEK_API_KEY` | `?? DEEPSEEK_DEFAULT_BASE_URL` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:128` | composition entry with no `config:` block | default path of the plugin entry point; precedence is `config.baseURL` (`:126`) → `?? launchEnvironmentOf(ctx).get(SEARCH_BASE_URL_ENV)?.value` (`:127`, `DEEPSEEK_SEARCH_BASE_URL`) → the constant at `:128`; schema defaults live in `Config` (`:73`, `:78`-`:81`) so a resolved section renders them; `/messages` appended at `src/provider.ts:240` |
| `B02` | provider available | `ctx.web` lists `deepseek-official` with its 8-locale description and may select it | `((options.apiKey?.length ?? 0) > 0 \|\| options.resolveApiKey !== undefined \|\| options.resolveAccountToken !== undefined)` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:229` | mount with a resolvable `DEEPSEEK_API_KEY` | two more conjuncts gate the same answer: `&& URL.canParse(options.baseURL)` (`:230`) and `&& isPositiveInteger(options.maxTokens)` / `maxUses` (`:231`-`:232`); no resolver or an unparseable base URL makes it unavailable (README Known Limitations: a keyless store is still selected, then the search fails); cross: `dsh-web` owns listing/selection from this synchronous answer |
| `B03` | readiness on the account route | `ready()` asks the account first; a token for `<baseURL>/messages` answers `true`, so `web_search` stays in that request's tool list | `if (route === ACCOUNT_PROVIDER && account !== undefined) {` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:157` | model request on route `deepseek-account`, user signed in | token read at `:159`; presence test `if (token !== undefined && token.length > 0) return true` (`:161`); `ACCOUNT_PROVIDER = 'deepseek-account'` (`:91`); a throwing resolve answers false at `:160` and does **not** fall through to the API key |
| `B04` | readiness off the account route | falls back to the API key: a literal `apiKey` or a configured `apiKeyEnv` reference answers `true`; a store that throws answers `false`, so `web_search` and its prompt guidance are withheld | `if (options.apiKey !== undefined) return true` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:163` | API-key route, `DEEPSEEK_API_KEY` stored through `ctx.credentials` | default path for every non-account route; store read at `:164`, failed read `} catch (_unreadableStore) { return false` (`:165`); presence only — a wrong key or an endpoint without the server tool still counts as ready (`:146`-`:147`); cross: `ctx.credentials` owns the store, `dsh-tool-web` owns the withholding |
| `B05` | search auth: API key | request carries `x-api-key: <key>` and `authorization: Bearer <key>`; no `x-dsh-auth-token` | `if (provider !== ACCOUNT_PROVIDER) return undefined` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:120` | search from a Session whose latest `request/context` names the `deepseek-official` route, or from no initiating Session | default path of `search`; headers built at `src/provider.ts:346` (both forms so an Anthropic-compatible proxy also resolves); the route comes from `ctx.get('agents')?.currentInitiator()?.session.requestContext()?.provider` (`:119`); cross: `dsh-agent` owns `requestContext`, `dsh-llm-deepseek` owns the key helpers |
| `B06` | search auth: account token | request carries only `x-dsh-auth-token: <token>`; a configured API key is not sent | `if (token !== undefined && token.length > 0) return {` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:339` | Session on the `deepseek-account` route, signed in, endpoint at the account's inference origin | wins over every API key; the request-bound `reject` closure is attached only here (`:341`); token resolved at `:336`-`:338` behind the route gate B05; account service may return `undefined` for a foreign origin, which lands on B05 |
| `B07` | literal key beats the resolver | `options.apiKey` non-empty is sent as-is; `resolveApiKey` is never called | `if (options.apiKey !== undefined && options.apiKey.length > 0) return options.apiKey` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:357` | config `apiKey: 'ds-key'` while `ctx.credentials` holds a rotated key | precedence per search: account token (B06) → literal (B07) → `resolveApiKey` (`:359`); `apply` supplies the literal only when non-empty (`src/index.ts:111`-`:113`) |
| `B08` | no credential at all | `WebError` `WEB_PROVIDER_CREDENTIAL_MISSING` naming the reference and saying how to store one; nothing is dispatched and no session event is appended | `if (resolved !== undefined && resolved.length > 0) return resolved` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:360` | `DEEPSEEK_API_KEY` absent everywhere, `apiKeyEnv` left at its default | fall-through when that guard is false; error text `:362`-`:368`, reference `options.apiKeyEnv ?? 'DEEPSEEK_API_KEY'` (`:361`); a resolver that throws instead yields `WEB_PROVIDER_ERROR` "credential resolution failed" (`:388`-`:392`) |
| `B09` | response with no result block | `WebError` `WEB_PROVIDER_ERROR` mentioning `web_search_tool_result`; no sources, no prose fallback | `if (resultBlocks.length === 0) {` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:164` | endpoint answers `content: [{ type: 'text', text: '…' }]` only | strict mode, so a prose answer is a failure; absent `content` counts as empty (`:160`); the thrown error is re-wrapped with endpoint guidance by `:313`-`:321` |
| `B10` | item skipped or deduped | that item is absent from `sources[]`; a URL repeated across blocks appears once, first occurrence winning | `if (item.type !== 'web_search_result' \|\| item.url.length === 0 \|\| seen.has(item.url)) continue` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:176` | one `max_uses: 5` request returns two `web_search_tool_result` blocks both listing `https://a.test` | dedupe set at `:172`; non-`web_search_tool_result` blocks filtered at `:161`-`:163`; `block.content ?? []` tolerates a block without content (`:175`) |
| `B11` | snippet source | `source.snippet` is the item's own `snippet`, else the `cited_text` of a `text`-block citation with the same URL, else the field is omitted entirely | `item.snippet != null && item.snippet.length > 0 ? item.snippet : snippets.get(item.url)` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:178` | result item without `snippet` plus `citations: [{ url: 'https://a.test', cited_text: '…' }]` | citation map built first-occurrence-wins (`:140`); `title`/`snippet`/`publishedAt` omitted when empty (`:181`-`:183`); `page_age` maps to `publishedAt` (`:183`); `truncated` is always `false` (`:187`) because the web service owns `maxResults` |
| `B12` | 401 to an account-authenticated search | `WEB_PROVIDER_ERROR` with "sign in to DeepSeek again" guidance instead of endpoint guidance; the token that search sent is invalidated, a newer sign-in survives | `if (status === 401 && auth.kind === 'account') {` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:302` | expired account token, endpoint answers `401` | narrowing arm before B13; invalidation awaited before the throw so a cancelled Session still invalidates (`:305`-`:306`); a failed removal never replaces the reported failure (`:306`); message at `:397`-`:403` |
| `B13` | any other HTTP failure | `WEB_PROVIDER_ERROR` `DeepSeek API error (HTTP <status>)`, plus the provider detail when the body yields one, plus the resolved endpoint and configuration guidance | `if (!response.ok) {` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:283` | gateway returns `502` with a non-JSON body | default arm after B12; a non-JSON or detail-less error body keeps the status line (`:287`-`:299`) — it can cost message richness, never the real error; guidance text at `:406`-`:416`; an account 401 whose body read was aborted throws `WEB_ABORTED` (`:307`) |
| `B14` | redirect rejected before `Location` | 301/302/303/307/308 fail as `WEB_PROVIDER_ERROR`; the `Location` origin receives no request and the credential/body are not forwarded | `redirect: 'error',` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:263` | endpoint answers `307` with a cross-origin `Location` | policy rule owned by `vendor/dsh-harness/packages/web/AGENTS.md`; without it the default follows 307 and forwards `x-api-key` and the POST body (`vendor/dsh-harness/packages/web/web-search-deepseek/tests/redirect.spec.ts:69`-`:85`) |
| `B15` | cancellation | `WebError` `WEB_ABORTED` "DeepSeek search aborted" with the caller's reason as `cause`, at every await point; an abort before dispatch contacts nothing | `if (signal?.aborted === true \|\| isAbortError(error)) throw searchAborted(signal, error)` | `vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:275` | caller aborts during credential resolution | precedence: abort outranks the HTTP-error message (`:295`, `:309`) and the body-parse error (`:317`); pre-await guards `:383`, `:444`; a resolver rejection is re-wrapped at `:436`; `WEB_ABORTED` is the seam's cancellation contract, not a provider failure |

Excluded, because no caller observes a difference: `options.recordRequest?.(…)` (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:253`) is the log-only `web/deepseek-search-llm-request` event (`vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:133`-`:137`) and no production caller throws from it; `abortable()`'s settlement bookkeeping (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:423`-`:440`) only prevents unhandled rejections; the repeated `throwIfSearchAborted` calls (`:242`, `:258`, `:356`) produce the same outcome as B15.

## Selection paths

```mermaid
flowchart TD
  P["apply registers deepseek-official — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:178"] --> AV["available() — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:227"]
  P --> RD["ready(llmProvider) — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:182"]
  P --> SR["search(request, signal) — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:235"]
  P --> B01["`?? DEEPSEEK_DEFAULT_BASE_URL` — default endpoint, model, limits — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:128"]
  AV --> B02["`((options.apiKey?.length ?? 0) > 0 || options.resolveApiKey !== undefined || options.resolveAccountToken !== undefined)` — listed and selectable — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:229"]
  RD --> B03["`if (route === ACCOUNT_PROVIDER && account !== undefined) {` — account token decides — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:157"]
  RD --> B04["`if (options.apiKey !== undefined) return true` — API-key presence decides — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:163"]
  SR --> AU["authHeaders() — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:332"]
  AU --> B05["`if (provider !== ACCOUNT_PROVIDER) return undefined` — x-api-key plus Bearer — vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:120"]
  AU --> B06["`if (token !== undefined && token.length > 0) return {` — only x-dsh-auth-token — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:339"]
  AU --> B07["`if (options.apiKey !== undefined && options.apiKey.length > 0) return options.apiKey` — literal key, resolver unused — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:357"]
  AU --> B08["`if (resolved !== undefined && resolved.length > 0) return resolved` — fall-through: WEB_PROVIDER_CREDENTIAL_MISSING — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:360"]
  B05 --> D["POST /messages — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:261"]
  B06 --> D
  B07 --> D
  D --> B14["`redirect: 'error',` — 3xx fails, Location never contacted — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:263"]
  D --> B15["`if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error)` — WEB_ABORTED — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:275"]
  D --> H["response returned — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:259"]
  H --> B12["`if (status === 401 && auth.kind === 'account') {` — sign-in guidance and token invalidation — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:302"]
  H --> B13["`if (!response.ok) {` — WEB_PROVIDER_ERROR with endpoint guidance — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:283"]
  D --> M["mapAnthropicResponse() — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:159"]
  M --> B09["`if (resultBlocks.length === 0) {` — WEB_PROVIDER_ERROR, no sources — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:164"]
  M --> B10["`if (item.type !== 'web_search_result' || item.url.length === 0 || seen.has(item.url)) continue` — item dropped — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:176"]
  M --> B11["`item.snippet != null && item.snippet.length > 0 ? item.snippet : snippets.get(item.url)` — snippet chosen — vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:178"]
```

## Invariants and traps

- **One options snapshot per operation.** `const options = this.resolveOptions()` runs once at the top of
  `search` (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:239`) and that snapshot feeds
  both the credential and the endpoint. Re-reading config after the credential await would send a key from one
  settings section to the endpoint of another (`:236`-`:238`; regression spec
  `vendor/dsh-harness/packages/web/web-search-deepseek/tests/deepseek.spec.ts:436`).
- **`redirect: 'error'` is a security invariant, not a default.** Dropping it makes native `fetch` follow 307
  and forward `x-api-key`, `authorization` and the POST body to another origin
  (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:263`,
  `vendor/dsh-harness/packages/web/web-search-deepseek/tests/redirect.spec.ts:69`-`:85`).
- **Invalidate exactly the token that was sent.** B12 is gated on `auth.kind === 'account'`, so an API-key 401
  or any 403 leaves the account signed in, and a sign-in that replaced the sent token before a late 401 is
  preserved (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:302`,
  `vendor/dsh-harness/packages/web/web-search-deepseek/tests/deepseek.spec.ts:818`).
- **Abort classification outranks error enrichment.** Every `catch` tests
  `signal?.aborted === true || isAbortError(error)` before mapping a provider error
  (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:275`, `:295`, `:317`); a cancellation
  that arrives mid-body must not be reported as a DeepSeek failure.
- **`truncated` is always `false`** (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:187`).
  `maxResults` is enforced by the web service after this provider returns; truncating here would double-apply
  the bound and change the `truncated` flag the caller reads.
- **Readiness never reads a secret value.** `searchConfigured` checks presence only (`vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:153`-`:166`); turning it into a validation call would contact the
  endpoint inside every model request and invert the "wrong key still counts as ready" contract.
- **Structured blocks only.** A response without `web_search_tool_result` throws rather than scraping prose
  (`vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts:164`); a text-only answer is an
  error, so a fallback scraper would silently change every failed search into a plausible-looking result.
- **Config defaults belong in the schema.** They are declared in `Config` rather than at the use site
  (`vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:71`-`:82`, rationale at `:74`-`:76`)
  because a configuration surface renders the resolved section; a use-site `?? default` would render as no
  value.
- **Namespace plugin export shape.** `name`, `inject` and `Config` are named exports with no default export
  (`vendor/dsh-harness/packages/web/web-search-deepseek/src/index.ts:46`-`:49`,
  `vendor/dsh-harness/packages/web/web-search-deepseek/tests/deepseek.spec.ts:675`); adding a default export
  makes the Loader discard `inject` (`vendor/dsh-harness/packages/AGENTS.md`).
- **The wire types carry no runtime dependency.** `src/types.ts` is types only, so this package never depends
  on `ctx.llm` (`vendor/dsh-harness/packages/web/web-search-deepseek/src/types.ts:1`-`:6`).

## Verify

Cheapest first, from the project root:

```sh
sed -n '229p'  vendor/dsh-harness/packages/web/web-search-deepseek/src/provider.ts   # a row's site opens at its trigger
pnpm run test -- packages/web/web-search-deepseek                                    # unit specs under tests/
pnpm run typecheck
pnpm run test:coverage                                                               # CI gate: per-file 100% on packages/*/*/src
pnpm run test:e2e                                                                    # tests/deepseek.e2e.ts self-skips without DEEPSEEK_API_KEY; its live case is it.skip
```

The unit specs are `tests/deepseek.spec.ts` (mapping, availability, auth, readiness, registration),
`tests/settings.spec.ts` (a stored `baseURL` reaches the next search without re-registration),
`tests/redirect.spec.ts` (real HTTP: `Location` is never contacted) and `tests/egress.spec.ts` (the request
goes through `HTTP_PROXY`/`HTTPS_PROXY`).

## Nested package roots

None — this directory is a leaf. `src/` holds three files and no subdirectory owns an entry point;
`src/types.ts` contains types only and `locale/*.json` are description strings.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/web/web-search-deepseek`
<!-- study:end -->
