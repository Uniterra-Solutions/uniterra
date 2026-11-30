# @deepseek-ai/dsh-token-meter

<!-- study:begin -->
## Scope

Replay-aware token metering for a durable session: the `tokenMeter` service turns the committed journal into a
request-pressure/surface price (`measure`), a provider-usage-anchored occupancy figure
(`contextPressure`), and three client-view projection units (`tokenUsage`, `contextPressure`,
`contextBreakdown`) plus one host-only checkpoint (`tokenMeasurement`). Callers get deterministic numbers with no
model calls; the package adds no model-visible content and makes no loop decision. What it does *not* own: the
capacity (`contextWindow`) and image pricing come from `dsh-llm`, `request/context` and the surface ops come from
`dsh-session`, and the shadow prices the replacement folds consume come from `dsh-compaction`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `ctx.tokenMeter` (default export `TokenMeter`) | `import TokenMeter from '@deepseek-ai/dsh-token-meter'`; cordis.yml `- name: '@deepseek-ai/dsh-token-meter'`; reads `ctx.tokenMeter` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:87` |
| `measure(session, requestHeader?)` | `ctx.tokenMeter.measure(session)` or `measure(session, { config: { provider, model } })` → `TokenMeasurement` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:151` |
| `contextPressure(session)` | `ctx.tokenMeter.contextPressure(session).pressureTokens` / `.contextWindow` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:122` |
| `estimateMessage(message)` | `ctx.tokenMeter.estimateMessage(message)` → heuristic token count | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:219` |
| projection `tokenUsage` (client view, `summary` on) | client reads the `tokenUsage` projection → `{uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens}` | `vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:111` |
| projection `contextPressure` (client view) | client reads the `contextPressure` projection → `{pressureTokens?, projectedTokens?, contextWindow?}` | `vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:167` |
| projection `contextBreakdown` (client view) | client reads the `contextBreakdown` projection → `{systemTokens, toolsTokens, messageTokens}` | `vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:144` |
| projection `tokenMeasurement` (host-only checkpoint) | registered by `[Service.init]`, no wire view; consumed only inside `measure()` | `vendor/dsh-harness/packages/llm/token-meter/src/measurement-projection.ts:85` |
| subpath `@deepseek-ai/dsh-token-meter/estimate` | `import { estimateMessage, estimateContent, estimateStructuralBlock, estimateSystemMessage, estimateToolsTokens } from '…/estimate'` | `vendor/dsh-harness/packages/llm/token-meter/src/estimate.ts:88` |
| subpath `@deepseek-ai/dsh-token-meter/client` | `import { deriveTurnTokenUsage } from '…/client'` → `TurnTokenUsage \| undefined` | `vendor/dsh-harness/packages/llm/token-meter/src/client.ts:8` |
| plugin config | `config: {}` only; any key throws at construction | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:98` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config rejection | plugin load fails, no `ctx.tokenMeter` is provided; message names the key | `Object.keys(config)` — no settings exist, `TokenMeter.Config` is `z.object({})` (`vendor/dsh-harness/packages/llm/token-meter/src/index.ts:90`), default `{}` (`:98`) | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:75` | cordis.yml entry with `config: { maxTokens: 1000 }` | throws on the first key (`:76`); the declaration merge at `:80` is what callers import |
| `B02` | caller envelope override | `measure` prices and pressures under the envelope the caller passed; `nodes` still describe the current session surface | `requestHeader === undefined` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:153` | `measure(session, { config: selected, tools: [] })` after a model switch | default is the cached logged envelope (`:154`); the override also retargets image pricing (`:156`) |
| `B03` | provider usage baseline | `baseline.kind === 'usage'`; `tokens` is the provider total and the signed `surfaceDeltaTokens` rides on it | `usage !== null && usageTokens(usage) >= estimatedAnchorTokens` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:173` | matching header, reported usage 1200, anchor repriced at 1000 | requires the anchor-header match of `B04`; `usageTokens` sums input+cache+output (`:57`) |
| `B04` | anchored heuristic baseline | `baseline.kind === 'estimated'`, `tokens` = tool schemas + anchored surface + assistant output, `surfaceDeltaTokens` = current surface − anchor surface (signed) | `anchor !== null && optionalHeaderEquals(this._cachedHeader(state, anchor.headerSeq), header)` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:163` | same header across a step, usage 900 below the 1000 anchor price | reached when `B03`'s test fails; a shrinking replacement makes the delta negative |
| `B05` | nothing measured yet | `baseline.kind === 'none'`, `totalTokens` and `surfaceTokens` are 0 | `header === undefined && surface.surfaceTokens === 0` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:177` | `measure()` on a session at seq 0 | header is undefined when no `request/header` was consumed (`:225`) |
| `B06` | default full heuristic | `baseline.kind === 'estimated'`, `tokens` = tool schemas + the whole current surface, `surfaceDeltaTokens === 0` | `} else {` | `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:180` | first `measure()` after `request/header` + a user message, before any assistant settlement | default: no anchor match and a non-empty surface (`:181`–`:185`) |
| `B07` | images priced by the route | those nodes' `tokens` use `visualTokens` + model-visible text of each occurrence; `heuristicTokens` keeps the fixed price and the structural image price is subtracted | `pricing !== undefined && node.images.length > 0` | `vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:63` | adapter declares `imageRequestPricing` and the node carries one image block | cross: `dsh-llm` resolves the pricing (`src/index.ts:202`); offloaded occurrences still price as the route's placeholder |
| `B08` | files priced as handle text | the node's `tokens` drop the structural JSON price and gain the density price of `llm.fileRequestText(ref)` | `fileText !== undefined && node.files.length > 0` | `vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:57` | `llm` mounted and a node carries a `file` attachment | cross: `dsh-llm` owns the text; the local closure is built at `src/index.ts:210`, undefined without the service |
| `B09` | malformed lifecycle rejects | `measure()` throws the original error instead of returning a number; the bad seq is remembered and unrelated projections keep folding | `state.stepStart === null` (`assistant/message` needs a matching `step/start`) | `vendor/dsh-harness/packages/llm/token-meter/src/measurement-projection.ts:62` | `assistant/message` logged after its `step/end` with no new `step/start` | the projection stores `invalidSeq` (`:97`); `measure()` replays that event to rethrow (`src/index.ts:253`); step/start-while-open and step/end-without-start throw the same way at `:50` and `:55` |
| `B10` | retried attempt adds | the retried settlement is added to `tokenUsage` totals instead of replacing the previous sample for the same turn/step | `state.last?.turn === event.data.turn && state.last.step === event.data.step` | `vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:118` | `assistant/attempt` (usage) → `llm/retry` → `llm/retry-started` same turn/step → `assistant/message` (usage) | the slot is cleared so `previous` is undefined (`:131`–`:139`); cross: `dsh-llm-retry` emits `llm/retry-started` |
| `B11` | context window last-wins | published `contextWindow` becomes the newest `request/context` value, or disappears when that event omits it | `contextWindow !== state.contextWindow` | `vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:177` | `request/context` with 128000, then one without `contextWindow` → field removed from `ctx.tokenMeter.contextPressure(session)` | the deletion is at `:181`; pressure and capacity are deliberately not one atomic observation (`src/projection.ts:25`) and may pair across a model switch |
| `B12` | breakdown claim mismatch rejects | the `contextBreakdown` projection throws for that event: the replacement contradicts the shadow price armed by the adjacent metering event | `claim.start !== op.startSeq \|\| claim.end !== op.endSeq` | `vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:86` | `compaction/summary` shadowing seqs 10–12 immediately followed by a replace of 10–11 | claim is armed for exactly one event (`:154`–`:167`); a system message replacing a metered range throws separately at `:92`; cross: `dsh-compaction` emits the metering events |
| `B13` | unmetered replacement drifts | a non-system replace with no armed claim folds at zero delta, so `messageTokens` keeps pricing the removed nodes instead of failing | `replaced === undefined` | `vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:106` | a session recorded before the shadow-price protocol replaces a user+assistant range | bounded state cannot price the range (`:107`–`:109`); `contextPressure` degrades the same way at `src/surface-projection.ts:88` |
| `B14` | turn usage unavailable | `deriveTurnTokenUsage` returns `undefined`; the client shows no per-turn figures rather than a partial total | `invalid \|\| !sawEnd \|\| state.kind !== 'idle'` | `vendor/dsh-harness/packages/llm/token-meter/src/turn-usage.ts:273` | events truncated before `turn/end`, or a second `turn/start` | also undefined for unsafe/contradictory counts (`:85`–`:113`) and for a missing lifecycle boundary (`:196`, `:205`, `:214`); optional buckets/routes are omitted unless every attempt reported them (`:136`–`:148`) |
| `B15` | system-role prompt pricing | a `system` message prices as text density + role overhead only (no per-block framing; empty content → 0), not `estimateContent + ROLE_OVERHEAD` | `message.role === 'system'` | `vendor/dsh-harness/packages/llm/token-meter/src/estimate.ts:89` | one 400-char text block → 104 tokens, versus 108 if priced as a user message | exported through both `ctx.tokenMeter.estimateMessage` and the `./estimate` subpath (`src/estimate.ts:88`) |

Excluded, each with why it is not a row: the fast path at `vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:39` is exactly `B07` and `B08` both being false; the `prices.length !== images.length` throw at `:48` and the invalid-range throw at `src/surface-fold.ts:119` are guards that only fire on adapter or log corruption; the checkpoint-mismatch rebuild at `src/index.ts:262` returns the same values (only work is saved); `bucketsEqual` at `src/usage-projection.ts:136` re-emits identical totals; `_cachedHeader`'s fallback at `src/index.ts:227` picks which cached header to read, never a field; `withTotals`' object reuse at `src/breakdown-projection.ts:122` is reference identity only.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.tokenMeter.measure(session, requestHeader?)"])
  P1{"requestHeader === undefined<br/>vendor/dsh-harness/packages/llm/token-meter/src/index.ts:153"}
  B02["B02 caller envelope replaces the logged header"]
  P2{"anchor !== null && optionalHeaderEquals(this._cachedHeader(state, anchor.headerSeq), header)<br/>vendor/dsh-harness/packages/llm/token-meter/src/index.ts:163"}
  P3{"usage !== null && usageTokens(usage) >= estimatedAnchorTokens<br/>vendor/dsh-harness/packages/llm/token-meter/src/index.ts:173"}
  B03["B03 provider usage baseline"]
  B04["B04 anchored heuristic baseline with signed delta"]
  P4{"header === undefined && surface.surfaceTokens === 0<br/>vendor/dsh-harness/packages/llm/token-meter/src/index.ts:177"}
  B05["B05 nothing measured yet: kind none"]
  B06["B06 default full heuristic estimate"]
  E1 --> P1
  P1 -- "no: caller envelope wins" --> B02
  P1 -- "yes: logged envelope, baseline chain unchanged" --> P2
  P2 -- "yes" --> P3
  P2 -- "no" --> P4
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
  P4 -- "yes" --> B05
  P4 -- "no" --> B06
```

```mermaid
flowchart TD
  E2(["measure() surface, and every durable session event"])
  P5{"pricing !== undefined && node.images.length > 0<br/>vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:63"}
  B07["B07 images priced by the routed adapter"]
  P6{"fileText !== undefined && node.files.length > 0<br/>vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:57"}
  B08["B08 files priced as model-visible handle text"]
  P7{"state.stepStart === null<br/>vendor/dsh-harness/packages/llm/token-meter/src/measurement-projection.ts:62"}
  B09["B09 malformed lifecycle rejects measure()"]
  P8{"state.last?.turn === event.data.turn && state.last.step === event.data.step<br/>vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:118"}
  B10["B10 retried attempt adds to tokenUsage totals"]
  P9{"contextWindow !== state.contextWindow<br/>vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:177"}
  B11["B11 contextWindow last-wins or removed"]
  P10{"claim.start !== op.startSeq || claim.end !== op.endSeq<br/>vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:86"}
  B12["B12 breakdown claim mismatch rejects"]
  P11{"replaced === undefined<br/>vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:106"}
  B13["B13 unmetered replacement folds zero delta"]
  E3(["deriveTurnTokenUsage(events) from ./client"])
  P12{"invalid || !sawEnd || state.kind !== 'idle'<br/>vendor/dsh-harness/packages/llm/token-meter/src/turn-usage.ts:273"}
  B14["B14 turn usage unavailable: undefined"]
  E4(["ctx.tokenMeter.estimateMessage(message) or ./estimate"])
  P13{"message.role === 'system'<br/>vendor/dsh-harness/packages/llm/token-meter/src/estimate.ts:89"}
  B15["B15 system-role prompt pricing"]
  E5(["mount the plugin with a config object"])
  P0{"Object.keys(config)<br/>vendor/dsh-harness/packages/llm/token-meter/src/index.ts:75"}
  B01["B01 config key rejects load"]
  E2 --> P5
  P5 -- "yes" --> B07
  E2 --> P6
  P6 -- "yes" --> B08
  E2 --> P7
  P7 -- "yes" --> B09
  E2 --> P8
  P8 -- "yes" --> B10
  E2 --> P9
  P9 -- "yes" --> B11
  E2 --> P10
  P10 -- "yes" --> B12
  E2 --> P11
  P11 -- "yes" --> B13
  E3 --> P12
  P12 -- "yes" --> B14
  E4 --> P13
  P13 -- "yes" --> B15
  E5 --> P0
  P0 -- "any key" --> B01
```

## Invariants and traps

- The returned measurement is a `structuredClone` wrapped in `deepFreeze` (`vendor/dsh-harness/packages/llm/token-meter/src/index.ts:188`) — callers cannot mutate the service's cached positional nodes through it.
- `totalTokens` floors at 0: `Math.max(0, baseline.tokens + surfaceDeltaTokens)` (`vendor/dsh-harness/packages/llm/token-meter/src/index.ts:192`). A shrinking replacement can make the signed delta exceed the baseline; the published pressure never goes negative.
- `surfaceTokens` must equal the sum of `nodes[].tokens`: it is accumulated in the same pass that builds the nodes (`vendor/dsh-harness/packages/llm/token-meter/src/route-pricing.ts:72`–`:73`). A new pricing arm that changes a node price without adding to `surfaceTokens` breaks the documented identity (`src/index.ts:193`–`:194`).
- `heuristicTokens` must stay route-independent (`vendor/dsh-harness/packages/llm/token-meter/src/types.ts:48`–`:53`, written at `src/route-pricing.ts:73`): compaction derives its shadow prices from it, so copying a route price there desynchronises replacement accounting.
- The anchor is snapshotted only on `assistant/message` (`vendor/dsh-harness/packages/llm/token-meter/src/index.ts:288`–`:291`). A new event that ends a model call must update `anchorNodes`/`anchorHeader` here, or the next `measure()` reprices from a stale prefix.
- Surface folding is plan-then-commit: `planSurfaceTokens` is read-only and `commitSurfaceTokens` is infallible (`vendor/dsh-harness/packages/llm/token-meter/src/surface-fold.ts:107`, `:136`). Mutating inside the plan turns a malformed event into a half-applied surface.
- A shadow-price claim prices only the immediately following event (`vendor/dsh-harness/packages/llm/token-meter/src/breakdown-projection.ts:166`, `src/surface-projection.ts:79`). Inserting any event between the metering event and its replacement silently drops the delta instead of failing.
- Persisted unit state is versioned per projection: `tokenMeasurement` 2 (`vendor/dsh-harness/packages/llm/token-meter/src/measurement-projection.ts:87`), `tokenUsage` 2 (`src/usage-projection.ts:113`), `contextPressure` 5 (`:169`), `contextBreakdown` 6 (`src/breakdown-projection.ts:146`). Any persisted-state change needs its version bumped or old rows replay as wrong numbers.
- The measurement checkpoint is fixed-size by design — header seqs, the open step, and the latest anchor (`vendor/dsh-harness/packages/llm/token-meter/src/measurement-projection.ts:23`–`:32`). Message arrays, tool schemas, and price caches belong to the rebuildable `WeakMap` state (`src/index.ts:46`–`:54`), never to this state.
- `contextPressure` and `contextBreakdown` are `summary: false` (`vendor/dsh-harness/packages/llm/token-meter/src/usage-projection.ts:211`, `src/breakdown-projection.ts:182`) and are typed `SessionProjectionSummaryExcluded` (`src/projection.ts:75`, `:77`): a consumer reading a session summary will not find them.
- `estimateToolsTokens` returns 0 for an absent or empty `tools` array (`vendor/dsh-harness/packages/llm/token-meter/src/estimate.ts:100`), so a header without tools contributes no baseline tokens; the price is the raw JSON of the schema array, not a count of tools.
- Per-session isolation is the `WeakMap<Session, ReplayState>` at `vendor/dsh-harness/packages/llm/token-meter/src/index.ts:94`; two sessions never share a surface, and a dropped session simply rebuilds from its journal.

## Verify

```sh
# from vendor/dsh-harness
pnpm exec vitest run packages/llm/token-meter/tests/token-meter.spec.ts   # measure(), anchors, config rejection
pnpm exec vitest run packages/llm/token-meter/tests                      # whole unit: 6 specs, ~2800 lines
pnpm run typecheck                                                       # repo-wide tsc over the workspace
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (`tests/` holds specs, `locale/` holds UI strings, and the only `package.json` is this package's).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/llm/token-meter`
<!-- study:end -->
