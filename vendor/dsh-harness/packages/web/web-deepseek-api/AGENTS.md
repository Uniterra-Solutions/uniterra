# web-deepseek-api

<!-- study:begin -->
## Scope

Callers get two ready-made `ctx.web` providers — `deepseek-search-api` and `deepseek-fetch-api` — each a single direct HTTP request with no auxiliary model request, and each resolving its own endpoint and DeepSeek credential at call time. Who pays is decided per capability: `searchBilling` / `fetchBilling` either follow the conversation's model route (`auto`) or fix the credential, and a capability's own `*BaseURL` / `*ApiKeyEnv` overrides both. A provider is offered only while a credential source exists, and reports itself not ready when the credential its next operation needs is absent or its model-route settings do not resolve — in either case the operation never reaches the network.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | mount `@deepseek-ai/dsh-web-deepseek-api` in `cordis.yml` with `count` … `fetchApiKeyEnv` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:169` |
| `DeepSeekSearchApiProvider.search` | `ctx.web.search({ query, maxResults })` while `deepseek-search-api` is selected | `vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:99` |
| `DeepSeekFetchApiProvider.fetch` | `ctx.web.fetch({ url })` while `deepseek-fetch-api` is selected | `vendor/dsh-harness/packages/web/web-deepseek-api/src/fetch.ts:51` |
| provider `available()` | the web seam enumerates providers for the picker | `vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:92` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/fetch.ts:45`) |
| provider `ready(llmProvider)` | the web seam asks before dispatching | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:120` (wired at `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:192`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:199`) |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | own endpoint and own key | endpoint and credential come only from that capability's settings; `*Billing` and the model route are ignored | `ownBaseURL !== undefined \|\| ownRef !== undefined` + `nonEmpty` treats `''` as unset (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:221`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:381`) | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:222` | `searchBaseURL: https://search.example.test/api/v1/tools` with no `searchApiKeyEnv` | missing ref defaults to `DEEPSEEK_API_KEY` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:223`); `custom: true` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:225`) makes later dispatch failures name the two `*` fields instead of the route (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:286`) |
| `B02` | explicit billing | `account` tries only the signed-in token, `api-key` only the API key; the conversation's model route is irrelevant | `own.billing !== 'auto'` + config `searchBilling`/`fetchBilling` default `'auto'` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:103`) | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:232` | `searchBilling: 'account'` in a Session chatting on `deepseek-official` | the rule string is the billing value itself; `ruleSources` maps it at `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:253` and `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:255` |
| `B03` | auto: account conversation | account token tried first, API key second; the token goes only to the account route's origin | `llmProvider === ACCOUNT_PROVIDER` + `ACCOUNT_PROVIDER = 'deepseek-account'` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:133`) | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:233` | a search inside a Session whose latest model request used `deepseek-account` | `llmProvider` is `session.requestContext()?.provider` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:176`); without a mounted account route only the official source remains (`accountConfig === undefined`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:250`), so the token cannot be used |
| `B04` | auto: official conversation | only the API key is tried, at the API-key route's origin under its `apiKeyEnv` | `llmProvider === OFFICIAL_PROVIDER` + `OFFICIAL_PROVIDER = 'deepseek-official'` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:136`) | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:234` | a fetch in a Session on the `deepseek-official` route | `'official-conversation'` returns `[officialSource(...)]` alone (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:253`), so a signed-in account by itself fails |
| `B05` | auto: other conversation (default) | API key first, then the account token, each at its own origin | `'other-conversation'` — trailing arm of the ternary, no predicate of its own | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:234` | a search outside a Session, or in a Session on a non-DeepSeek provider | default credential rule; `[officialSource, accountSource]` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:254`) |
| `B06` | official default base | endpoint `https://api.deepseek.com/v1/tools`, key `DEEPSEEK_API_KEY` | `config === undefined` + `DEEPSEEK_WEB_API_BASE_URL` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:16`) | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:268` | deployment without `@deepseek-ai/dsh-llm-deepseek-api-key` | four causes collapse here in `routeConfig`: provider unlisted (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:366`), no configurable directory or nested `settingsPath` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:368`), missing entry or `entry?.fiber?.state !== FiberState.ACTIVE` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:370`); cross: `dsh-llm`, `cordis-plugin-loader` |
| `B07` | misconfigured route settings | operation fails with `WEB_PROVIDER_MISCONFIGURED` naming the route, the settings, and both recoveries; nothing is sent | `catch (error: unknown)` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:271` | `deepseek-official` route whose `resolveOfficialOptions` rejects its settings | the same catch for the account route at `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:285`; the source is thrown at `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:317` before any credential is read |
| `B08` | account token sent | request carries `x-dsh-auth-token: <token>` and no `Authorization` header | `token !== undefined && token.length > 0` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:321` | `searchBilling: 'account'` with a signed-in account | an absent or empty token falls through to the next source (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:325`); the endpoint is the account base + `/search` or `/fetch` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:319`) |
| `B09` | API key sent | request carries `Authorization: Bearer <key>` | `apiKey !== undefined && apiKey.length > 0` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:333` | no signed-in account, `DEEPSEEK_API_KEY` exported | a referenced key is fully resolved here, not merely checked for presence; `apiKeyHeaders` merges first (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:334`) |
| `B10` | no credential (default of dispatch) | `WEB_PROVIDER_CREDENTIAL_MISSING` before any request, with the message of the rule that ordered the sources | `auth.missingCredentialMessage ?? 'DeepSeek web access has no credential to send'` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:344` | no sign-in and no API key under default billing | default of the source loop (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:314`); the per-rule texts are at `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:330`; a source that fails to read throws `WEB_PROVIDER_ERROR` instead (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:378`) |
| `B11` | account token rejected | the exact token is invalidated, then the operation fails saying to sign in again and that the endpoint needs no change | `status === 401 && auth.kind === 'account'` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:239` | expired account token in an account conversation | invalidation failure is swallowed so the HTTP failure survives (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:243`); a 401 on an API key falls to `B12` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:247`) |
| `B12` | non-2xx (default HTTP outcome) | `WEB_PROVIDER_ERROR` with `DeepSeek API error (HTTP <status>)`, any readable body detail, then the dispatched endpoint and endpoint-recovery guidance | `!response.ok` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:217` | 429 from a gateway with a non-JSON body | default for every status except an account-token 401; the recovery text branches on `options.custom` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:286`) |
| `B13` | redirect rejected | a redirect response fails as `WEB_PROVIDER_ERROR`; the redirect target is never contacted | `redirect: 'error'` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:196` | `fetchBaseURL` pointing at a host that 302s cross-origin | required for every credentialed provider request by `vendor/dsh-harness/packages/web/AGENTS.md`; the configured endpoint still receives the initial request |
| `B14` | provider offered | `available()` is true, so the picker offers and can select the provider; false hides it | `hasDeepSeekWebCredential(options.auth)` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:94` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/fetch.ts:47`) | `searchBilling: 'api-key'` with no `DEEPSEEK_API_KEY` → not offered | also requires `URL.canParse(source.baseURL)` for every source (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:95`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/fetch.ts:48`) and positive-integer `count`/`searchRequestsPerSecond` for search only (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:96`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:167`); a `misconfigured` source still counts as present (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:108`), so it is offered and `B15` disables it |
| `B15` | not ready | `ready()` resolves false, so the seam does not dispatch; a token read failure or credential-store failure answers false the same way | `case 'misconfigured': return false` | `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:123` | `deepseek-official` route settings that fail `resolveOfficialOptions` | unreadable sources return false without reading later ones (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:127`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:138`), and loop exhaustion returns false (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:145`); a merely present key counts ready even if malformed (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:137`); wired at `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:177` |

Excluded, with the reason each fails the observability test: the per-second slot wait (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:130`) only delays dispatch and the caller owns the bound through `searchRequestsPerSecond`; `ori_question` inclusion (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:108`) writes only an upstream request field; abort mapping (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:208`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:412`) restates the cancellation the caller itself caused.

## Selection paths

```mermaid
flowchart TD
  E1(["mount plugin: apply(ctx, config)"]) --> P1{"ownBaseURL !== undefined || ownRef !== undefined<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:222"}
  P1 -- "yes" --> B01["B01 own endpoint, own credential"]
  P1 -- "no" --> P2{"own.billing !== 'auto'<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:232"}
  P2 -- "yes" --> B02["B02 explicit account / api-key billing"]
  P2 -- "no" --> P3{"llmProvider === ACCOUNT_PROVIDER<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:233"}
  P3 -- "yes" --> B03["B03 auto: account conversation"]
  P3 -- "no" --> P4{"llmProvider === OFFICIAL_PROVIDER<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:234"}
  P4 -- "yes" --> B04["B04 auto: official conversation"]
  P4 -- "no" --> B05["B05 auto: other conversation (default)"]
  B02 --> P5{"config === undefined<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:268"}
  B03 --> P5
  B04 --> P5
  B05 --> P5
  P5 -- "yes" --> B06["B06 official base + DEEPSEEK_API_KEY"]
  P5 -- "no" --> P6{"catch (error: unknown)<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:271"}
  P6 -- "route resolver threw" --> B07["B07 WEB_PROVIDER_MISCONFIGURED, nothing sent"]
  P6 -- "resolver succeeded" --> R1["route origin + /v1/tools, the route's apiKeyEnv"]
```

```mermaid
flowchart TD
  E2(["search() / fetch() -> dispatchDeepSeekWeb"]) --> P7{"case 'account':<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:318"}
  P7 -- "yes" --> P8{"token !== undefined && token.length > 0<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:321"}
  P8 -- "yes" --> B08["B08 x-dsh-auth-token"]
  P8 -- "no" --> P9{"case 'api-key':<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:327"}
  P7 -- "no" --> P9
  P9 -- "yes" --> P10{"apiKey !== undefined && apiKey.length > 0<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:333"}
  P10 -- "yes" --> B09["B09 Authorization: Bearer"]
  P10 -- "no" --> B10["B10 WEB_PROVIDER_CREDENTIAL_MISSING (default)"]
  P8 -- "no key source left" --> B10
  B08 --> P11{"redirect: 'error'<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:196"}
  B09 --> P11
  P11 -- "target answers a redirect" --> B13["B13 redirect rejected, target never contacted"]
  P11 -- "no redirect" --> P12{"!response.ok<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:217"}
  P12 -- "yes" --> P13{"status === 401 && auth.kind === 'account'<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:239"}
  P13 -- "yes" --> B11["B11 token invalidated, sign-in guidance"]
  P13 -- "no" --> B12["B12 WEB_PROVIDER_ERROR: HTTP status + endpoint (default)"]
  P12 -- "no" --> R2["decode(payload) -> WebSearchResult / WebFetchResult"]
  E3(["available()"]) --> P14{"hasDeepSeekWebCredential(options.auth)<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:94"}
  P14 -- "yes" --> B14["B14 provider offered in the picker"]
  P14 -- "no" --> R3["provider hidden, not selectable"]
  E4(["ready(llmProvider)"]) --> P15{"case 'misconfigured': return false<br/>vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:123"}
  P15 -- "source is misconfigured" --> B15["B15 not ready, the seam does not dispatch"]
  P15 -- "source readable" --> R4["ready: true, dispatch allowed"]
```

## Invariants and traps

- Every credential-bearing request sets `redirect: 'error'`; the rule in `vendor/dsh-harness/packages/web/AGENTS.md` is only satisfied while that option stays on the single `fetch` call — enforced at `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:196`.
- One operation reads one settings snapshot and one credential snapshot: `resolveOptions` runs once at the entry of each `search`/`fetch` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:100`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/fetch.ts:52`), so a mid-operation settings change cannot mix endpoints.
- Sources are ordered, and the first present one wins; a later source is never read once an earlier one is present, misconfigured, or unreadable (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:123`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:127`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:321`). Request failures never fall back to another source — documented at `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:56`.
- `available()` counts a `misconfigured` source as present (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:108`) on purpose: filtering it out would silently drop the picker entry that carries the diagnostic. Readiness, not availability, is the gate (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:123`).
- Empty strings are unset: `nonEmpty` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:380`) and `joinPath` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:351`) mean `searchBaseURL: ''` falls back to the official base instead of producing a bare `/search` endpoint.
- 401 invalidation targets only the exact token that was sent, and its failure must not replace the request error (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:243`).
- `waitToSend` runs after credentials resolve and before `recordRequest` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:187`), so rate-limit waiting counts against the caller's timeout; the bound is per plugin instance, not per account (`vendor/dsh-harness/packages/web/web-deepseek-api/src/search.ts:73`).
- A model route counts as configured only when its loader entry's fiber is `FiberState.ACTIVE` and its `settingsPath` is empty (`vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:368`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/index.ts:370`); a route registered under a preset therefore falls back to `https://api.deepseek.com/v1/tools` — not enforced anywhere else, and it looks like a credential bug.
- `recordRequest` and `apiKeyHeaders` (`vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:90`, `vendor/dsh-harness/packages/web/web-deepseek-api/src/transport.ts:96`) have no production caller in this package — only `tests/` sets them; external importers via the `./src/*` export can still reach them.

## Verify

Run from `vendor/dsh-harness`; the e2e file self-skips without `DEEPSEEK_API_KEY`.

```sh
pnpm vitest run packages/web/web-deepseek-api/tests
pnpm run test:e2e -- packages/web/web-deepseek-api
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (`tests/` and `locale/` carry no manifest).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/web/web-deepseek-api`
<!-- study:end -->
