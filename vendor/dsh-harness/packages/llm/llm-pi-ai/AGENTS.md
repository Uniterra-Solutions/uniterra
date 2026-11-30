# llm-pi-ai

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-llm-pi-ai` is one Cordis plugin that mounts a pi-ai-backed implementation of the Harness LLM seam over a dict of provider *routes*. A caller gets: a registered adapter whose routes, model descriptors (`LlmResolvedModelInfo`, including reasoning efforts and mid-conversation update modes), stream chunks with mapped finish reasons, durable pi-ai replay envelopes, a configurable-provider directory and a model-discovery handler for the settings/Models surface, and login flows for providers pi-ai can sign into. Route facts resolve per call from the optional `llm-pi-ai` settings section and the credential seam, so a changed key/endpoint/model reaches the next request without a restart; a changed route set, retry policy, or display name re-registers the same adapter instance in place.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin mount (`apply`) | `cordis.yml` entry `name: '@deepseek-ai/dsh-llm-pi-ai'` with `config.providers` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:175` |
| Exported adapter (LLM seam) | `llm.registerAdapter(routes, adapter)`; then `adapter.stream(options)` / `adapter.prepareCall(provider, model)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/adapter.ts:403` |
| Event `llm-pi-ai/request-headers` | `ctx.waterfall('llm-pi-ai/request-headers', request, headers, next)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:242` |
| Model discovery | `ctx.llm.registerModelDiscovery(settingsNs, (request, signal) => …)` → `discoverModels` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:305` |
| Configurable-provider directory | `ctx.llm.registerConfigurableProviders(entries)` / `directory.replace(entries)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:280` |
| Exported config schema / resolver | `Config`, `resolveProfiles(providers, validation)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/config.ts:441` |
| Authorization flows | `ctx.authorization.registerFlow({ key: recordKeyFor(providerId), … })` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/login.ts:149` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | dormant mount | no provider route is registered with the LLM seam; the configurable directory still lists the installed catalog, and routes appear once a settings section supplies profiles | `if (routes.length === 0)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:328` | plugin mounted with `providers: {}` | default for the mount; an emptied section returns to it (`registration.replace([])` is never called) |
| `B02` | credential resolves | the request is dispatched with the resolved key (validated by `assertUsableApiKey`); a named-but-unresolved reference instead fails the call with `LlmError` code `MISSING_CREDENTIAL`, and `listModels` returns `[]` (`adapter.ts:353`) | `if (hit !== undefined && hit.length > 0)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:225` | `apiKeyEnv: OPENAI_API_KEY` with `OPENAI_API_KEY` unset | the throw at `index.ts:226` is the default for a named ref; deliberately no fallback to ambient keys |
| `B03` | no credential named | `undefined` reaches pi-ai, which runs its own provider-native ambient discovery (process env, `~/.aws`, ADC) | `if (ref === undefined) return undefined` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:219` | profile with `api: openai-completions` and no `apiKeyEnv` | the only path on which ambient discovery is allowed |
| `B04` | request headers prepared | listener-edited headers reach the pi-ai call after Harness attribution overwrites reserved names; a listener throw fails the call with `REQUEST_HEADERS` before inference I/O, with TypeError details replaced by safe guidance | `const headers = prepare === undefined ? initial : prepare(request, initial)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/adapter.ts:266` | plugin listener sets `x-tenant: acme` raised on the waterfall | attribution applied at `adapter.ts:267`; diagnostic sanitiser at `adapter.ts:240` |
| `B05` | image content refused | the call fails with `UNSUPPORTED_CONTENT` before dispatch: a model that does not declare `image` input, or image history with no attachment service (`adapter.ts:450`), never reaches the provider | `if (containsImage && !model.input.includes('image'))` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/adapter.ts:446` | user message with an image attachment on a text-only catalog model | the gate is the resolved model's `input`, not the route's `defaultInput` |
| `B06` | stale signed thinking omitted | replayed Anthropic assistant messages lose their signed/redacted thinking blocks, so the request survives a rewritten prefix instead of being rejected; `onThinkingOmitted` reports the count at debug level, and the omission repeats on later requests | `message.role === 'assistant' && message.api === PREFIX_BOUND_API && index !== kept` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/prefix-binding.ts:97` | compaction rewrote the system prompt, so the recorded digest no longer matches | also fires when replay state carries no digest (line 98); the open tool round keeps its thinking under `manualThinking` (line 90) |
| `B07` | ordinary completed turn | a `usage` chunk then a `finish` chunk with `{kind: 'stop'}` | `case 'stop':` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:104` | provider returns text and `stopReason: 'stop'` | default arm of the finish switch; an empty completed response becomes `EMPTY_RESPONSE` instead (`stream.ts:107`), and unparseable completed tool arguments throw `MALFORMED_RESPONSE` unless the turn was length-limited (`stream.ts:227`) |
| `B08` | context overflow | the finish chunk carries `kind: 'error'` with `CONTEXT_WINDOW_EXCEEDED_CODE`, from usage above the resolved `contextWindow` or from recognised overflow error text — this is what drives compaction/retry | `if (piAiOverflow \|\| harnessOverflow)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:93` | `stopReason: 'length'` with `usage.totalTokens` above the catalog context window | checked before the stop-reason switch, so it wins over `length`/`error` |
| `B09` | quota exceeded | the finish error's code is `QUOTA_EXCEEDED_CODE`, distinguishing a billing exhaustion from a transient rate limit | `if (isQuotaExceededError(message))` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:52` | provider error text `insufficient_quota` | ladder order `AUTH` → quota → `RATE_LIMIT` → `INVALID_REQUEST` → `SERVER` → `TIMEOUT` → `TRANSPORT` → `PI_AI_ERROR` (`stream.ts:50`–`76`); only a leading `4xx`/`5xx` is trusted as a status (`stream.ts:39`) |
| `B10` | no terminal event | the chunk iterator throws `LlmError` code `STREAM_CLOSED` instead of producing a `finish` chunk | `throw new LlmError('pi-ai event stream ended without done/error', 'STREAM_CLOSED')` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:253` | mock server closes the SSE body after `text_end` | default of the event loop: `done` and `error` both `return`, so only a clean end without either reaches the throw |
| `B11` | replay state absent | the assistant message is sent as provider-neutral history with `api: 'dsh-foreign'`, no signatures, zero usage | `if (source.replayState === undefined) return foreignAssistant(message)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/replay.ts:267` | history produced by `dsh-llm-deepseek` continued on a pi-ai route | unusable state (wrong kind/version/provider/model/block count) degrades the same way via the catch at `replay.ts:273`, after `onReplayDegrade` warns |
| `B12` | catalog discovery, no network | the installed pi-ai catalog's models are returned with their context windows, caps, and modalities; no HTTP request is made | `if (installed.size > 0)` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/discovery.ts:330` | "fetch available models" on a route keyed `deepseek` | default for any route pi-ai ships; it also outranks the draft's `baseURL` |
| `B13` | draft protocol default | a draft that names no `api` is probed as OpenAI Chat Completions at `{baseURL}/models`; a protocol outside the listable set fails with `DISCOVERY_UNSUPPORTED`, and a draft with no `baseURL` with `DISCOVERY_FAILED` | `const api = request.api ?? 'openai-completions'` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/discovery.ts:353` | new route with only a baseURL typed on the Models page | default protocol; unlistable branch `discovery.ts:354`, missing baseURL `discovery.ts:340` |
| `B14` | provider not a catalog route | an installed provider that lists models but none for chat is dropped from the catalog route set, so it is absent from the directory and cannot be a catalog route | `return getBuiltinModels(id).length > 0 \|\| getAllBuiltinModels(id).length === 0` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/catalog.ts:178` | an image-generation-only provider in the installed catalog | a provider that lists no models at all stays a catalog route |
| `B15` | deferred profile resolution | stored route definitions are never rejected wholesale: a route whose catalog cannot be built keeps `catalogError`/`modelErrors` and stays listed and editable, while a settings write is validated strictly first and refused | `'deferred'` | `vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:192` | stored route naming a model the installed catalog dropped | mode default is `validation: 'strict' \| 'deferred' = 'strict'` (`config.ts:443`); writes checked by `assertServiceable` (`index.ts:202`) and `config.ts:526` |

## Selection paths

Request path: mount → adapter → headers, images, thinking, chunk mapping, replay.

```mermaid
flowchart TD
  E2(["adapter.stream(options) / prepareCall"])
  P4{"const headers = prepare === undefined ? initial : prepare(request, initial)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/adapter.ts:266"}
  B04["B04 request headers prepared"]
  P5{"if (containsImage && !model.input.includes('image'))<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/adapter.ts:446"}
  B05["B05 image content refused"]
  P6{"message.role === 'assistant' && message.api === PREFIX_BOUND_API && index !== kept<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/prefix-binding.ts:97"}
  B06["B06 stale signed thinking omitted"]
  E6(["toStreamChunks(event stream)"])
  P7{"case 'stop':<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:104"}
  B07["B07 ordinary completed turn"]
  P8{"if (piAiOverflow || harnessOverflow)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:93"}
  B08["B08 context overflow"]
  P9{"if (isQuotaExceededError(message))<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:52"}
  B09["B09 quota exceeded"]
  P10{"throw new LlmError('pi-ai event stream ended without done/error', 'STREAM_CLOSED')<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/stream.ts:253"}
  B10["B10 no terminal event"]
  E7(["toPiAssistant(assistant history)"])
  P11{"if (source.replayState === undefined) return foreignAssistant(message)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/replay.ts:267"}
  B11["B11 replay state absent"]
  E2 --> P4
  E2 --> P5
  E2 --> P6
  E2 --> E6
  P4 -- "listener throws" --> B04
  P5 -- "yes" --> B05
  P6 -- "digest differs, block is signed" --> B06
  E6 --> P7
  E6 --> P8
  E6 --> P9
  E6 --> P10
  P7 -- "terminal arm" --> B07
  P8 -- "yes" --> B08
  P9 -- "yes" --> B09
  P10 -- "iterable ends with no done/error" --> B10
  E2 --> E7
  E7 --> P11
  P11 -- "yes" --> B11
```

Configuration path: mount, credentials, discovery, directory.

```mermaid
flowchart TD
  E1(["cordis.yml: name '@deepseek-ai/dsh-llm-pi-ai'"])
  P1{"if (routes.length === 0)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:328"}
  B01["B01 dormant mount"]
  P2{"if (ref === undefined) return undefined<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:219"}
  B03["B03 no credential named"]
  P3{"if (hit !== undefined && hit.length > 0)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:225"}
  B02["B02 credential resolves"]
  P15{"'deferred'<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/index.ts:192"}
  B15["B15 deferred profile resolution"]
  E4(["discoverModels(request, signal)"])
  P12{"if (installed.size > 0)<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/discovery.ts:330"}
  B12["B12 catalog discovery, no network"]
  P13{"const api = request.api ?? 'openai-completions'<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/discovery.ts:353"}
  B13["B13 draft protocol default"]
  E5(["registerConfigurableProviders(entries)"])
  P14{"return getBuiltinModels(id).length > 0 || getAllBuiltinModels(id).length === 0<br/>vendor/dsh-harness/packages/llm/llm-pi-ai/src/catalog.ts:178"}
  B14["B14 provider not a catalog route"]
  E1 --> P1
  E1 --> P15
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "key resolves" --> B02
  P15 -- "stored read" --> B15
  E4 --> P12
  E4 --> P13
  P12 -- "yes" --> B12
  P13 -- "no api chosen" --> B13
  E5 --> P14
  P14 -- "no chat model" --> B14
```

## Invariants and traps

- One immutable snapshot per operation, captured before the first `await`; a configuration change builds a *new* `Models` collection so an in-flight call finishes under the one it started with — `adapter.ts:302`–`311`, `adapter.ts:419`–`420`. Reusing a mutated collection would let a request start under one profile and authenticate as another.
- `maxRetries: 0` per adapter call: one adapter call is one SDK attempt, because the agent recovery layer owns visible attempts — `adapter.ts:164`. Raising it multiplies retries the caller already counts.
- A profile naming `apiKeyEnv` must fail loud rather than hand `undefined` to pi-ai — `index.ts:219`–`231`. Removing the throw silently bills an ambient tenant.
- Attribution headers are applied *after* the prompt-header waterfall, so no listener can replace them — `adapter.ts:267`.
- Anthropic thinking binding is digest-chained from a seed; any change to how this package builds the pi-ai context invalidates every recorded digest, so `DIGEST_SEED` must be bumped in the same edit — `prefix-binding.ts:32`, `prefix-binding.ts:12`–`17`.
- Registry and directory swaps are atomic replaces, never dispose-then-register; a conflicting route keeps the previous entries serving and only costs a diagnostic — `index.ts:274`–`285`, `index.ts:318`–`335`.
- `registrationFacts` sorts by provider, so a settings document that merely reorders keys is not a route change — `index.ts:135`.
- Replay blocks are index-aligned with streamed content blocks; validation rejects a count or per-index type mismatch — `replay.ts:202`–`205`. Pruning a content block without its replay entry turns the whole message into foreign history.
- pi-ai flattens failures to `error.message`, so failure codes are text-classified — `stream.ts:41`–`48`. If upstream starts forwarding the original `Error`, classify on `code`/`cause` instead.
- A route's `defaultInput` may not be empty, while a model entry's empty `input` means "ask the next level" — `config.ts:494`, `catalog.ts:65`–`67`. The asymmetry is deliberate; normalising it silently drops the catalog fallback.
- Credential reads answer "nothing stored" without a credentials service, but writes refuse with `NO_CREDENTIAL_STORE` — `auth.ts:145`, `auth.ts:114`. A silent write would report a successful sign-in that stored nothing.
- Wire-compat fields classified `withhold` in the gates are refused on a hand-declared route rather than ignored — `catalog.ts:583`–`588`. Configuring one means the route should name the catalog provider instead.

## Verify

```
pnpm vitest run packages/llm/llm-pi-ai/tests
pnpm run test:e2e -- packages/llm/llm-pi-ai
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds translations, `scripts/gen-provider-data.ts` generates `src/provider-data.generated.ts`, and `tests/` is the package-level suite.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/llm-pi-ai`
<!-- study:end -->
