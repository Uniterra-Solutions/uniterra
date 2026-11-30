# @deepseek-ai/dsh-llm (`packages/llm/llm`)

<!-- study:begin -->
## Scope

The provider-neutral LLM service and its wire vocabulary. `ctx.llm` is an adapter registry (provider route →
`LlmAdapter`) plus one streaming call path that every model request in the harness passes through:
registration, exact-model resolution, call-config defaulting and validation, image/file/tool projection,
`llm/stream` waterfall interception, adapter dispatch, and the conversion of an adapter throw into a terminal
`finish` chunk. Callers are adapters (`llm-deepseek`, `llm-pi-ai`, …), the agent loop, compaction, the token
meter, and GUI settings surfaces; they get chunk streams, resolved model metadata, typed `LlmError` codes, and
frozen messages — never provider wire detail.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service stream | `ctx.llm.stream(options)` → `AsyncIterable<StreamChunk>` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1185` |
| waterfall event | `ctx.on('llm/stream', (options, next) => ...)`; must call `next()` to reach the adapter | `vendor/dsh-harness/packages/llm/llm/src/index.ts:76` |
| prepared call | `await ctx.llm.prepareCall(config, signal?, configure?)` → `{ config, retryPolicy, stream }` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:975` |
| config resolution | `await ctx.llm.resolveCallConfig(config)` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:913` |
| adapter registration | `ctx.llm.registerAdapter(['deepseek'], adapter)` → disposer + `replace(providers)` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:416` |
| provider directory | `ctx.llm.registerConfigurableProviders(entries)` / `ctx.llm.listConfigurableProviders()` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:510` |
| model discovery | `ctx.llm.registerModelDiscovery(ns, discover)` / `ctx.llm.discoverModels(ns, request, signal)` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:616` |
| route inspection | `ctx.llm.listProviders()` / `ctx.llm.listModels(provider)` / `ctx.llm.resolveModelInfo(provider, model)` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:733` |
| retry policy read | `ctx.llm.providerRetryPolicy(provider)` → `ResolvedRetryPolicy` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:683` |
| chunk assembly | `new BlockAssembler().push(chunk)`, then `blocks()` / `message(source)` / `interruptedBlocks()` | `vendor/dsh-harness/packages/llm/llm/src/assembler.ts:49` |
| tool projection | `projectToolUpdates(messages, tools, toolUpdate, history)` | `vendor/dsh-harness/packages/llm/llm/src/content.ts:439` |
| image budget | `requiredImageOffload(messages, budget, versionBytes)` → count | `vendor/dsh-harness/packages/llm/llm/src/content.ts:319` |
| retry policy resolution | `resolveRetryPolicy(config, 'llm: provider "x" retryPolicy')` | `vendor/dsh-harness/packages/llm/llm/src/retry-policy.ts:155` |
| key admission | `assertUsableApiKey(raw, pkg, ref)` (adapters, before any `fetch`) | `vendor/dsh-harness/packages/llm/llm/src/index.ts:166` |
| attribution | `attributionHeaders(identity?)` → `{'user-agent': ...}` | `vendor/dsh-harness/packages/llm/llm/src/attribution.ts:86` |
| durable stream replay | `expandAssistantStream(records)` → exact timed chunks | `vendor/dsh-harness/packages/llm/llm/src/assistant-stream.ts:202` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default chunk pass-through | each adapter chunk is yielded to the caller unchanged, in stream order, after the waterfall returns | `yield item.value` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1164` | `ctx.llm.stream({ provider: 'deepseek', model: 'deepseek-chat', messages })` with no listener short-circuiting | default path; the `yield` sits outside the adapter `try` on purpose (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1162-1164`) |
| `B02` | unregistered provider | one terminal chunk `{ type: 'finish', reason: { kind: 'error', failure: { code: 'NO_ADAPTER' } } }`; nothing is thrown | `if (!registration) throw new LlmError(\`no adapter registered for provider "${provider}"\`, 'NO_ADAPTER')` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1037` | `ctx.llm.stream({ provider: 'missing', ... })` | the throw is caught at `vendor/dsh-harness/packages/llm/llm/src/index.ts:1139` and converted at `:1203`; `listModels`, `resolveModelInfo`, `providerRetryPolicy`, `imageRequestTarget` call the same `registration()` and *do* throw `NO_ADAPTER` |
| `B03` | terminal failure chunk | the stream ends with a `finish` chunk whose `reason.kind` is `aborted` when the request signal aborted or the code is `ABORTED`, otherwise `error`; both carry a frozen `LlmFailure` | `signal?.aborted \|\| failure.code === 'ABORTED'` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1207` | adapter throws `new LlmError('slow down', 'RATE_LIMIT')` → `{ kind: 'error', failure: { code: 'RATE_LIMIT' } }` | `normalizeLlmFailure` copies a foreign `failure` own-property only when its `code` equals the error's own `code` (`vendor/dsh-harness/packages/llm/llm/src/adapter-failure.ts:24`); a third-party SDK code degrades to `UNKNOWN` (`:107`) |
| `B04` | files projected to handle text | every `file` block is replaced by `[File "name" (N bytes, sha256:…) …]` text before dispatch, on every route | `projectedMessages.some(message => contentHasFile(message.content))` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1117` | history containing one uploaded file → adapter receives a `text` block, no `file` block | files are never dispatched natively (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1115`); an unresolvable reference degrades to the no-path handle (`:1066`, text at `vendor/dsh-harness/packages/llm/llm/src/content.ts:155`) |
| `B05` | images projected for a text model | each `image` block becomes `[image omitted because this model accepts text only; attachment sha256:…]` | `!modelInfo.inputModalities.includes('image')` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1121` | model resolving `inputModalities: ['text']` with an image in history | whole guard also needs `modelInfo.inputModalities !== undefined` (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1120`), so a route that declares nothing keeps images; placeholder at `vendor/dsh-harness/packages/llm/llm/src/content.ts:77` |
| `B06` | replay state scoped to its adapter | an assistant message whose `source.replayState` came from another adapter instance dispatches without `replayState`; same-instance history keeps it | `if (this.adapters.get(source.provider)?.adapter === adapter) return message` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1047` | hot-swapped adapter instance replaying a history logged by the previous instance | strip at `vendor/dsh-harness/packages/llm/llm/src/index.ts:1048`, applied just before dispatch (`:1137`) |
| `B07` | prepared call dispatched once | a second `stream()` on the same `PreparedLlmCall` throws `INVALID_PREPARED_CALL`; so does a first call whose call-config fields changed | `if (dispatched) {` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:1015` | `const p = await ctx.llm.prepareCall(cfg); p.stream(o); p.stream(o)` | mismatch guard at `vendor/dsh-harness/packages/llm/llm/src/index.ts:1018`, re-checked at dispatch (`:1104`); `configure` runs once before defaults (`:986`) |
| `B08` | unsupported reasoning effort | `prepareCall`/`resolveCallConfig` rejects with `UNSUPPORTED_REASONING_EFFORT` before provider I/O; no clamping or aliasing | `if (!reasoning.efforts.some(effort => effort.id === effective)) {` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:947` | `reasoningEffort: 'high'` on a model declaring `['low', 'medium']` | `effective` is `requested ?? reasoning.defaultEffort` (`:945`); a route with no reasoning metadata rejects a requested effort at `:938` with the same code |
| `B09` | default effort materialized | resolved config carries the model's `defaultEffort` and `adapterDefaults.reasoningEffort === true` | `if (requested !== effective) resolvedConfig = { ...defaulted, reasoningEffort: effective }` | `vendor/dsh-harness/packages/llm/llm/src/index.ts:953` | omitted `reasoningEffort` on a model with `defaultEffort: 'medium'` → `config.reasoningEffort === 'medium'` | same mechanism for `maxTokens` (`vendor/dsh-harness/packages/llm/llm/src/index.ts:931`, flag at `:995-1002`); callback sees controls *before* defaults (`:988`) |
| `B10` | route without tool updates | complete current tool list with `deferLoading` stripped, and no `tool-addition`/`tool-removal` developer messages | `if (toolUpdate === undefined) {` | `vendor/dsh-harness/packages/llm/llm/src/content.ts:445` | adapter whose resolved model omits `toolUpdate` | two further fallbacks to the same output: no `history` (`vendor/dsh-harness/packages/llm/llm/src/content.ts:454`) and an auxiliary prefix missing an update message (`:459`) |
| `B11` | addition-only route drops removals | `tool-removal` blocks are filtered out of developer messages and never deactivate a tool; additions to an empty set rebase the declaration list | `if (toolUpdate !== 'in-history') return false` | `vendor/dsh-harness/packages/llm/llm/src/content.ts:489` | `toolUpdate: 'addition-only'` route receiving a `tool-removal` block | rebase at `vendor/dsh-harness/packages/llm/llm/src/content.ts:464`; an addition for an already-offered or undeclared tool is dropped (`:484`) |
| `B12` | max-token truncation drops tool calls | `blocks()`/`message()` omit every `tool-call` block and the replay envelope prunes the matching entries | `const kept = this.finish.kind === 'max-tokens'` | `vendor/dsh-harness/packages/llm/llm/src/assembler.ts:137` | stream ending `{ kind: 'max-tokens' }` after a partial tool call | block entries only: an envelope whose length does not match is discarded whole (`vendor/dsh-harness/packages/llm/llm/src/assembler.ts:143`); a finish-less stream reports `{ kind: 'stop' }` (`:188`) |
| `B13` | request fits the image budget | `requiredImageOffload` returns `0` and no `IMAGE_OFFLOAD_REQUIRED` is raised | `if (excessCount === 0 && excessBytes === 0) return 0` | `vendor/dsh-harness/packages/llm/llm/src/content.ts:292` | two images against `maxImages: 2` | default outcome; the overrun half of the same function returns the leading count a route reports as `failure.offloadImages` (`vendor/dsh-harness/packages/llm/llm/src/content.ts:306`), with `representation: 'base64'` multiplying by encoded length (`:329`) |
| `B14` | retry policy default | `providerRetryPolicy` returns `{ mode: 'normal', maxRetries: 5, retryableCodes: ['EMPTY_RESPONSE','RATE_LIMIT','SERVER','TIMEOUT','TRANSPORT'], backoff: { initialDelayMs: 500, maxDelayMs: 10000, jitterRatio: 0.1 } }` | `if (config === undefined) {` | `vendor/dsh-harness/packages/llm/llm/src/retry-policy.ts:159` | adapter whose `providerRetryPolicy()` returns `undefined` | defaults at `vendor/dsh-harness/packages/llm/llm/src/retry-policy.ts:15-25`; `case 'always'` (`:192`) drops `maxRetries`/`retryableCodes` and retries every failure; unknown keys and `initialDelayMs > maxDelayMs` throw (`:123`, `:139`) |
| `B15` | interrupted prefix keeps text only | `interruptedBlocks()` returns closed and open text/reasoning blocks with non-whitespace content; tool calls and open unknown blocks are omitted | `if (type !== 'text' && type !== 'reasoning') return undefined` | `vendor/dsh-harness/packages/llm/llm/src/assembler.ts:174` | cancellation after a text delta and a partial tool call → one `text` block, no `tool-call` | content filter at `vendor/dsh-harness/packages/llm/llm/src/assembler.ts:177`; a tool call is omitted because interruption precedes dispatch, so no result could exist |

Conditionals deliberately not given a row: `if (requested !== undefined)`
(`vendor/dsh-harness/packages/llm/llm/src/index.ts:938`) is `B08`'s no-metadata twin (same code, same
outcome); the missing-history and missing-update-message fallbacks
(`vendor/dsh-harness/packages/llm/llm/src/content.ts:454`, `:459`) produce exactly `B10`'s output; the
dispatch-time config re-check (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1104`) is `B07` repeated
inside the stream; `item.done` (`:1158`) only ends a stream that already succeeded; the per-listener
`try`/`catch` in `emitAdaptersUpdated` (`:386-399`) changes only whether a broken topology listener is
logged, not which routes commit; and the registration validators — `providers.length === 0`
(`:424`), `unique.has(provider)` (`:457`), `released` (`:439`), directory/discovery equivalents
(`:524`, `:530`, `:592`, `:595`) — all share one observable: the call throws a coded `LlmError` and the
registry is left exactly as it was.

## Selection paths

`stream()` is one call that resolves, projects, dispatches, and iterates; a path below is the conjunction
that decides one observable outcome, not an exclusive arm of a router. `prepareCall()` reuses the same
projection and dispatch chain after `B07`'s guard.

```mermaid
flowchart TD
  E1(["ctx.llm.stream(options)"])
  E2(["await ctx.llm.prepareCall(config)"])
  E3(["projectToolUpdates(messages, tools, toolUpdate, history)"])
  E4(["requiredImageOffload(messages, budget, versionBytes)"])
  E5(["resolveRetryPolicy(config, path)"])
  E6(["assembler.interruptedBlocks()"])
  P0{"if (!registration)<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1037"}
  P1{"projectedMessages.some(message => contentHasFile(message.content))<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1117"}
  P2{"!modelInfo.inputModalities.includes('image')<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1121"}
  P3{"this.adapters.get(source.provider)?.adapter === adapter<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1047"}
  D1{{"dispatch(projectedOptions)<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1137"}}
  P4{"dispatch or iterator.next() threw<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1153"}
  P5{"signal?.aborted || failure.code === 'ABORTED'<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1207"}
  P6{"if (dispatched)<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1015"}
  P7{"if (!reasoning.efforts.some(effort => effort.id === effective))<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:947"}
  P8{"if (requested !== effective)<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:953"}
  P9{"if (toolUpdate === undefined)<br/>vendor/dsh-harness/packages/llm/llm/src/content.ts:445"}
  P10{"if (toolUpdate !== 'in-history') return false<br/>vendor/dsh-harness/packages/llm/llm/src/content.ts:489"}
  P11{"const kept = this.finish.kind === 'max-tokens'<br/>vendor/dsh-harness/packages/llm/llm/src/assembler.ts:137"}
  P12{"if (excessCount === 0 && excessBytes === 0) return 0<br/>vendor/dsh-harness/packages/llm/llm/src/content.ts:292"}
  P13{"if (config === undefined)<br/>vendor/dsh-harness/packages/llm/llm/src/retry-policy.ts:159"}
  P14{"if (type !== 'text' && type !== 'reasoning') return undefined<br/>vendor/dsh-harness/packages/llm/llm/src/assembler.ts:174"}
  B01["B01 default: chunks pass through verbatim"]
  B02["B02 terminal NO_ADAPTER error chunk"]
  B03["B03 terminal aborted/error finish chunk"]
  B04["B04 file blocks replaced by handle text"]
  B05["B05 image blocks replaced by text-only placeholder"]
  B06["B06 replayState dropped for a foreign adapter"]
  B07["B07 second dispatch throws INVALID_PREPARED_CALL"]
  B08["B08 UNSUPPORTED_REASONING_EFFORT before I/O"]
  B09["B09 defaultEffort materialized into config"]
  B10["B10 complete declaration list, no update messages"]
  B11["B11 tool-removal block dropped"]
  B12["B12 tool-call blocks dropped from blocks()"]
  B13["B13 zero images offloaded"]
  B14["B14 normal/5/500ms default policy"]
  B15["B15 interrupted prefix carries text only"]
  X3(["positive count → failure.offloadImages<br/>vendor/dsh-harness/packages/llm/llm/src/content.ts:306"])
  X6(["removal deactivates the tool<br/>vendor/dsh-harness/packages/llm/llm/src/content.ts:490"])
  X9(["stream ends without a failure chunk<br/>vendor/dsh-harness/packages/llm/llm/src/index.ts:1158"])
  E1 --> P0
  P0 -- "yes" --> B02
  P0 -- "no" --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "no" --> B06
  P3 -- "yes" --> D1
  D1 --> P4
  P4 -- "yes" --> P5
  P5 -- "aborted or ABORTED" --> B03
  P5 -- "other failure" --> B03
  P4 -- "no" --> P11
  P11 -- "no" --> B01
  P11 -- "yes" --> B12
  E2 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P1
  E3 --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> X6
  E4 --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> X3
  E5 --> P13
  P13 -- "yes" --> B14
  E6 --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> X9
```

## Invariants and traps

- A route set is validated in full, then committed in one synchronous section that is also the only
  `llm/adapters-updated` publication point — no observer sees a gap between release and re-registration
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:483-490`). `replace([])` legally leaves a live
  registration holding zero routes, which is why a separate `released` flag exists
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:439-441`).
- `llm/stream` is a waterfall: a listener that returns without calling `next()` replaces the adapter stream.
  A LOOP-built request arrives deep-frozen, so listeners read it and never rewrite it
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:69-76`).
- Adapter dispatch and iteration failures become a terminal chunk; middleware, nested-call, and consumer
  failures must stay thrown, which is why the `yield` is outside the adapter `try`
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1162-1164`).
- No provider ever receives a `file` block natively: the projection is unconditional in request assembly
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:1115-1119`).
- Token counts are disjoint — `inputTokens` is uncached input only, cache reads/writes are separate fields
  (`vendor/dsh-harness/packages/llm/llm/src/types.ts:177-180`).
- Messages are frozen at construction (`vendor/dsh-harness/packages/llm/llm/src/message.ts:224`), and an
  adapter-returned capability value is validated before it can reach a caller: bad modalities, context,
  `defaultMaxTokens`, or reasoning efforts reject with `INVALID_MODEL_*`
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:799-901`).
- An API key is printable ASCII, space excluded (`vendor/dsh-harness/packages/llm/llm/src/api-key.ts:15`);
  trimming is silent, and the key text never enters the diagnostic
  (`vendor/dsh-harness/packages/llm/llm/src/index.ts:166-181`).
- Attribution cannot be suppressed: `attributionHeaders()` defaults to `APP_IDENTITY`
  (`vendor/dsh-harness/packages/llm/llm/src/attribution.ts:86-89`), so an adapter that forgets the identity
  still sends the harness one.
- The assembler overwrites `_finish` on every `finish` chunk and treats a stream that never sent one as
  `{ kind: 'stop' }` (`vendor/dsh-harness/packages/llm/llm/src/assembler.ts:89-93`, `:188`) — an adapter that
  emits two terminal chunks is not rejected — not enforced.

## Verify

```sh
pnpm run build:artifacts                                              # from vendor/dsh-harness
pnpm exec vitest run packages/llm/llm/tests                            # unit suite for this package
pnpm exec vitest run packages/llm/llm/tests/service.spec.ts            # registration + stream path
pnpm run typecheck                                                     # compiler face for the package
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only modules, and the
sibling packages under `packages/llm/` (`llm-deepseek`, `llm-pi-ai`, `llm-retry`, `token-meter`) are separate
units that consume this one's exports.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/llm`
<!-- study:end -->
