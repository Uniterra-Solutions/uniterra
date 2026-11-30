# llm-deepseek — DeepSeek Messages adapter

<!-- study:begin -->
## Scope

This package is the DeepSeek Messages provider for the host LLM registry: one `GenerateOptions` request becomes exactly one `POST {baseURL}/v1/messages` whose SSE body is translated into `StreamChunk`s, with retry policy, idle watchdog, and failure codes owned per operation. Around that single request it also owns the caller-visible edges: the validated config → connection resolution, the `/models` listing and the catalog gated from it, the Files API upload/reuse store for image input, and the extension fields a consuming plugin contributes. A caller gets a stream (or a classified `LlmError`), a model catalog and its refusals, an `llm/models-updated` event, and remote file side effects — nothing else.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Provider adapter `DeepSeekAdapter.stream` / `prepareCall` (also backs `resolveModel`, `listModels`, `imageRequestPricing`) | `ctx.llm.registerAdapter([provider], adapter)`, then any `GenerateOptions` request | `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:55` |
| Config resolver `resolveAdapterOptions` | `resolveAdapterOptions(plainOptions(config), environment)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:225` |
| Plugin registration `registerDeepSeekProvider` | `registerDeepSeekProvider(ctx, provider, dependencies)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:44` |
| Listing fetch and decode `requestModelListing` / `parseModelListing` | `requestModelListing(modelListingURL(baseURL), headers, signal)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:182` |
| Catalog `resolveListedCatalog` / `refuseListedModel` | `refuseListedModel(model, catalog.refusals.get(model))` before network I/O | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:172` |
| Listing cache `ModelListingCache.view` / `current` | `await cache.view(settings, signal)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:82` |
| File store `DeepSeekFileStore.ensureUploaded` / `invalidate` / `release` | `files.ensureUploaded(version, connection, policy, signal)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:152` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | files-reference image | image blocks go out as `{"type":"image","source":{"type":"file","file_id":…}}` and `anthropic-beta: files-api-2025-04-14` is added | `if (!inline)` — `inline` starts `false` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:109` | one user message holding a PNG attachment | default for every image request; the beta header is assembled at `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:137` |
| `B02` | inline base64 fallback | the same request is re-serialized with base64 image blocks and no files beta header | `if (!(error instanceof FileResolutionFailure)) throw error` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:113` | Files API refuses the upload (e.g. HTTP 401 from the upload endpoint) | sets `inline = true` then `continue`, so the whole attempt is rebuilt (`vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:114`) |
| `B03` | single stale-id retry | one extra `POST /messages` with re-resolved file ids; a second stale-id answer surfaces as the provider failure | `if (this.used.length === 0 \|\| !providerRejectedFileId(detail)) return false` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-files.ts:136` | provider answers `400` `{"error":{"message":"file … not found"}}` naming an uploaded id | the budget is one: `if (this.retried) return false` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/request-files.ts:141`) |
| `B04` | image budget exceeded | the request fails with `IMAGE_OFFLOAD_REQUIRED` carrying `offloadImages`, before HTTP | `if (offloadImages > 0)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/images.ts:84` | 601 image occurrences in one request (`maxImagesPerRequest` default 600) | `cross: dsh-llm` — the count comes from `requiredImageOffload`; this line only raises |
| `B05` | image input rejected | `UNSUPPORTED_CONTENT` before any HTTP, naming the vision/attachment requirement | `if (model?.inputModalities?.includes('image') !== true \|\| attachments === undefined)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/images.ts:46` | image sent to a catalog entry declared `inputModalities: ['text']` | the role restriction is a second guard: `vendor/dsh-harness/packages/llm/llm-deepseek/src/images.ts:49` |
| `B06` | stream failure class | caller sees `TIMEOUT`, `ABORTED`, or `TRANSPORT` | `if (timeoutOf(watchdog.signal, 'MESSAGES_IDLE') !== undefined)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:77` | provider sends nothing for `streamIdleTimeoutMs` (default five minutes) | default is `TRANSPORT` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:80`); an aborted `options.signal` gives `ABORTED` (`:78`) |
| `B07` | provider error class | one `LlmError` whose `code` is chosen from HTTP status and provider `type` | `if (status === 401 \|\| status === 403 \|\| ['authentication_error', 'permission_error'].includes(type))` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/transport.ts:30` | non-2xx with `{"error":{"type":"permission_error"}}` | default `HTTP_<status>`, and `SERVER` when no status exists (`vendor/dsh-harness/packages/llm/llm-deepseek/src/transport.ts:36`); the same helper classifies in-band `error` events (`vendor/dsh-harness/packages/llm/llm-deepseek/src/sse.ts:25`) |
| `B08` | endpoint resolution | every request of the route targets the resolved root | `config.baseURL ?? environment?.get(BASE_URL_ENV)?.value ?? PUBLIC_BASE_URL` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:311` | no `baseURL` and no `DEEPSEEK_BASE_URL` in the launch environment | default `https://api.deepseek.com/anthropic`; `messagesApiRoot` appends `/v1` unless the path already ends in `/v1` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/messages-api.ts:16`) |
| `B09` | empty discovery | `listModels` resolves `[]` | `this.dependencies.discoverModels?.(provider) ?? []` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:37` | consumer calls `registerDeepSeekProvider` without `discoverModels` | discovery stays provider-owned; the listing cache feeds the consuming plugin, not this method |
| `B10` | listing entry without requirement | the entry is offered when this build knows its id | `if (entry.client_requirements === undefined) return { kind: 'none' }` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:104` | `/models` row `{"id":"deepseek-flash"}` with no `client_requirements` | default requirement; also reached when the field is `null` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:147`) |
| `B11` | unknown listed model | the model is hidden from the selector and `MODEL_UNSUPPORTED` is thrown if it is requested | `return known ? undefined : { kind: 'unsupported' }` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:80` | `/models` lists `deepseek-unknown` with no client requirements | default of the catalog gate; the refusal is recorded in `refusals` and thrown only by `refuseListedModel` |
| `B12` | version gate | `CLIENT_UPGRADE_REQUIRED` naming the required and current versions | `return semver.gte(clientVersion, requirement.version)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:83` | entry declares `min_version: "9.0.0"` while the build is `0.2.2-rc.5` | an unparsable version is a `problems` entry plus `unsupported` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:82`) |
| `B13` | first listing access | the caller waits for the first load, bounded by `modelsTimeoutMs` (default 5 s); later accesses return immediately | `if (this.settledAt === undefined)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:89` | process start, first `view()` with a credential configured | without a credential the view is empty and no request is made (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:88`); a stale listing refreshes in the background at `:90` |
| `B14` | listing failure retention | the last successful listing (badges included) stays published; one warning per failing streak | `if (!this.failing)` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:142` | provider answers 503 once, then recovers | the warning chooses between "bundled catalog" and "previous catalog" (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:143`) |
| `B15` | durable index reuse | no Files API call for the request and `uploaded: false` | `if (cached !== undefined) return { record: cached, uploaded: false }` | `vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:201` | the same image variant is sent again inside its lifetime minus `fileRefreshMarginSeconds` | default when the index has no unexpired mapping: one upload, `uploaded: true` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:243`) |

Excluded (not caller-observable, one reason each): `parseSse` frame/JSON validation (`vendor/dsh-harness/packages/llm/llm-deepseek/src/sse.ts:22`) — a bad frame fails exactly like any other `MALFORMED_RESPONSE`; the `translate` block/delta arm switch (`vendor/dsh-harness/packages/llm/llm-deepseek/src/translate.ts:49`) — every arm emits a `StreamChunk` and unknown kinds are the same `UNSUPPORTED_CONTENT`; badge and capability decode rejections (`vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:91`, `:113`) — they only choose the `problems` text and the model is then refused through `B11`; the request extension collision throw (`vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:36`) — it is one `REQUEST_EXTENSION` failure, no separate caller choice; waiter and generation bookkeeping (`vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:77`, `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:133`) — internal cancellation only.

## Selection paths

```mermaid
flowchart TD
  E1(["DeepSeekAdapter.stream / prepareCall<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:55"])
  P46{"`if (model?.inputModalities?.includes('image') !== true || attachments === undefined)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/images.ts:46"}
  P84{"`if (offloadImages > 0)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/images.ts:84"}
  P109{"`if (!inline)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:109"}
  P113{"`if (!(error instanceof FileResolutionFailure)) throw error`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:113"}
  P77{"`if (timeoutOf(watchdog.signal, 'MESSAGES_IDLE') !== undefined)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:77"}
  P136{"`if (this.used.length === 0 || !providerRejectedFileId(detail)) return false`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/request-files.ts:136"}
  B05["B05 image input rejected"]
  B04["B04 image offload required"]
  B01["B01 files-reference image (default)"]
  B02["B02 inline base64 fallback"]
  B07["B07 provider error class"]
  B06["B06 stream failure class"]
  B03["B03 single stale-id retry"]
  E1 --> P46
  P46 -- "yes" --> B05
  P46 -- "no" --> P84
  P84 -- "yes" --> B04
  P84 -- "no" --> P109
  P109 -- "yes (inline = false)" --> B01
  P109 -- "no (fallback already ran)" --> B02
  B01 -- "upload throws FileResolutionFailure" --> P113
  P113 -- "yes (any other error)" --> P77
  P113 -- "no" --> B02
  B01 -- "HTTP not ok" --> P136
  B02 -- "HTTP not ok" --> P136
  P136 -- "true (first stale-id answer)" --> B03
  P136 -- "false (not a stale-id rejection)" --> B07
  B07 --> P77
  P77 -- "yes (idle deadline)" --> B06
  P77 -- "no: ABORTED / TRANSPORT default" --> B06
```

```mermaid
flowchart TD
  E2(["resolveAdapterOptions(config, environment)<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:225"])
  P311{"`config.baseURL ?? environment?.get(BASE_URL_ENV)?.value ?? PUBLIC_BASE_URL`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:311"}
  B08["B08 public endpoint default"]
  E7(["registerDeepSeekProvider(ctx, provider, dependencies)<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:44"])
  P37{"`this.dependencies.discoverModels?.(provider) ?? []`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:37"}
  B09["B09 empty listModels"]
  E3(["requestModelListing / parseModelListing<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:182"])
  P104{"`if (entry.client_requirements === undefined)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:104"}
  B10["B10 requirement none (default)"]
  P83{"`return semver.gte(clientVersion, requirement.version)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:83"}
  B12["B12 CLIENT_UPGRADE_REQUIRED"]
  P80{"`return known ? undefined : { kind: 'unsupported' }`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listed-catalog.ts:80"}
  B11["B11 MODEL_UNSUPPORTED (default)"]
  E5(["ModelListingCache.view(settings, signal)<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:82"])
  P89{"`if (this.settledAt === undefined)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:89"}
  B13["B13 first access awaits the load"]
  P142{"`if (!this.failing)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/listing-cache.ts:142"}
  B14["B14 last-good listing retained"]
  E6(["DeepSeekFileStore.ensureUploaded(version, connection, policy, signal)<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:152"])
  P201{"`if (cached !== undefined)`<br/>vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:201"}
  B15["B15 durable index reuse"]
  E2 --> P311
  P311 -- "all three absent" --> B08
  E7 --> P37
  P37 -- "discoverModels omitted" --> B09
  E3 --> P104
  P104 -- "yes" --> B10
  P104 -- "no (min-version)" --> P83
  P83 -- "false" --> B12
  P83 -- "true" --> P80
  P104 -- "no (requirement none)" --> P80
  P80 -- "known = false" --> B11
  E5 --> P89
  P89 -- "yes (first access)" --> B13
  P89 -- "load rejects" --> P142
  P142 -- "yes (first failure of the streak)" --> B14
  E6 --> P201
  P201 -- "unexpired mapping found" --> B15
```

## Invariants and traps

- The adapter re-reads `dependencies.options()` per operation, so a settings change reaches the next request without re-registration — `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:56`, contract at `vendor/dsh-harness/packages/llm/llm-deepseek/src/types.ts:47`.
- Only a changed retry policy re-registers the adapter; a changed `baseURL` does not — `vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:88` performs `registration.replace`.
- The stale-file-id retry budget is one per `RequestFiles` instance; a second rejection is returned as data (`false`), not thrown — `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-files.ts:141`.
- A quota-classified upload failure reclaims at most `quotaCleanupBatch` (default 100) harness-owned remote files and retries the upload once; zero deletions rethrow the original error — `vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:230`.
- The loser of a concurrent upload race deletes its own remote file, so quota does not leak — `vendor/dsh-harness/packages/llm/llm-deepseek/src/file-store.ts:236`.
- A stored mapping is reusable only while `expiresAt - now > refreshMarginMs` — `vendor/dsh-harness/packages/llm/llm-deepseek/src/upload-index.ts:108`.
- `thinking: 'disabled'` rejects any configured effort other than `off` at resolve time — `vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:230` — and reduces every selector to the single `off` effort — `vendor/dsh-harness/packages/llm/llm-deepseek/src/model-info.ts:82`.
- Request extension fields are committed only after HTTP 2xx; an acceptance failure is reported through `onExtensionsUnaccepted` and does not fail the request — `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:167`, `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:53`.
- Every transport sets `redirect: 'error'`, so credentials never follow a redirect off the requested origin — `vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:143`, `vendor/dsh-harness/packages/llm/llm-deepseek/src/listing.ts:189`, `vendor/dsh-harness/packages/llm/llm-deepseek/src/files-api.ts:154`.
- `watchdog.next` is drained with a detached `iterator.return(...)` and never awaited — awaiting it re-hangs a settled stream (`vendor/dsh-harness/packages/llm/llm-deepseek/src/adapter.ts:87`). The comment states the rule; no test enforces the await.

## Verify

```
pnpm vitest run packages/llm/llm-deepseek/tests/serialize.spec.ts
pnpm vitest run packages/llm/llm-deepseek/tests
pnpm exec tsc -p packages/llm/llm-deepseek/tsconfig.json --noEmit
```

## Nested package roots

None — this directory is a leaf; `src/` and `tests/` are the only subdirectories and neither owns a separate entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/llm/llm-deepseek`
<!-- study:end -->
