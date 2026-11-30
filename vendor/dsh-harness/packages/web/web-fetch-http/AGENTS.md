# @deepseek-ai/dsh-web-fetch-http

<!-- study:begin -->
## Scope

The anonymous, bounded HTTP(S) fetch backend for the `ctx.web` capability seam: a Cordis function plugin that validates its own config, registers one `WebFetchProvider` under the id `http`, and turns a URL into a `WebFetchResult` (final URL, HTTP status, decoded `html` or `text` body, `truncated` flag) or a coded `WebError`. The plugin owns URL validation, same-origin redirect following, byte/char/time caps, content-type classification and charset decoding; it sends no cookies or credentials, and its `available()` is unconditionally true. A non-2xx response is a result, not an error. HTML-to-markdown rendering and the model-facing `web_fetch` tool belong to `@deepseek-ai/dsh-tool-web`; provider selection, listing and the `web/providers-changed` event belong to `@deepseek-ai/dsh-web` (`vendor/dsh-harness/packages/web/web-fetch-http/README.md:12`, `vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:1-6`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (function plugin: named `name`/`inject`/`Config`/`apply`, no default export) | `cordis.yml` entry `@deepseek-ai/dsh-web-fetch-http`; `ctx.plugin(fetchPlugin, { maxResponseBytes, maxBodyChars, timeoutMs, maxRedirects, userAgent })` | `vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:79` |
| Provider registration into `ctx.web` | `apply()` → `ctx.web.registerFetchProvider(new HttpFetchProvider(limits))`, id `http` | `vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:93` |
| Fetch through the seam | `ctx.web.fetch({ url }, signal?)` selects this provider when it is the only usable fetch backend, or when `fetchProvider: http` is pinned | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:55` |
| Provider readiness | `provider.available()` → always `true` (an anonymous fetcher has no credentials to check) | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:51` |
| Provider picker text | `provider.description` in eight locales (en/zh/ja/es/fr/de/ru/pt) | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:36` |
| Exported policy helpers (public via the `./src/*` export) | `validateFetchUrl`, `parseFetchUrl`, `isSameOrigin`, `classifyContentType`, `parseCharset`, `decoderForCharset`, `WEB_FETCH_MAX_URL_LENGTH` from `@deepseek-ai/dsh-web-fetch-http/src/policy.ts` | `vendor/dsh-harness/packages/web/web-fetch-http/package.json:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config defaults applied (default) | the provider is registered as `http` with 5,000,000 bytes, 100,000 chars, 30,000 ms, 5 hops, `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | `maxResponseBytes: z.number().default(5_000_000),` | `vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:46` | `ctx.plugin(fetchPlugin, {})` — the composition in `vendor/dsh-harness/packages/web/web-fetch-http/README.md:38-41` | **default** for the plugin entry; the sibling defaults are `maxBodyChars` `:47`, `timeoutMs` `:48`, `maxRedirects` `:49`, `userAgent: z.string().default(DEFAULT_USER_AGENT)` `:50` (constant at `:23`) |
| `B02` | unusable limit refuses the plugin load | the plugin fiber rejects; no provider registered, so later `ctx.web.fetch()` reports the seam's own selection failure | `if (!Number.isFinite(value) \|\| value <= 0)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:58` | `{ maxResponseBytes: -1 }` or `{ timeoutMs: 0 }` → `maxResponseBytes must be a positive finite number` | applies to `maxResponseBytes`/`maxBodyChars`/`timeoutMs` (`:82-84`); `timeoutMs` is additionally capped at `:66` (`2_147_483_647`, above which Node coerces the timer to 1 ms) and `maxRedirects` must be a non-negative integer at `:73` — `maxRedirects: 0` is valid, `1.5` is not |
| `B03` | URL rejected before any network hop | throws `WebError` `WEB_INVALID_URL`; no socket opened, no proxy used | `if (input.length > WEB_FETCH_MAX_URL_LENGTH)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:51` | a 2,049-character URL; the exact 2,048-character URL is accepted | the cap is fixed at `WEB_FETCH_MAX_URL_LENGTH = 2048` (`:13`); the same code covers an unparseable URL (`:30-31`) and a non-http(s) scheme (`:33-34`) |
| `B04` | embedded credentials refused | throws `WebError` `WEB_BLOCKED_URL`; the request is never sent | `if (url.username.length > 0 \|\| url.password.length > 0)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:36` | `fetch({ url: 'http://user:pass@127.0.0.1/' })` | also fires for a redirect `Location` carrying credentials, via the re-validation at `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:90` |
| `B05` | provider budget elapsed | throws `WebError` `WEB_FETCH_TIMEOUT`; the request or body read is aborted | `if (timeout !== undefined)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:256` | a server that never responds, `timeoutMs: 50`; also a timeout that fires mid-body-read | budget armed by `deadline(signal, this.limits.timeoutMs, 'WEB_FETCH_TIMEOUT')` at `:60`; checked before the abort arm, so a provider timeout is never reported as `WEB_ABORTED` |
| `B06` | caller or outer deadline cancelled | throws `WebError` `WEB_ABORTED` with the thrown error as `cause` | `if (signal.aborted)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:257` | dispose the tool call while the fetch is in flight | a signal already aborted at entry throws the same code one line into `fetch()` without arming a deadline (`:56`) |
| `B07` | transport or read failure | throws `WebError` `WEB_PROVIDER_ERROR`, message `web fetch failed: …` | `catch (error: unknown)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:121` | `fetch({ url: 'http://127.0.0.1:1/' })` — connection refused | routes through `translateAbortOrNetwork` (`:254-259`), whose precedence is timeout → abort → network; the mid-read catch at `:208` takes the same path. A redirect status with no `Location` is also `WEB_PROVIDER_ERROR`, thrown at `:82` |
| `B08` | redirect budget exhausted | throws `WebError` `WEB_REDIRECT_BLOCKED`, message `exceeded the maximum of <N> redirects`; the over-limit response body is cancelled | `if (redirectsFollowed >= this.limits.maxRedirects)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:73` | `maxRedirects: 2` on an endless 302 chain: 3 requests, then blocked | budget is checked *before* the over-limit target is origin-validated, so an over-limit cross-origin hop reports "exceeded", not "cross-origin"; the cap counts hops, so `maxRedirects: 2` still lands on the third response (`vendor/dsh-harness/packages/web/web-fetch-http/tests/fetch-http.spec.ts:333-346`) |
| `B09` | cross-origin redirect | throws `WebError` `WEB_REDIRECT_BLOCKED`, message `cross-origin redirect to <origin> is not followed automatically; retry against that URL directly`; body cancelled | `if (!isSameOrigin(validatedTarget, currentUrl))` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:91` | `302 Location: https://example.com/` from `http://127.0.0.1:PORT` | same-origin is scheme + hostname + port (`vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:66`); a same-origin target that fails `validateFetchUrl` re-throws its own code (`WEB_BLOCKED_URL`/`WEB_INVALID_URL`) from the catch at `:97` |
| `B10` | response is not a redirect (default) | the response is read in place and returned; `url` is the current hop, `statusCode` is the server's status — a 404 is a result, not an error | `if (isRedirectStatus(response.status))` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:71` | a direct `200 text/plain` → `{ statusCode: 200, truncated: false }`; a `404 text/plain` → `{ statusCode: 404 }` | **default** of `followAndRead`: the guard's true arm is `B08`-`B09`, and redirect statuses are only `301/302/303/307/308` (`:231`). `redirect: 'manual'` at `:120` is what keeps undici from following redirects of its own |
| `B11` | undecodable content type | throws `WebError` `WEB_UNSUPPORTED_CONTENT_TYPE`, message `unsupported content type "<header or unknown>"`; the response body is cancelled before any byte is read | `if (kind === undefined)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:130` | `Content-Type: image/png`, or a 200 with no `Content-Type` at all | classification is `vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:78-83`; the model-facing renderer never sees a binary body |
| `B12` | body kind | `body.kind === 'html'`; other accepted types yield `'text'`, and both carry the capped `content` string | `if (mime === 'text/html' \|\| mime === 'application/xhtml+xml') return 'html'` | `vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:80` | `text/html; charset=gbk,utf-8` → `{ kind: 'html', content }` | the text arm is `mime.startsWith('text/')` `:81` plus `application/json`/`application/xml`/`+json`/`+xml` `:82`; the mime is lower-cased with parameters stripped first (`:79`) |
| `B13` | declared length over the byte cap | throws `WebError` `WEB_FETCH_TOO_LARGE`; the body is cancelled and never decoded | `if (Number.isFinite(length) && length > this.limits.maxResponseBytes)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:177` | `content-length: 999999` with `maxResponseBytes: 10` | only a finite declared `Content-Length` triggers it; an absent or non-numeric header falls through to the streaming cap |
| `B14` | stream grows past the byte cap | result with the first `maxResponseBytes` bytes decoded and `truncated: true`; no error | `if (value.byteLength > remaining)` | `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:199` | `maxResponseBytes: 4` on `abcdefghij` → `abcd`, `truncated: true`; a body of exactly 4 bytes → `truncated: false` | only *dropped* bytes set `truncatedByBytes`, so an exactly-at-cap body is not flagged (`:196-198`); the character cap is a second, independent slice — `decoded.length > this.limits.maxBodyChars` at `:155` — and either one sets `truncated` at `:163` |
| `B15` | malformed charset declaration with a UTF-8 label | body decodes as strict UTF-8: a complete body with invalid UTF-8 rejects `WEB_UNSUPPORTED_CONTENT_TYPE`, while a byte-cap-truncated suffix passes; a declaration without a UTF-8 label throws instead | `if (declared.split(/[\s,]+/).some(isUtf8Label)) return new TextDecoder('utf-8', { fatal: true })` | `vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:112` | `charset=gbk,utf-8` with body `中文` → `中` + `truncated: true` at `maxResponseBytes: 5`; `charset=gb2312,gbk` → `unsupported charset "gb2312,gbk"` | entered from the constructor's catch at `:111`; a single valid label keeps ordinary replacement decoding (`:110`, e.g. `charset=gbk` → `中文`, `charset=utf-8` with `0xE4 0xB8` → `\uFFFD`); the truncated-suffix exemption is `{ stream: decoder.fatal && truncatedByBytes }` at `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:147`, and a strict-mode decode failure becomes `WEB_UNSUPPORTED_CONTENT_TYPE` at `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:148-153` |

## Selection paths

```mermaid
flowchart TD
  E1(["plugin load: ctx.plugin(fetchPlugin, config)"])
  F1["schemastery fills every default<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:46-50"]
  V1{"if (!Number.isFinite(value) || value <= 0)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:58"}
  V1b{"if (!Number.isInteger(value) || value < 0)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:73"}
  B01["B01 config defaults applied, provider 'http' registered"]
  B02["B02 unusable limit: plugin load rejects"]
  E1 --> F1
  F1 --> V1
  V1 -- "true" --> B02
  V1 -- "false" --> V1b
  V1b -- "true" --> B02
  V1b -- "false" --> B01

  E2(["ctx.web.fetch({ url }, signal?)"])
  V2{"if (input.length > WEB_FETCH_MAX_URL_LENGTH)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:51"}
  V3{"if (url.username.length > 0 || url.password.length > 0)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:36"}
  Q1(["requestOnce: GET, redirect manual<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:112"])
  T1{"if (timeout !== undefined)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:256"}
  T2{"if (signal.aborted)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:257"}
  B05["B05 provider budget elapsed: WEB_FETCH_TIMEOUT"]
  B06["B06 caller or outer deadline: WEB_ABORTED"]
  B07["B07 transport or read failure: WEB_PROVIDER_ERROR (default)"]
  V4{"if (isRedirectStatus(response.status))<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:71"}
  V5{"if (redirectsFollowed >= this.limits.maxRedirects)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:73"}
  V6{"if (!isSameOrigin(validatedTarget, currentUrl))<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:91"}
  LOOP["currentUrl = validatedTarget<br/>redirectsFollowed++<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:102-104"]
  B03["B03 URL rejected: WEB_INVALID_URL, no network"]
  B04["B04 credentials: WEB_BLOCKED_URL"]
  B08["B08 redirect budget: WEB_REDIRECT_BLOCKED exceeded"]
  B09["B09 cross-origin: WEB_REDIRECT_BLOCKED"]
  B10["B10 non-redirect response read (default)"]
  E2 --> V2
  V2 -- "true" --> B03
  V2 -- "false" --> V3
  V3 -- "true" --> B04
  V3 -- "false" --> Q1
  Q1 -- "throws" --> T1
  T1 -- "true" --> B05
  T1 -- "false" --> T2
  T2 -- "true" --> B06
  T2 -- "false" --> B07
  Q1 -- "response received" --> V4
  V4 -- "false" --> B10
  V4 -- "true" --> V5
  V5 -- "true" --> B08
  V5 -- "false" --> V6
  V6 -- "true" --> B09
  V6 -- "false" --> LOOP
  LOOP --> V4
  E2 -- "final hop, both outcomes" --> R0(["readBody(response, finalUrl, signal)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:127"])

  V7{"if (kind === undefined)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:130"}
  V8{"catch (error: unknown)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:111"}
  V9{"if (mime === 'text/html' || mime === 'application/xhtml+xml') return 'html'<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:80"}
  V10{"if (Number.isFinite(length) && length > this.limits.maxResponseBytes)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:177"}
  V11{"if (value.byteLength > remaining)<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:199"}
  B11["B11 unsupported content type: WEB_UNSUPPORTED_CONTENT_TYPE"]
  B12["B12 body kind html vs text"]
  B13["B13 declared length over cap: WEB_FETCH_TOO_LARGE"]
  B14["B14 stream past byte cap: truncated true"]
  B15["B15 strict UTF-8 recovery vs unsupported charset"]
  R0 --> V7
  V7 -- "true" --> B11
  V7 -- "false" --> V8
  V8 -- "declaration rejected" --> B15
  V8 -- "declaration decodes" --> V9
  V9 -- "true" --> B12
  V9 -- "false" --> V10
  V10 -- "true" --> B13
  V10 -- "false" --> V11
  V11 -- "true" --> B14
  V11 -- "false" --> X1["decode, slice to maxBodyChars<br/>vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:147-163"]
  X1 --> B10
```

## Invariants and traps

- **Registration is an effect of the web service, not of `apply`.** `apply()` calls `ctx.web.registerFetchProvider` directly (`vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:93`); the service wraps it in `ctx.effect` (`vendor/dsh-harness/packages/web/web/src/index.ts:155-162`), so disposing this plugin's fiber unregisters the provider and `ctx.web.fetch` then fails `WEB_PROVIDER_CONFIGURED_MISSING` (`vendor/dsh-harness/packages/web/web-fetch-http/tests/fetch-http.spec.ts:497-506`). Do not add a second `ctx.effect` around it.
- **The id `http` is a registry key, so two instances cannot coexist** — the second registration throws `WEB_DUPLICATE_PROVIDER` (`vendor/dsh-harness/packages/web/web/src/index.ts:151-153`); the plugin's stable id is `vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:30`.
- **The redirect budget is checked before the hop's target is validated** (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:72-84`), which is what makes an over-limit cross-origin hop report "exceeded" rather than "cross-origin". Swapping those two blocks changes the observable message and the request count.
- **`redirect: 'manual'` is the redirect policy.** undici must never follow a redirect itself (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:120`); every hop is re-validated with `validateFetchUrl` at `:90` so the same-origin check cannot be bypassed with credentials, a non-http(s) scheme, or an over-long URL.
- **Every error path cancels the response body before throwing** (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:74`, `:81`, `:98`, `:131`, `:140`) so a streaming or `Connection: keep-alive` socket is released; adding a throw without the `cancel()` leaks it.
- **Only dropped bytes count as byte truncation.** A chunk exactly filling the remaining capacity keeps all its bytes and the loop keeps reading to observe EOF (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:195-207`), so an exactly-at-cap body is `truncated: false` and still passes the strict UTF-8 EOF check.
- **Strict-UTF-8 stream mode is conditional on a real byte cut**: `decoder.decode(bytes, { stream: decoder.fatal && truncatedByBytes })` (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:147`). Making `stream` unconditional would silently accept invalid UTF-8 in a complete body; making it always false would fail the truncation cases in `vendor/dsh-harness/packages/web/web-fetch-http/tests/fetch-http.spec.ts:253-276`.
- **No destination-address policy.** Nothing in `policy.ts` rejects loopback, private or metadata addresses (`vendor/dsh-harness/packages/web/web-fetch-http/src/policy.ts:26-40`), and `vendor/dsh-harness/packages/web/web-fetch-http/tests/fetch-http.spec.ts:404-408` asserts they are fetched; confining destinations is a `tools/pre-execute` or network concern (`vendor/dsh-harness/packages/web/web-fetch-http/README.md:135`).
- **The `User-Agent` is an explicit product agent, never a browser disguise** (`vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:23`), and the `accept` header is fixed in code (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:113-116`) — a deployment cannot change either except through `userAgent`.
- **undici is imported lazily inside the request** (`vendor/dsh-harness/packages/web/web-fetch-http/src/provider.ts:119`) to keep the Node transport out of browser-worker startup; a top-level import would re-introduce that cost.
- **`assertPositiveFinite` runs after schemastery has filled defaults** (`vendor/dsh-harness/packages/web/web-fetch-http/src/index.ts:80-85`), so it only rejects explicit values; deleting the validators lets `maxResponseBytes: -1` build a provider whose every read truncates to nothing.

## Verify

Read-only study — none of these were run.

```sh
cd vendor/dsh-harness
pnpm run test -- packages/web/web-fetch-http      # both specs: fetch-http.spec.ts, proxy.spec.ts
pnpm run typecheck                                # aggregate typecheck
sed -n '199p' packages/web/web-fetch-http/src/provider.ts   # per-row citation spot check
```

The proxy spec is the only place that proves the process-wide dispatcher policy still applies (`vendor/dsh-harness/packages/web/web-fetch-http/tests/proxy.spec.ts:72-79`) and that a cross-origin redirect stays blocked on the proxied path (`:91-102`).

## Nested package roots

None — this directory is a leaf. `src/` holds three files (`index.ts`, `provider.ts`, `policy.ts`) and owns no entry point below the package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/web/web-fetch-http`
<!-- study:end -->
