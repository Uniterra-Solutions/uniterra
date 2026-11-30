# webhook-github

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-webhook-github` is the signed GitHub ingress for the provider-neutral webhook runtime. A deployment
that loads this Cordis function plugin gets one exact HTTP route on the injected `ctx.webServer`: `POST` of an
`application/json` body that is bounded by `maxBodyBytes`, checked against `X-Hub-Signature-256` with the credential
named by `secretEnv`, parsed into one lossless JSON object, and handed to `ctx.webhookRuntime.dispatch()` before the
request is answered `202`. The adapter contributes no prompt, tool schema, or Session; which rule matches the
`github` delivery — and whether any Session starts — belongs to `dsh-webhook` and the consuming rule
(`vendor/dsh-harness/packages/experimental/webhook-github/README.md:52`). Intake of bytes lives in
`vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts`, HTTP and authentication decisions in
`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts`, the plugin and its config in
`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts`; the types module there is type-only and merges
`GitHubWebhookEvent` into `WebhookEventMap`
(`vendor/dsh-harness/packages/experimental/webhook-github/src/types.ts:16`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `webhook-github` | `cordis.yml` entry named `@deepseek-ai/dsh-webhook-github` with `source`, `path`, `secretEnv`, `maxBodyBytes` | `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:47` |
| HTTP `POST {path}` exact route | `POST /github` with `content-type: application/json`, `X-Hub-Signature-256`, `X-GitHub-Delivery`, `X-GitHub-Event` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:82` |

`inject = ['webServer', 'webhookRuntime', 'credentials']`
(`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:14`) means the plugin stays unapplied until all
three services exist; the example overlay mounts a second `dsh-host-webserver` for the route
(`vendor/dsh-harness/packages/experimental/webhook-github/examples/github-review/cordis.yml:23`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | source rejected | plugin load throws `webhook-github source must be a non-empty trimmed string`; no route is registered | `config.source.trim() !== config.source \|\| config.source === ''` | `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:37` | `source: ' primary'` or `source: ''` | load-time: Schemastery only requires a non-empty string (`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:29`), trimming is this check's job |
| `B02` | path rejected | plugin load throws `webhook-github path must be an absolute non-root pathname without a trailing slash, query, or fragment`; no route is registered | `!config.path.startsWith('/') \|\| config.path === '/' \|\| config.path.endsWith('/')` | `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:40` | `path: '/github/'`, `path: 'github'`, `path: '/'` | `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:41` extends the same check with `config.path.includes('?') \|\| config.path.includes('#')` |
| `B03` | exact route registered | one `kind: 'exact'` route at `path` answers with the adapter handler, and is removed when the plugin fiber is disposed | `ctx.webServer.register(route)` | `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:59` | `path: '/github'`, `source: 'primary'`, `maxBodyBytes: 1024` | default of the plugin entry point, reached when neither config assertion at `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:37` or `vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:40` throws; `ctx.effect` (`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:58`) keeps HMR disposal honest (`vendor/dsh-harness/packages/experimental/webhook-github/tests/config.spec.ts:31`) |
| `B04` | non-POST | `405` with `allow: POST`, empty body; content type and body are never read | `request.method !== 'POST'` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:84` | `GET /github` | first decision in the handler, before content type and the body read |
| `B05` | non-JSON content type | `415` `content type must be application/json`; body never read | `!isJsonContentType(request.headers['content-type'])` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:88` | `content-type: text/plain`; `application/json; boundary=x`; a missing header | accepted: `application/json` with no parameter or exactly `charset=utf-8`, decided at `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:39` and `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:41` |
| `B06` | required header rejected | `400` `missing <name> header` for a duplicated, absent, or blank header | `values?.length !== 1 \|\| value === undefined \|\| value.trim() === ''` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:28` | two `X-GitHub-Event` values; empty `X-GitHub-Delivery` | the three names are checked in order at `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:92`, `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:93`, `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:94`; duplicate headers are rejected, not merged |
| `B07` | declared length rejected | `400` `invalid Content-Length` for a non-decimal header, `413` `request body is too large` for a length that is not a safe integer | `!/^(0\|[1-9]\d*)$/.test(value)` | `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:21` | `Content-Length: 01` gives `400`; `Content-Length: 999999999999999999999` gives `413` | the `413` arm is the second predicate at `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:25`; an absent header is the accepted path (`vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:20`) |
| `B08` | declared body over cap | `413` `request body is too large`; body is never read and the socket is drained with `request.resume()` | `declared !== undefined && declared > maxBodyBytes` | `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:41` | `maxBodyBytes: 2` with `Content-Length: 3` | cap comes from the required `maxBodyBytes` config (`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:32`, integer, `min(1)`) |
| `B09` | streamed body over cap | `413` at the first byte past the cap; connection stays usable and the stream is resumed | `size > maxBodyBytes` | `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:52` | chunked body `['ab', 'c']` with `maxBodyBytes: 2` | same `maxBodyBytes` key as `B08`; this is what catches a missing or lying `Content-Length` (`vendor/dsh-harness/packages/experimental/webhook-github/tests/handler.spec.ts:222`) |
| `B10` | body unreadable | `400` `request body was aborted` for a mid-stream error or an incomplete request, `400` `request body is not valid UTF-8` for a complete but undecodable body | `!request.complete` | `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:62` | socket error before EOF; a lone `0xff` byte under a valid signature | a stream error is normalized at `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:59`, UTF-8 at `vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:64`; nothing is retried, the sender must resend |
| `B11` | secret unavailable | `503` `GitHub webhook secret is unavailable`; no verification and no dispatch | `credential === undefined \|\| credential.value === ''` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:96` | `secretEnv` names a credential the profile does not hold | cross: `dsh-credentials`; resolve happens per request (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:95`), so rotation affects the next delivery; a thrown resolve reaches the outer catch and answers `503` `webhook ingress is unavailable` (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:127`) |
| `B12` | invalid signature | `401` `invalid webhook signature`, before any JSON parsing or dispatch | `!verified` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:105` | `x-hub-signature-256: sha256=bad`; a delivery signed with the pre-rotation secret | Octokit's throw is swallowed at `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:102` and leaves `verified` false, so both failure flavours answer the same `401` |
| `B13` | payload rejected | `400` for non-JSON (`request body is not valid JSON`), a non-object or array (`GitHub webhook payload must be a JSON object`), or non-lossless JSON (`GitHub webhook payload is not lossless JSON`) | `parsed === null \|\| typeof parsed !== 'object' \|\| Array.isArray(parsed)` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:64` | body `[]`; body `{"value":1e400}`; body `{` | only reachable after `B12` passes; parse failure at `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:62`, non-lossless snapshot at `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:68` |
| `B14` | dispatch threw | `503` `webhook runtime is unavailable`; the delivery is not delivered and the caller must retry | `throw new WebhookHttpError(503, 'webhook runtime is unavailable')` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:118` | `webhookRuntime.dispatch` throws mid-shutdown | cross: `dsh-webhook` owns `dispatch`, which is sync and void (`vendor/dsh-harness/packages/experimental/webhook/src/index.ts:126`) |
| `B15` | dispatched | `202` with an empty body after in-memory dispatch; no claim that a rule matched or a Session started | `respond(response, 202)` | `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:120` | a signed `pull_request` body of 60 bytes with `maxBodyBytes: 1024` | default of the HTTP entry point; the handler answers before rule settlement, so a rule failure is not visible here (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:76`) |

Excluded, because the caller cannot observe them: the `snapshotJsonValue` detach (pure copy), the `logger.warn` calls
(logging only, `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:117` and
`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:126`), and the `Buffer.isBuffer(raw)`
chunk-type guard (`vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:50`) which accepts both shapes
identically.

## Selection paths

```mermaid
flowchart TD
  EP1(["cordis.yml: '@deepseek-ai/dsh-webhook-github'"])
  P1{"config.source.trim() !== config.source || config.source === ''<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:37"}
  P2{"!config.path.startsWith('/') || config.path === '/' || config.path.endsWith('/')<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:40"}
  B01["B01 source rejected"]
  B02["B02 path rejected"]
  B03["B03 exact route registered"]
  EP1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03

  EP2(["POST the configured exact path"])
  M{"request.method !== 'POST'<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:84"}
  CT{"!isJsonContentType(request.headers['content-type'])<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:88"}
  LEN{"!/^(0|[1-9]\d*)$/.test(value)<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:21"}
  CAP{"declared !== undefined && declared > maxBodyBytes<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:41"}
  STR{"size > maxBodyBytes<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:52"}
  IO{"!request.complete<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:62"}
  HDR{"values?.length !== 1 || value === undefined || value.trim() === ''<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:28"}
  SEC{"credential === undefined || credential.value === ''<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:96"}
  SIG{"!verified<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:105"}
  PAY{"parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:64"}
  DISP{"WebhookHttpError(503, 'webhook runtime is unavailable')<br/>vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:118"}
  B04["B04 non-POST 405"]
  B05["B05 non-JSON content type 415"]
  B06["B06 required header rejected 400"]
  B07["B07 declared length rejected 400 or 413"]
  B08["B08 declared body over cap 413"]
  B09["B09 streamed body over cap 413"]
  B10["B10 body unreadable 400"]
  B11["B11 secret unavailable 503"]
  B12["B12 invalid signature 401"]
  B13["B13 payload rejected 400"]
  B14["B14 dispatch threw 503"]
  B15["B15 dispatched 202 (default)"]
  EP2 --> M
  M -- "yes" --> B04
  M -- "no" --> CT
  CT -- "no" --> B05
  CT -- "yes" --> LEN
  LEN -- "malformed or unsafe integer" --> B07
  LEN -- "decimal" --> CAP
  CAP -- "declared over cap" --> B08
  CAP -- "within cap" --> STR
  STR -- "streamed over cap" --> B09
  STR -- "within cap" --> IO
  IO -- "aborted or invalid UTF-8" --> B10
  IO -- "complete UTF-8" --> HDR
  HDR -- "invalid" --> B06
  HDR -- "one non-empty value" --> SEC
  SEC -- "yes" --> B11
  SEC -- "no" --> SIG
  SIG -- "invalid" --> B12
  SIG -- "valid" --> PAY
  PAY -- "rejected" --> B13
  PAY -- "lossless object" --> DISP
  DISP -- "throws" --> B14
  DISP -- "dispatches" --> B15
```

## Invariants and traps

- Decision order is method, content type, bounded body, three headers, credential, signature, JSON. The signature is
  checked over the raw bytes before any parse
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:101` precedes
  `vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:106`); moving `parsePayload` earlier hands
  unauthenticated bodies to a parser.
- The cap is enforced twice, on the declared length
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:41`) and on streamed bytes
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/body.ts:52`). Deleting either leaves the other
  bypassable — a request with no `Content-Length` reaches only the second.
- Exactly one response is written. Every pre-`202` failure throws `WebhookHttpError` and the single outer catch
  responds (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:121`); adding a direct
  `response.end()` inside the `try` risks `ERR_HTTP_HEADERS_SENT`, and the outer catch answers any
  non-`WebhookHttpError` (for example a throwing `credentials.resolve`) with `503` `webhook ingress is unavailable`
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:127`).
- Header presence reads `headersDistinct` and requires exactly one value
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:26`), so a duplicated authenticated header
  is a `400` rather than a silently chosen first value.
- Messages are caller-safe by construction: no signature, secret, or body fragment is ever interpolated into a
  response or the warning (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:126`); the Octokit
  error is discarded deliberately (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:102`).
- The credential *reference* is built once at load
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/index.ts:54`) while the secret *value* is resolved per
  request (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:95`); caching the value would
  silently defeat rotation.
- `202` is emitted before rule settlement
  (`vendor/dsh-harness/packages/experimental/webhook-github/src/handler.ts:120`), so a rule that fails or creates no
  Session is invisible to GitHub — retries only happen for transport or `5xx` failures.
- Not enforced: event-specific payload fields are never validated here, and `B13` accepts any top-level JSON object,
  so `payload: {}` under a valid signature dispatches successfully.

## Verify

```sh
pnpm vitest run packages/experimental/webhook-github
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `examples/github-review/` is a configuration
overlay plus one rule module (no `package.json`), and `locale/*.json` carry no runtime branch.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/webhook-github`
<!-- study:end -->
